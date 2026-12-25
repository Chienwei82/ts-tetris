import * as THREE from 'three';
import type { MutatorEvent, MutatorId } from '../game/mutators/types.js';
import type { TetrisEngine } from '../game/engine.js';
import type { HUD } from '../ui/hud.js';
import type { ChaosFx } from '../render/fx/chaosFx.js';
import type { BoardRenderer } from '../render/boardRenderer.js';
import type { SoundFX } from '../audio/sound.js';
import type { Stage } from '../render/stage.js';
import type { FeedbackPriority } from '../ui/feedbackDirector.js';
import type { createFxRandom } from '../render/fx/fxRandom.js';
import { cellToWorld } from '../render/constants.js';
import { TOTAL_ROWS } from '../game/types.js';

const WIND_ARROW_MIN_SECONDS = 1;
const WIND_ARROW_EXTRA_SECONDS = 0.35;

const MUTATOR_LABEL: Record<MutatorId, string> = {
  wind: '🌬️ Viento', rain: '🌧️ Lluvia', lightning: '⚡ Relámpago', hail: '🌨️ Granizo', drill: '🔩 Taladro'
};

export interface StormPresenterDeps {
  hud: HUD;
  stage: Stage;
  chaosFx: ChaosFx;
  board: BoardRenderer;
  sound: SoundFX;
  engine(): TetrisEngine;
  fxRandom: ReturnType<typeof createFxRandom>;
  /** Oscurecimiento de tormenta (`#storm-shade`). */
  shade: HTMLElement;
  /** Aviso de dirección del viento (`#wind-arrow` y su glifo). */
  arrow: HTMLElement;
  glyph: HTMLElement;
  effectsOn(): boolean;
  announce(priority: FeedbackPriority, message: string, ms: number): void;
  addShake(amount: number): void;
}

/**
 * Puesta en escena de las tormentas del Caos: chip del HUD, flecha/haz de aviso,
 * lluvia, fogonazo y partículas. La lógica (empujes, deslizamiento) vive en el
 * motor; esto solo la representa y se apaga con el toggle de efectos.
 */
export class StormPresenter {
  private readonly d: StormPresenterDeps;
  private active: MutatorId | null = null;
  private arrowLeft = 0;

  constructor(deps: StormPresenterDeps) {
    this.d = deps;
  }

  /** Tormenta cuya puesta en escena está activa (`null` si ninguna). */
  get activeMutator(): MutatorId | null {
    return this.active;
  }

  /** Cuenta atrás de la flecha de viento; solo corre mientras se juega. */
  tick(dt: number): void {
    if (this.arrowLeft <= 0) return;
    this.arrowLeft = Math.max(0, this.arrowLeft - dt);
    if (this.arrowLeft === 0) this.hideArrow();
  }

  /** Al apagar/encender efectos se conserva el oscurecido si la tormenta sigue. */
  setEffects(on: boolean): void {
    if (!on) this.d.shade.classList.remove('on');
    else if (this.active === 'rain') this.d.shade.classList.add('on');
  }

  /** Restaura la escena a la calma (fin de partida, reinicio, fin de tormenta). */
  clear(): void {
    this.active = null;
    this.d.hud.setMutatorChip('');
    this.hideArrow();
    this.d.stage.setRain(false);
    this.d.stage.setWind(null);
    this.d.shade.classList.remove('on');
    this.d.chaosFx.clear();
  }

  private showArrow(dir: -1 | 1, seconds: number): void {
    this.d.glyph.textContent = dir < 0 ? '←' : '→';
    this.d.arrow.classList.toggle('left', dir < 0);
    this.d.arrow.classList.toggle('right', dir > 0);
    this.d.arrow.classList.add('on');
    this.d.arrow.setAttribute('aria-label', dir < 0 ? 'Viento hacia la izquierda' : 'Viento hacia la derecha');
    this.arrowLeft = Math.max(WIND_ARROW_MIN_SECONDS, seconds) + WIND_ARROW_EXTRA_SECONDS;
  }

  private hideArrow(): void {
    this.arrowLeft = 0;
    this.d.arrow.classList.remove('on');
  }

  private setRainStorm(on: boolean): void {
    this.d.stage.setRain(on);
    this.d.stage.setWind(null);
    this.hideArrow();
    if (this.d.effectsOn()) this.d.shade.classList.toggle('on', on);
  }

  private setLightningStorm(on: boolean): void {
    this.d.stage.setRain(false);
    this.d.stage.setWind(null);
    this.hideArrow();
    if (this.d.effectsOn()) this.d.shade.classList.toggle('on', on);
  }

