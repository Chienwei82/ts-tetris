import { describe, expect, it, vi } from 'vitest';
import { GameFeedback } from '../src/app/gameFeedback.js';
import type { GameFeedbackDeps } from '../src/app/gameFeedback.js';
import { TetrisEngine } from '../src/game/engine.js';
import { BufferedInput } from '../src/game/inputBuffer.js';
import type { HUD } from '../src/ui/hud.js';
import type { SoundFX } from '../src/audio/sound.js';
import type { BoardRenderer, ClearedCell } from '../src/render/boardRenderer.js';
import type { ChaosFx } from '../src/render/fx/chaosFx.js';
import type { Stage } from '../src/render/stage.js';
import type { DebrisSystem } from '../src/render/fx/debrisSystem.js';
import type { IntensityTracker } from '../src/audio/intensityTracker.js';
import type { MusicDirector } from '../src/audio/musicDirector.js';
import type { Haptics } from '../src/platform/haptics.js';

/**
 * El controlador de feedback no toca DOM ni three.js: se prueba con dobles y
 * cubre el enrutado de eventos que antes vivía dentro de `GameApp.handleEvent`.
 */
function setup(flags: { effectsOn?: boolean; debrisOn?: boolean; motion?: boolean } = {}) {
  const sound = { play: vi.fn() };
  const haptics = { trigger: vi.fn((_event: string) => true) };
  const hud = { pulseScore: vi.fn(), setCombo: vi.fn(), levelBanner: vi.fn(), setStageChip: vi.fn() };
  const board = {
    particles: { burst: vi.fn() },
    playLock: vi.fn(),
    resetActiveSprings: vi.fn(),
    showClearText: vi.fn(),
    playClear: vi.fn((): ClearedCell[] => []),
    hitStop: vi.fn(),
  };
  const chaosFx = { impact: vi.fn(), bombBlast: vi.fn(), boltStrike: vi.fn(), drillStrike: vi.fn(), drillWarning: vi.fn() };
  const stage = { setLevel: vi.fn(), flashLightning: vi.fn() };
  const debris = { spawnCells: vi.fn() };
  const intensity = { event: vi.fn() };
  const music = { resolveEnding: vi.fn() };
  const fx = { addShake: vi.fn(), quake: vi.fn(), flashRows: vi.fn(), announce: vi.fn() };
  const hooks = {
    refreshedPreviews: vi.fn(),
    gameOver: vi.fn(),
    activeScenarioLabel: vi.fn(() => 'Bosque'),
    refreshBackdrop: vi.fn(),
  };
  const engine = new TetrisEngine({});
  const deps: GameFeedbackDeps = {
    engine: () => engine,
    bufferedInput: new BufferedInput(),
    hud: hud as unknown as HUD,
    sound: sound as unknown as SoundFX,
    haptics: haptics as unknown as Haptics,
    board: board as unknown as BoardRenderer,
    chaosFx: chaosFx as unknown as ChaosFx,
    stage: stage as unknown as Stage,
    debris: debris as unknown as DebrisSystem,
    intensity: intensity as unknown as IntensityTracker,
    music: music as unknown as MusicDirector,
    fx,
    flags: {
      effectsOn: () => flags.effectsOn ?? true,
      debrisOn: () => flags.debrisOn ?? false,
      motion: () => flags.motion ?? true,
    },
    hooks,
  };
  return { feedback: new GameFeedback(deps), sound, haptics, hud, board, chaosFx, stage, debris, intensity, music, fx, hooks };
}

