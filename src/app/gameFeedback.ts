import * as THREE from 'three';
import type { TetrisEngine } from '../game/engine.js';
import type { GameEvent } from '../game/types.js';
import { CLEAR_TYPE_COLOR, COLS, JUNK_COLOR, PIECE_COLORS } from '../game/types.js';
import type { BufferedInput } from '../game/inputBuffer.js';
import type { BoardRenderer } from '../render/boardRenderer.js';
import type { ChaosFx } from '../render/fx/chaosFx.js';
import type { Stage } from '../render/stage.js';
import type { DebrisSystem } from '../render/fx/debrisSystem.js';
import { cellToWorld } from '../render/constants.js';
import type { HUD } from '../ui/hud.js';
import type { SoundFX } from '../audio/sound.js';
import type { IntensityTracker } from '../audio/intensityTracker.js';
import type { MusicDirector } from '../audio/musicDirector.js';
import type { FeedbackPriority } from '../ui/feedbackDirector.js';
import { clearSummary } from '../ui/clearSummary.js';
import { bannerStageForLevel } from '../ui/levelBannerTheme.js';
import type { Haptics } from '../platform/haptics.js';

/** Vector reutilizable para evitar asignaciones por partícula en eventos de juego. */
const burstOrigin = new THREE.Vector3();

/** Presupuestos de presentación compartidos (cámara, destellos y avisos). */
export interface FeedbackFx {
  addShake(amount: number): void;
  quake(power: number, seconds: number): void;
  flashRows(row: number, height: number): void;
  announce(priority: FeedbackPriority, message: string, ms: number): void;
}

export interface GameFeedbackDeps {
  engine(): TetrisEngine;
  bufferedInput: BufferedInput;
  hud: HUD;
  sound: SoundFX;
  haptics?: Haptics;
  board: BoardRenderer;
  chaosFx: ChaosFx;
  stage: Stage;
  debris: DebrisSystem;
  intensity: IntensityTracker;
  music: MusicDirector;
  fx: FeedbackFx;
  flags: {
    effectsOn(): boolean;
    debrisOn(): boolean;
    /** Efectos activos y sin movimiento reducido. */
    motion(): boolean;
  };
  hooks: {
    /** Se aplicó una entrada bufferizada al aparecer la pieza. */
    refreshedPreviews(): void;
    /** Fin de partida: resumen, récord local y formulario. */
    gameOver(): void;
    /** Etiqueta del escenario activo para el chip del HUD. */
    activeScenarioLabel(level: number): string;
    /** Reaplica la opacidad de la hoja del tablero tras subir de nivel. */
    refreshBackdrop(): void;
  };
}

/**
 * Traduce cada `GameEvent` del motor a su puesta en escena: sonido, partículas,
 * destellos, sacudida, HUD y textos 3D. No aplica reglas de juego: solo lee el
 * evento y el estado del motor. Sacado de `GameApp` para que el bucle de la app
 * no mezcle lógica de eventos con ciclo de partida y render.
 */
export class GameFeedback {
  private readonly d: GameFeedbackDeps;
  /** Último escenario anunciado (para el banner de nivel). */
  private lastStageId = '';

  constructor(deps: GameFeedbackDeps) {
    this.d = deps;
  }

  /** Fija el escenario de referencia al empezar una partida. */
  notifyRunStart(level: number): void {
    this.lastStageId = bannerStageForLevel(level).id;
  }

