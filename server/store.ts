import { compareScoreEntries } from '../src/leaderboard/rules.js';
import type { GameMode, GamePlatform, LeaderboardBoard, StoredScoreEntry } from '../src/leaderboard/types.js';
import type { RedisClient } from './redis.js';

/** Resultado de guardar una partida. */
export interface SaveResult {
  /** Puesto 1-based o `null` si la partida no entró en la tabla. */
  rank: number | null;
  /** Entradas conservadas en el modo tras la purga. */
  total: number;
  personalBestScore: number;
  personalBestEntryId: string;
  improved: boolean;
}

/** Semántica del almacén: el servicio no conoce Redis y los tests usan un doble. */
export interface LeaderboardStore {
  save(entry: StoredScoreEntry, maxEntries: number): Promise<SaveResult>;
  top(board: LeaderboardBoard, limit: number): Promise<{ entries: StoredScoreEntry[]; total: number }>;
  best(playerId: string, board: LeaderboardBoard): Promise<{ entry: StoredScoreEntry; rank: number | null } | null>;
  /** `true` si el runId es nuevo (SET NX); `false` si ya se usó. */
  claimRun(runId: string): Promise<boolean>;
  /** Incrementa el contador y devuelve el valor actual (1 = primer hit). */
  bumpRateLimit(kind: 'submit' | 'read', ipHash: string): Promise<number>;
}

const PREFIX = 'tetris:';
const RUN_TTL_SECONDS = 24 * 60 * 60;
/** INCR + EXPIRE en una sola llamada atómica (rate limit). */
export const RATE_LIMIT_SCRIPT =
  "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n";

/**
 * Alta atómica de una partida (una sola ida y vuelta): escribe el hash de la
 * entrada, suma al tablero (ZSET), calcula el puesto real, actualiza la mejor
 * marca personal del jugador y purga las entradas fuera del top. Al ser un
 * script Lua, dos envíos simultáneos del mismo jugador ya no pueden pisarse la
 * marca personal.
 *
 * KEYS: [entryKey, leaderboardKey, playerKey]
 * ARGV: id, nickname, mode, platform, rulesetVersion, score, level, lines,
 *       startLevel, createdAt, playerId, seed ('' si no hay), maxEntries,
 *       bestScoreField, bestIdField, entryPrefix
 * Devuelve: { rank (-1 si no entra), total, mejorPrevio, idMejorPrevio }
 */
export const SAVE_SCRIPT = [
  "local id = ARGV[1]",
  "local score = tonumber(ARGV[6])",
  "local maxEntries = tonumber(ARGV[13])",
  "redis.call('HSET', KEYS[1],",
  "  'id', id, 'nickname', ARGV[2], 'mode', ARGV[3], 'platform', ARGV[4],",
  "  'rulesetVersion', ARGV[5], 'score', ARGV[6], 'level', ARGV[7], 'lines', ARGV[8],",
  "  'startLevel', ARGV[9], 'createdAt', ARGV[10], 'playerId', ARGV[11])",
  "if ARGV[12] ~= '' then redis.call('HSET', KEYS[1], 'seed', ARGV[12]) end",
  "redis.call('ZADD', KEYS[2], ARGV[6], id)",
  "local rank = redis.call('ZREVRANK', KEYS[2], id)",
  "local total = redis.call('ZCARD', KEYS[2])",
  "local previous = tonumber(redis.call('HGET', KEYS[3], ARGV[14])) or 0",
  "local previousId = redis.call('HGET', KEYS[3], ARGV[15]) or ''",
  "redis.call('HSET', KEYS[3], 'name', ARGV[2])",
  "if score > previous then",
  "  redis.call('HSET', KEYS[3], ARGV[14], ARGV[6], ARGV[15], id)",
  "end",
  "if total > maxEntries then",
  "  local stale = redis.call('ZRANGE', KEYS[2], 0, -(maxEntries + 1))",
  "  if #stale > 0 then",
  "    redis.call('ZREM', KEYS[2], unpack(stale))",
  "    for i = 1, #stale do redis.call('DEL', ARGV[16] .. stale[i]) end",
  "    total = total - #stale",
  "  end",
  "end",
  "return { rank or -1, total, tostring(previous), previousId }"
].join('\n');

/**
 * Clave del tablero. La v1 conserva su formato histórico (`tetris:lb:<modo>`,
 * sin plataforma) para no romper clientes antiguos; desde la v2 cada tablero
 * va aislado por versión de reglas, modo y plataforma (PC/Móvil).
 */
export function leaderboardKey(board: { mode: GameMode; platform: GamePlatform; rulesetVersion: number }): string {
  if (board.rulesetVersion <= 1) return PREFIX + 'lb:' + board.mode;
  return PREFIX + 'lb:v' + board.rulesetVersion + ':' + board.mode + ':' + board.platform;
}

/** Prefijo de los campos de mejor marca personal en el hash del jugador. */
export function boardFieldPrefix(board: { mode: GameMode; platform: GamePlatform; rulesetVersion: number }): string {
  if (board.rulesetVersion <= 1) return 'best:' + board.mode;
  return 'best:v' + board.rulesetVersion + ':' + board.mode + ':' + board.platform;
}
export function entryKey(id: string): string { return PREFIX + 'entry:' + id; }
export function playerKey(id: string): string { return PREFIX + 'player:' + id; }
export function runKey(id: string): string { return PREFIX + 'run:' + id; }
export function rateLimitKey(kind: 'submit' | 'read', ipHash: string): string {
  return PREFIX + 'rl:' + kind + ':' + ipHash;
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function hashFrom(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(value)) {
    for (let i = 0; i + 1 < value.length; i += 2) {
      const key = value[i];
      const val = value[i + 1];
      if (typeof key === 'string' && typeof val === 'string') out[key] = val;
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, val] of Object.entries(value)) {
      if (typeof val === 'string') out[key] = val;
    }
  }
  return out;
}