describe('GameFeedback', () => {
  it('enruta move/rotate/hold al sonido sin tocar nada más', () => {
    const f = setup();
    f.feedback.handle({ type: 'move' });
    f.feedback.handle({ type: 'rotate' });
    f.feedback.handle({ type: 'hold' });
    expect(f.sound.play.mock.calls.map((c) => c[0])).toEqual(['move', 'rotate', 'hold']);
    expect(f.fx.addShake).not.toHaveBeenCalled();
  });

  it('lock fija el bloque, corta el combo visible y resetea los muelles', () => {
    const f = setup();
    f.feedback.handle({ type: 'lock', cells: [{ x: 4, y: 0 }] });
    expect(f.sound.play).toHaveBeenCalledWith('lock');
    expect(f.hud.setCombo).toHaveBeenCalledWith(0);
    expect(f.board.playLock).toHaveBeenCalledWith([{ x: 4, y: 0 }], 'T');
    expect(f.board.resetActiveSprings).toHaveBeenCalledTimes(1);
  });

  it('clear sin escombros lanza el texto, el sonido y el aviso con desglose', () => {
    const f = setup();
    f.feedback.handle({
      type: 'clear', lines: 4, clearType: 'tetris', rows: [0, 1, 2, 3], cells: [],
      scoreGained: 1200, level: 2, comboCount: 0, tSpin: 'none', b2b: 1, perfectClear: false,
    });
    expect(f.sound.play).toHaveBeenCalledWith('tetris');
    expect(f.board.showClearText).toHaveBeenCalledWith('tetris', [0, 1, 2, 3], 0, 0.1, undefined);
    expect(f.board.playClear).toHaveBeenCalledWith([0, 1, 2, 3], { launch: true, particles: true, stagger: 0.045 });
    expect(f.debris.spawnCells).not.toHaveBeenCalled();
    expect(f.board.hitStop).toHaveBeenCalledWith(0.045);
    const announced = String(f.fx.announce.mock.calls[0]?.[1] ?? '');
    expect(announced).toContain('TETRIS');
    expect(announced).toContain('1200');
  });

  it('clear con escombros (Caos) lanza terremoto y cosecha las celdas', () => {
    const cleared: ClearedCell[] = [{ kind: 'I', x: 0, y: 0 }];
    const f = setup({ debrisOn: true });
    f.board.playClear.mockReturnValue(cleared);
    f.feedback.handle({
      type: 'clear', lines: 2, clearType: 'double', rows: [0, 1], cells: [],
      scoreGained: 700, level: 1, comboCount: 0, tSpin: 'none', b2b: 0, perfectClear: false,
    });
    expect(f.fx.quake).toHaveBeenCalled();
    expect(f.sound.play).toHaveBeenCalledWith('quake');
    expect(f.board.playClear).toHaveBeenCalledWith([0, 1], { launch: false, particles: false, stagger: 0.045 });
    expect(f.debris.spawnCells).toHaveBeenCalledWith(cleared, expect.any(Object));
  });

  it('sin movimiento permitido no hay texto retrasado, ni hit-stop, ni stagger', () => {
    const f = setup({ motion: false });
    f.feedback.handle({
      type: 'clear', lines: 4, clearType: 'tetris', rows: [0], cells: [],
      scoreGained: 800, level: 1, comboCount: 0, tSpin: 'none', b2b: 0, perfectClear: false,
    });
    expect(f.board.showClearText).toHaveBeenCalledWith('tetris', [0], 0, 0, undefined);
    expect(f.board.hitStop).not.toHaveBeenCalled();
    expect(f.board.playClear).toHaveBeenCalledWith([0], { launch: true, particles: true, stagger: 0 });
  });

  it('levelup: primer nivel de la etapa lo anuncia como cambio de escenario y solo una vez', () => {
    const f = setup();
    f.feedback.notifyRunStart(1);
    f.feedback.handle({ type: 'levelup', level: 3 });
    expect(f.stage.setLevel).toHaveBeenCalledWith(3);
    expect(f.hud.levelBanner.mock.calls[0]?.[3]).toBe(true);
    expect(f.hud.setStageChip).toHaveBeenCalledWith('Bosque');
    expect(f.hooks.refreshBackdrop).toHaveBeenCalledTimes(1);
    f.feedback.handle({ type: 'levelup', level: 4 });
    expect(f.hud.levelBanner.mock.calls[1]?.[3]).toBe(false);
  });

  it('tspin sin líneas puntúa y se anuncia como logro', () => {
    const f = setup();
    f.feedback.handle({ type: 'tspin', kind: 'full', scoreGained: 400 });
    expect(f.sound.play).toHaveBeenCalledWith('tspin');
    expect(f.hud.pulseScore).toHaveBeenCalled();
    expect(String(f.fx.announce.mock.calls[0]?.[1])).toContain('T-SPIN');
  });

  it('gameover cierra la música con final suave y avisa a la app', () => {
    const f = setup();
    f.feedback.handle({ type: 'gameover', scoreGained: 1200, reason: 'blockout' });
    expect(f.sound.play).toHaveBeenCalledWith('gameover');
    expect(f.haptics.trigger).toHaveBeenCalledWith('gameover');
    expect(f.music.resolveEnding).toHaveBeenCalledTimes(1);
    expect(f.hooks.gameOver).toHaveBeenCalledTimes(1);
  });

  it('dispara pulsos hápticos diferenciados para rotación, caída instantánea y clear/tetris', () => {
    const f = setup();
    f.feedback.handle({ type: 'rotate' });
    f.feedback.handle({ type: 'harddrop', cells: [{ x: 4, y: 0 }], distance: 12 });
    f.feedback.handle({
      type: 'clear', lines: 1, clearType: 'single', rows: [0], cells: [],
      scoreGained: 100, level: 1, comboCount: 0, tSpin: 'none', b2b: 0, perfectClear: false,
    });
    f.feedback.handle({
      type: 'clear', lines: 4, clearType: 'tetris', rows: [0, 1, 2, 3], cells: [],
      scoreGained: 800, level: 1, comboCount: 0, tSpin: 'none', b2b: 1, perfectClear: false,
    });
    expect(f.haptics.trigger.mock.calls.map((c) => c[0])).toEqual(['rotate', 'harddrop', 'clear', 'tetris']);
  });
});
