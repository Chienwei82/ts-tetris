import type { BannerStage } from './levelBannerTheme.js';
import { bannerPlacement } from './levelBannerLayout.js';
import { ToastQueue } from './toastQueue.js';

export class HUD {
  private scoreEl: HTMLElement;
  private levelEl: HTMLElement;
  private linesEl: HTMLElement;
  private toastEl: HTMLElement;
  private overlayEl: HTMLElement;
  private titleEl: HTMLElement;
  private subEl: HTMLElement;
  private statsEl: HTMLElement;
  private runSummaryEl: HTMLElement;
  private startOptionsEl: HTMLElement;
  private gaugeFillEl: HTMLElement;
  private gaugeCaptionEl: HTMLElement;
  private stageChipEl: HTMLElement;
  private bannerEl: HTMLElement;
  private bannerTitleEl: HTMLElement;
  private modeChipEl: HTMLElement | null;
  private debrisChipEl: HTMLElement | null;
  private mutatorChipEl: HTMLElement | null;
  private comboChipEl: HTMLElement | null;
  private dangerChipEl: HTMLElement | null;
  private chaosEl: HTMLElement | null;
  private readonly toastQueue = new ToastQueue();
  private toastBusy = false;
  private bannerSubEl: HTMLElement;
  private bannerIconEl: HTMLElement;
  private toastTimer = 0;
  private bannerTimer = 0;
  /* Last written values: the HUD is polled every frame, so identical updates skip the DOM. */
  private lastScore = Number.NaN;
  private lastLevel = Number.NaN;
  private lastLines = Number.NaN;
  private lastGaugeW = '';
  private lastGaugeClass = '';
  private lastGaugeCaption = '';
  private lastDanger: 'safe' | 'warn' | 'danger' = 'safe';
  constructor() {
    const q = (id: string): HTMLElement => {
      const el = document.getElementById(id);
      if (!el) throw new Error('missing #' + id);
      return el;
    };
    this.scoreEl = q('score'); this.levelEl = q('level'); this.linesEl = q('lines');
    this.toastEl = q('toast'); this.overlayEl = q('overlay');
    this.titleEl = q('overlay-title'); this.subEl = q('overlay-sub'); this.statsEl = q('overlay-stats');
    this.runSummaryEl = q('run-summary');
    this.startOptionsEl = q('start-options');
    this.gaugeFillEl = q('gauge-fill'); this.gaugeCaptionEl = q('gauge-caption'); this.stageChipEl = q('stage-chip');
    this.bannerEl = q('level-banner'); this.bannerTitleEl = q('level-banner-title'); this.bannerSubEl = q('level-banner-sub'); this.bannerIconEl = q('level-banner-icon');
    const qc = (id: string): HTMLElement | null => document.getElementById(id);
    this.modeChipEl = qc('mode-chip'); this.chaosEl = qc('chaos-status');
    this.debrisChipEl = qc('debris-chip');
    this.mutatorChipEl = qc('mutator-chip');
    this.comboChipEl = qc('combo-chip');
    this.dangerChipEl = qc('danger-chip');
  }
  setStats(score: number, level: number, lines: number): void {
    if (score !== this.lastScore) {
      this.lastScore = score;
      this.scoreEl.textContent = score.toLocaleString('es');
    }
    if (level !== this.lastLevel) {
      this.lastLevel = level;
      this.levelEl.textContent = String(level);
    }
    if (lines !== this.lastLines) {
      this.lastLines = lines;
      this.linesEl.textContent = String(lines);
    }
  }
  /** Difficulty gauge: fill ratio plus the rule that is currently ahead. */
  setLevelGauge(ratio: number, caption: string, source: 'lines' | 'time' | 'max'): void {
    // 0.1 % steps: identical strings are deduped below (sub-pixel width changes).
    const w = (Math.round(Math.max(0, Math.min(1, ratio)) * 1000) / 10).toFixed(1) + '%';
    if (w !== this.lastGaugeW) {
      this.lastGaugeW = w;
      this.gaugeFillEl.style.width = w;
    }
    if (source !== this.lastGaugeClass) {
      this.lastGaugeClass = source;
      this.gaugeFillEl.className = source;
    }
    if (caption !== this.lastGaugeCaption) {
      this.lastGaugeCaption = caption;
      this.gaugeCaptionEl.textContent = caption;
    }
  }
  setStageChip(text: string): void {
    if (this.stageChipEl.textContent !== text) this.stageChipEl.textContent = text;
  }
  /** Feedback inmediato de puntos sin añadir otro toast a la cola. */
  pulseScore(): void {
    const stat = this.scoreEl.parentElement;
    if (!stat) return;
    stat.classList.remove('score-pop');
    void stat.offsetWidth;
    stat.classList.add('score-pop');
  }
  /** Racha visible mientras se encadenan líneas; 0 la oculta. */
  setCombo(count: number): void {
    if (!this.comboChipEl) return;
    const visible = count >= 2;
    this.comboChipEl.classList.toggle('hidden', !visible);
    if (visible) this.comboChipEl.textContent = '🔥 Combo x' + count;
  }
  /** Aviso de pila alta: siempre visible, también con efectos y pulso reducidos. */
  setDanger(level: 'safe' | 'warn' | 'danger'): void {
    if (!this.dangerChipEl) return;
    // `refreshDanger()` se llama varias veces por segundo: no se toca el DOM ni
    // la región `aria-live` si el estado no ha cambiado (evita anuncios
    // repetidos en lectores de pantalla).
    if (level === this.lastDanger) return;
    this.lastDanger = level;
    this.dangerChipEl.classList.toggle('hidden', level === 'safe');
    this.dangerChipEl.classList.toggle('danger', level === 'danger');
    this.dangerChipEl.classList.toggle('warn', level === 'warn');
    if (level === 'safe') {
      this.dangerChipEl.textContent = '';
      return;
    }
    this.dangerChipEl.textContent = level === 'danger' ? '¡PELIGRO!' : '⚠ Zona alta';
  }
  /** Big paper banner shown on every level-up, themed to the next stage. */
  levelBanner(title: string, sub: string, stage: BannerStage, stageChanged: boolean): void {
    this.bannerTitleEl.textContent = title;
    this.bannerSubEl.textContent = sub;
    this.bannerIconEl.textContent = stage.icon;
    this.bannerEl.dataset.stage = stage.id;
    this.bannerEl.dataset.advance = stageChanged ? 'stage' : 'speed';
    // En móvil/tableta (táctil o pantalla compacta) el cartel pasa a una píldora
    // en la franja superior del HUD: el banner grande tapaba la pieza al caer.
    const touch = document.body.classList.contains('touch');
    this.bannerEl.dataset.placement = bannerPlacement(window.innerWidth, window.innerHeight, touch);
    this.bannerEl.classList.remove('hidden');
    this.bannerEl.classList.remove('show');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('show');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      this.bannerEl.classList.add('hidden');
      this.bannerEl.classList.remove('show');
    }, 2800);
  }
  toast(msg: string, ms = 1600): void {
    this.toastQueue.push(msg, ms);
    if (!this.toastBusy) this.nextToast();
  }
  /** Vacía avisos pendientes al empezar una partida nueva o cambiar de modo. */
  clearToasts(): void {
    this.toastQueue.clear();
    this.toastBusy = false;
    window.clearTimeout(this.toastTimer);
    this.toastEl.classList.add('hidden');
    this.toastEl.classList.remove('pop');
  }
  private nextToast(): void {
    const outcome = this.toastQueue.next();
    if (!outcome) { this.toastBusy = false; return; }
    const { message, ms } = outcome;
    this.toastBusy = true;
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    this.toastEl.classList.remove('pop');
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('pop');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
      this.nextToast();
    }, ms);
  }
  setModeChip(mode: string): void {
    if (this.modeChipEl && this.modeChipEl.textContent !== mode) this.modeChipEl.textContent = mode;
  }
  /** Chip que indica que los escombros están activos (solo pueden serlo en Caos). */
  setDebrisChip(on: boolean): void {
    if (this.debrisChipEl) this.debrisChipEl.classList.toggle('hidden', !on);
  }
  /** Especial activo de la pieza (chip). '' oculta; `tone` colorea por tipo. */
  setChaosStatus(text: string, tone = ''): void {
    if (!this.chaosEl) return;
    if (this.chaosEl.textContent !== text) this.chaosEl.textContent = text;
    this.chaosEl.classList.toggle('hidden', text === '');
    this.chaosEl.classList.remove('bomb', 'bolt', 'drill', 'chatarra');
    if (text !== '' && tone !== '') this.chaosEl.classList.add(tone);
  }
  /** Tormenta activa del Caos (chip). '' oculta; `tone` colorea por tormenta. */
  setMutatorChip(text: string, tone = ''): void {
    if (!this.mutatorChipEl) return;
    if (this.mutatorChipEl.textContent !== text) this.mutatorChipEl.textContent = text;
    this.mutatorChipEl.classList.toggle('hidden', text === '');
    this.mutatorChipEl.classList.remove('wind', 'rain', 'lightning', 'hail', 'drill');
    if (text !== '' && tone !== '') this.mutatorChipEl.classList.add(tone);
  }
  showOverlay(title: string, subHtml: string, statsHtml: string, showStartOptions = false): void {
    this.titleEl.textContent = title;
    this.subEl.innerHTML = subHtml;
    this.statsEl.innerHTML = statsHtml;
    // El resumen final solo lo rellena `showRunSummary` (fin de partida).
    this.runSummaryEl.classList.add('hidden');
    this.runSummaryEl.innerHTML = '';
    this.startOptionsEl.classList.toggle('hidden', !showStartOptions);
    this.overlayEl.classList.remove('hidden-overlay');
  }
  /** Resumen final de partida (HTML ya construido por `runSummaryHtml`). */
  showRunSummary(html: string): void {
    this.runSummaryEl.innerHTML = html;
    this.runSummaryEl.classList.remove('hidden');
  }
  hideOverlay(): void {
    this.overlayEl.classList.add('hidden-overlay');
    // El resumen final pertenece al overlay: al ocultarlo se limpia.
    this.runSummaryEl.classList.add('hidden');
    this.runSummaryEl.innerHTML = '';
  }
}