  private setWindStorm(dir: -1 | 1 | null): void {
    this.d.stage.setRain(false);
    this.d.shade.classList.remove('on');
    if (dir === null) {
      this.d.stage.setWind(null);
      this.hideArrow();
    } else {
      this.d.stage.setWind(dir);
    }
  }

  handle(e: MutatorEvent): void {
    const { hud, stage, chaosFx, sound, fxRandom } = this.d;
    switch (e.kind) {
      case 'warn':
        hud.setMutatorChip('⏳ ' + MUTATOR_LABEL[e.mutator] + '…', e.mutator);
        this.d.announce('critical', '⛈️ ' + MUTATOR_LABEL[e.mutator] + ' en ' + Math.max(1, Math.ceil(e.seconds)) + ' s', 1600);
        break;
      case 'start':
        this.active = e.mutator;
        hud.setMutatorChip(MUTATOR_LABEL[e.mutator], e.mutator);
        if (e.mutator === 'rain') {
          this.setRainStorm(true);
          this.d.announce('critical', '🌧️ Lluvia — el suelo resbala', 2200);
        } else if (e.mutator === 'lightning') {
          this.setLightningStorm(true);
          this.d.announce('critical', '⚡ Relámpago — rompe bloques', 2200);
        } else if (e.mutator === 'hail') {
          this.setRainStorm(true);
          this.d.announce('critical', '🌨️ Granizo — bloquea columnas', 2200);
        } else {
          this.setWindStorm(null);
          this.d.announce('critical', '🌬️ Viento — empuja la pieza', 2000);
        }
        break;
      case 'drill-warn': {
        hud.setMutatorChip('⏳ ' + MUTATOR_LABEL.drill + ' · col ' + (e.column + 1), 'drill');
        this.d.announce('critical', '🔩 Taladro en columna ' + (e.column + 1) + ' — impacto en ' + Math.max(1, Math.ceil(e.seconds)) + ' s', 1800);
        // Haz pulsante sobre la columna: el aviso se ve en el propio tablero.
        chaosFx.drillWarning(e.column, e.seconds);
        break;
      }
      case 'drill':
        // La puesta en escena llega por `drill-strike` (incluye las celdas
        // perforadas); aquí solo se restaura el chip tras el aviso.
        hud.setMutatorChip(MUTATOR_LABEL.drill, 'drill');
        break;
      case 'wind-warn':
        this.setWindStorm(e.dir);
        this.showArrow(e.dir, e.seconds);
        break;
      case 'wind-gust': {
        stage.gust(e.dir);
        sound.play('wind');
        this.d.addShake(0.16);
        const cells = this.d.engine().activeCells();
        const base = cells[Math.floor(fxRandom.range(0, cells.length))];
        if (base) {
          const p = cellToWorld(base.x, base.y);
          const count = 3 + Math.floor(fxRandom.range(0, 4));
          this.d.board.particles.burst(new THREE.Vector3(p.x - e.dir * 1.2, p.y + 0.4, 0.6), 0xf4f7fb, count, 2.4, 1.4);
        }
        break;
      }
      case 'lightning': {
        sound.play('lock');
        this.d.addShake(0.3);
        // Rayo dibujado en el tablero + fogonazo del cielo (independiente del tema).
        chaosFx.boltStrike(e.cells);
        stage.flashLightning();
        if (this.d.effectsOn()) {
          for (const cell of e.cells) {
            const p = cellToWorld(cell.x, cell.y);
            this.d.board.particles.burst(new THREE.Vector3(p.x, p.y, 0.4), 0xfff2a6, 6, 2.8, 1.6);
          }
        }
        this.d.announce('clear', '⚡ ¡Rayo!', 900);
        break;
      }
      case 'hail': {
        sound.play('lock');
        // El chip indica las columnas golpeadas (1-based, como el tablero visible).
        const cols = e.columns.map((c) => c + 1).join(' · ');
        hud.setMutatorChip(MUTATOR_LABEL.hail + ' · col ' + cols, 'hail');
        if (this.d.effectsOn()) {
          for (const col of e.columns) {
            const p = cellToWorld(col, TOTAL_ROWS - 1);
            this.d.board.particles.burst(new THREE.Vector3(p.x, p.y + 2, 0.4), 0xcfe6ff, 4, 2.2, 1.4);
          }
        }
        break;
      }
      case 'end':
        this.clear();
        if (e.mutator === 'rain' || e.mutator === 'hail') {
          this.d.announce('routine', '⛅ ' + (e.mutator === 'hail' ? 'El granizo se derrite' : 'La lluvia amaina'), 1500);
        } else if (e.mutator === 'lightning') {
          this.d.announce('routine', '⛅ El relámpago cesa', 1500);
        } else {
          this.d.announce('routine', '⛅ El viento calma', 1500);
        }
        break;
    }
  }
}
