import { LeaderboardError, submitScore } from '../leaderboard/client.js';
import { describeLeaderboardError } from '../leaderboard/availability.js';
import { nicknameProblem, sanitizeNickname } from '../leaderboard/rules.js';
import { loadPlayerName, savePlayerName } from '../leaderboard/player.js';
import { MAX_DURATION_MS, MIN_DURATION_MS, RULESET_VERSION } from '../leaderboard/types.js';
import type { ScoreSubmission } from '../leaderboard/types.js';
import type { GameMode } from '../game/types.js';
import type { GamePlatform } from '../platform/platform.js';
import { platformLabel } from '../platform/platform.js';
import { byId } from './dom.js';

/** Lo que el formulario necesita saber de la partida terminada. */
export interface RunSnapshot {
  runId: string;
  mode: GameMode;
  platform: GamePlatform;
  score: number;
  level: number;
  lines: number;
  startLevel: number;
  durationMs: number;
  seed?: number;
}

export interface ScoreSubmitDeps {
  playerId: string;
  /** Instantánea de la partida en curso (se lee al mostrar y al enviar). */
  run(): RunSnapshot;
  /** Avisa al resto de la app de la disponibilidad del API. */
  onAvailability(available: boolean, message: string): void;
}

/**
 * Formulario de envío del puntaje al terminar la partida: elegibilidad (puntos,
 * nivel inicial 1 y duración mínima), validación del apodo, POST y estados
 * (guardando / puesto / duplicado / error con reintento).
 */
export class ScoreSubmitForm {
  private readonly d: ScoreSubmitDeps;
  private readonly form: HTMLFormElement;
  private readonly note: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly send: HTMLButtonElement;
  private readonly status: HTMLElement;
  private submitting = false;

  constructor(deps: ScoreSubmitDeps) {
    this.d = deps;
    this.form = byId<HTMLFormElement>('score-submit');
    this.note = byId<HTMLElement>('score-submit-note');
    this.input = byId<HTMLInputElement>('score-nickname');
    this.send = byId<HTMLButtonElement>('btn-score-send');
    this.status = byId<HTMLElement>('score-submit-status');
  }

  /** Prepara el formulario para la partida recién terminada. */
  show(): void {
    const run = this.d.run();
    const tooShort = run.durationMs < MIN_DURATION_MS;
    const eligible = run.score > 0 && run.startLevel === 1 && !tooShort;

    this.form.classList.remove('hidden');
    this.status.textContent = '';
    this.status.classList.remove('ok', 'error');
    this.send.textContent = '🏆 Guardar puntaje';
    this.send.disabled = !eligible;
    this.input.disabled = !eligible;
    this.input.value = loadPlayerName();
    this.submitting = false;

    if (run.startLevel !== 1) {
      this.note.textContent = 'Solo las partidas empezadas en el nivel 1 entran en la clasificación. Reinicia desde el nivel 1 para competir.';
    } else if (run.score === 0) {
      this.note.textContent = 'No has sumado puntos en esta partida: no hay marca que guardar.';
    } else if (tooShort) {
      this.note.textContent = 'La partida ha durado menos de 5 segundos: no entra en la clasificación.';
    } else {
      this.note.textContent = 'Se guardará en el tablero de ' + this.modeLabel(run.mode) + ' · ' + platformLabel(run.platform) + '.';
    }
  }

  /** Oculta el formulario y limpia su estado (inicio, reinicio, game over nuevo). */
  hide(): void {
    this.form.classList.add('hidden');
    this.status.textContent = '';
    this.status.classList.remove('ok', 'error');
    this.send.textContent = '🏆 Guardar puntaje';
    this.send.disabled = false;
    this.input.disabled = false;
    this.submitting = false;
  }

  /** Valida el apodo y envía la partida; el servidor decide el puesto. */
  async submit(): Promise<void> {
    if (this.submitting) return;
    const nickname = sanitizeNickname(this.input.value);
    const problem = nicknameProblem(nickname);
    if (problem !== null) {
      this.status.textContent = problem === 'blocked'
        ? 'Ese nombre no está permitido.'
        : problem === 'chars'
          ? 'Usa solo letras, números, espacios, punto, guion y punto medio.'
          : 'El nombre debe tener entre 2 y 16 caracteres.';
      this.status.classList.add('error');
      this.status.classList.remove('ok');
      this.input.focus();
      return;
    }
    this.input.value = nickname;
    this.submitting = true;
    this.send.disabled = true;
    this.status.classList.remove('error', 'ok');
    this.status.textContent = 'Guardando…';

    const run = this.d.run();
    const payload: ScoreSubmission = {
      runId: run.runId,
      playerId: this.d.playerId,
      nickname,
      mode: run.mode,
      score: run.score,
      level: run.level,
      lines: run.lines,
      startLevel: run.startLevel,
      durationMs: Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(run.durationMs))),
      rulesetVersion: RULESET_VERSION,
      platform: run.platform
    };
    if (run.seed !== undefined) payload.seed = run.seed;

    try {
      const result = await submitScore(payload);
      this.d.onAvailability(true, '');
      savePlayerName(nickname);
      this.status.classList.add('ok');
      this.status.textContent = result.ranked && result.rank !== null
        ? '¡Puesto #' + result.rank + ' en ' + this.modeLabel(run.mode) + ' · ' + platformLabel(run.platform) + '!'
        : 'Puntaje guardado, pero fuera de la tabla.';
      this.send.textContent = '✔ Guardado';
    } catch (error) {
      if (error instanceof LeaderboardError && error.code === 'duplicate_run') {
        this.status.textContent = 'Esta partida ya estaba guardada.';
        this.status.classList.add('ok');
        this.send.textContent = '✔ Ya enviado';
      } else {
        const availability = describeLeaderboardError(error);
        if (!availability.available) this.d.onAvailability(false, availability.message);
        this.status.textContent = this.saveErrorMessage(error);
        this.status.classList.add('error');
        this.send.disabled = false;
        this.send.textContent = '🏆 Reintentar';
      }
    } finally {
      this.submitting = false;
    }
  }

  private modeLabel(mode: GameMode): string {
    return mode === 'chaos' ? 'Caos' : 'Tradicional';
  }

  private saveErrorMessage(error: unknown): string {
    if (error instanceof LeaderboardError) {
      if (error.code === 'network') return 'Sin conexión: el puntaje no se ha guardado.';
      if (error.code === 'timeout') return 'El servidor tardó demasiado. Prueba a reintentar.';
      if (error.code === 'implausible_score') return 'El servidor no aceptó el puntaje (datos incoherentes).';
      return error.message;
    }
    return 'No se pudo guardar el puntaje.';
  }
}
