import { describe, expect, it } from 'vitest';
import { loadLocalBest, localBestKey, parseLocalBest, saveLocalBest } from '../src/ui/localBest.js';
import type { StorageLike } from '../src/ui/localBest.js';

class MemStorage implements StorageLike {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  setItem(key: string, value: string): void { this.data.set(key, value); }
}

describe('récord local por tablero (modo + plataforma)', () => {
  it('guarda la primera marca y la devuelve al cargar', () => {
    const storage = new MemStorage();
    const result = saveLocalBest('classic', 'pc', { score: 1200, lines: 4, level: 2, durationMs: 30_000 }, storage);
    expect(result.improved).toBe(true);
    expect(result.previous).toBeNull();
    expect(result.current?.score).toBe(1200);
    const loaded = loadLocalBest('classic', 'pc', storage);
    expect(loaded?.score).toBe(1200);
    expect(loaded?.lines).toBe(4);
  });

  it('solo mejora con una puntuación mayor', () => {
    const storage = new MemStorage();
    saveLocalBest('classic', 'pc', { score: 1200, lines: 4, level: 2, durationMs: 30_000 }, storage);
    const worse = saveLocalBest('classic', 'pc', { score: 800, lines: 2, level: 1, durationMs: 20_000 }, storage);
    expect(worse.improved).toBe(false);
    expect(worse.current?.score).toBe(1200);
    const better = saveLocalBest('classic', 'pc', { score: 5000, lines: 12, level: 3, durationMs: 60_000 }, storage);
    expect(better.improved).toBe(true);
    expect(better.previous?.score).toBe(1200);
    expect(loadLocalBest('classic', 'pc', storage)?.score).toBe(5000);
  });

  it('separa modo y plataforma en claves distintas', () => {
    const storage = new MemStorage();
    expect(localBestKey('classic', 'pc')).not.toBe(localBestKey('classic', 'mobile'));
    expect(localBestKey('chaos', 'pc')).not.toBe(localBestKey('classic', 'pc'));
    saveLocalBest('classic', 'pc', { score: 1000, lines: 1, level: 1, durationMs: 10_000 }, storage);
    expect(loadLocalBest('classic', 'mobile', storage)).toBeNull();
    expect(loadLocalBest('chaos', 'pc', storage)).toBeNull();
  });

  it('no guarda partidas sin puntos y tolera datos corruptos', () => {
    const storage = new MemStorage();
    const zero = saveLocalBest('classic', 'pc', { score: 0, lines: 0, level: 1, durationMs: 5000 }, storage);
    expect(zero.improved).toBe(false);
    expect(loadLocalBest('classic', 'pc', storage)).toBeNull();
    expect(parseLocalBest('roto')).toBeNull();
    expect(parseLocalBest('{"score":"mucho"}')).toBeNull();
  });
});
