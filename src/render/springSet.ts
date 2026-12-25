import { matchByProximity } from './motionSpring.js';

/**
 * Recolocación de muelles (física pura, sin three.js): empareja los muelles
 * vivos con sus destinos por cercanía y decide cuándo un bloque se teletransporta
 * (pieza nueva) en vez de deslizar. Lo comparten la pieza activa y su fantasma,
 * así un arreglo en la animación no puede aplicarse a uno y olvidarse del otro.
 */
export interface SpringBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Point2 {
  x: number;
  y: number;
}

/** Búferes reutilizables para no asignar arrays en cada paso de la pieza. */
export interface ReconcileScratch {
  fromX: number[];
  fromY: number[];
  toX: number[];
  toY: number[];
  claimed: boolean[];
}

export function createReconcileScratch(): ReconcileScratch {
  return { fromX: [], fromY: [], toX: [], toY: [], claimed: [] };
}

export interface ReconcileOptions<T extends SpringBody> {
  /** Distancia² a partir de la cual el bloque se teletransporta (pieza nueva). */
  teleportDistSq: number;
  /** Fuerza el ajuste exacto en el destino (spawn, hold, pieza nueva). */
  instant?: boolean;
  /** Saca un muelle nuevo (pool o creación) para el destino dado. */
  take(x: number, y: number): T;
  /** Se llama en cada muelle vivo antes de colocarlo (color, visibilidad). */
  adopt?(body: T): void;
  /** Lleva el mesh del muelle a su posición en el plano de juego. */
  place(body: T): void;
  /** Devuelve un muelle sobrante a su pool. */
  recycle(body: T): void;
}

function snap(body: SpringBody, target: Point2): void {
  body.x = target.x;
  body.y = target.y;
  body.vx = 0;
  body.vy = 0;
}

/**
 * Devuelve los muelles vivos, en el orden de `targets`. Cada destino toma el
 * muelle libre más cercano (con preferencia por el emparejamiento global de
 * `matchByProximity` para que DAS/ARR encadene el deslizamiento) o pide uno
 * nuevo a `take`; los sobrantes se reciclan.
 */
export function reconcileSprings<T extends SpringBody>(
  owned: T[],
  targets: readonly Point2[],
  opts: ReconcileOptions<T>,
  scratch: ReconcileScratch = createReconcileScratch()
): T[] {
  const { fromX, fromY, toX, toY, claimed } = scratch;
  fromX.length = 0; fromY.length = 0; toX.length = 0; toY.length = 0; claimed.length = 0;
  for (const s of owned) { fromX.push(s.x); fromY.push(s.y); }
  for (const t of targets) { toX.push(t.x); toY.push(t.y); }
  const assign = matchByProximity(fromX, fromY, toX, toY);

  const next: T[] = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!t) continue;
    let best: T | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    let bestIdx = -1;
    for (let o = 0; o < owned.length; o++) {
      if (claimed[o]) continue;
      const m = owned[o];
      if (!m) continue;
      // El muelle más cercano al destino, con desempate a favor del greedy.
      const pref = assign[o] === i ? -0.0001 : 0;
      const dx = m.x - t.x;
      const dy = m.y - t.y;
      const d = dx * dx + dy * dy + pref;
      if (d < bestD) { bestD = d; best = m; bestIdx = o; }
    }
    const s = best ?? opts.take(t.x, t.y);
    if (bestIdx >= 0) claimed[bestIdx] = true;
    opts.adopt?.(s);
    if (opts.instant) {
      snap(s, t);
    } else {
      const dx = s.x - t.x;
      const dy = s.y - t.y;
      // Teletransporte: la pieza nueva aparece en su celda, no vuela.
      if (dx * dx + dy * dy > opts.teleportDistSq) snap(s, t);
    }
    opts.place(s);
    next.push(s);
  }
  // Sobrantes al pool (apagados pero con su velocidad guardada).
  for (let o = 0; o < owned.length; o++) {
    if (claimed[o]) continue;
    const m = owned[o];
    if (m) opts.recycle(m);
  }
  return next;
}
