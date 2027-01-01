import './styles.css';
import * as THREE from 'three';
import { TetrisEngine } from './game/engine.js';
import { BufferedInput } from './game/inputBuffer.js';
import type { BufferedAction } from './game/inputBuffer.js';
import { LINES_PER_LEVEL, MAX_LEVEL, SECONDS_PER_LEVEL, VISIBLE_ROWS } from './game/types.js';
import type { GameMode, LevelProgress, PieceKind } from './game/types.js';
import type { IntensitySignals } from './audio/intensityTracker.js';
import { BoardRenderer } from './render/boardRenderer.js';
import { MAX_FPS, pxPerCell } from './render/constants.js';
import { CameraShake, ClearFlash } from './render/effects.js';
import { debrisActive } from './render/fx/debrisMode.js';
import { DebrisSystem } from './render/fx/debrisSystem.js';
import { ChaosFx } from './render/fx/chaosFx.js';
import { createFxRandom } from './render/fx/fxRandom.js';
import type { MutatorId } from './game/mutators/types.js';
import { fxProfileFor, isFxQuality } from './render/fx/fxQuality.js';
import type { FxQuality } from './render/fx/fxQuality.js';
import { frameBandsFor, frameFor } from './render/framing.js';
import type { Frame } from './render/framing.js';
import { refreshPointScales } from './render/particles.js';
import { createScene } from './render/scene.js';
import type { SceneOptions, SceneParts } from './render/scene.js';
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
import { Haptics } from './platform/haptics.js';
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
import { loadEffectsEnabled, loadMusicEnabled, loadMusicGenre, loadFxQuality, loadChaosLightning, loadChaosHail, loadShakeEnabled, loadFlashEnabled, loadPiecePatterns, loadDasTiming, loadHighContrast, loadUiScale, loadHelpSeen, loadHapticsEnabled, loadTouchSoftDrop, loadTouchLeftHanded, prefersReducedMotion, saveEffectsEnabled, saveMusicEnabled, saveMusicGenre, saveFxQuality, saveChaosLightning, saveChaosHail, saveShakeEnabled, saveFlashEnabled, savePiecePatterns, saveDasTiming, saveHighContrast, saveUiScale, saveHelpSeen, saveHapticsEnabled, saveTouchSoftDrop, saveTouchLeftHanded } from './ui/settings.js';
import type { UiScale } from './ui/settings.js';
import { FeedbackDirector } from './ui/feedbackDirector.js';
import type { FeedbackPriority } from './ui/feedbackDirector.js';
import { runSummary, runSummaryHtml } from './ui/runSummary.js';
import { loadLocalBest, saveLocalBest } from './ui/localBest.js';
import { panelOpacityFor } from './render/boardBackdrop.js';
import { setPiecePatterns } from './render/materials.js';
import { randomSeed } from './game/rng.js';
import { MusicMenu } from './ui/musicMenu.js';
import { Scoreboard } from './ui/scoreboard.js';
import { LeaderboardStatus } from './ui/leaderboardStatus.js';
import { bannerStageForLevel } from './ui/levelBannerTheme.js';
import { checkLeaderboardAvailability, OFFLINE_MESSAGE } from './leaderboard/availability.js';
import { ensurePlayerId, randomUuid } from './leaderboard/player.js';
import { initAnalytics } from './analytics.js';
import { byId } from './app/dom.js';
import { GameFeedback } from './app/gameFeedback.js';
import { GameLoop } from './app/gameLoop.js';
import { ResumeCountdown } from './app/resumeCountdown.js';
import { RunController } from './app/runController.js';
import { ScoreSubmitForm } from './app/scoreSubmit.js';
import type { RunSnapshot } from './app/scoreSubmit.js';
import { StormPresenter } from './app/stormPresenter.js';
import { AdaptiveQuality } from './render/fx/adaptiveQuality.js';
import { lockBackground } from './ui/modalLock.js';
import { RESTART_CONFIRM_WINDOW_MS, restartDecision } from './ui/restartGuard.js';

