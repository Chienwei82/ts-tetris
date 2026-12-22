import type { RunStats } from '../game/types.js';

/**
 * Resumen final de partida (lógica pura): ritmo, desglose de logros y
 * comparación con el récord local del tablero (modo + plataforma).
 */
export interface RunSummaryBest {
  score: number;
}

export interface RunSummaryInput {
  score: number;
  level: number;
  lines: number;
  /** Tiempo real jugado (sin pausas ni pestaña oculta). */
  durationMs: number;
  stats: RunStats;
  best?: RunSummaryBest | null;
}

export interface SummaryRow {
  label: string;
  value: string;
}

export interface RunSummary {
  rows: SummaryRow[];
  isNewBest: boolean;
  bestText: string;
}

export function formatRunDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function clearBreakdown(stats: RunStats): string {
  const parts: string[] = [];
  const c = stats.clears;
  if (c.single > 0) parts.push('Simples ' + c.single);
  if (c.double > 0) parts.push('Dobles ' + c.double);
  if (c.triple > 0) parts.push('Triples ' + c.triple);
  if (c.tetris > 0) parts.push('TETRIS ' + c.tetris);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

function tspinBreakdown(stats: RunStats): string {
  const parts: string[] = [];
  if (stats.tspins.mini > 0) parts.push('Mini ' + stats.tspins.mini);
  if (stats.tspins.full > 0) parts.push('Full ' + stats.tspins.full);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

export function runSummary(input: RunSummaryInput): RunSummary {
  const seconds = Math.max(0, input.durationMs) / 1000;
  const minutes = seconds / 60;
  const pps = seconds > 0 ? input.stats.pieces / seconds : 0;
  const lpm = minutes > 0 ? Math.round(input.lines / minutes) : 0;
  const rows: SummaryRow[] = [
    { label: 'Duración', value: formatRunDuration(input.durationMs) },
    { label: 'Piezas/s', value: pps.toFixed(2) },
    { label: 'Líneas/min', value: String(lpm) },
    { label: 'Combo máx.', value: input.stats.maxCombo > 0 ? 'x' + input.stats.maxCombo : '—' },
    { label: 'Limpiezas', value: clearBreakdown(input.stats) },
    { label: 'T-spins', value: tspinBreakdown(input.stats) },
    { label: 'Back-to-Back', value: input.stats.maxB2b >= 2 ? 'x' + input.stats.maxB2b : '—' },
    { label: 'Perfect Clear', value: input.stats.perfectClears > 0 ? 'x' + input.stats.perfectClears : '—' }
  ];

  const previousScore = input.best !== null && input.best !== undefined ? input.best.score : 0;
  const isNewBest = input.score > 0 && input.score > previousScore;
  let bestText: string;
  if (input.best === null || input.best === undefined) {
    bestText = input.score > 0 ? 'Primera marca local de este tablero.' : 'Sin marca local todavía.';
  } else if (isNewBest) {
    bestText = '¡Nuevo récord local! (antes ' + previousScore.toLocaleString('es') + ' pts)';
  } else {
    bestText = 'Récord local: ' + previousScore.toLocaleString('es') + ' pts';
  }
  return { rows, isNewBest, bestText };
}

/** HTML del resumen para el overlay de fin de partida (etiquetas y valores son datos propios). */
export function runSummaryHtml(summary: RunSummary): string {
  const rows = summary.rows
    .map((row) => '<div class="rs-row"><dt>' + row.label + '</dt><dd>' + row.value + '</dd></div>')
    .join('');
  const best = '<p class="run-best' + (summary.isNewBest ? ' new' : '') + '">' + summary.bestText + '</p>';
  return '<dl class="run-summary">' + rows + '</dl>' + best;
}
