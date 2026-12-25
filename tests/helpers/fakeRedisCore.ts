import { RATE_LIMIT_SCRIPT, SAVE_SCRIPT } from '../../server/store.js';

/**
 * Intérprete en memoria de los comandos Redis que usa el servidor (HASH, ZSET,
 * STRING y los dos scripts Lua de `server/store.ts`). Lo comparten el doble de
 * `fetch` del API y el doble de `RedisClient` del almacén: así los dos fakes
 * responden igual y el script de guardado se prueba de verdad.
 */
export class FakeRedisCore {
  readonly hashes = new Map<string, Map<string, string>>();
  readonly zsets = new Map<string, Map<string, number>>();
  readonly strings = new Map<string, string>();
  readonly ttls = new Map<string, number>();

  reset(): void {
    this.hashes.clear();
    this.zsets.clear();
    this.strings.clear();
    this.ttls.clear();
  }

  private hash(key: string): Map<string, string> {
    let value = this.hashes.get(key);
    if (!value) { value = new Map(); this.hashes.set(key, value); }
    return value;
  }

  private zset(key: string): Map<string, number> {
    let value = this.zsets.get(key);
    if (!value) { value = new Map(); this.zsets.set(key, value); }
    return value;
  }

  private order(key: string): string[] {
    return [...this.zset(key)]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([member]) => member);
  }

  exec(name: string, args: string[]): unknown {
    switch (name) {
      case 'HSET': {
        const [key, ...fields] = args;
        const hash = this.hash(key ?? '');
        for (let i = 0; i + 1 < fields.length; i += 2) hash.set(fields[i] ?? '', fields[i + 1] ?? '');
        return fields.length / 2;
      }
      case 'HGET': return this.hashes.get(args[0] ?? '')?.get(args[1] ?? '') ?? null;
      case 'HGETALL': {
        const hash = this.hashes.get(args[0] ?? '');
        if (!hash || hash.size === 0) return [];
        const out: string[] = [];
        for (const [field, value] of hash) out.push(field, value);
        return out;
      }
      case 'ZADD': {
        this.zset(args[0] ?? '').set(args[2] ?? '', Number(args[1]));
        return 1;
      }
      case 'ZCARD': return this.zsets.get(args[0] ?? '')?.size ?? 0;
      case 'ZREVRANK': {
        const index = this.order(args[0] ?? '').indexOf(args[1] ?? '');
        return index < 0 ? null : index;
      }
      case 'ZREVRANGE': {
        const order = this.order(args[0] ?? '');
        const start = Number(args[1]);
        const stop = Number(args[2]);
        const end = stop < 0 ? order.length + stop + 1 : stop + 1;
        return order.slice(start, Math.max(start, end));
      }
      case 'ZRANGE': {
        const ascending = [...this.order(args[0] ?? '')].reverse();
        const start = Number(args[1]);
        const stop = Number(args[2]);
        const end = stop < 0 ? ascending.length + stop + 1 : stop + 1;
        return ascending.slice(start, Math.max(start, end));
      }
      case 'ZREM': {
        const set = this.zsets.get(args[0] ?? '');
        if (!set) return 0;
        let removed = 0;
        for (const member of args.slice(1)) if (set.delete(member)) removed++;
        return removed;
      }
      case 'DEL': {
        let removed = 0;
        for (const key of args) {
          const found = this.hashes.delete(key) || this.zsets.delete(key) || this.strings.delete(key);
          if (found) removed++;
        }
        return removed;
      }
      case 'SET': {
        const [key, value, ...options] = args;
        if (options.includes('NX') && this.strings.has(key ?? '')) return null;
        this.strings.set(key ?? '', value ?? '');
        return 'OK';
      }
      case 'EXPIRE':
        this.ttls.set(args[0] ?? '', Number(args[1]));
        return 1;
      case 'EVAL': {
        const script = args[0] ?? '';
        if (script === SAVE_SCRIPT) return this.evalSave(args.slice(2));
        if (script === RATE_LIMIT_SCRIPT) return this.evalRateLimit(args[2] ?? '', args[3] ?? '');
        throw new Error('script Lua no soportado por el fake');
      }
      default:
        throw new Error('comando no soportado: ' + name);
    }
  }

  /** INCR + EXPIRE en el primer hit (rate limit). */
  private evalRateLimit(key: string, ttl: string): number {
    const next = Number(this.strings.get(key) ?? '0') + 1;
    this.strings.set(key, String(next));
    if (next === 1) this.ttls.set(key, Number(ttl));
    return next;
  }

  /** Alta atómica: hash de la entrada, tablero, mejor marca personal y purga. */
  private evalSave(rest: string[]): unknown[] {
    const entryKey = rest[0] ?? '';
    const lbKey = rest[1] ?? '';
    const playerKey = rest[2] ?? '';
    const arg = (i: number): string => rest[3 + i] ?? '';
    const id = arg(0);
    const nickname = arg(1);
    const score = arg(5);
    const seed = arg(11);
    const maxEntries = Number(arg(12));
    const bestScoreField = arg(13);
    const bestIdField = arg(14);
    const entryPrefix = arg(15);

    const hash = this.hash(entryKey);
    const fields: Array<[string, string]> = [
      ['id', id], ['nickname', nickname], ['mode', arg(2)], ['platform', arg(3)],
      ['rulesetVersion', arg(4)], ['score', score], ['level', arg(6)], ['lines', arg(7)],
      ['startLevel', arg(8)], ['createdAt', arg(9)], ['playerId', arg(10)],
    ];
    for (const [field, value] of fields) hash.set(field, value);
    if (seed !== '') hash.set('seed', seed);

    const set = this.zset(lbKey);
    set.set(id, Number(score));
    const rank = this.order(lbKey).indexOf(id);
    let total = set.size;

    const profile = this.hash(playerKey);
    const previous = Number(profile.get(bestScoreField) ?? '0');
    const previousId = profile.get(bestIdField) ?? '';
    profile.set('name', nickname);
    if (Number(score) > previous) {
      profile.set(bestScoreField, score);
      profile.set(bestIdField, id);
    }

    if (total > maxEntries) {
      const ascending = [...this.order(lbKey)].reverse();
      const stale = ascending.slice(0, total - maxEntries);
      for (const member of stale) {
        set.delete(member);
        this.hashes.delete(entryPrefix + member);
      }
      total -= stale.length;
    }
    return [rank, total, String(previous), previousId];
  }
}
