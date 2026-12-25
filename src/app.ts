import './styles.css';
import * as THREE from 'three';
import { TetrisEngine } from './game/engine.js';
import { BufferedInput } from './game/inputBuffer.js';
import type { BufferedAction } from './game/inputBuffer.js';
import { CLEAR_TYPE_COLOR, COLS, JUNK_COLOR, LINES_PER_LEVEL, MAX_LEVEL, PIECE_COLORS, SECONDS_PER_LEVEL, TOTAL_ROWS, VISIBLE_ROWS } from './game/types.js';
import type { GameEvent, GameMode, LevelProgress, PieceKind } from './game/types.js';
import type { IntensitySignals } from './audio/intensityTracker.js';
import { BoardRenderer } from './render/boardRenderer.js';
import { cellToWorld, MAX_FPS, pxPerCell } from './render/constants.js';
import { CameraShake, ClearFlash } from './render/effects.js';
import { debrisActive } from './render/fx/debrisMode.js';
import { DebrisSystem } from './render/fx/debrisSystem.js';
import { ChaosFx } from './render/fx/chaosFx.js';
import { createFxRandom } from './render/fx/fxRandom.js';
import type { MutatorEvent, MutatorId } from './game/mutators/types.js';
import { isFxQuality } from './render/fx/fxQuality.js';
import type { FxQuality } from './render/fx/fxQuality.js';
import { frameFor } from './render/framing.js';
import type { Frame } from './render/framing.js';
import { refreshPointScales } from './render/particles.js';
import { createScene } from './render/scene.js';
import type { SceneOptions } from './render/scene.js';
import { createStage } from './render/stage.js';
import { THEMES } from './render/themes.js';
import { ScenarioManager } from './render/scenarios/scenarioManager.js';
// Importar el índice registra todos los escenarios en el ScenarioRegistry.
import './render/scenarios/index.js';
import { SoundFX } from './audio/sound.js';
import { IntensityTracker } from './audio/intensityTracker.js';
import { MusicDirector } from './audio/musicDirector.js';
import type { GenreId } from './audio/genreProfiles.js';
import { GENRE_META } from './audio/genreProfiles.js';
import { normalizeGenre } from './audio/genreRegistry.js';
import { detectDevice } from './platform/device.js';
import { FrameLimiter } from './platform/frameLimiter.js';
import { ViewportManager } from './platform/viewport.js';
import { platformFromControlMode, platformLabel } from './platform/platform.js';
import type { GamePlatform } from './platform/platform.js';
import { InputManager } from './ui/inputManager.js';
import { isDasPreset, timingForPreset, toShiftTiming } from './ui/dasSettings.js';
import type { DasTiming } from './ui/dasSettings.js';
import { ModeSelect } from './ui/modeSelect.js';
import { HUD } from './ui/hud.js';
import { trapFocus } from './ui/focusTrap.js';
import type { FocusTrap } from './ui/focusTrap.js';
import { drawHold, drawNext, drawPieceIcon } from './ui/preview.js';
import { loadEffectsEnabled, loadMusicEnabled, loadMusicGenre, loadFxQuality, loadChaosLightning, loadChaosHail, loadShakeEnabled, loadFlashEnabled, loadPiecePatterns, loadDasTiming, prefersReducedMotion, saveEffectsEnabled, saveMusicEnabled, saveMusicGenre, saveFxQuality, saveChaosLightning, saveChaosHail, saveShakeEnabled, saveFlashEnabled, savePiecePatterns, saveDasTiming } from './ui/settings.js';
import { FeedbackDirector } from './ui/feedbackDirector.js';
import type { FeedbackPriority } from './ui/feedbackDirector.js';
import { clearSummary } from './ui/clearSummary.js';
import { runSummary, runSummaryHtml } from './ui/runSummary.js';
import { loadLocalBest, saveLocalBest } from './ui/localBest.js';
import { panelOpacityFor } from './render/boardBackdrop.js';
import { setPiecePatterns } from './render/materials.js';
import { randomSeed } from './game/rng.js';
import { MusicMenu } from './ui/musicMenu.js';
import { Scoreboard } from './ui/scoreboard.js';
import { LeaderboardStatus } from './ui/leaderboardStatus.js';
import { bannerStageForLevel } from './ui/levelBannerTheme.js';
import { LeaderboardError, submitScore } from './leaderboard/client.js';
import { checkLeaderboardAvailability, describeLeaderboardError, OFFLINE_MESSAGE } from './leaderboard/availability.js';
import { nicknameProblem, sanitizeNickname } from './leaderboard/rules.js';
import { ensurePlayerId, loadPlayerName, randomUuid, savePlayerName } from './leaderboard/player.js';
import { MAX_DURATION_MS, MIN_DURATION_MS, RULESET_VERSION } from './leaderboard/types.js';
import type { ScoreSubmission } from './leaderboard/types.js';
import { initAnalytics } from './analytics.js';

const WIND_ARROW_MIN_SECONDS = 1;
const WIND_ARROW_EXTRA_SECONDS = 0.35;
const HUD_REFRESH_SECONDS = 0.08;
const MUSIC_INTENSITY_INTERVAL = 0.1;
const MAX_DELTA_SECONDS = 0.1;

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error('missing #' + id);
  return e as T;
}

const MUTATOR_LABEL: Record<MutatorId, string> = {
  wind: '🌬️ Viento', rain: '🌧️ Lluvia', lightning: '⚡ Relámpago', hail: '🌨️ Granizo', drill: '🔩 Taladro'
};

function fmtClock(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}

function stageLabelFor(lv: number): string {
  const stage = bannerStageForLevel(lv);
  return stage.icon + ' ' + stage.name;
}