  handle(e: GameEvent): void {
    const { hud, sound, haptics, board, chaosFx, stage, debris, intensity, music, bufferedInput, fx, flags, hooks } = this.d;
    const engine = this.d.engine();
    const kind = engine.active?.kind ?? 'T';
    const hex = PIECE_COLORS[kind];
    switch (e.type) {
      case 'move': sound.play('move'); break;
      case 'rotate': sound.play('rotate'); haptics?.trigger('rotate'); break;
      case 'hold': sound.play('hold'); haptics?.trigger('hold'); break;
      case 'spawn':
        // Una pulsación rechazada justo antes del lock se aplica a la pieza nueva.
        if (bufferedInput.onSpawn(engine, performance.now())) hooks.refreshedPreviews();
        break;
      case 'bomb': {
        sound.play('explosion');
        haptics?.trigger('bomb');
        fx.addShake(1);
        intensity.event('harddrop');
        const cells = e.cells;
        if (cells.length > 0) {
          const lo = Math.min(...cells.map((c) => c.y));
          const hi = Math.max(...cells.map((c) => c.y));
          fx.flashRows(lo, hi - lo + 1);
          // Onda expansiva en el centro de la explosión.
          let sx = 0;
          let sy = 0;
          for (const c of cells) { sx += c.x; sy += c.y; }
          const center = cellToWorld(sx / cells.length, sy / cells.length);
          chaosFx.bombBlast(center.x, center.y);
        }
        for (const c of cells) {
          const q = cellToWorld(c.x, c.y);
          burstOrigin.set(q.x, q.y, 0.7);
          board.particles.burst(burstOrigin, 0xffb03a, 9, 3.6, 3.8);
          board.particles.burst(burstOrigin, 0xe04e39, 5, 2.8, 3.0);
        }
        fx.announce('critical', e.linesCleared > 0
          ? '💣 BOOM — ' + e.linesCleared + ' filas · +' + e.scoreGained
          : '💣 BOOM — 2 filas reventadas', 1700);
        break;
      }
      case 'fizzle': {
        // El powerup se consumió sin encontrar nada: el jugador debe saberlo (B3).
        sound.play('fizzle');
        const who = e.special === 'bomb' ? 'La bomba' : e.special === 'bolt' ? 'El rayo' : 'El taladro';
        fx.announce('routine', '💨 ' + who + ' no encontró objetivo', 1500);
        break;
      }
      case 'bolt': {
        sound.play('thunder');
        haptics?.trigger('clear');
        fx.addShake(0.6);
        const cells = e.cells;
        if (cells.length > 0) {
          const ys = cells.map((c) => c.y);
          fx.flashRows(Math.min(...ys), Math.max(...ys) - Math.min(...ys) + 1);
          chaosFx.boltStrike(cells);
          stage.flashLightning();
          for (const c of cells) {
            const q = cellToWorld(c.x, c.y);
            burstOrigin.set(q.x, q.y, 0.7);
            board.particles.burst(burstOrigin, 0xffd23f, 8, 3.0, 3.2);
          }
        }
        fx.announce('critical', '⚡ Rayo — ' + cells.length + ' bloques rotos', 1700);
        break;
      }
      case 'drill': {
        sound.play('lock');
        haptics?.trigger('harddrop');
        fx.addShake(0.35);
        const cells = e.cells;
        let sx = 0;
        let sy = 0;
        for (const c of cells) {
          sx += c.x;
          sy += c.y;
          const q = cellToWorld(c.x, c.y);
          burstOrigin.set(q.x, q.y, 0.7);
          board.particles.burst(burstOrigin, 0x9aa7ff, 10, 3.2, 3.2);
        }
        if (cells.length > 0) {
          // Onda de polvo donde la broca muerde el montón.
          const center = cellToWorld(sx / cells.length, sy / cells.length);
          chaosFx.impact(center.x, center.y, 0xffa06a);
        }
        fx.announce('critical', '🔩 Taladro — se hunde 2 filas', 1500);
        break;
      }
      case 'junk': {
        sound.play('junk');
        fx.addShake(0.45);
        const cells = e.cells;
        let sx = 0;
        let sy = 0;
        for (const c of cells) {
          sx += c.x; sy += c.y;
          const q = cellToWorld(c.x, c.y);
          burstOrigin.set(q.x, q.y, 0.7);
          board.particles.burst(burstOrigin, JUNK_COLOR, 9, 2.8, 2.4);
          burstOrigin.set(q.x, q.y, 0.6);
          board.particles.burst(burstOrigin, 0x6f6252, 4, 1.8, 1.4);
        }
        if (cells.length > 0) {
          const center = cellToWorld(sx / cells.length, sy / cells.length);
          chaosFx.impact(center.x, center.y, JUNK_COLOR);
        }
        fx.announce('critical', '🧱 Chatarra — ' + cells.length + ' bloques de basura', 1700);
        break;
      }
      case 'drill-strike': {
        sound.play('drill');
        fx.addShake(0.7);
        const column = e.column;
        const cells = e.cells;
        if (cells.length > 0) {
          const ys = cells.map((c) => c.y);
          fx.flashRows(Math.min(...ys), Math.max(...ys) - Math.min(...ys) + 1);
        }
        chaosFx.drillStrike(column);
        for (const c of cells) {
          const q = cellToWorld(c.x, c.y);
          burstOrigin.set(q.x, q.y, 0.7);
          board.particles.burst(burstOrigin, 0xe4573f, 10, 3.4, 3.6);
        }
        fx.announce('critical', '🔥 Roca roja — columna ' + (column + 1) + ' en desventaja', 1800);
        break;
      }
      case 'harddrop': {
        sound.play('harddrop');
        haptics?.trigger('harddrop');
        intensity.event('harddrop');
        const cells = e.cells;
        const distance = e.distance;
        fx.addShake(0.16 + Math.min(0.22, distance * 0.012));
        if (cells.length > 0) {
          let bottom = Number.POSITIVE_INFINITY;
          let top = Number.NEGATIVE_INFINITY;
          const columns = new Set<number>();
          for (const c of cells) {
            bottom = Math.min(bottom, c.y);
            top = Math.max(top, c.y);
            columns.add(c.x);
          }
          const trailEnd = Math.max(bottom, top + distance);
          for (const x of columns) {
            for (let y = bottom + 2; y <= trailEnd; y += 2) {
              const p = cellToWorld(x, y);
              burstOrigin.set(p.x, p.y, 0.35);
              board.particles.burst(burstOrigin, hex, 1, 0.8, 0.55);
            }
          }
          const impact = cellToWorld(COLS / 2 - 0.5, bottom);
          chaosFx.impact(impact.x, impact.y, hex);
        }
        break;
      }
      case 'lock':
        sound.play('lock');
        fx.addShake(0.08);
        hud.setCombo(0);
        board.playLock(e.cells, kind);
        // Evitar que el emparejamiento junte muelles de la pieza bloqueada con
        // la nueva pieza al aparecer (causaba bloques desalineados).
        board.resetActiveSprings();
        break;
      case 'clear': {
        const n = e.lines;
        const rows = e.rows;
        const clearType = e.clearType;
        const comboCount = e.comboCount;
        const tSpin = e.tSpin;
        const b2b = e.b2b;
        const perfectClear = e.perfectClear;
        const motion = flags.motion();
        const debrisOn = flags.debrisOn();
        // La explosión de la bomba ya anunció y sonó: su clear no repite aviso ni
        // sonido (sí conserva partículas, barrrido, flash y escombros).
        const fromBomb = e.source === 'bomb';
        const big = tSpin !== 'none' || perfectClear || comboCount >= 2 || b2b >= 2;
        if (!fromBomb) haptics?.trigger(n >= 4 || tSpin !== 'none' || perfectClear ? 'tetris' : 'clear');
        intensity.event(n >= 4 || tSpin !== 'none' ? 'tetris' : 'clear');
        hud.pulseScore();
        hud.setCombo(comboCount);
        // Un single se lee en el marcador; los textos 3D se reservan para logros.
        const clearLabel = tSpin === 'full' ? 'T-SPIN' : tSpin === 'mini' ? 'MINI T-SPIN' : perfectClear ? 'PERFECT CLEAR' : undefined;
        if (!fromBomb && rows.length > 0 && (n > 1 || big)) {
          board.showClearText(clearType, rows, comboCount, motion ? 0.1 : 0, clearLabel);
        }
        // Partículas temáticas por tipo de clear.
        const ctColor = CLEAR_TYPE_COLOR[clearType];
        if (rows.length > 0) {
          const cx = COLS / 2 - 0.5;
          const cy = Math.min(...rows) + rows.length / 2 - 0.5;
          const p = cellToWorld(cx, cy);
          burstOrigin.set(p.x, p.y, 1.0);
          board.particles.burst(burstOrigin, ctColor, 8 + n * 4, 3.4, 3.8);
          if (clearType === 'tetris' || tSpin !== 'none') {
            burstOrigin.set(p.x, p.y, 1.2);
            board.particles.burst(burstOrigin, 0xffffff, 20, 5.0, 5.0);
          }
          if (comboCount >= 2) {
            // La racha comparte espacio con el clear, no añade otro toast.
            burstOrigin.set(p.x, p.y, 1.1);
            board.particles.burst(burstOrigin, 0xffcb3d, Math.min(24, 8 + comboCount * 2), 4.4, 4.2);
          }
        }
        if (!fromBomb) {
          if (tSpin !== 'none') sound.play('tspin');
          else if (perfectClear) sound.play('perfectclear');
          else if (n >= 4) sound.play('tetris');
          else sound.play('clear', n);
        }
        if (!fromBomb && (n > 1 || big)) {
          // Un único aviso con desglose: título (clear/T-spin/PC) · puntos · combo · B2B.
          const summary = clearSummary({
            clearType,
            lines: n,
            comboCount,
            scoreGained: e.scoreGained,
            tSpin,
            b2b,
            perfectClear
          });
          fx.announce(big ? 'combo' : 'clear', summary.title + ' ' + summary.detail, 1800);
        }
        // Logro excepcional: micro-congelación de la puesta en escena (nunca del
        // motor, los controles ni el temporizador).
        if ((n >= 4 || perfectClear || tSpin === 'full') && motion) board.hitStop(0.045);
        if (debrisOn && rows.length > 0) {
          // Terremoto: la limpieza se siente en la cámara y el suelo.
          fx.quake(0.55 + n * 0.15, 0.55 + n * 0.08);
          sound.play('quake');
        } else {
          fx.addShake(0.12 + n * 0.09);
        }
        if (rows.length > 0) {
          const lo = Math.min(...rows); const hi = Math.max(...rows);
          fx.flashRows(lo, hi - lo + 1);
          const cleared = board.playClear(rows, {
            launch: !debrisOn,
            particles: !debrisOn,
            stagger: motion ? 0.045 : 0,
          });
          if (debrisOn) {
            debris.spawnCells(cleared, { impulse: 1.5, spread: 1.35, scale: 1.15, scaleJitter: 0.25 });
            // Polvo de papel en cada fila: se lee de dónde salen los escombros.
            for (const r of rows) {
              const q = cellToWorld(4.5, r);
              burstOrigin.set(q.x, q.y, 0.7);
              board.particles.burst(burstOrigin, 0xf4e8cf, 12, 3.0, 2.0);
              chaosFx.impact(q.x, q.y, 0xd8c7a6);
            }
          }
        }
        break;
      }
      case 'tspin': {
        // T-spin sin líneas: puntúa por sí solo y se anuncia como logro.
        sound.play('tspin');
        haptics?.trigger('clear');
        fx.addShake(0.28);
        intensity.event('combo');
        hud.pulseScore();
        const label = e.kind === 'mini' ? 'MINI T-SPIN' : 'T-SPIN';
        fx.announce('combo', '💫 ¡' + label + '! +' + e.scoreGained, 1600);
        break;
      }
      case 'combo':
        // La puesta en escena ya se combina con el evento clear del mismo lock.
        intensity.event('combo');
        break;
      case 'levelup': {
        const lv = e.level;
        sound.play('levelup');
        intensity.event('levelup');
        fx.addShake(0.4);
        stage.setLevel(lv);
        const stageInfo = bannerStageForLevel(lv);
        const stageChanged = stageInfo.id !== this.lastStageId;
        this.lastStageId = stageInfo.id;
        if (stageChanged) {
          hud.levelBanner('NIVEL ' + lv, stageInfo.icon + ' ' + stageInfo.name, stageInfo, true);
        } else {
          hud.levelBanner('NIVEL ' + lv, '¡más rápido!', stageInfo, false);
        }
        hud.setStageChip(hooks.activeScenarioLabel(lv));
        hooks.refreshBackdrop();
        break;
      }
      case 'gameover':
        sound.play('gameover');
        haptics?.trigger('gameover');
        music.resolveEnding();
        fx.addShake(0.6);
        bufferedInput.clear();
        hooks.gameOver();
        break;
    }
  }
}
