import type { GameMode } from '../game/types.js';
import type { GamePlatform } from '../platform/platform.js';

/**
 * Récord local por tablero (modo + plataforma), independiente del Top global.
 * Sobrevive sin conexión y se compara al terminar la partida.
 */
export interface LocalBest {
  score: number;
  lines: number;
  level: number;
  durationMs: number;
  /** ISO-8601. */
  at: string;
}

export interface LocalRun {
  score: number;
  lines: number;
  level: number;
  durationMs: number;
}

/** Vista mínima de `localStorage` para poder inyectar un doble en los tests. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LocalBestSaveResult {
  improved: boolean;
  previous: LocalBest | null;
  current: LocalBest | null;
}

export function localBestKey(mode: GameMode, platform: GamePlatform): string {
  return 'tetris-3d:best:v2:' + mode + ':' + platform;
}

export function parseLocalBest(raw: string | null): LocalBest | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const c = data as { score?: unknown; lines?: unknown; level?: unknown; durationMs?: unknown; at?: unknown };
    if (typeof c.score !== 'number' || !Number.isFinite(c.score) || c.score < 0) return null;
    if (typeof c.lines !== 'number' || !Number.isFinite(c.lines)) return null;
    if (typeof c.level !== 'number' || !Number.isFinite(c.level)) return null;
    if (typeof c.durationMs !== 'number' || !Number.isFinite(c.durationMs)) return null;
    const at = typeof c.at === 'string' && !Number.isNaN(Date.parse(c.at)) ? c.at : new Date(0).toISOString();
    return { score: c.score, lines: c.lines, level: c.level, durationMs: c.durationMs, at };
  } catch {
    return null;
  }
}

export function loadLocalBest(mode: GameMode, platform: GamePlatform, storage?: StorageLike): LocalBest | null {
  try {
    const store = storage ?? window.localStorage;
    return parseLocalBest(store.getItem(localBestKey(mode, platform)));
  } catch {
    return null;
  }
}

export function saveLocalBest(
  mode: GameMode,
  platform: GamePlatform,
  run: LocalRun,
  storage?: StorageLike
): LocalBestSaveResult {
  const previous = loadLocalBest(mode, platform, storage);
  if (run.score <= 0) return { improved: false, previous, current: previous };
  if (previous !== null && run.score <= previous.score) return { improved: false, previous, current: previous };
  const current: LocalBest = {
    score: run.score,
    lines: Math.max(0, Math.round(run.lines)),
    level: Math.max(1, Math.round(run.level)),
    durationMs: Math.max(0, Math.round(run.durationMs)),
    at: new Date().toISOString()
  };
  try {
    const store = storage ?? window.localStorage;
    store.setItem(localBestKey(mode, platform), JSON.stringify(current));
  } catch {
    /* almacenamiento no disponible (modo privado): el récord no persiste */
  }
  return { improved: true, previous, current };
}