const HUD_REFRESH_SECONDS = 0.08;
const MUSIC_INTENSITY_INTERVAL = 0.1;
const debrisBurstOrigin = new THREE.Vector3();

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
  private readonly haptics: Haptics;
  private readonly music: MusicDirector;
  private readonly intensity: IntensityTracker;
  private readonly device: ReturnType<typeof detectDevice>;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sceneParts: SceneParts;
  private readonly viewport: ViewportManager;
  private readonly board: BoardRenderer;
  private readonly flash: ClearFlash;
  private readonly shake: CameraShake;
  private readonly debris: DebrisSystem;
  private readonly chaosFx: ChaosFx;
  private readonly stage: ReturnType<typeof createStage>;
  private readonly scenarioManager: ScenarioManager;
  private readonly storm: StormPresenter;
  private readonly eventFeedback: GameFeedback;
  private readonly scoreSubmit: ScoreSubmitForm;
  /** Referencias DOM que se usan tras el arranque (evita getElementById repetidos). */
  private readonly btnEffects = byId<HTMLButtonElement>('btn-effects');
  private readonly btnEffectsLabel = this.btnEffects.querySelector('.bb-label');
  private readonly btnMusic = byId<HTMLButtonElement>('btn-music');
  private readonly btnMusicLabel = this.btnMusic.querySelector('.bb-label');
  private readonly helpOverlay = byId<HTMLDivElement>('help-overlay');
  private readonly helpCloseBtn = byId<HTMLButtonElement>('btn-help-close');
  private readonly countdownEl = byId<HTMLDivElement>('resume-countdown');
  private readonly controlsDetails = document.getElementById('controls-details');
  private readonly modeRadios = document.querySelectorAll<HTMLInputElement>('input[name="game-mode"]');
  private readonly levelRange = byId<HTMLInputElement>('level-range');
  private readonly levelRangeOut = byId<HTMLOutputElement>('level-range-out');
  private readonly feedback = new FeedbackDirector();
  private readonly countdown = new ResumeCountdown();

  private gameMode: GameMode;
  private chaosSeed: number;
  private fxQuality: FxQuality;
  private chaosLightningOn: boolean;
  private chaosHailOn: boolean;
  private debrisOn = false;
  private effectsOn = true;
  private shakeOn = true;
  private flashOn = true;
  private hapticsOn = true;
  private touchSoftDropOn = true;
  private touchLeftHanded = false;
  private patternsOn = false;
  private musicOn = true;
  private musicGenre: GenreId;
  private helpOpen = false;
  private helpAutoPaused = false;
  private helpTrap: FocusTrap | null = null;
  /** Libera el `inert` del fondo cuando se cierran los diálogos modales. */
  private helpLock: (() => void) | null = null;
  private modeLock: (() => void) | null = null;
  private scoreboardLock: (() => void) | null = null;

  /** Alto contraste (hoja del tablero opaca + HUD reforzado) y escala de HUD. */
  private highContrast = false;
  private uiScale: UiScale = 100;

  /** Identidad y cronómetro de la partida (`RunController`, lógica pura). */
  private readonly run = new RunController();
  /** Bucle rAF (reloj, entrada por frame, tope de FPS con acumulador). */
  private readonly loop: GameLoop;
  /** Calidad adaptativa de efectos (p95 de frame; nunca supera la elegida). */
  private readonly adaptive: AdaptiveQuality;

  private engine: TetrisEngine;
  private lastGridV = -1;
  private lastPieceV = -1;
  private lastSpecialV = -1;
  private hudAcc = 0;
  private musicAcc = 0;
  private shadowMinIntervalMs = 0;
  private lastShadowUpdateAt = -Infinity;
  private needsRender = true;

  private readonly timer: THREE.Timer;
  private readonly frameLimiter: FrameLimiter;
  private readonly musicSig: IntensitySignals;
  private frameKey = '';
  /** Tamaño de ventana cacheado (lo refresca `ViewportManager` al cambiar). */
  private winW = window.innerWidth;
  private winH = window.innerHeight;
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
  /** Modo elegido en el inicio (se actualiza con el radio, sin querySelector). */
  private pickedMode: GameMode = 'classic';
  private lastDebrisSoundAt = 0;

  /** Hasta cuándo sigue armada la confirmación de reinicio con R (B5). */
  private restartArmedUntil = 0;

  /** Cola de entrada: una pulsación rechazada justo antes del lock se aplica a la pieza nueva. */
  private readonly bufferedInput = new BufferedInput();
  private dasTiming: DasTiming;

  private lastNextKey = '';
  private lastHoldKey = '';

  constructor() {
    initAnalytics();

    this.canvas = byId<HTMLCanvasElement>('scene');
    this.nextCanvas = byId<HTMLCanvasElement>('next');
    this.holdCanvas = byId<HTMLCanvasElement>('hold');

    this.hud = new HUD();
    // El modo por defecto es SIEMPRE Tradicional (el Caos se elige por partida
    // y no se recuerda entre sesiones; ver `memory-bank`).
    this.gameMode = 'classic';
    this.chaosSeed = randomSeed();
    this.sound = new SoundFX();
    this.hapticsOn = loadHapticsEnabled();
    this.haptics = new Haptics({
      enabled: this.hapticsOn,
      touchActive: false,
      reducedMotion: prefersReducedMotion,
    });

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
    this.sceneParts = parts;

    this.viewport = new ViewportManager(renderer, camera, this.canvas, {
      onChange: () => {
        refreshPointScales(this.renderer.getPixelRatio());
        this.onViewportChange();
      },
    });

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
    // Calidad adaptativa (C3): solo puede bajar desde la elegida, con histéresis.
    this.adaptive = new AdaptiveQuality({ max: this.fxQuality });
    this.applyFxQuality(this.fxQuality);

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

    this.storm = new StormPresenter({
      hud: this.hud,
      stage: this.stage,
      chaosFx: this.chaosFx,
      board: this.board,
      sound: this.sound,
      engine: () => this.engine,
      fxRandom: createFxRandom(),
      shade: byId<HTMLDivElement>('storm-shade'),
      arrow: byId<HTMLDivElement>('wind-arrow'),
      glyph: byId<HTMLSpanElement>('wind-arrow-glyph'),
      effectsOn: () => this.effectsOn,
      announce: (priority, message, ms) => this.announce(priority, message, ms),
      addShake: (amount) => this.addShake(amount),
    });
    this.eventFeedback = new GameFeedback({
      engine: () => this.engine,
      bufferedInput: this.bufferedInput,
      hud: this.hud,
      sound: this.sound,
      haptics: this.haptics,
      board: this.board,
      chaosFx: this.chaosFx,
      stage: this.stage,
      debris: this.debris,
      intensity: this.intensity,
      music: this.music,
      fx: {
        addShake: (amount) => this.addShake(amount),
        quake: (power, seconds) => this.quake(power, seconds),
        flashRows: (row, height) => this.flashRows(row, height),
        announce: (priority, message, ms) => this.announce(priority, message, ms),
      },
      flags: {
        effectsOn: () => this.effectsOn,
        debrisOn: () => this.debrisOn,
        motion: () => this.effectsOn && !prefersReducedMotion(),
      },
      hooks: {
        refreshedPreviews: () => this.refreshPreviews(),
        gameOver: () => this.showGameOver(),
        activeScenarioLabel: (lv) => this.activeScenarioLabel(lv),
        refreshBackdrop: () => this.refreshBackdrop(),
      },
    });

    this.timer = new THREE.Timer();
    this.timer.connect(document);
    this.frameLimiter = new FrameLimiter(MAX_FPS);
    this.musicSig = { stackHeight: 0, level: 0, levelProgress: 0, combo: 0 };

    this.engine = new TetrisEngine({
      mode: this.gameMode,
      mutatorConfig: { pool: this.mutatorPool() },
      seed: this.chaosSeed,
      onEvent: (e) => this.eventFeedback.handle(e),
      onMutatorEvent: (e) => this.storm.handle(e),
    });

    this.dasTiming = loadDasTiming();
    this.input = new InputManager({
      onLeft: () => { this.pressInput({ type: 'move', dir: -1 }); },
      onRight: () => { this.pressInput({ type: 'move', dir: 1 }); },
      onDown: () => { this.engine.moveDown(); },
      onRotateCW: () => { this.pressInput({ type: 'rotate', dir: 1 }); },
      onRotateCCW: () => { this.pressInput({ type: 'rotate', dir: -1 }); },
      onRotate180: () => { this.pressInput({ type: 'rotate180' }); },
      onHardDrop: () => { this.engine.hardDrop(); },
      onHold: () => { this.pressInput({ type: 'hold' }); this.refreshPreviews(); },
      onPause: () => { if (this.helpOpen) this.toggleHelp(); else this.togglePause(); },
      onRestart: () => { if (!this.helpOpen) this.tryRestart(); },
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
    }, byId<HTMLDivElement>('touch-controls'), this.canvas, () => pxPerCell(this.camera, this.canvas), toShiftTiming(this.dasTiming));

    this.musicMenu = new MusicMenu({
      button: byId<HTMLButtonElement>('btn-music'),
      enabled: this.musicOn,
      genre: this.musicGenre,
      onToggle: (on) => { this.sound.unlock(); this.music.unlock(); this.applyMusic(on); },
      onGenre: (genre) => { this.sound.unlock(); this.music.unlock(); this.applyGenre(genre); },
    });

    this.modeSelect = new ModeSelect({
      root: byId<HTMLDivElement>('mode-overlay'),
      profile: this.device,
      onChoose: (mode) => {
        this.input.setMode(mode);
        const isTouch = mode === 'touch';
        document.body.classList.toggle('touch', isTouch);
        this.haptics.setTouchActive(isTouch);
        this.frameKey = '';
        this.needsRender = true;
      },
      onOpenChange: (open) => {
        this.input.setEnabled(!open);
        // Diálogo modal: el fondo queda `inert` (lectores de pantalla y Tab) (C2).
        if (open) this.modeLock = lockBackground(byId<HTMLDivElement>('mode-overlay'));
        else { this.modeLock?.(); this.modeLock = null; }
      }
    });
    this.modeSelect.resolve();

    this.playerId = ensurePlayerId();
    this.scoreSubmit = new ScoreSubmitForm({
      playerId: this.playerId,
      run: () => this.runSnapshot(),
      onAvailability: (available, message) => this.applyLeaderboardAvailability(available, message),
    });
    this.scoreboard = new Scoreboard({
      root: byId<HTMLDivElement>('scoreboard-overlay'),
      playerId: this.playerId,
      onOpenChange: (open) => {
        this.input.setEnabled(!open);
        if (open) {
          this.input.releaseAll();
          this.scoreboardLock = lockBackground(byId<HTMLDivElement>('scoreboard-overlay'));
        } else {
          this.scoreboardLock?.();
          this.scoreboardLock = null;
        }
      },
      onAvailabilityChange: (available, message) => this.applyLeaderboardAvailability(available, message)
    });
    this.leaderboardStatus = new LeaderboardStatus({
      warning: byId<HTMLElement>('lb-warning'),
      buttons: [byId<HTMLButtonElement>('btn-scoreboard'), byId<HTMLButtonElement>('btn-overlay-scoreboard')]
    });

    this.setupDOMListeners();
    this.setupDasControls();
    this.setupAudioUnlock();
    this.setupVisibilityChange();
    this.setupWebGLContextLoss();
    this.setupConnectivity();

    this.applyEffects(loadEffectsEnabled(), true, false);
    this.applyMusic(loadMusicEnabled(), false);
    this.applyGenre(this.musicGenre, false);
    this.applyContrast(loadHighContrast(), false);
    this.applyUiScale(loadUiScale(), false);

    this.showStart();
    if (!loadHelpSeen()) this.toggleHelp();
    this.refreshLevelOut();
    this.hud.setStats(0, 1, 0);
    void this.refreshLeaderboardAvailability();
    this.refreshGauge();
    const firstTheme = THEMES[0];
    if (firstTheme) this.hud.setStageChip(firstTheme.icon + ' ' + firstTheme.name);
    this.refreshPreviews();

    const chaosLightningCheck = byId<HTMLInputElement>('chaos-lightning');
    const chaosHailCheck = byId<HTMLInputElement>('chaos-hail');
    const cameraShakeCheck = byId<HTMLInputElement>('camera-shake');
    const clearFlashCheck = byId<HTMLInputElement>('clear-flash');
    const hapticsCheck = byId<HTMLInputElement>('haptics-enabled');
    const touchSoftDropCheck = byId<HTMLInputElement>('touch-soft-drop');
    const touchLeftHandedCheck = byId<HTMLInputElement>('touch-left-handed');
    const piecePatternsCheck = byId<HTMLInputElement>('piece-patterns');
    const fxQualitySelect = byId<HTMLSelectElement>('fx-quality');
    const highContrastCheck = byId<HTMLInputElement>('high-contrast');
    const uiScaleSelect = byId<HTMLSelectElement>('ui-scale');

    this.touchSoftDropOn = loadTouchSoftDrop();
    this.touchLeftHanded = loadTouchLeftHanded();
    this.input.setTouchSoftDropVisible(this.touchSoftDropOn);
    document.body.classList.toggle('left-handed', this.touchLeftHanded);

    chaosLightningCheck.checked = this.chaosLightningOn;
    chaosHailCheck.checked = this.chaosHailOn;
    cameraShakeCheck.checked = this.shakeOn;
    clearFlashCheck.checked = this.flashOn;
    hapticsCheck.checked = this.hapticsOn;
    touchSoftDropCheck.checked = this.touchSoftDropOn;
    touchLeftHandedCheck.checked = this.touchLeftHanded;
    piecePatternsCheck.checked = this.patternsOn;
    fxQualitySelect.value = this.fxQuality;
    highContrastCheck.checked = this.highContrast;
    uiScaleSelect.value = String(this.uiScale);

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
    hapticsCheck.addEventListener('change', () => {
      this.hapticsOn = hapticsCheck.checked;
      this.haptics.setEnabled(this.hapticsOn);
      saveHapticsEnabled(this.hapticsOn);
    });
    touchSoftDropCheck.addEventListener('change', () => {
      this.touchSoftDropOn = touchSoftDropCheck.checked;
      this.input.setTouchSoftDropVisible(this.touchSoftDropOn);
      saveTouchSoftDrop(this.touchSoftDropOn);
    });
    touchLeftHandedCheck.addEventListener('change', () => {
      this.touchLeftHanded = touchLeftHandedCheck.checked;
      document.body.classList.toggle('left-handed', this.touchLeftHanded);
      saveTouchLeftHanded(this.touchLeftHanded);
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
      // La elección manual es el nuevo techo de la calidad adaptativa (C3).
      this.adaptive.setCeiling(value);
      this.applyFxQuality(value);
    });
    highContrastCheck.addEventListener('change', () => {
      this.applyContrast(highContrastCheck.checked);
    });
    uiScaleSelect.addEventListener('change', () => {
      const scale = Number(uiScaleSelect.value);
      const value: UiScale = scale === 110 || scale === 125 ? scale : 100;
      this.applyUiScale(value);
    });
    for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="game-mode"]')) {
      radio.addEventListener('change', () => {
        if (radio.checked) this.pickedMode = radio.value === 'chaos' ? 'chaos' : 'classic';
        if (this.engine.phase === 'ready') this.applyDebrisSettings();
      });
    }

    this.drawHelpIcons();

    this.loop = new GameLoop({
      timer: this.timer,
      limiter: this.frameLimiter,
      isHidden: () => document.hidden,
      onInput: (dt) => this.input.update(dt),
      onStep: (rawDt, now) => this.step(rawDt, now),
    });
    this.loop.start();
  }

  /** Aplica un escalón de calidad a escombros, partículas, confeti y cadencia de sombras. */
  private applyFxQuality(quality: FxQuality): void {
    const profile = fxProfileFor(quality);
    this.debris.setQuality(quality);
    this.board.particles.setIntensity(profile.particleScale);
    this.sceneParts.confetti.setDensity(profile.confettiDensity);
    this.shadowMinIntervalMs = profile.shadowMinIntervalMs;
  }

  /** Alto contraste (C1): HUD reforzado y hoja del tablero opaca. */
  private applyContrast(on: boolean, persist = true): void {
    this.highContrast = on;
    document.body.dataset.contrast = on ? 'high' : '';
    this.refreshBackdrop();
    if (persist) saveHighContrast(on);
  }

  /** Escala de la interfaz (C1): ajusta la variable CSS `--ui-scale`. */
  private applyUiScale(scale: UiScale, persist = true): void {
    this.uiScale = scale;
    document.documentElement.style.setProperty('--ui-scale', String(scale / 100));
    this.frameKey = '';
    this.needsRender = true;
    if (persist) saveUiScale(scale);
  }

  /** Iconos de pieza de la ayuda; respetan el ajuste de motivos por pieza. */
  private drawHelpIcons(): void {
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>('.piece-icon')) {
      const kind = canvas.dataset.piece as PieceKind | undefined;
      if (kind) drawPieceIcon(canvas, kind, this.patternsOn);
    }
  }

  private setupDOMListeners(): void {
    this.levelRange.max = String(MAX_LEVEL);
    this.levelRange.addEventListener('input', () => this.refreshLevelOut());

    this.btnEffects.addEventListener('click', () => { this.btnEffects.blur(); this.sound.unlock(); this.applyEffects(!this.effectsOn); });

    const btnStart = byId<HTMLButtonElement>('btn-start');
    const btnRestart = byId<HTMLButtonElement>('btn-restart');
    const btnPause = byId<HTMLButtonElement>('btn-pause');
    const btnHelp = byId<HTMLButtonElement>('btn-help');
    const btnHelpClose = byId<HTMLButtonElement>('btn-help-close');
    const btnMode = byId<HTMLButtonElement>('btn-mode');
    const btnScoreboard = byId<HTMLButtonElement>('btn-scoreboard');
    const btnOverlayScoreboard = byId<HTMLButtonElement>('btn-overlay-scoreboard');
    const scoreForm = byId<HTMLFormElement>('score-submit');

    const openScoreboard = (): void => {
      if (this.engine.phase === 'playing' || this.countdown.active) {
        this.pauseRun(false);
      }
      const inRun = this.engine.phase === 'gameover';
      this.scoreboard.openAt(
        inRun ? this.engine.mode : this.currentMode(),
        inRun ? this.run.platform : this.currentPlatform()
      );
    };

    btnScoreboard.addEventListener('click', () => { btnScoreboard.blur(); this.sound.unlock(); openScoreboard(); });
    btnOverlayScoreboard.addEventListener('click', () => { btnOverlayScoreboard.blur(); this.sound.unlock(); openScoreboard(); });
    scoreForm.addEventListener('submit', (event) => { event.preventDefault(); void this.scoreSubmit.submit(); });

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
      if (this.engine.phase === 'playing' || this.countdown.active) {
        this.pauseRun(false);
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
    const presetSel = byId<HTMLSelectElement>('das-preset');
    const customRow = byId<HTMLDivElement>('das-custom-row');
    const dasInput = byId<HTMLInputElement>('das-custom');
    const arrInput = byId<HTMLInputElement>('arr-custom');
    const dasOut = byId<HTMLOutputElement>('das-custom-out');
    const arrOut = byId<HTMLOutputElement>('arr-custom-out');

    const sync = (persist: boolean): void => {
      presetSel.value = this.dasTiming.preset;
      dasInput.value = String(this.dasTiming.dasMs);
      arrInput.value = String(this.dasTiming.arrMs);
      dasOut.textContent = this.dasTiming.dasMs + ' ms';
      arrOut.textContent = this.dasTiming.arrMs === 0 ? '0 ms (inst.)' : this.dasTiming.arrMs + ' ms';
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
      // Al cambiar de pestaña/app se pausa la partida activa para no perder
      // piezas al volver (llamada, notificación o cambio de ventana).
      if (document.hidden) {
        this.run.noteHidden();
        this.bufferedInput.clear();
        this.loop.resetAccumulator();
        if ((this.engine.phase === 'playing' || this.countdown.active) && !this.helpOpen) {
          this.pauseRun(false);
        }
      }
    });
  }

  /** Protege la partida si el navegador móvil libera el contexto WebGL en segundo plano. */
  private setupWebGLContextLoss(): void {
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if ((this.engine.phase === 'playing' || this.countdown.active) && !this.helpOpen) {
        this.pauseRun(false);
      }
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.viewport.apply();
      if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
      this.needsRender = true;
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

  private refreshMusicButton(): void {
    const meta = GENRE_META[this.musicGenre];
    const btnMusic = this.btnMusic;
    const labelEl = this.btnMusicLabel;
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
    this.storm.setEffects(on);
    const label = on ? ' Efectos: ON' : ' Efectos: OFF';
    if (this.btnEffectsLabel) this.btnEffectsLabel.textContent = label;
    else this.btnEffects.textContent = '✨' + label;
    this.btnEffects.setAttribute('aria-pressed', String(on));
    this.btnEffects.setAttribute('aria-label', 'Efectos del fondo: ' + (on ? 'activados' : 'desactivados'));
    this.btnEffects.classList.toggle('off', !on);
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
    // Con alto contraste la hoja es opaca: las piezas y los huecos se leen mejor.
    this.board.setBackdropOpacity(this.highContrast ? 1 : panelOpacityFor(this.activeStageId(), this.effectsOn));
    this.needsRender = true;
  }

  /** Modo elegido en el inicio (lo mantiene el listener del radio). */
  private currentMode(): GameMode {
    return this.pickedMode;
  }

  private syncModePicker(): void {
    this.pickedMode = this.gameMode;
    this.modeRadios.forEach((r) => { r.checked = (r.value === this.gameMode); });
  }

  private mutatorPool(): MutatorId[] {
    const pool: MutatorId[] = ['wind', 'rain'];
    if (this.chaosLightningOn) pool.push('lightning');
    if (this.chaosHailOn) pool.push('hail');
    return pool;
  }

  private refreshLevelOut(): void {
    const lv = this.startLevel();
    this.levelRangeOut.textContent = lv + ' · ' + stageLabelFor(lv);
  }

  private startLevel(): number {
    const v = Number.parseInt(this.levelRange.value, 10);
    return Number.isFinite(v) ? Math.min(MAX_LEVEL, Math.max(1, v)) : 1;
  }

  private showStart(): void {
    this.overlayView = 'start';
    this.syncModePicker();
    this.hud.setModeChip(this.gameMode === 'chaos' ? 'Caos' : 'Tradicional');
    this.hud.setChaosStatus('');
    this.hud.setMutatorChip('');
    this.hud.showOverlay('TETRIS 3D', 'Toca <span class="key">▶ Jugar</span> o pulsa <span class="key">Enter</span> para empezar', '', true);
    this.scoreSubmit.hide();
    this.syncLeaderboardWarning();
  }

  private showGameOver(): void {
    this.overlayView = 'gameover';
    this.storm.clear();
    this.board.setSpecialGuide(null);
    this.hud.setChaosStatus('');
    const theme = this.stage.theme();
    this.gameMode = this.engine.mode;
    this.syncModePicker();
    const mode = this.engine.mode;
    const platform = this.run.platform;
    // Comparar con el récord local ANTES de guardar la partida actual.
    const previousBest = loadLocalBest(mode, platform);
    const summary = runSummary({
      score: this.engine.score,
      level: this.engine.level,
      lines: this.engine.lines,
      durationMs: this.run.playedMs,
      stats: this.engine.stats,
      best: previousBest
    });
    saveLocalBest(mode, platform, {
      score: this.engine.score,
      lines: this.engine.lines,
      level: this.engine.level,
      durationMs: this.run.playedMs
    });
    this.hud.showOverlay(
      'FIN DEL JUEGO',
      'Pulsa <span class="key">Enter</span> o <span class="key">R</span> para reintentar',
      '<strong>' + this.engine.score.toLocaleString('es') + '</strong> pts · Nivel ' + this.engine.level + ' · Modo ' + (mode === 'chaos' ? 'Caos' : 'Tradicional') +
        ' (' + theme.icon + ' ' + theme.name + ') · ' + this.engine.lines + ' líneas · ' + platformLabel(platform)
    );
    this.hud.showRunSummary(runSummaryHtml(summary));
    this.scoreSubmit.show();
    this.syncLeaderboardWarning();
  }

  /** Instantánea de la partida para el formulario de envío del puntaje. */
  private runSnapshot(): RunSnapshot {
    return this.run.snapshot({
      mode: this.engine.mode,
      score: this.engine.score,
      level: this.engine.level,
      lines: this.engine.lines,
      seed: this.engine.seed,
    });
  }

  private startGame(): void {
    this.overlayView = 'none';
    this.leaderboardStatus.hide();
    this.gameMode = this.currentMode();
    this.chaosSeed = randomSeed();
    this.lastSpecialV = -1;
    this.hud.setModeChip(this.gameMode === 'chaos' ? 'Caos' : 'Tradicional');
    this.hud.setChaosStatus('');
    const lv = this.startLevel();
    // La plataforma del tablero se fija al empezar: cambiar de controles a
    // mitad de partida no mueve la marca de tablero.
    this.run.begin(randomUuid(), lv, this.currentPlatform());
    this.restartArmedUntil = 0;
    this.cancelCountdown();
    this.loop.resetAccumulator();
    this.bufferedInput.clear();
    this.scoreSubmit.hide();
    this.feedback.reset();
    this.hud.clearToasts();
    this.engine = new TetrisEngine({
      mode: this.gameMode,
      mutatorConfig: { pool: this.mutatorPool() },
      seed: this.chaosSeed,
      onEvent: (e) => this.eventFeedback.handle(e),
      onMutatorEvent: (e) => this.storm.handle(e),
    });
    this.engine.start(lv);
    this.board.reset();
    this.board.setSpecialGuide(null);
    this.chaosFx.clear();
    this.debris.clear();
    this.storm.clear();
    this.applyDebrisSettings();
    this.board.setActive(this.engine.active?.kind ?? 'T', this.engine.activeCells(), true, this.engine.special);
    this.board.setSpecialGuide(this.engine.specialPreview());
    this.stage.setLevel(lv, true);
    this.intensity.reset();
    this.music.startWithGenreSeed();
    this.eventFeedback.notifyRunStart(lv);
    this.hud.setStageChip(this.activeScenarioLabel(lv));
    this.hud.hideOverlay();
    // Durante la partida el panel de controles se pliega: el tablero manda.
    // La lista sigue a un clic en el resumen y se conserva al pausar/terminar.
    if (this.controlsDetails instanceof HTMLDetailsElement) this.controlsDetails.open = false;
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

  private showCountdown(label: string): void {
    this.countdownEl.textContent = label;
    this.countdownEl.classList.remove('hidden', 'pop');
    void this.countdownEl.offsetWidth;
    this.countdownEl.classList.add('pop');
    this.sound.play('move');
  }

  private cancelCountdown(): void {
    this.countdown.cancel();
    this.countdownEl.classList.add('hidden');
    this.countdownEl.classList.remove('pop');
  }

  /** Pausa la partida (o cancela una cuenta atrás en curso) y muestra el overlay. */
  private pauseRun(playSound: boolean): void {
    this.cancelCountdown();
    if (this.engine.phase === 'playing') this.engine.pause();
    if (playSound) this.sound.play('pause');
    this.input.releaseAll();
    this.bufferedInput.clear();
    this.overlayView = 'pause';
    this.hud.showOverlay('PAUSA', 'Pulsa <span class="key">P</span> o <span class="key">Enter</span> para continuar', '');
    this.syncLeaderboardWarning();
    this.syncMusicPause();
  }

  /** Oculta el overlay de pausa y arranca una cuenta atrás 3 · 2 · 1 antes de reanudar. */
  private beginResume(): void {
    this.hud.hideOverlay();
    this.overlayView = 'none';
    this.syncLeaderboardWarning();
    if (prefersReducedMotion()) {
      this.engine.resume();
      this.syncMusicPause();
      return;
    }
    const first = this.countdown.start(3, performance.now());
    this.showCountdown(first);
    this.needsRender = true;
  }

  private togglePause(): void {
    if (this.helpOpen) return;
    if (this.engine.phase === 'playing' || this.countdown.active) {
      this.pauseRun(true);
    } else if (this.engine.phase === 'paused') {
      this.beginResume();
    }
  }

  /**
   * Reinicio con R (B5): si la partida en curso lleva rato y tiene puntos, el
   * primer R avisa y el segundo (en 2,5 s) reinicia. Así no se pierde una
   * partida larga por un toque accidental.
   */
  private tryRestart(): void {
    const now = performance.now();
    const decision = restartDecision({
      phase: this.engine.phase,
      playedMs: this.run.playedMs,
      score: this.engine.score,
      now,
      armedUntil: this.restartArmedUntil,
    });
    if (decision === 'arm') {
      this.restartArmedUntil = now + RESTART_CONFIRM_WINDOW_MS;
      this.announce('critical', '⚠️ Pulsa R otra vez para reiniciar', RESTART_CONFIRM_WINDOW_MS);
      return;
    }
    this.restartArmedUntil = 0;
    this.startGame();
  }

  private toggleHelp(): void {
    if (!this.helpOpen) {
      this.helpOpen = true;
      const wasActive = this.engine.phase === 'playing' || this.countdown.active;
      this.helpAutoPaused = wasActive;
      if (this.countdown.active) this.cancelCountdown();
      if (this.engine.phase === 'playing') this.engine.pause();
      this.input.releaseAll();
      this.bufferedInput.clear();
      const overlay = this.helpOverlay;
      overlay.classList.remove('hidden-overlay');
      // Foco dentro del diálogo: Tab no se escapa a la UI de detrás y al cerrar
      // se devuelve el foco a quien abrió la ayuda.
      this.helpTrap = trapFocus(overlay, this.helpCloseBtn);
      // El resto de la página queda `inert` (lectores de pantalla y Tab) (C2).
      this.helpLock = lockBackground(overlay);
    } else {
      this.helpOpen = false;
      saveHelpSeen(true);
      this.helpOverlay.classList.add('hidden-overlay');
      this.helpTrap?.release();
      this.helpTrap = null;
      this.helpLock?.();
      this.helpLock = null;
      if (this.helpAutoPaused && this.engine.phase === 'paused') this.engine.resume();
      this.helpAutoPaused = false;
    }
    this.syncMusicPause();
  }

  private previewCount(): number {
    // En la tira compacta el canvas mide ~42 px: dos piezas conservan detalle;
    // en escritorio se muestran 4 piezas del queue.
    return this.winW <= 720 || this.winH <= 480 ? 2 : 4;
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
      debrisBurstOrigin.set(hit.x, hit.y + 0.12, hit.z);
      this.board.particles.burst(debrisBurstOrigin, 0xe8dcc0, 3, 1.4, 0.8);
    }
    this.addShake(Math.min(0.16, visible * 0.02 + strongest * 0.08));
    const now = performance.now();
    if (now - this.lastDebrisSoundAt > 90) {
      this.lastDebrisSoundAt = now;
      this.sound.play('debris');
    }
    this.debris.clearImpacts();
  }

  /**
   * Un frame simulado. El esqueleto del bucle (rAF, reloj, entrada en cada
   * rAF, tope de FPS con acumulador y pestaña oculta) vive en `GameLoop`; aquí
   * solo está lo que la app hace con `rawDt` (tiempo real entre frames).
   */
  private step(rawDt: number, now: number): void {
    const t = this.timer.getElapsed();
    let frameDirty = false;

    if (this.countdown.active) {
      const cd = this.countdown.tick(now);
      if (cd.finished) {
        this.cancelCountdown();
        if (this.engine.phase === 'paused') {
          this.engine.resume();
          this.syncMusicPause();
        }
      } else if (cd.changed) {
        this.showCountdown(cd.label);
      }
      frameDirty = true;
    }

    // Cuenta atrás de la flecha de viento (solo corre mientras se juega).
    if (this.engine.phase === 'playing' && !this.helpOpen) this.storm.tick(rawDt);

    if (this.engine.phase === 'playing') {
      this.engine.update(rawDt);
      // Duración real jugada (RunController): huecos > 1 s no cuentan.
      this.run.tick(now);
      // Calidad adaptativa (C3): con p95 sostenido por encima del presupuesto
      // se degradan partículas, confeti, escombros y sombras (nunca resolución).
      if (this.adaptive.push(rawDt * 1000, now / 1000)) this.applyFxQuality(this.adaptive.quality);

      if (this.engine.gridVersion !== this.lastGridV || this.board.busyClearing) {
        this.board.syncLocked(this.engine.grid);
        if (!this.board.busyClearing) this.lastGridV = this.engine.gridVersion;
        frameDirty = true;
      }
      if (this.engine.pieceVersion !== this.lastPieceV) {
        this.lastPieceV = this.engine.pieceVersion;
        frameDirty = true;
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

    if (this.board.setLockProgress(this.engine.phase === 'playing' ? this.engine.lockProgress : 0)) frameDirty = true;

    const boardUpd = this.board.update(rawDt);
    if (boardUpd.shadow && (this.shadowMinIntervalMs === 0 || now - this.lastShadowUpdateAt >= this.shadowMinIntervalMs)) {
      this.renderer.shadowMap.needsUpdate = true;
      this.lastShadowUpdateAt = now;
    }
    if (boardUpd.visual || this.board.animating) frameDirty = true;
    const fxDt = this.engine.phase === 'paused' || this.helpOpen ? 0 : rawDt;
    if (this.chaosFx.update(fxDt)) frameDirty = true;

    this.debris.setPaused(this.engine.phase === 'paused' || this.helpOpen);
    this.debris.update(rawDt);
    if (this.debris.activeCount > 0) frameDirty = true;
    this.handleDebrisImpacts();
    this.stage.update(rawDt);
    if (this.flash.update(rawDt)) frameDirty = true;
    const s = this.shake.update(rawDt);
    if (s.x !== 0 || s.y !== 0) frameDirty = true;

    const swayOn = this.effectsOn && !prefersReducedMotion();
    if (swayOn && this.engine.phase === 'playing') frameDirty = true;

    if (frameDirty || this.needsRender) {
      const swayX = swayOn ? Math.sin(t * 0.35) * 0.55 : 0;
      const swayY = swayOn ? Math.sin(t * 0.27) * 0.35 : 0;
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
  }

  /** El viewport cambió: refresca el tamaño cacheado y olvida el encuadre. */
  private onViewportChange(): void {
    this.winW = window.innerWidth;
    this.winH = window.innerHeight;
    this.frameKey = '';
  }

  private currentFrame(): Frame {
    const bands = frameBandsFor({
      width: this.winW,
      height: this.winH,
      touch: this.input.getMode() === 'touch',
      uiScale: this.uiScale / 100,
    });
    const key = this.camera.aspect + ':' + bands.top + ':' + bands.bottom;
    if (key !== this.frameKey) {
      this.frameKey = key;
      this.frame = frameFor(this.camera.aspect, bands);
    }
    return this.frame;
  }
}

/* Punto de entrada: solo crea la app y la deja arrancar. */
new GameApp();