function parseEntry(value: unknown): StoredScoreEntry | null {
  const hash = hashFrom(value);
  const id = hash.id;
  const nickname = hash.nickname;
  const mode = hash.mode;
  const createdAt = hash.createdAt;
  if (!id || !nickname || !createdAt) return null;
  if (mode !== 'classic' && mode !== 'chaos') return null;
  if (Number.isNaN(Date.parse(createdAt))) return null;
  const score = num(hash.score);
  const level = num(hash.level);
  const lines = num(hash.lines);
  const startLevel = num(hash.startLevel);
  if (score === null || level === null || lines === null || startLevel === null) return null;
  const platform: GamePlatform = hash.platform === 'mobile' ? 'mobile' : 'pc';
  const rulesetVersion = num(hash.rulesetVersion) ?? 1;
  const entry: StoredScoreEntry = {
    id,
    nickname,
    mode,
    platform,
    rulesetVersion,
    score,
    level,
    lines,
    startLevel,
    createdAt,
    playerId: hash.playerId ?? ''
  };
  const seed = num(hash.seed);
  if (seed !== null) entry.seed = seed;
  return entry;
}

export class RedisLeaderboardStore implements LeaderboardStore {
  private readonly redis: RedisClient;

  constructor(redis: RedisClient) {
    this.redis = redis;
  }

  async save(entry: StoredScoreEntry, maxEntries: number): Promise<SaveResult> {
    const fieldPrefix = boardFieldPrefix(entry);
    const reply = await this.redis.command<unknown>([
      'EVAL', SAVE_SCRIPT, '3',
      entryKey(entry.id), leaderboardKey(entry), playerKey(entry.playerId),
      entry.id, entry.nickname, entry.mode, entry.platform, String(entry.rulesetVersion),
      String(entry.score), String(entry.level), String(entry.lines), String(entry.startLevel),
      entry.createdAt, entry.playerId, entry.seed === undefined ? '' : String(entry.seed),
      String(maxEntries), fieldPrefix + ':score', fieldPrefix + ':id', PREFIX + 'entry:'
    ]);
    const out = Array.isArray(reply) ? reply : [];
    const rawRank = num(out[0]);
    const rawTotal = num(out[1]) ?? 0;
    const previousBest = num(out[2]) ?? 0;
    const previousBestId = text(out[3]) ?? '';
    const improved = entry.score > previousBest;
    // Un puesto negativo significa que la entrada no quedó dentro del top.
    const ranked = rawRank !== null && rawRank >= 0 && rawRank < maxEntries;
    return {
      rank: ranked && rawRank !== null ? rawRank + 1 : null,
      total: Math.min(rawTotal, maxEntries),
      personalBestScore: improved ? entry.score : previousBest,
      personalBestEntryId: improved ? entry.id : previousBestId,
      improved
    };
  }

  async top(board: LeaderboardBoard, limit: number): Promise<{ entries: StoredScoreEntry[]; total: number }> {
    const lb = leaderboardKey(board);
    const head = await this.redis.pipeline([
      ['ZREVRANGE', lb, '0', String(Math.max(0, limit - 1))],
      ['ZCARD', lb]
    ]);
    const ids = strList(head[0]);
    const total = num(head[1]) ?? 0;
    if (ids.length === 0) return { entries: [], total };

    const replies = await this.redis.pipeline(ids.map((id) => ['HGETALL', entryKey(id)]));
    const entries = replies
      .map((reply) => parseEntry(reply))
      .filter((entry): entry is StoredScoreEntry => entry !== null);
    entries.sort(compareScoreEntries);
    return { entries, total };
  }

  async best(playerId: string, board: LeaderboardBoard): Promise<{ entry: StoredScoreEntry; rank: number | null } | null> {
    const id = text(await this.redis.command<unknown>([
      'HGET', playerKey(playerId), boardFieldPrefix(board) + ':id'
    ]));
    if (!id) return null;
    // La entrada y el puesto van en un solo pipeline (antes: 3 idas y vueltas).
    const replies = await this.redis.pipeline([
      ['HGETALL', entryKey(id)],
      ['ZREVRANK', leaderboardKey(board), id]
    ]);
    const entry = parseEntry(replies[0]);
    if (!entry) return null;
    const rawRank = num(replies[1]);
    return { entry, rank: rawRank === null ? null : rawRank + 1 };
  }

  async claimRun(runId: string): Promise<boolean> {
    const reply = await this.redis.command<unknown>([
      'SET', runKey(runId), '1', 'NX', 'EX', String(RUN_TTL_SECONDS)
    ]);
    return reply === 'OK';
  }

  async bumpRateLimit(kind: 'submit' | 'read', ipHash: string): Promise<number> {
    const ttl = kind === 'submit' ? 3_600 : 60;
    const reply = await this.redis.command<unknown>([
      'EVAL', RATE_LIMIT_SCRIPT, '1', rateLimitKey(kind, ipHash), String(ttl)
    ]);
    return num(reply) ?? 0;
  }
}

