import { describe, expect, it } from 'vitest';
import { createReconcileScratch, reconcileSprings } from '../src/render/springSet.js';
import type { SpringBody } from '../src/render/springSet.js';

interface Body extends SpringBody {
  id: number;
  mesh: string;
}

function bodies(specs: Array<[number, number]>): Body[] {
  return specs.map(([x, y], id) => ({ id, x, y, vx: 0, vy: 0, mesh: 'm' + id }));
}

function harness() {
  const taken: Array<[number, number]> = [];
  const recycled: number[] = [];
  const placed: number[] = [];
  let nextId = 100;
  return {
    taken, recycled, placed,
    opts: {
      teleportDistSq: 9,
      take: (x: number, y: number): Body => {
        taken.push([x, y]);
        const body: Body = { id: nextId++, x, y, vx: 0, vy: 0, mesh: 'n' + nextId };
        return body;
      },
      adopt: () => {},
      place: (b: Body) => { placed.push(b.id); },
      recycle: (b: Body) => { recycled.push(b.id); },
    },
  };
}

describe('reconcileSprings', () => {
  it('empareja cada destino con el muelle libre más cercano y conserva su velocidad', () => {
    const h = harness();
    const owned = bodies([[0, 0], [5, 0]]);
    owned[0]!.vx = 3;
    const next = reconcileSprings(owned, [{ x: 0.2, y: 0 }, { x: 4.8, y: 0 }], h.opts);
    expect(next.map((s) => s.id)).toEqual([0, 1]);
    expect(next[0]!.vx).toBe(3); // no se ha teletransportado: hereda velocidad
    expect(h.taken).toHaveLength(0);
    expect(h.recycled).toHaveLength(0);
    expect(h.placed).toEqual([0, 1]);
  });

  it('teletransporta (sin velocidad) cuando el destino está a más de teleportDistSq', () => {
    const h = harness();
    const owned = bodies([[0, 0]]);
    owned[0]!.vx = 9;
    const next = reconcileSprings(owned, [{ x: 8, y: 0 }], h.opts);
    expect(next[0]!.x).toBe(8);
    expect(next[0]!.vx).toBe(0);
    expect(next[0]!.vy).toBe(0);
  });

  it('instant ajusta al destino aunque el bloque esté cerca', () => {
    const h = harness();
    const owned = bodies([[0, 0]]);
    owned[0]!.vx = 4;
    const next = reconcileSprings(owned, [{ x: 0.5, y: 0 }], { ...h.opts, instant: true });
    expect(next[0]!.x).toBe(0.5);
    expect(next[0]!.vx).toBe(0);
  });

  it('pide un muelle nuevo a take si hay más destinos que muelles, y recicla los sobrantes', () => {
    const h = harness();
    const owned = bodies([[0, 0]]);
    const next = reconcileSprings(owned, [{ x: 0, y: 0 }, { x: 1, y: 0 }], h.opts);
    expect(next).toHaveLength(2);
    expect(h.taken).toEqual([[1, 0]]);
    expect(h.recycled).toHaveLength(0);

    const h2 = harness();
    const next2 = reconcileSprings(bodies([[0, 0], [1, 0], [2, 0]]), [{ x: 0, y: 0 }], h2.opts);
    expect(next2).toHaveLength(1);
    expect(h2.recycled.sort()).toEqual([1, 2]);
  });

  it('reutiliza el búfer de trabajo entre llamadas sin arrastrar restos', () => {
    const scratch = createReconcileScratch();
    const h = harness();
    const first = reconcileSprings(bodies([[0, 0], [1, 0]]), [{ x: 0, y: 0 }, { x: 1, y: 0 }], h.opts, scratch);
    expect(first).toHaveLength(2);
    const second = reconcileSprings(first, [{ x: 0, y: 0 }], h.opts, scratch);
    expect(second).toHaveLength(1);
    expect(scratch.claimed.filter(Boolean).length).toBeLessThanOrEqual(1);
  });
});
