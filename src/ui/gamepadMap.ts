/**
 * Mapeo puro del mando (Gamepad API, layout estándar) a las mismas acciones
 * que teclado y táctil. Sin DOM ni estado global: el controlador le pasa la
 * instantánea del mando y recibe booleanos listos para usar.
 *
 * Mapeo documentado en la ayuda:
 *   D-pad / stick ←/→       mover (DAS/ARR compartido)
 *   D-pad ↓ / stick abajo   caída suave
 *   D-pad ↑ o A             rotar horario (A también confirma en menús)
 *   B                       rotar antihorario
 *   X o LB                  reserva
 *   RB o RT                 caída instantánea
 *   Start                   pausa (y confirmar en menús)
 *   Back/Select             ayuda
 */
export interface PadButtonLike {
  readonly pressed: boolean;
  readonly value: number;
}

export interface PadLike {
  readonly buttons: ArrayLike<PadButtonLike>;
  readonly axes: ArrayLike<number>;
}

export interface GamepadState {
  left: boolean;
  right: boolean;
  down: boolean;
  rotateCW: boolean;
  rotateCCW: boolean;
  hold: boolean;
  hardDrop: boolean;
  pause: boolean;
  help: boolean;
  confirm: boolean;
}

export const GAMEPAD_DEADZONE = 0.35;

export function emptyGamepadState(): GamepadState {
  return {
    left: false,
    right: false,
    down: false,
    rotateCW: false,
    rotateCCW: false,
    hold: false,
    hardDrop: false,
    pause: false,
    help: false,
    confirm: false
  };
}

export function mapGamepad(pad: PadLike | null | undefined): GamepadState {
  if (pad === null || pad === undefined || pad.buttons.length === 0) return emptyGamepadState();
  const pressed = (index: number): boolean => {
    const button = pad.buttons[index];
    return button !== undefined && (button.pressed || button.value > 0.5);
  };
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  return {
    left: pressed(14) || ax < -GAMEPAD_DEADZONE,
    right: pressed(15) || ax > GAMEPAD_DEADZONE,
    down: pressed(13) || ay > GAMEPAD_DEADZONE,
    rotateCW: pressed(12) || pressed(0),
    rotateCCW: pressed(1),
    hold: pressed(2) || pressed(4),
    hardDrop: pressed(5) || pressed(7),
    pause: pressed(9),
    help: pressed(8),
    confirm: pressed(0) || pressed(9)
  };
}

/** Flancos de subida: `true` solo en el paso de suelto a pulsado. */
export function risingEdges(current: GamepadState, previous: GamepadState): GamepadState {
  return {
    left: current.left && !previous.left,
    right: current.right && !previous.right,
    down: current.down && !previous.down,
    rotateCW: current.rotateCW && !previous.rotateCW,
    rotateCCW: current.rotateCCW && !previous.rotateCCW,
    hold: current.hold && !previous.hold,
    hardDrop: current.hardDrop && !previous.hardDrop,
    pause: current.pause && !previous.pause,
    help: current.help && !previous.help,
    confirm: current.confirm && !previous.confirm
  };
}