export class GameApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly nextCanvas: HTMLCanvasElement;
  private readonly holdCanvas: HTMLCanvasElement;
  private readonly hud: HUD;
  private readonly sound: SoundFX;
  private readonly music: MusicDirector;
  private readonly intensity: IntensityTracker;
  private readonly device: ReturnType<typeof detectDevice>;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly board: BoardRenderer;
  private readonly flash: ClearFlash;
  private readonly shake: CameraShake;
  private readonly debris: DebrisSystem;
  private readonly chaosFx: ChaosFx;
  private readonly stage: ReturnType<typeof createStage>;
  private readonly scenarioManager: ScenarioManager;
  private readonly stormShade: HTMLElement;
  private readonly windArrow: HTMLElement;
  private readonly windGlyph: HTMLElement;
  private readonly stormFxRandom: ReturnType<typeof createFxRandom>;
  private readonly feedback = new FeedbackDirector();

  private gameMode: GameMode;
  private chaosSeed: number;
  private fxQuality: FxQuality;
  private chaosLightningOn: boolean;
  private chaosHailOn: boolean;
  private debrisOn = false;
  private effectsOn = true;
  private shakeOn = true;
  private flashOn = true;
  private patternsOn = false;
  private musicOn = true;
  private musicGenre: GenreId;
  private helpOpen = false;
  private helpAutoPaused = false;
  private helpTrap: FocusTrap | null = null;

  private engine: TetrisEngine;
  private activeMutator: MutatorId | null = null;
  private windArrowLeft = 0;
  private lastStageId = '';
  private lastGridV = -1;
  private lastPieceV = -1;
  private lastSpecialV = -1;
  private hudAcc = 0;
  private musicAcc = 0;
  private needsRender = true;
  /** Tiempo real acumulado para la simulación entre frames procesados. */
  private simAcc = 0;

  private readonly timer: THREE.Timer;
  private readonly frameLimiter: FrameLimiter;
  private readonly musicSig: IntensitySignals;
  private frameKey = '';
  private frame: Frame = { dist: 31.5, targetY: 0 };

  private readonly input: InputManager;
  private readonly musicMenu: MusicMenu;
  private readonly modeSelect: ModeSelect;
  private readonly scoreboard: Scoreboard;
  private readonly leaderboardStatus: LeaderboardStatus;
  private readonly playerId: string;

  /** Disponibilidad conocida del API (null = aún sin comprobar). */
  private leaderboardAvailable: boolean | null = null;
  private leaderboardMessage = '';
  private overlayView: 'start' | 'pause' | 'gameover' | 'none' = 'start';
  private lastDebrisSoundAt = 0;

  private runId = '';
  private runStartLevel = 1;
  private runPlayedMs = 0;
  /** Tablero de ranking de la partida (PC o Móvil), fijado al empezar. */
  private runPlatform: GamePlatform = 'pc';
  private lastFrameAt = 0;
  private scoreSubmitting = false;

  /** Cola de entrada: una pulsación rechazada justo antes del lock se aplica a la pieza nueva. */
  private readonly bufferedInput = new BufferedInput();
  private dasTiming: DasTiming;

  private lastNextKey = '';
  private lastHoldKey = '';

  constructor() {
    initAnalytics();

    this.canvas = el<HTMLCanvasElement>('scene');
    this.nextCanvas = el<HTMLCanvasElement>('next');
    this.holdCanvas = el<HTMLCanvasElement>('hold');

    this.hud = new HUD();
    // El modo por defecto es SIEMPRE Tradicional (el Caos se elige por partida
    // y no se recuerda entre sesiones; ver `memory-bank`).
    this.gameMode = 'classic';
    this.chaosSeed = randomSeed();
    this.sound = new SoundFX();

    const initialGenre = normalizeGenre(loadMusicGenre());
    this.musicGenre = initialGenre;
    this.music = new MusicDirector({ initialGenre });
    this.intensity = new IntensityTracker();

    this.device = detectDevice();
    const quality: SceneOptions = this.device.kind === 'desktop' ? {} : { antialias: false, shadowMapSize: 1024 };
    const { renderer, scene, camera, parts } = createScene(this.canvas, quality);
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    new ViewportManager(renderer, camera, this.canvas, { onChange: refreshPointScales });

    this.board = new BoardRenderer(scene);
    this.flash = new ClearFlash(scene, 10);
    this.shake = new CameraShake();
    this.shakeOn = loadShakeEnabled();
    this.flashOn = loadFlashEnabled();
    this.patternsOn = loadPiecePatterns();
    this.shake.setEnabled(this.shakeOn);
    this.flash.setEnabled(this.flashOn);
    setPiecePatterns(this.patternsOn);
    this.chaosFx = new ChaosFx(scene);

    const fallbackQuality: FxQuality = this.device.kind === 'desktop' ? 'high' : this.device.kind === 'tablet' ? 'medium' : 'low';
    this.fxQuality = loadFxQuality(fallbackQuality);
    this.debris = new DebrisSystem(scene, { quality: this.fxQuality });

    this.chaosLightningOn = loadChaosLightning();
    this.chaosHailOn = loadChaosHail();

    this.stage = createStage(parts, { onThunder: () => this.sound.play('thunder') });

    // Gestor de escenarios: uno cada N niveles, transición ~2 s, libera GPU al cambiar.
    this.scenarioManager = new ScenarioManager({
      parts,
      levelsPerScenario: 5,
      transitionSeconds: 2,
      onScenarioChange: (id) => {
        this.stage.characters().setScenario(id);
        const s = this.scenarioManager.activeScenario();
        if (s) this.hud.setStageChip(s.icon + ' ' + s.name);
      },
    });
    this.stage.setScenarioManager(this.scenarioManager);

    this.stormShade = el<HTMLDivElement>('storm-shade');
    this.windArrow = el<HTMLDivElement>('wind-arrow');
    this.windGlyph = el<HTMLSpanElement>('wind-arrow-glyph');
    this.stormFxRandom = createFxRandom();

    this.timer = new THREE.Timer();
    this.timer.connect(document);
    this.frameLimiter = new FrameLimiter(MAX_FPS);
    this.musicSig = { stackHeight: 0, level: 0, levelProgress: 0, combo: 0 };

    this.engine = new TetrisEngine({
      mode: this.gameMode,
      mutatorConfig: { pool: this.mutatorPool() },
      seed: this.chaosSeed,
      onEvent: (e) => this.handleEvent(e),
      onMutatorEvent: (e) => this.handleMutatorEvent(e),
    });

    this.dasTiming = loadDasTiming();
    this.input = new InputManager({
      onLeft: () => { this.pressInput({ type: 'move', dir: -1 }); },
      onRight: () => { this.pressInput({ type: 'move', dir: 1 }); },
      onDown: () => { this.engine.moveDown(); },
      onRotateCW: () => { this.pressInput({ type: 'rotate', dir: 1 }); },
      onRotateCCW: () => { this.pressInput({ type: 'rotate', dir: -1 }); },
      onHardDrop: () => { this.engine.hardDrop(); },
      onHold: () => { this.pressInput({ type: 'hold' }); this.refreshPreviews(); },
      onPause: () => { if (this.helpOpen) this.toggleHelp(); else this.togglePause(); },
      onRestart: () => { if (!this.helpOpen) this.startGame(); },
      onToggleEffects: () => { this.applyEffects(!this.effectsOn); },
      onToggleMusic: () => { this.applyMusic(!this.musicOn); },
      onConfirm: () => {
        if (this.helpOpen) { this.toggleHelp(); return; }
        if (this.engine.phase === 'ready' || this.engine.phase === 'gameover') this.startGame();
        else if (this.engine.phase === 'paused') this.togglePause();
      },
      onHelp: () => this.toggleHelp(),
      setSoftDrop: (v) => { this.engine.softDrop = v; },
      // La lluvia del Caos acelera la repetición mantenida (ARR) sin cambiar
      // el tamaño del paso: cada pulsación sigue moviendo exactamente 1 celda.
      repeatRate: () => this.engine.slipperyRepeatBoost,
    }, el<HTMLDivElement>('touch-controls'), this.canvas, () => pxPerCell(this.camera, this.canvas), toShiftTiming(this.dasTiming));

    this.musicMenu = new MusicMenu({
      button: el<HTMLButtonElement>('btn-music'),
      enabled: this.musicOn,
      genre: this.musicGenre,
      onToggle: (on) => { this.sound.unlock(); this.music.unlock(); this.applyMusic(on); },
      onGenre: (genre) => { this.sound.unlock(); this.music.unlock(); this.applyGenre(genre); },
    });

    this.modeSelect = new ModeSelect({
      root: el<HTMLDivElement>('mode-overlay'),
      profile: this.device,
      onChoose: (mode) => {
        this.input.setMode(mode);
        document.body.classList.toggle('touch', mode === 'touch');
      },
      onOpenChange: (open) => { this.input.setEnabled(!open); }
    });
    this.modeSelect.resolve();

    this.playerId = ensurePlayerId();
    this.scoreboard = new Scoreboard({
      root: el<HTMLDivElement>('scoreboard-overlay'),
      playerId: this.playerId,
      onOpenChange: (open) => {
        this.input.setEnabled(!open);
        if (open) this.input.releaseAll();
      },
      onAvailabilityChange: (available, message) => this.applyLeaderboardAvailability(available, message)
    });
    this.leaderboardStatus = new LeaderboardStatus({
      warning: el<HTMLElement>('lb-warning'),
      buttons: [el<HTMLButtonElement>('btn-scoreboard'), el<HTMLButtonElement>('btn-overlay-scoreboard')]
    });

    this.setupDOMListeners();
    this.setupDasControls();
    this.setupAudioUnlock();
    this.setupVisibilityChange();
    this.setupConnectivity();

    this.applyEffects(loadEffectsEnabled(), true, false);
    this.applyMusic(loadMusicEnabled(), false);
    this.applyGenre(this.musicGenre, false);

    this.showStart();
    this.toggleHelp();
    this.refreshLevelOut();
    this.hud.setStats(0, 1, 0);
    void this.refreshLeaderboardAvailability();
    this.refreshGauge();
    const firstTheme = THEMES[0];
    if (firstTheme) this.hud.setStageChip(firstTheme.icon + ' ' + firstTheme.name);
    this.refreshPreviews();

    const chaosLightningCheck = el<HTMLInputElement>('chaos-lightning');
    const chaosHailCheck = el<HTMLInputElement>('chaos-hail');
    const cameraShakeCheck = el<HTMLInputElement>('camera-shake');
    const clearFlashCheck = el<HTMLInputElement>('clear-flash');
    const piecePatternsCheck = el<HTMLInputElement>('piece-patterns');
    const fxQualitySelect = el<HTMLSelectElement>('fx-quality');

    chaosLightningCheck.checked = this.chaosLightningOn;
    chaosHailCheck.checked = this.chaosHailOn;
    cameraShakeCheck.checked = this.shakeOn;
    clearFlashCheck.checked = this.flashOn;
    piecePatternsCheck.checked = this.patternsOn;
    fxQualitySelect.value = this.fxQuality;

    chaosLightningCheck.addEventListener('change', () => {
      this.chaosLightningOn = chaosLightningCheck.checked;
      saveChaosLightning(this.chaosLightningOn);
    });
    chaosHailCheck.addEventListener('change', () => {
      this.chaosHailOn = chaosHailCheck.checked;
      saveChaosHail(this.chaosHailOn);
    });
    cameraShakeCheck.addEventListener('change', () => {
      this.shakeOn = cameraShakeCheck.checked;
      this.shake.setEnabled(this.shakeOn);
      saveShakeEnabled(this.shakeOn);
    });
    clearFlashCheck.addEventListener('change', () => {
      this.flashOn = clearFlashCheck.checked;
      this.flash.setEnabled(this.flashOn);
      saveFlashEnabled(this.flashOn);
    });
    piecePatternsCheck.addEventListener('change', () => {
      this.patternsOn = piecePatternsCheck.checked;
      setPiecePatterns(this.patternsOn);
      savePiecePatterns(this.patternsOn);
      // El cambio de textura no mueve geometría: basta con redibujar una vez y
      // volver a pintar previews e iconos de ayuda con el nuevo estilo.
      this.lastNextKey = '';
      this.lastHoldKey = '';
      this.refreshPreviews();
      this.drawHelpIcons();
      this.needsRender = true;
    });
    fxQualitySelect.addEventListener('change', () => {
      const value = fxQualitySelect.value;
      if (!isFxQuality(value)) return;
      this.fxQuality = value;
      saveFxQuality(value);
      this.debris.setQuality(value);
    });
    for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="game-mode"]')) {
      radio.addEventListener('change', () => { if (this.engine.phase === 'ready') this.applyDebrisSettings(); });
    }

    this.drawHelpIcons();

    requestAnimationFrame(this.animate);
  }

  /** Iconos de pieza de la ayuda; respetan el ajuste de motivos por pieza. */
  private drawHelpIcons(): void {
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>('.piece-icon')) {
      const kind = canvas.dataset.piece as PieceKind | undefined;
      if (kind) drawPieceIcon(canvas, kind, this.patternsOn);
    }
  }

  private setupDOMListeners(): void {
    const levelRange = el<HTMLInputElement>('level-range');
    levelRange.max = String(MAX_LEVEL);
    levelRange.addEventListener('input', () => this.refreshLevelOut());

    const btnEffects = el<HTMLButtonElement>('btn-effects');
    btnEffects.addEventListener('click', () => { btnEffects.blur(); this.sound.unlock(); this.applyEffects(!this.effectsOn); });

    const btnStart = el<HTMLButtonElement>('btn-start');
    const btnRestart = el<HTMLButtonElement>('btn-restart');
    const btnPause = el<HTMLButtonElement>('btn-pause');
    const btnHelp = el<HTMLButtonElement>('btn-help');
    const btnHelpClose = el<HTMLButtonElement>('btn-help-close');
    const btnMode = el<HTMLButtonElement>('btn-mode');
    const btnScoreboard = el<HTMLButtonElement>('btn-scoreboard');
    const btnOverlayScoreboard = el<HTMLButtonElement>('btn-overlay-scoreboard');
    const scoreForm = el<HTMLFormElement>('score-submit');

    const openScoreboard = (): void => {
      if (this.engine.phase === 'playing') {
        this.engine.pause();
        this.input.releaseAll();
        this.bufferedInput.clear();
        this.overlayView = 'pause';
        this.hud.showOverlay('PAUSA', 'Pulsa <span class="key">P</span> o <span class="key">Enter</span> para continuar', '');
        this.syncMusicPause();
        this.syncLeaderboardWarning();
      }
      const inRun = this.engine.phase === 'gameover';
      this.scoreboard.openAt(
        inRun ? this.engine.mode : this.currentMode(),
        inRun ? this.runPlatform : this.currentPlatform()
      );
    };

    btnScoreboard.addEventListener('click', () => { btnScoreboard.blur(); this.sound.unlock(); openScoreboard(); });
    btnOverlayScoreboard.addEventListener('click', () => { btnOverlayScoreboard.blur(); this.sound.unlock(); openScoreboard(); });
    scoreForm.addEventListener('submit', (event) => { event.preventDefault(); void this.submitRunScore(); });

    btnStart.addEventListener('click', () => {
      btnStart.blur();
      this.sound.unlock();
      if (this.engine.phase === 'paused') this.togglePause();
      else this.startGame();
    });
    btnRestart.addEventListener('click', () => { btnRestart.blur(); this.sound.unlock(); this.startGame(); });
    btnPause.addEventListener('click', () => { btnPause.blur(); this.togglePause(); });
    btnHelp.addEventListener('click', () => { btnHelp.blur(); this.sound.unlock(); this.toggleHelp(); });
    btnHelpClose.addEventListener('click', () => { btnHelpClose.blur(); this.sound.unlock(); this.toggleHelp(); });
    btnMode.addEventListener('click', () => {
      btnMode.blur();
      this.sound.unlock();
      if (this.engine.phase === 'playing') {
        this.engine.pause();
        this.input.releaseAll();
        this.hud.showOverlay('PAUSA', 'Pulsa <span class="key">P</span> o <span class="key">Enter</span> para continuar', '');
        this.syncMusicPause();
      }
      this.modeSelect.show();
    });
  }

  /** Envía la acción al buffer: si el motor la rechaza, se recuerda para la pieza nueva. */
  private pressInput(action: BufferedAction): boolean {
    return this.bufferedInput.press(action, this.engine, performance.now());
  }

  /** Plataforma del tablero de ranking según el modo de controles activo. */
  private currentPlatform(): GamePlatform {
    return platformFromControlMode(this.input.getMode());
  }

  /** Controles de sensibilidad DAS/ARR del inicio (Ajustes avanzados). */
  private setupDasControls(): void {
    const presetSel = el<HTMLSelectElement>('das-preset');
    const customRow = el<HTMLDivElement>('das-custom-row');
    const dasInput = el<HTMLInputElement>('das-custom');
    const arrInput = el<HTMLInputElement>('arr-custom');
    const dasOut = el<HTMLOutputElement>('das-custom-out');
    const arrOut = el<HTMLOutputElement>('arr-custom-out');

    const sync = (persist: boolean): void => {
      presetSel.value = this.dasTiming.preset;
      dasInput.value = String(this.dasTiming.dasMs);
      arrInput.value = String(this.dasTiming.arrMs);
      dasOut.textContent = this.dasTiming.dasMs + ' ms';
      arrOut.textContent = this.dasTiming.arrMs + ' ms';
      customRow.hidden = this.dasTiming.preset !== 'custom';
      this.input.setDasTiming(this.dasTiming.dasMs, this.dasTiming.arrMs);
      if (persist) saveDasTiming(this.dasTiming);
    };

    presetSel.addEventListener('change', () => {
      const preset = isDasPreset(presetSel.value) ? presetSel.value : 'normal';
      this.dasTiming = timingForPreset(preset, { dasMs: Number(dasInput.value), arrMs: Number(arrInput.value) });
      sync(true);
    });
    const onCustomInput = (): void => {
      this.dasTiming = timingForPreset('custom', { dasMs: Number(dasInput.value), arrMs: Number(arrInput.value) });
      sync(true);
    };
    dasInput.addEventListener('input', onCustomInput);
    arrInput.addEventListener('input', onCustomInput);
    sync(false);
  }

  private setupAudioUnlock(): void {
    const unlockAudio = (): void => { this.sound.unlock(); this.music.unlock(); };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    window.addEventListener('touchend', unlockAudio, { once: true });
  }

  private setupVisibilityChange(): void {
    document.addEventListener('visibilitychange', () => {
      this.music.setHidden(document.hidden);
      // Al volver de una pestaña oculta no debe contarse ese hueco como juego.
      if (document.hidden) {
        this.lastFrameAt = 0;
        this.bufferedInput.clear();
      }
    });
  }

  private setupConnectivity(): void {
    window.addEventListener('online', () => { void this.refreshLeaderboardAvailability(); });
    window.addEventListener('offline', () => this.applyLeaderboardAvailability(false, OFFLINE_MESSAGE));
  }

  /** La sonda nunca bloquea el juego; solo decide si se muestra el aviso. */
  private async refreshLeaderboardAvailability(): Promise<void> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.applyLeaderboardAvailability(false, OFFLINE_MESSAGE);
      return;
    }
    const result = await checkLeaderboardAvailability(this.currentMode(), this.currentPlatform());
    this.applyLeaderboardAvailability(result.available, result.message);
  }

  private applyLeaderboardAvailability(available: boolean, message: string): void {
    this.leaderboardAvailable = available;
    this.leaderboardMessage = available ? '' : message;
    this.syncLeaderboardWarning();
  }

  /** El aviso solo se ve en inicio y pausa; nunca oculta el botón de puntajes. */
  private syncLeaderboardWarning(): void {
    const visible = this.overlayView === 'start' || this.overlayView === 'pause';
    if (this.leaderboardAvailable === false && visible) this.leaderboardStatus.show(this.leaderboardMessage);
    else this.leaderboardStatus.hide();
  }

  private showWindArrow(dir: -1 | 1, seconds: number): void {
    this.windGlyph.textContent = dir < 0 ? '←' : '→';
    this.windArrow.classList.toggle('left', dir < 0);
    this.windArrow.classList.toggle('right', dir > 0);
    this.windArrow.classList.add('on');
    this.windArrow.setAttribute('aria-label', dir < 0 ? 'Viento hacia la izquierda' : 'Viento hacia la derecha');
    this.windArrowLeft = Math.max(WIND_ARROW_MIN_SECONDS, seconds) + WIND_ARROW_EXTRA_SECONDS;
  }

  private hideWindArrow(): void {
    this.windArrowLeft = 0;
    this.windArrow.classList.remove('on');
  }

  private clearStormVisuals(): void {
    this.activeMutator = null;
    this.hud.setMutatorChip('');
    this.hideWindArrow();
    this.stage.setRain(false);
    this.stage.setWind(null);
    this.stormShade.classList.remove('on');
    this.chaosFx.clear();
  }

  private setRainStorm(on: boolean): void {
    this.stage.setRain(on);
    this.stage.setWind(null);
    this.hideWindArrow();
    if (this.effectsOn) this.stormShade.classList.toggle('on', on);
  }

  private setLightningStorm(on: boolean): void {
    this.stage.setRain(false);
    this.stage.setWind(null);
    this.hideWindArrow();
    if (this.effectsOn) this.stormShade.classList.toggle('on', on);
  }

  private setWindStorm(dir: -1 | 1 | null): void {
    this.stage.setRain(false);
    this.stormShade.classList.remove('on');
    if (dir === null) {
      this.stage.setWind(null);
      this.hideWindArrow();
    } else {
      this.stage.setWind(dir);
    }
  }

  private handleMutatorEvent(e: MutatorEvent): void {
    switch (e.kind) {
      case 'warn':
        this.hud.setMutatorChip('⏳ ' + MUTATOR_LABEL[e.mutator] + '…', e.mutator);
        this.announce('critical', '⛈️ ' + MUTATOR_LABEL[e.mutator] + ' en ' + Math.max(1, Math.ceil(e.seconds)) + ' s', 1600);
        break;
      case 'start':
        this.activeMutator = e.mutator;
        this.hud.setMutatorChip(MUTATOR_LABEL[e.mutator], e.mutator);
        if (e.mutator === 'rain') {
          this.setRainStorm(true);
          this.announce('critical', '🌧️ Lluvia — el suelo resbala', 2200);
        } else if (e.mutator === 'lightning') {
          this.setLightningStorm(true);
          this.announce('critical', '⚡ Relámpago — rompe bloques', 2200);
        } else if (e.mutator === 'hail') {
          this.setRainStorm(true);
          this.announce('critical', '🌨️ Granizo — bloquea columnas', 2200);
        } else {
          this.setWindStorm(null);
          this.announce('critical', '🌬️ Viento — empuja la pieza', 2000);
        }
        break;
      case 'drill-warn': {
        this.hud.setMutatorChip('⏳ ' + MUTATOR_LABEL.drill + ' · col ' + (e.column + 1), 'drill');
        this.announce('critical', '🔩 Taladro en columna ' + (e.column + 1) + ' — impacto en ' + Math.max(1, Math.ceil(e.seconds)) + ' s', 1800);
        // Haz pulsante sobre la columna: el aviso se ve en el propio tablero.
        this.chaosFx.drillWarning(e.column, e.seconds);
        break;
      }
      case 'drill':
        // La puesta en escena llega por `drill-strike` (incluye las celdas
        // perforadas); aquí solo se restaura el chip tras el aviso.
        this.hud.setMutatorChip(MUTATOR_LABEL.drill, 'drill');
        break;
      case 'wind-warn':
        this.setWindStorm(e.dir);
        this.showWindArrow(e.dir, e.seconds);
        break;
      case 'wind-gust': {
        this.stage.gust(e.dir);
        this.sound.play('wind');
        this.addShake(0.16);
        const cells = this.engine.activeCells();
        const base = cells[Math.floor(this.stormFxRandom.range(0, cells.length))];
        if (base) {
          const p = cellToWorld(base.x, base.y);
          const count = 3 + Math.floor(this.stormFxRandom.range(0, 4));
          this.board.particles.burst(new THREE.Vector3(p.x - e.dir * 1.2, p.y + 0.4, 0.6), 0xf4f7fb, count, 2.4, 1.4);
        }
        break;
      }
      case 'lightning': {
        this.sound.play('lock');
        this.addShake(0.3);
        // Rayo dibujado en el tablero + fogonazo del cielo (independiente del tema).
        this.chaosFx.boltStrike(e.cells);
        this.stage.flashLightning();
        if (this.effectsOn) {
          for (const cell of e.cells) {
            const p = cellToWorld(cell.x, cell.y);
            this.board.particles.burst(new THREE.Vector3(p.x, p.y, 0.4), 0xfff2a6, 6, 2.8, 1.6);
          }
        }
        this.announce('clear', '⚡ ¡Rayo!', 900);
        break;
      }
      case 'hail': {
        this.sound.play('lock');
        // El chip indica las columnas golpeadas (1-based, como el tablero visible).
        const cols = e.columns.map((c) => c + 1).join(' · ');
        this.hud.setMutatorChip(MUTATOR_LABEL.hail + ' · col ' + cols, 'hail');
        if (this.effectsOn) {
          for (const col of e.columns) {
            const p = cellToWorld(col, TOTAL_ROWS - 1);
            this.board.particles.burst(new THREE.Vector3(p.x, p.y + 2, 0.4), 0xcfe6ff, 4, 2.2, 1.4);
          }
        }
        break;
      }
      case 'end':
        this.clearStormVisuals();
        if (e.mutator === 'rain' || e.mutator === 'hail') {
          this.announce('routine', '⛅ ' + (e.mutator === 'hail' ? 'El granizo se derrite' : 'La lluvia amaina'), 1500);
        } else if (e.mutator === 'lightning') {
          this.announce('routine', '⛅ El relámpago cesa', 1500);
        } else {
          this.announce('routine', '⛅ El viento calma', 1500);
        }
        break;
    }
  }

  private refreshMusicButton(): void {
    const meta = GENRE_META[this.musicGenre];
    const btnMusic = el<HTMLButtonElement>('btn-music');
    const labelEl = btnMusic.querySelector('.bb-label');
    const label = ' ' + meta.label + ': ' + (this.musicOn ? 'ON' : 'OFF');
    if (labelEl) labelEl.textContent = label;
    else btnMusic.textContent = (this.musicOn ? '🎵' : '🔇') + label;
    btnMusic.setAttribute('aria-pressed', String(this.musicOn));
    btnMusic.setAttribute('aria-label', 'Musica procedural: ' + meta.label + ', ' + (this.musicOn ? 'activada' : 'desactivada') + '. Abrir menu');
    btnMusic.classList.toggle('off', !this.musicOn);
  }

  private applyMusic(on: boolean, persist = true): void {
    this.musicOn = on;
    if (on) this.music.enable(); else this.music.disable();
    this.refreshMusicButton();
    this.musicMenu.setEnabled(on);
    if (persist) saveMusicEnabled(on);
  }

  private applyGenre(genre: GenreId, persist = true): void {
    this.musicGenre = genre;
    this.music.setGenre(genre);
    this.refreshMusicButton();
    this.musicMenu.setGenre(genre);
    if (persist) saveMusicGenre(genre);
  }

  private applyEffects(on: boolean, immediate = false, persist = true): void {
    this.effectsOn = on;
    this.stage.setEffectsEnabled(on, immediate);
    this.chaosFx.setEnabled(on);
    if (!on) this.stormShade.classList.remove('on');
    else if (this.activeMutator === 'rain') this.stormShade.classList.add('on');
    const btnEffects = el<HTMLButtonElement>('btn-effects');
    const label = on ? 'EFECTOS ON' : 'EFECTOS OFF';
    btnEffects.textContent = label;
    btnEffects.setAttribute('aria-pressed', String(on));
    btnEffects.classList.toggle('off', !on);
    if (persist) saveEffectsEnabled(on);
    this.refreshBackdrop();
  }

  private applyDebrisSettings(): void {
    const inRun = this.engine.phase === 'playing' || this.engine.phase === 'paused' || this.engine.phase === 'gameover';
    const active = debrisActive({
      mode: inRun ? this.gameMode : this.currentMode(),
      effectsOn: this.effectsOn,
      reducedMotion: prefersReducedMotion()
    });
    this.debrisOn = active;
    this.debris.setEnabled(active);
    this.hud.setDebrisChip(active);
  }

  /** Reloj monotónico compartido por los presupuestos de presentación. */
  private feedbackNow(): number {
    return performance.now() / 1000;
  }

  /** Un solo toque de cámara, limitado por el presupuesto global. */
  private addShake(amount: number): void {
    if (!this.shakeOn) return;
    const granted = this.feedback.cameraAllowance(amount, this.feedbackNow());
    if (granted > 0) this.shake.add(granted);
  }

  private quake(power: number, seconds: number): void {
    if (this.shakeOn) this.shake.quake(power, seconds);
  }

  private flashRows(row: number, height: number): void {
    if (!this.flashOn) return;
    if (!this.feedback.allowFlash(this.feedbackNow())) return;
    this.flash.flash(row, height);
  }

  /** Los avisos de menor prioridad esperan; los críticos sí interrumpen. */
  private announce(priority: FeedbackPriority, message: string, ms: number): void {
    const now = this.feedbackNow();
    if (this.feedback.allowAnnouncement(priority, now, ms / 1000)) {
      this.hud.toast(message, ms);
    }
  }

  private gaugeCaption(p: LevelProgress): string {
    if (p.atMax) return 'Nivel máximo alcanzado';
    return p.linesIntoLevel + '/' + LINES_PER_LEVEL + ' líneas · ' + fmtClock(this.engine.levelTime) + '/' + fmtClock(SECONDS_PER_LEVEL);
  }

  private refreshGauge(): void {
    const p = this.engine.levelProgress();
    this.hud.setLevelGauge(p.ratio, this.gaugeCaption(p), p.atMax ? 'max' : p.source);
  }

  private dangerLevel(): 'safe' | 'warn' | 'danger' {
    const top = this.engine.stackHeight;
    if (top >= VISIBLE_ROWS - 2) return 'danger';
    if (top >= VISIBLE_ROWS - 4) return 'warn';
    return 'safe';
  }

  private refreshDanger(): void {
    const level = this.dangerLevel();
    // `setDanger` devuelve si el tablero cambió (la franja de peligro es 3D y
    // necesita render aunque el refresco del HUD —DOM— no lo pida).
    if (this.board.setDanger(level, this.effectsOn && !prefersReducedMotion())) this.needsRender = true;
    this.hud.setDanger(level);
  }

  /** Escenario vigente (o el que toca por nivel si aún no hay escenario 3D). */
  private activeStageId(): string {
    const active = this.scenarioManager.activeScenario();
    if (active) return active.id;
    return bannerStageForLevel(this.engine.level).id;
  }

  /**
   * Ajusta la transparencia de la hoja del tablero al escenario. Pradera admite
   * más transparencia; ciudad, espacio y mar necesitan una hoja más opaca para
   * que las piezas y los huecos sigan leyéndose.
   */
  private refreshBackdrop(): void {
    this.board.setBackdropOpacity(panelOpacityFor(this.activeStageId(), this.effectsOn));
    this.needsRender = true;
  }

  private currentMode(): GameMode {
    const sel = document.querySelector<HTMLInputElement>('input[name="game-mode"]:checked');
    return sel && sel.value === 'chaos' ? 'chaos' : 'classic';
  }

  private syncModePicker(): void {
    const radios = document.querySelectorAll<HTMLInputElement>('input[name="game-mode"]');
    radios.forEach((r) => { r.checked = (r.value === this.gameMode); });
  }

  private mutatorPool(): MutatorId[] {
    const pool: MutatorId[] = ['wind', 'rain'];
    if (this.chaosLightningOn) pool.push('lightning');
    if (this.chaosHailOn) pool.push('hail');
    return pool;
  }

  private refreshLevelOut(): void {
    const lv = this.startLevel();
    const levelRangeOut = el<HTMLOutputElement>('level-range-out');
    levelRangeOut.textContent = lv + ' · ' + stageLabelFor(lv);
  }

  private startLevel(): number {
    const levelRange = el<HTMLInputElement>('level-range');
    const v = Number.parseInt(levelRange.value, 10);
    return Number.isFinite(v) ? Math.min(MAX_LEVEL, Math.max(1, v)) : 1;
  }

  private showStart(): void {
    this.overlayView = 'start';
    this.syncModePicker();
    this.hud.setModeChip(this.gameMode === 'chaos' ? 'Caos' : 'Tradicional');
    this.hud.setChaosStatus('');
    this.hud.setMutatorChip('');
    this.hud.showOverlay('TETRIS 3D', 'Toca <span class="key">▶ Jugar</span> o pulsa <span class="key">Enter</span> para empezar', '', true);
    this.hideScoreSubmit();
    this.syncLeaderboardWarning();
  }

  private showGameOver(): void {
    this.overlayView = 'gameover';
    this.clearStormVisuals();
    this.board.setSpecialGuide(null);
    this.hud.setChaosStatus('');
    const theme = this.stage.theme();
    this.gameMode = this.engine.mode;
    this.syncModePicker();
    const mode = this.engine.mode;
    const platform = this.runPlatform;
    // Comparar con el récord local ANTES de guardar la partida actual.
    const previousBest = loadLocalBest(mode, platform);
    const summary = runSummary({
      score: this.engine.score,
      level: this.engine.level,
      lines: this.engine.lines,
      durationMs: this.runPlayedMs,
      stats: this.engine.stats,
      best: previousBest
    });
    saveLocalBest(mode, platform, {
      score: this.engine.score,
      lines: this.engine.lines,
      level: this.engine.level,
      durationMs: this.runPlayedMs
    });
    this.hud.showOverlay(
      'FIN DEL JUEGO',
      'Pulsa <span class="key">Enter</span> o <span class="key">R</span> para reintentar',
      '<strong>' + this.engine.score.toLocaleString('es') + '</strong> pts · Nivel ' + this.engine.level + ' · Modo ' + (mode === 'chaos' ? 'Caos' : 'Tradicional') +
        ' (' + theme.icon + ' ' + theme.name + ') · ' + this.engine.lines + ' líneas · ' + platformLabel(platform)
    );
    this.hud.showRunSummary(runSummaryHtml(summary));
    this.showScoreSubmit();
    this.syncLeaderboardWarning();
  }

  private showScoreSubmit(): void {
    const form = el<HTMLFormElement>('score-submit');
    const note = el<HTMLElement>('score-submit-note');
    const input = el<HTMLInputElement>('score-nickname');
    const send = el<HTMLButtonElement>('btn-score-send');
    const status = el<HTMLElement>('score-submit-status');
    const tooShort = this.runPlayedMs < MIN_DURATION_MS;
    const eligible = this.engine.score > 0 && this.runStartLevel === 1 && !tooShort;

    form.classList.remove('hidden');
    status.textContent = '';
    status.classList.remove('ok', 'error');
    send.textContent = '🏆 Guardar puntaje';
    send.disabled = !eligible;
    input.disabled = !eligible;
    input.value = loadPlayerName();
    this.scoreSubmitting = false;

    if (this.runStartLevel !== 1) {
      note.textContent = 'Solo las partidas empezadas en el nivel 1 entran en la clasificación. Reinicia desde el nivel 1 para competir.';
    } else if (this.engine.score === 0) {
      note.textContent = 'No has sumado puntos en esta partida: no hay marca que guardar.';
    } else if (tooShort) {
      note.textContent = 'La partida ha durado menos de 5 segundos: no entra en la clasificación.';
    } else {
      note.textContent = 'Se guardará en el tablero de ' + this.modeLabel(this.engine.mode) + ' · ' + platformLabel(this.runPlatform) + '.';
    }
  }

  private hideScoreSubmit(): void {
    const form = el<HTMLFormElement>('score-submit');
    const status = el<HTMLElement>('score-submit-status');
    const send = el<HTMLButtonElement>('btn-score-send');
    const input = el<HTMLInputElement>('score-nickname');
    form.classList.add('hidden');
    status.textContent = '';
    status.classList.remove('ok', 'error');
    send.textContent = '🏆 Guardar puntaje';
    send.disabled = false;
    input.disabled = false;
    this.scoreSubmitting = false;
  }

  private modeLabel(mode: GameMode): string {
    return mode === 'chaos' ? 'Caos' : 'Tradicional';
  }

  private async submitRunScore(): Promise<void> {
    if (this.scoreSubmitting) return;
    const input = el<HTMLInputElement>('score-nickname');
    const send = el<HTMLButtonElement>('btn-score-send');
    const status = el<HTMLElement>('score-submit-status');
    const nickname = sanitizeNickname(input.value);
    const problem = nicknameProblem(nickname);
    if (problem !== null) {
      status.textContent = problem === 'blocked'
        ? 'Ese nombre no está permitido.'
        : problem === 'chars'
          ? 'Usa solo letras, números, espacios, punto, guion y punto medio.'
          : 'El nombre debe tener entre 2 y 16 caracteres.';
      status.classList.add('error');
      status.classList.remove('ok');
      input.focus();
      return;
    }
    input.value = nickname;
    this.scoreSubmitting = true;
    send.disabled = true;
    status.classList.remove('error', 'ok');
    status.textContent = 'Guardando…';

    const payload: ScoreSubmission = {
      runId: this.runId,
      playerId: this.playerId,
      nickname,
      mode: this.engine.mode,
      score: this.engine.score,
      level: this.engine.level,
      lines: this.engine.lines,
      startLevel: this.runStartLevel,
      durationMs: Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(this.runPlayedMs))),
      rulesetVersion: RULESET_VERSION,
      platform: this.runPlatform
    };
    if (this.engine.seed !== undefined) payload.seed = this.engine.seed;
    const mode = this.engine.mode;
    const platform = this.runPlatform;

    try {
      const result = await submitScore(payload);
      this.applyLeaderboardAvailability(true, '');
      savePlayerName(nickname);
      status.classList.add('ok');
      status.textContent = result.ranked && result.rank !== null
        ? '¡Puesto #' + result.rank + ' en ' + this.modeLabel(mode) + ' · ' + platformLabel(platform) + '!'
        : 'Puntaje guardado, pero fuera de la tabla.';
      send.textContent = '✔ Guardado';
    } catch (error) {
      if (error instanceof LeaderboardError && error.code === 'duplicate_run') {
        status.textContent = 'Esta partida ya estaba guardada.';
        status.classList.add('ok');
        send.textContent = '✔ Ya enviado';
      } else {
        const availability = describeLeaderboardError(error);
        if (!availability.available) this.applyLeaderboardAvailability(false, availability.message);
        status.textContent = this.saveErrorMessage(error);
        status.classList.add('error');
        send.disabled = false;
        send.textContent = '🏆 Reintentar';
      }
    } finally {
      this.scoreSubmitting = false;
    }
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

  private startGame(): void {
    this.overlayView = 'none';
    this.leaderboardStatus.hide();
    this.gameMode = this.currentMode();
    // La plataforma del tablero se fija al empezar: cambiar de controles a
    // mitad de partida no mueve la marca de tablero.
    this.runPlatform = this.currentPlatform();
    this.chaosSeed = randomSeed();
    this.lastSpecialV = -1;
    this.hud.setModeChip(this.gameMode === 'chaos' ? 'Caos' : 'Tradicional');
    this.hud.setChaosStatus('');
    const lv = this.startLevel();
    this.runId = randomUuid();
    this.runStartLevel = lv;
    this.runPlayedMs = 0;
    this.lastFrameAt = 0;
    this.simAcc = 0;
    this.scoreSubmitting = false;
    this.bufferedInput.clear();
    this.hideScoreSubmit();
    this.feedback.reset();
    this.hud.clearToasts();
    this.engine = new TetrisEngine({
      mode: this.gameMode,
      mutatorConfig: { pool: this.mutatorPool() },
      seed: this.chaosSeed,
      onEvent: (e) => this.handleEvent(e),
      onMutatorEvent: (e) => this.handleMutatorEvent(e),
    });
    this.engine.start(lv);
    this.board.reset();
    this.board.setSpecialGuide(null);
    this.chaosFx.clear();
    this.debris.clear();
    this.clearStormVisuals();
    this.applyDebrisSettings();
    this.board.setActive(this.engine.active?.kind ?? 'T', this.engine.activeCells(), true, this.engine.special);
    this.board.setSpecialGuide(this.engine.specialPreview());
    this.stage.setLevel(lv, true);
    this.intensity.reset();
    this.music.startWithGenreSeed();
    this.lastStageId = bannerStageForLevel(lv).id;
    this.hud.setStageChip(this.activeScenarioLabel(lv));
    this.hud.hideOverlay();
    // Durante la partida el panel de controles se pliega: el tablero manda.
    // La lista sigue a un clic en el resumen y se conserva al pausar/terminar.
    const controls = document.getElementById('controls-details');
    if (controls instanceof HTMLDetailsElement) controls.open = false;
    this.hud.setStats(0, lv, 0);
    this.hud.setCombo(0);
    this.hud.setDanger('safe');
    this.refreshGauge();
    this.refreshDanger();
    this.refreshBackdrop();
    this.refreshPreviews();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private syncMusicPause(): void {
    this.music.setPaused(this.engine.phase === 'paused' || this.helpOpen);
  }

  private togglePause(): void {
    if (this.helpOpen) return;
    if (this.engine.phase === 'playing') {
      this.engine.pause(); this.sound.play('pause'); this.input.releaseAll();
      this.bufferedInput.clear();
      this.overlayView = 'pause';
      this.hud.showOverlay('PAUSA', 'Pulsa <span class="key">P</span> o <span class="key">Enter</span> para continuar', '');
      this.syncLeaderboardWarning();
    } else if (this.engine.phase === 'paused') {
      this.engine.resume(); this.hud.hideOverlay();
      this.overlayView = 'none';
      this.syncLeaderboardWarning();
    }
    this.syncMusicPause();
  }

  private toggleHelp(): void {
    if (!this.helpOpen) {
      this.helpOpen = true;
      this.helpAutoPaused = this.engine.phase === 'playing';
      if (this.helpAutoPaused) this.engine.pause();
      this.input.releaseAll();
      this.bufferedInput.clear();
      const overlay = el<HTMLDivElement>('help-overlay');
      overlay.classList.remove('hidden-overlay');
      // Foco dentro del diálogo: Tab no se escapa a la UI de detrás y al cerrar
      // se devuelve el foco a quien abrió la ayuda.
      this.helpTrap = trapFocus(overlay, el<HTMLButtonElement>('btn-help-close'));
    } else {
      this.helpOpen = false;
      el<HTMLDivElement>('help-overlay').classList.add('hidden-overlay');
      this.helpTrap?.release();
      this.helpTrap = null;
      if (this.helpAutoPaused && this.engine.phase === 'paused') this.engine.resume();
      this.helpAutoPaused = false;
    }
    this.syncMusicPause();
  }

  private previewCount(): number {
    // En la tira compacta el canvas mide ~42 px: dos piezas conservan detalle.
    return window.innerWidth <= 720 || window.innerHeight <= 480 ? 2 : 3;
  }

  private refreshPreviews(): void {
    const count = this.previewCount();
    const patterns = this.patternsOn ? 1 : 0;
    const next = this.engine.peekNext(count);
    const upcoming = this.engine.peekSpecial();
    const nk = 'N:' + count + ':' + patterns + ':' + next.join('') + ':' + String(upcoming);
    if (nk !== this.lastNextKey) {
      this.lastNextKey = nk;
      drawNext(this.nextCanvas, next, upcoming, count, this.patternsOn);
    }
    const hk = String(this.engine.holdKind) + ':' + this.engine.canHold + ':' + String(this.engine.holdSpecial) + ':' + patterns;
    if (hk !== this.lastHoldKey) {
      this.lastHoldKey = hk;
      drawHold(this.holdCanvas, this.engine.holdKind, this.engine.canHold, this.engine.holdSpecial, this.patternsOn);
    }
  }

  private handleEvent(e: GameEvent): void {
    const kind = this.engine.active?.kind ?? 'T';
    const hex = PIECE_COLORS[kind];
    switch (e.type) {
      case 'move': this.sound.play('move'); break;
      case 'rotate': this.sound.play('rotate'); break;
      case 'hold': this.sound.play('hold'); break;
      case 'spawn':
        // Una pulsación rechazada justo antes del lock se aplica a la pieza nueva.
        if (this.bufferedInput.onSpawn(this.engine, performance.now())) this.refreshPreviews();
        break;
      case 'bomb': {
        this.sound.play('explosion');
        this.addShake(1);
        this.intensity.event('harddrop');
        const cells = e.cells;
        if (cells.length > 0) {
          const lo = Math.min(...cells.map((c) => c.y));
          const hi = Math.max(...cells.map((c) => c.y));
          this.flashRows(lo, hi - lo + 1);
          // Onda expansiva en el centro de la explosión.
          let sx = 0;
          let sy = 0;
          for (const c of cells) { sx += c.x; sy += c.y; }
          const center = cellToWorld(sx / cells.length, sy / cells.length);
          this.chaosFx.bombBlast(center.x, center.y);
        }
        for (const c of cells) {
          const q = cellToWorld(c.x, c.y);
          this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.7), 0xffb03a, 9, 3.6, 3.8);
          this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.7), 0xe04e39, 5, 2.8, 3.0);
        }
        this.announce('critical', '💣 BOOM — 2 filas reventadas', 1700);
        break;
      }
      case 'bolt': {
        this.sound.play('thunder');
        this.addShake(0.6);
        const cells = e.cells;
        if (cells.length > 0) {
          const ys = cells.map((c) => c.y);
          this.flashRows(Math.min(...ys), Math.max(...ys) - Math.min(...ys) + 1);
          this.chaosFx.boltStrike(cells);
          this.stage.flashLightning();
          for (const c of cells) {
            const q = cellToWorld(c.x, c.y);
            this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.7), 0xffd23f, 8, 3.0, 3.2);
          }
        }
        this.announce('critical', '⚡ Rayo — ' + cells.length + ' bloques rotos', 1700);
        break;
      }
      case 'drill': {
        this.sound.play('lock');
        this.addShake(0.35);
        const cells = e.cells;
        let sx = 0;
        let sy = 0;
        for (const c of cells) {
          sx += c.x;
          sy += c.y;
          const q = cellToWorld(c.x, c.y);
          this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.7), 0x9aa7ff, 10, 3.2, 3.2);
        }
        if (cells.length > 0) {
          // Onda de polvo donde la broca muerde el montón.
          const center = cellToWorld(sx / cells.length, sy / cells.length);
          this.chaosFx.impact(center.x, center.y, 0xffa06a);
        }
        this.announce('critical', '🔩 Taladro — se hunde 2 filas', 1500);
        break;
      }
      case 'junk': {
        this.sound.play('junk');
        this.addShake(0.45);
        const cells = e.cells;
        let sx = 0;
        let sy = 0;
        for (const c of cells) {
          sx += c.x; sy += c.y;
          const q = cellToWorld(c.x, c.y);
          this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.7), JUNK_COLOR, 9, 2.8, 2.4);
          this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.6), 0x6f6252, 4, 1.8, 1.4);
        }
        if (cells.length > 0) {
          const center = cellToWorld(sx / cells.length, sy / cells.length);
          this.chaosFx.impact(center.x, center.y, JUNK_COLOR);
        }
        this.announce('critical', '🧱 Chatarra — ' + cells.length + ' bloques de basura', 1700);
        break;
      }
      case 'drill-strike': {
        this.sound.play('drill');
        this.addShake(0.7);
        const column = e.column;
        const cells = e.cells;
        if (cells.length > 0) {
          const ys = cells.map((c) => c.y);
          this.flashRows(Math.min(...ys), Math.max(...ys) - Math.min(...ys) + 1);
        }
        this.chaosFx.drillStrike(column);
        for (const c of cells) {
          const q = cellToWorld(c.x, c.y);
          this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.7), 0xe4573f, 10, 3.4, 3.6);
        }
        this.announce('critical', '🔥 Roca roja — columna ' + (column + 1) + ' en desventaja', 1800);
        break;
      }
      case 'harddrop': {
        this.sound.play('harddrop');
        this.intensity.event('harddrop');
        const cells = e.cells;
        const distance = e.distance;
        this.addShake(0.16 + Math.min(0.22, distance * 0.012));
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
              this.board.particles.burst(new THREE.Vector3(p.x, p.y, 0.35), hex, 1, 0.8, 0.55);
            }
          }
          const impact = cellToWorld(COLS / 2 - 0.5, bottom);
          this.chaosFx.impact(impact.x, impact.y, hex);
        }
        break;
      }
      case 'lock':
        this.sound.play('lock');
        this.addShake(0.08);
        this.hud.setCombo(0);
        this.board.playLock(e.cells, kind);
        // Evitar que matchByProximity empareje muelles de la pieza bloqueada
        // con la nueva pieza al aparecer (causaba bloques desalineados).
        this.board.resetActiveSprings();
        break;
      case 'clear': {
        const n = e.lines;
        const rows = e.rows;
        const clearType = e.clearType;
        const comboCount = e.comboCount;
        const tSpin = e.tSpin;
        const b2b = e.b2b;
        const perfectClear = e.perfectClear;
        const motion = this.effectsOn && !prefersReducedMotion();
        const big = tSpin !== 'none' || perfectClear || comboCount >= 2 || b2b >= 2;
        this.intensity.event(n >= 4 || tSpin !== 'none' ? 'tetris' : 'clear');
        this.hud.pulseScore();
        this.hud.setCombo(comboCount);
        // Un single se lee en el marcador; los textos 3D se reservan para logros.
        const clearLabel = tSpin === 'full' ? 'T-SPIN' : tSpin === 'mini' ? 'MINI T-SPIN' : perfectClear ? 'PERFECT CLEAR' : undefined;
        if (rows.length > 0 && (n > 1 || big)) {
          this.board.showClearText(clearType, rows, comboCount, motion ? 0.1 : 0, clearLabel);
        }
        // Partículas temáticas por tipo de clear.
        const rowsArr = e.rows;
        const ctColor = CLEAR_TYPE_COLOR[clearType as keyof typeof CLEAR_TYPE_COLOR] ?? 0xffffff;
        if (rowsArr.length > 0) {
          const cx = COLS / 2 - 0.5;
          const cy = Math.min(...rowsArr) + rowsArr.length / 2 - 0.5;
          const p = cellToWorld(cx, cy);
          this.board.particles.burst(new THREE.Vector3(p.x, p.y, 1.0), ctColor, 8 + n * 4, 3.4, 3.8);
          if (clearType === 'tetris' || tSpin !== 'none') {
            this.board.particles.burst(new THREE.Vector3(p.x, p.y, 1.2), 0xffffff, 20, 5.0, 5.0);
          }
          if (comboCount >= 2) {
            // La racha comparte espacio con el clear, no añade otro toast.
            this.board.particles.burst(new THREE.Vector3(p.x, p.y, 1.1), 0xffcb3d, Math.min(24, 8 + comboCount * 2), 4.4, 4.2);
          }
        }
        if (tSpin !== 'none') this.sound.play('tspin');
        else if (perfectClear) this.sound.play('perfectclear');
        else if (n >= 4) this.sound.play('tetris');
        else this.sound.play('clear', n);
        if (n > 1 || big) {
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
          this.announce(big ? 'combo' : 'clear', summary.title + ' ' + summary.detail, 1800);
        }
        // Logro excepcional: micro-congelación de la puesta en escena (nunca del
        // motor, los controles ni el temporizador).
        if ((n >= 4 || perfectClear || tSpin === 'full') && motion) this.board.hitStop(0.045);
        if (this.debrisOn && rows.length > 0) {
          // Terremoto: la limpieza se siente en la cámara y el suelo.
          this.quake(0.55 + n * 0.15, 0.55 + n * 0.08);
          this.sound.play('quake');
        } else {
          this.addShake(0.12 + n * 0.09);
        }
        if (rows.length > 0) {
          const lo = Math.min(...rows); const hi = Math.max(...rows);
          this.flashRows(lo, hi - lo + 1);
          const cleared = this.board.playClear(rows, {
            launch: !this.debrisOn,
            particles: !this.debrisOn,
            stagger: motion ? 0.045 : 0,
          });
          if (this.debrisOn) {
            this.debris.spawnCells(cleared, { impulse: 1.5, spread: 1.35, scale: 1.15, scaleJitter: 0.25 });
            // Polvo de papel en cada fila: se lee de dónde salen los escombros.
            for (const r of rows) {
              const q = cellToWorld(4.5, r);
              this.board.particles.burst(new THREE.Vector3(q.x, q.y, 0.7), 0xf4e8cf, 12, 3.0, 2.0);
              this.chaosFx.impact(q.x, q.y, 0xd8c7a6);
            }
          }
        }
        break;
      }
      case 'tspin': {
        // T-spin sin líneas: puntúa por sí solo y se anuncia como logro.
        this.sound.play('tspin');
        this.addShake(0.28);
        this.intensity.event('combo');
        this.hud.pulseScore();
        const label = e.kind === 'mini' ? 'MINI T-SPIN' : 'T-SPIN';
        this.announce('combo', '💫 ¡' + label + '! +' + e.scoreGained, 1600);
        break;
      }
      case 'combo':
        // La puesta en escena ya se combina con el evento clear del mismo lock.
        this.intensity.event('combo');
        break;
      case 'levelup': {
        const lv = e.level;
        this.sound.play('levelup');
        this.intensity.event('levelup');
        this.addShake(0.4);
        this.stage.setLevel(lv);
        const stage = bannerStageForLevel(lv);
        const stageChanged = stage.id !== this.lastStageId;
        this.lastStageId = stage.id;
        if (stageChanged) {
          this.hud.levelBanner('NIVEL ' + lv, stage.icon + ' ' + stage.name, stage, true);
        } else {
          this.hud.levelBanner('NIVEL ' + lv, '¡más rápido!', stage, false);
        }
        this.hud.setStageChip(this.activeScenarioLabel(lv));
        this.refreshBackdrop();
        break;
      }
      case 'gameover':
        this.sound.play('gameover');
        this.music.resolveEnding();
        this.addShake(0.6);
        this.bufferedInput.clear();
        this.showGameOver();
        break;
    }
  }

  /** Etiqueta del HUD: nombre del escenario activo o, si no hay, del tema. */
  private activeScenarioLabel(lv: number): string {
    const s = this.scenarioManager.activeScenario();
    if (s) return s.icon + ' ' + s.name;
    return stageLabelFor(lv);
  }

  /** Convierte los impactos de los cubos en polvo, micro-sacudidas y sonido. */
  private handleDebrisImpacts(): void {
    const total = this.debris.impactCount;
    if (total === 0) return;
    const visible = Math.min(total, this.debris.impacts.length);
    let strongest = 0;
    for (let i = 0; i < visible; i++) {
      const hit = this.debris.impacts[i];
      if (!hit) continue;
      strongest = Math.max(strongest, hit.strength);
      this.board.particles.burst(new THREE.Vector3(hit.x, hit.y + 0.12, hit.z), 0xe8dcc0, 3, 1.4, 0.8);
    }
    this.addShake(Math.min(0.16, visible * 0.02 + strongest * 0.08));
    const now = performance.now();
    if (now - this.lastDebrisSoundAt > 90) {
      this.lastDebrisSoundAt = now;
      this.sound.play('debris');
    }
    this.debris.clearImpacts();
  }

  private animate = (now: number): void => {
    requestAnimationFrame(this.animate);
    this.timer.update(now);
    const frameDt = Math.min(this.timer.getDelta(), MAX_DELTA_SECONDS);
    if (document.hidden) {
      // La pestaña oculta no acumula deuda de simulación al volver.
      this.simAcc = 0;
      return;
    }
    // La entrada se actualiza en CADA rAF aunque el frame no se simule: el DAS
    // y la repetición mantenida no deben cuantizarse al tope de FPS.
    this.input.update(frameDt);
    this.simAcc = Math.min(this.simAcc + frameDt, MAX_DELTA_SECONDS);
    if (!this.frameLimiter.shouldProcess(now)) return;
    // `rawDt` es el tiempo real transcurrido desde el último frame simulado.
    const rawDt = this.simAcc;
    this.simAcc = 0;
    const t = this.timer.getElapsed();
    // Tiempo real entre frames para la duración de la partida (el `rawDt` del
    // motor va topado a 100 ms y subestimaría en equipos lentos).
    const frameGapMs = this.lastFrameAt === 0 ? 0 : Math.min(1_000, Math.max(0, now - this.lastFrameAt));
    this.lastFrameAt = now;

    if (this.windArrowLeft > 0 && this.engine.phase === 'playing' && !this.helpOpen) {
      this.windArrowLeft = Math.max(0, this.windArrowLeft - rawDt);
      if (this.windArrowLeft === 0) this.hideWindArrow();
    }

    let frameDirty = false;
    if (this.engine.phase === 'playing') {
      this.engine.update(rawDt);
      if (frameGapMs > 0) this.runPlayedMs += frameGapMs;
      frameDirty = true;

      if (this.engine.gridVersion !== this.lastGridV || this.board.busyClearing) {
        this.board.syncLocked(this.engine.grid);
        if (!this.board.busyClearing) this.lastGridV = this.engine.gridVersion;
      }
      if (this.engine.pieceVersion !== this.lastPieceV) {
        this.lastPieceV = this.engine.pieceVersion;
        if (this.engine.active) {
          const sp = this.engine.special;
          this.board.setActive(this.engine.active.kind, this.engine.activeCells(), false, sp);
          const label = sp === 'bomb' ? '💣 Bomba · revienta 2 filas'
            : sp === 'bolt' ? '⚡ Rayo · rompe 4 bloques'
            : sp === 'drill' ? '🔩 Taladro · se hunde 2 filas'
            : sp === 'chatarra' ? '🧱 Chatarra · deja 4 de basura' : '';
          if (sp && this.engine.pieceVersion !== this.lastSpecialV) {
            this.lastSpecialV = this.engine.pieceVersion;
            this.announce('routine', 'Pieza especial: ' + label, 1600);
          }
          this.hud.setChaosStatus(label, sp ?? '');
          this.board.setGhost(this.engine.ghostCells(), sp, this.engine.active.kind);
          // Guía de impacto: mismas celdas que tocará el efecto si se suelta.
          this.board.setSpecialGuide(this.engine.specialPreview());
        }
      }

      this.musicSig.stackHeight = (this.engine.stackHeight + 1) / VISIBLE_ROWS;
      this.musicSig.level = (this.engine.level - 1) / (MAX_LEVEL - 1);
      this.musicSig.levelProgress = this.engine.levelProgress().ratio;
      this.musicSig.combo = Math.max(0, this.engine.combo);
      const v = this.intensity.update(rawDt, this.musicSig);
      this.musicAcc += rawDt;
      if (this.musicAcc >= MUSIC_INTENSITY_INTERVAL) { this.musicAcc = 0; this.music.setIntensity(v); }
    }

    if (this.board.update(rawDt)) {
      this.renderer.shadowMap.needsUpdate = true;
      frameDirty = true;
    }
    // Guía/icono/granizo se animan sin mover geometría con sombra: basta con redibujar.
    if (this.board.animating) frameDirty = true;
    const fxDt = this.engine.phase === 'paused' || this.helpOpen ? 0 : rawDt;
    if (this.chaosFx.update(fxDt)) frameDirty = true;

    this.debris.setPaused(this.engine.phase === 'paused' || this.helpOpen);
    this.debris.update(rawDt);
    this.handleDebrisImpacts();
    this.stage.update(rawDt);
    this.flash.update(rawDt);
    const s = this.shake.update(rawDt);
    if (s.x !== 0 || s.y !== 0) frameDirty = true;

    if (frameDirty || this.needsRender) {
      const swayX = Math.sin(t * 0.35) * 0.55;
      const swayY = Math.sin(t * 0.27) * 0.35;
      const f = this.currentFrame();
      this.camera.position.set(swayX + s.x, f.targetY + 0.9 + swayY + s.y, f.dist);
      this.camera.lookAt(0, f.targetY + 0.3, 0);
    }

    this.hudAcc += rawDt;
    if (this.hudAcc > HUD_REFRESH_SECONDS) {
      this.hudAcc = 0;
      this.hud.setStats(this.engine.score, this.engine.level, this.engine.lines);
      this.refreshGauge();
      this.refreshDanger();
      this.refreshPreviews();
      // El HUD es DOM: refrescarlo NO marca sucio el mundo 3D. Solo se pide un
      // render si el refresco cambió algo visual del tablero (ver `refreshDanger`).
    }

    if (frameDirty || this.needsRender) {
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }
  };

  private currentFrame(): Frame {
    const h = window.innerHeight;
    const compact = window.innerWidth <= 720 || h <= 480;
    const touch = this.input.getMode() === 'touch';
    // La tira compacta conserva ahora score, nivel, líneas, gauge y previews.
    const top = (compact ? 104 : 0) / h;
    const bottom = (touch && compact && this.camera.aspect < 1 ? 200 : 0) / h;
    const key = this.camera.aspect + ':' + top + ':' + bottom;
    if (key !== this.frameKey) {
      this.frameKey = key;
      this.frame = frameFor(this.camera.aspect, { top, bottom });
    }
    return this.frame;
  }
}

/* Punto de entrada: solo crea la app y la deja arrancar. */
new GameApp();