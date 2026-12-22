import { describe, expect, it } from 'vitest';
import { classifyTSpin } from '../src/game/tspin.js';
import { createGrid } from '../src/game/board.js';

describe('clasificación de T-spin (lógica pura)', () => {
  it('detecta un T-spin completo con las dos esquinas frontales ocupadas', () => {
    const grid = createGrid();
    // T en rotación 0 en (4,1): esquinas (3,0), (5,0), (3,2), (5,2); frontales (3,2) y (5,2).
    grid[0]![3] = 'I';
    grid[0]![5] = 'I';
    grid[2]![3] = 'I';
    grid[2]![5] = 'I';
    const kind = classifyTSpin({
      kind: 'T', rotation: 0, x: 4, y: 1, grid, lastActionWasRotation: true, lastKickIndex: 0
    });
    expect(kind).toBe('full');
  });

  it('con una sola esquina frontal ocupada es mini', () => {
    const grid = createGrid();
    grid[0]![3] = 'I';
    grid[0]![5] = 'I';
    grid[2]![3] = 'I';
    const kind = classifyTSpin({
      kind: 'T', rotation: 0, x: 4, y: 1, grid, lastActionWasRotation: true, lastKickIndex: 0
    });
    expect(kind).toBe('mini');
  });

  it('una rotación con el último kick de la tabla (índice 4) es T-spin completo', () => {
    const grid = createGrid();
    grid[0]![3] = 'I';
    grid[0]![5] = 'I';
    grid[2]![3] = 'I';
    const kind = classifyTSpin({
      kind: 'T', rotation: 0, x: 4, y: 1, grid, lastActionWasRotation: true, lastKickIndex: 4
    });
    expect(kind).toBe('full');
  });

  it('con menos de 3 esquinas ocupadas no hay T-spin', () => {
    const grid = createGrid();
    grid[0]![3] = 'I';
    grid[0]![5] = 'I';
    const kind = classifyTSpin({
      kind: 'T', rotation: 0, x: 4, y: 1, grid, lastActionWasRotation: true, lastKickIndex: 0
    });
    expect(kind).toBe('none');
  });

  it('las paredes y el suelo cuentan como esquinas ocupadas', () => {
    const grid = createGrid();
    // T en (0,1) rotación 0: esquinas (-1,0) y (-1,2) son pared; (1,0) y (1,2) se ocupan.
    grid[0]![1] = 'I';
    grid[2]![1] = 'I';
    const kind = classifyTSpin({
      kind: 'T', rotation: 0, x: 0, y: 1, grid, lastActionWasRotation: true, lastKickIndex: 0
    });
    expect(kind).toBe('full');
  });

  it('exige que la última acción sea una rotación y que la pieza sea T', () => {
    const grid = createGrid();
    grid[0]![3] = 'I';
    grid[0]![5] = 'I';
    grid[2]![3] = 'I';
    grid[2]![5] = 'I';
    expect(classifyTSpin({ kind: 'T', rotation: 0, x: 4, y: 1, grid, lastActionWasRotation: false, lastKickIndex: 0 })).toBe('none');
    expect(classifyTSpin({ kind: 'L', rotation: 0, x: 4, y: 1, grid, lastActionWasRotation: true, lastKickIndex: 0 })).toBe('none');
  });
});
