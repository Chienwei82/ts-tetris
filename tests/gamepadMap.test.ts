import { describe, expect, it } from 'vitest';
import { GAMEPAD_DEADZONE, mapGamepad, risingEdges } from '../src/ui/gamepadMap.js';
import type { GamepadState, PadLike } from '../src/ui/gamepadMap.js';
import { GamepadController } from '../src/ui/gamepad.js';
import type { InputActions } from '../src/ui/input.js';

function pad(pressed: number[] = [], axes: number[] = [0, 0]): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: pressed.includes(i),
    value: pressed.includes(i) ? 1 : 0
  }));
  return { buttons, axes };
}

function emptyActions(): { actions: InputActions; calls: Record<string, number> } {
  const calls: Record<string, number> = {};
  const hit = (name: string) => () => { calls[name] = (calls[name] ?? 0) + 1; };
  const actions: InputActions = {
    onLeft: hit('left'),
    onRight: hit('right'),
    onDown: hit('down'),
    onRotateCW: hit('rotateCW'),
    onRotateCCW: hit('rotateCCW'),
    onHardDrop: hit('hardDrop'),
    onHold: hit('hold'),
    onPause: hit('pause'),
    onRestart: hit('restart'),
    onConfirm: hit('confirm'),
    onToggleEffects: hit('effects'),
    onToggleMusic: hit('music'),
    onHelp: hit('help'),
    setSoftDrop: (v: boolean) => { calls['soft' + (v ? 'On' : 'Off')] = (calls['soft' + (v ? 'On' : 'Off')] ?? 0) + 1; }
  };
  return { actions, calls };
}

describe('mapeo del mando (puro)', () => {
  it('sin mando no hay ninguna acción', () => {
    expect(mapGamepad(null).rotateCW).toBe(false);
    expect(mapGamepad(undefined).left).toBe(false);
  });

  it('traduce botones y cruceta al layout estándar', () => {
    expect(mapGamepad(pad([14])).left).toBe(true);
    expect(mapGamepad(pad([15])).right).toBe(true);
    expect(mapGamepad(pad([13])).down).toBe(true);
    expect(mapGamepad(pad([12])).rotateCW).toBe(true);
    const a = mapGamepad(pad([0]));
    expect(a.rotateCW).toBe(true);
    expect(a.confirm).toBe(true);
    expect(mapGamepad(pad([1])).rotateCCW).toBe(true);
    expect(mapGamepad(pad([2])).hold).toBe(true);
    expect(mapGamepad(pad([5])).hardDrop).toBe(true);
    expect(mapGamepad(pad([9])).pause).toBe(true);
    expect(mapGamepad(pad([8])).help).toBe(true);
  });

  it('el stick respeta la zona muerta', () => {
    expect(mapGamepad(pad([], [-GAMEPAD_DEADZONE - 0.05, 0])).left).toBe(true);
    expect(mapGamepad(pad([], [-GAMEPAD_DEADZONE + 0.05, 0])).left).toBe(false);
    expect(mapGamepad(pad([], [0, 0.8])).down).toBe(true);
  });

  it('risingEdges solo marca el paso de suelto a pulsado', () => {
    const off: GamepadState = mapGamepad(null);
    const on = mapGamepad(pad([0]));
    expect(risingEdges(on, off).rotateCW).toBe(true);
    expect(risingEdges(on, on).rotateCW).toBe(false);
    expect(risingEdges(off, on).rotateCW).toBe(false);
  });
});

describe('GamepadController', () => {
  it('dispara rotación una vez por pulsación y respeta el DAS/ARR', () => {
    const { actions, calls } = emptyActions();
    let current: PadLike = pad([]);
    const controller = new GamepadController(actions, { dasSec: 0.15, arrSec: 0.045 }, () => [current]);
    controller.update(0.016);
    // A: rotar + confirmar en un solo flanco.
    current = pad([0]);
    controller.update(0.016);
    controller.update(0.016);
    expect(calls.rotateCW).toBe(1);
    expect(calls.confirm).toBe(1);
    // Soltar y volver a pulsar: segundo disparo.
    current = pad([]);
    controller.update(0.016);
    current = pad([0]);
    controller.update(0.016);
    expect(calls.rotateCW).toBe(2);
    // Izquierda mantenida: paso inmediato y repetición tras DAS + ARR.
    current = pad([14]);
    controller.update(0.01);
    expect(calls.left).toBe(1);
    controller.update(0.15);
    controller.update(0.09);
    expect(calls.left).toBeGreaterThan(1);
  });

  it('la caída suave sostenida activa y desactiva el soft drop', () => {
    const { actions, calls } = emptyActions();
    let current: PadLike = pad([]);
    const controller = new GamepadController(actions, { dasSec: 0.15, arrSec: 0.045 }, () => [current]);
    current = pad([13]);
    controller.update(0.016);
    expect(calls.softOn).toBe(1);
    expect(calls.down).toBe(1);
    controller.update(0.016);
    expect(calls.softOn).toBe(1);
    current = pad([]);
    controller.update(0.016);
    expect(calls.softOff).toBe(1);
  });

  it('deshabilitado deja de leer el mando y suelta todo', () => {
    const { actions, calls } = emptyActions();
    let current: PadLike = pad([14, 13]);
    const controller = new GamepadController(actions, { dasSec: 0.15, arrSec: 0.045 }, () => [current]);
    controller.update(0.016);
    controller.setEnabled(false);
    expect(calls.softOff).toBe(1);
    const before = calls.left ?? 0;
    controller.update(0.5);
    expect(calls.left).toBe(before);
  });
});
