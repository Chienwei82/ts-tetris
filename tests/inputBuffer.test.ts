import { describe, expect, it } from 'vitest';
import { BufferedInput, INPUT_BUFFER_MS } from '../src/game/inputBuffer.js';
import { TetrisEngine } from '../src/game/engine.js';

function seqRng(): () => number { let i = 0; return () => { i = (i + 1) % 100; return i / 100; }; }

/** Tablero con la T de (5,10) atrapada: ningún kick de 0→1 cabe, pero fija sin clear. */
function blockAllRotations(e: TetrisEngine): void {
  e.grid[9]![5] = 'I';
  e.grid[11]![4] = 'I';
  e.grid[8]![4] = 'I';
}

describe('buffer de entrada (120 ms)', () => {
  it('una rotación rechazada 80 ms antes del lock se aplica a la pieza nueva', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'T', rotation: 0, x: 5, y: 10 };
    blockAllRotations(e);
    const buf = new BufferedInput();
    expect(buf.press({ type: 'rotate', dir: 1 }, e, 1000)).toBe(false);
    expect(buf.hasPending()).toBe(true);
    e.hardDrop(); // fija la T bloqueada y aparece una pieza nueva
    // Pieza nueva en un hueco libre para controlar el resultado.
    e.active = { kind: 'T', rotation: 0, x: 4, y: 14 };
    expect(buf.onSpawn(e, 1080)).toBe(true);
    expect(e.active.rotation).toBe(1);
    expect(buf.hasPending()).toBe(false);
  });

  it('no repite una acción que ya se aplicó a la pieza anterior', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'T', rotation: 0, x: 4, y: 10 };
    const buf = new BufferedInput();
    expect(buf.press({ type: 'rotate', dir: 1 }, e, 1000)).toBe(true);
    expect(buf.hasPending()).toBe(false);
    expect(buf.onSpawn(e, 1020)).toBe(false);
    expect(e.active.rotation).toBe(1);
  });

  it('la acción pendiente caduca a los 120 ms', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'T', rotation: 0, x: 5, y: 10 };
    blockAllRotations(e);
    const buf = new BufferedInput();
    expect(buf.press({ type: 'rotate', dir: 1 }, e, 1000)).toBe(false);
    e.hardDrop();
    e.active = { kind: 'T', rotation: 0, x: 4, y: 10 };
    expect(buf.onSpawn(e, 1000 + INPUT_BUFFER_MS + 1)).toBe(false);
    expect(e.active.rotation).toBe(0);
    expect(buf.hasPending()).toBe(false);
  });

  it('clear() descarta el pendiente (pausa, ayuda y reinicio)', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.active = { kind: 'T', rotation: 0, x: 5, y: 10 };
    blockAllRotations(e);
    const buf = new BufferedInput();
    expect(buf.press({ type: 'rotate', dir: 1 }, e, 1000)).toBe(false);
    buf.clear();
    e.hardDrop();
    e.active = { kind: 'T', rotation: 0, x: 4, y: 10 };
    expect(buf.onSpawn(e, 1010)).toBe(false);
  });

  it('no recuerda nada fuera de la fase de juego', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.pause();
    const buf = new BufferedInput();
    expect(buf.press({ type: 'rotate', dir: 1 }, e, 1000)).toBe(false);
    expect(buf.hasPending()).toBe(false);
    e.resume();
    expect(buf.onSpawn(e, 1010)).toBe(false);
  });

  it('una reserva rechazada por canHold se aplica justo después del lock', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.hold(); // primera reserva: guarda la pieza y bloquea canHold
    expect(e.canHold).toBe(false);
    const heldKind = e.holdKind;
    const buf = new BufferedInput();
    // La pieza activa actual no puede reservar todavía: se recuerda el gesto.
    expect(buf.press({ type: 'hold' }, e, 1000)).toBe(false);
    e.hardDrop(); // fija la pieza y aparece otra (canHold vuelve a true)
    expect(e.canHold).toBe(true);
    expect(buf.onSpawn(e, 1060)).toBe(true);
    // La reserva pendiente se aplicó: el hueco cambia y vuelve a estar gastado.
    expect(e.canHold).toBe(false);
    expect(e.holdKind).not.toBe(heldKind);
  });

  it('solo conserva la última acción rechazada', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    e.hold(); // deja canHold en false
    const buf = new BufferedInput();
    // 1) Reserva rechazada (se recuerda)…
    expect(buf.press({ type: 'hold' }, e, 1000)).toBe(false);
    // 2) …y una rotación también rechazada la sobrescribe.
    e.active = { kind: 'T', rotation: 0, x: 5, y: 10 };
    blockAllRotations(e);
    expect(buf.press({ type: 'rotate', dir: 1 }, e, 1050)).toBe(false);
    e.hardDrop();
    e.active = { kind: 'T', rotation: 0, x: 4, y: 14 };
    expect(buf.onSpawn(e, 1100)).toBe(true);
    // Se aplicó la rotación, no la reserva.
    expect(e.active.rotation).toBe(1);
    expect(e.canHold).toBe(true);
  });

  it('un giro 180° rechazado justo antes del lock se aplica a la pieza siguiente', () => {
    const e = new TetrisEngine({ rng: seqRng() });
    e.start();
    // Bloquear completamente la T en (5,10) para cualquier giro 180°
    e.active = { kind: 'T', rotation: 0, x: 5, y: 10 };
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const rx = 5 + dx, ry = 10 + dy;
        if (rx >= 0 && rx < 10 && ry >= 0) e.grid[ry]![rx] = 'I';
      }
    }
    for (const c of e.activeCells()) e.grid[c.y]![c.x] = 0;
    const buf = new BufferedInput();
    expect(buf.press({ type: 'rotate180' }, e, 1000)).toBe(false);
    expect(buf.hasPending()).toBe(true);
    e.active = { kind: 'T', rotation: 0, x: 4, y: 16 };
    expect(buf.onSpawn(e, 1060)).toBe(true);
    expect(e.active.rotation).toBe(2);
    expect(buf.hasPending()).toBe(false);
  });
});
