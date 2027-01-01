import { isFxQuality } from '../render/fx/fxQuality.js';
import type { FxQuality } from '../render/fx/fxQuality.js';
import { parseDasTiming, serializeDasTiming } from './dasSettings.js';
import type { DasTiming } from './dasSettings.js';

const STORAGE_KEY = 'tetris-3d:fx';
const MODE_KEY = 'tetris-3d:controls';
const MUSIC_KEY = 'tetris-3d:music';
const FX_QUALITY_KEY = 'tetris-3d:fx-quality';
const CHAOS_LIGHTNING_KEY = 'tetris-3d:chaos-lightning';
const CHAOS_HAIL_KEY = 'tetris-3d:chaos-hail';
const SHAKE_KEY = 'tetris-3d:camera-shake';
const FLASH_KEY = 'tetris-3d:clear-flash';
const PATTERNS_KEY = 'tetris-3d:piece-patterns';
const DAS_TIMING_KEY = 'tetris-3d:das-arr';
const CONTRAST_KEY = 'tetris-3d:high-contrast';
const UI_SCALE_KEY = 'tetris-3d:ui-scale';
const HELP_SEEN_KEY = 'tetris-3d:help-seen';
const HAPTICS_KEY = 'tetris-3d:haptics';

/** Modo de control elegido por el usuario: teclado/ratón o táctil. */
export type ControlMode = 'desktop' | 'touch';

let reducedMotionQuery: MediaQueryList | null = null;
let reducedMotionCached = false;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  if (reducedMotionQuery === null) {
    reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionCached = reducedMotionQuery.matches;
    reducedMotionQuery.addEventListener?.('change', (e) => { reducedMotionCached = e.matches; });
  }
  return reducedMotionCached;
}

/** Stored background-effects preference; defaults to off when the OS asks for reduced motion. */
export function loadEffectsEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* storage unavailable (private mode) */ }
  return !prefersReducedMotion();
}

export function saveEffectsEnabled(on: boolean): void {
  try { window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

/** Elección de controles guardada; `null` si el usuario nunca eligió. */
export function loadControlMode(): ControlMode | null {
  try {
    const v = window.localStorage.getItem(MODE_KEY);
    if (v === 'desktop' || v === 'touch') return v;
  } catch { /* storage unavailable (private mode) */ }
  return null;
}

export function saveControlMode(mode: ControlMode): void {
  try { window.localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
}

/** Preferencia de música procedural; por defecto activada. */
export function loadMusicEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(MUSIC_KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* storage unavailable (private mode) */ }
  return true;
}

export function saveMusicEnabled(on: boolean): void {
  try { window.localStorage.setItem(MUSIC_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

import type { GenreId } from '../audio/genreProfiles.js';
const GENRE_KEY = 'tetris-3d:music-genre';
/** Genero musical elegido; por defecto Electronic. */
export type MusicGenre = GenreId;
export function loadMusicGenre(): MusicGenre {
  try {
    const v = window.localStorage.getItem(GENRE_KEY);
    if (v === 'electronic' || v === 'pop' || v === 'techno' || v === 'dance' || v === 'classic') return v;
  } catch { /* storage unavailable (private mode) */ }
  return 'electronic';
}
export function saveMusicGenre(genre: MusicGenre): void {
  try { window.localStorage.setItem(GENRE_KEY, genre); } catch { /* ignore */ }
}

/* El modo de juego NO se persiste: cada arranque usa Tradicional por defecto y
 * el jugador elige Caos solo para la partida que está a punto de empezar. */

/** Calidad de efectos guardada; usa la del dispositivo como fallback. */
export function loadFxQuality(fallback: FxQuality): FxQuality {
  try {
    const value = window.localStorage.getItem(FX_QUALITY_KEY);
    if (isFxQuality(value)) return value;
  } catch { /* storage unavailable */ }
  return fallback;
}

/** Relámpagos del Caos (por defecto activos). */
export function loadChaosLightning(): boolean {
  try { const v = window.localStorage.getItem(CHAOS_LIGHTNING_KEY); if (v === '0') return false; if (v === '1') return true; } catch { /* ignore */ }
  return true;
}
export function saveChaosLightning(on: boolean): void {
  try { window.localStorage.setItem(CHAOS_LIGHTNING_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}
/** Granizo del Caos (por defecto activo). */
export function loadChaosHail(): boolean {
  try { const v = window.localStorage.getItem(CHAOS_HAIL_KEY); if (v === '0') return false; if (v === '1') return true; } catch { /* ignore */ }
  return true;
}
export function saveChaosHail(on: boolean): void {
  try { window.localStorage.setItem(CHAOS_HAIL_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

/** Sacudida de cámara; por defecto se apaga si el sistema pide movimiento reducido. */
export function loadShakeEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(SHAKE_KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* storage unavailable */ }
  return !prefersReducedMotion();
}
export function saveShakeEnabled(on: boolean): void {
  try { window.localStorage.setItem(SHAKE_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

/** Fogonazos de clear; independientes del fondo y también accesibles de apagar. */
export function loadFlashEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(FLASH_KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* storage unavailable */ }
  return !prefersReducedMotion();
}
export function saveFlashEnabled(on: boolean): void {
  try { window.localStorage.setItem(FLASH_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

/**
 * Motivos por pieza (accesibilidad). Apagado por defecto para no alterar el
 * aspecto de papel troquelado; al activarlo cada pieza lleva un trazo propio.
 */
export function loadPiecePatterns(): boolean {
  try {
    return window.localStorage.getItem(PATTERNS_KEY) === '1';
  } catch { return false; }
}
export function savePiecePatterns(on: boolean): void {
  try { window.localStorage.setItem(PATTERNS_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}
export function saveFxQuality(quality: FxQuality): void {
  try { window.localStorage.setItem(FX_QUALITY_KEY, quality); } catch { /* ignore */ }
}

/**
 * Modo de alto contraste (accesibilidad visual): refuerza texto, bordes y
 * fondos del HUD y deja la hoja del tablero opaca. Apagado por defecto.
 */
export function loadHighContrast(): boolean {
  try {
    return window.localStorage.getItem(CONTRAST_KEY) === '1';
  } catch { return false; }
}
export function saveHighContrast(on: boolean): void {
  try { window.localStorage.setItem(CONTRAST_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

/** Escalas de interfaz admitidas (porcentaje del tamaño normal). */
export const UI_SCALES = [100, 110, 125] as const;
export type UiScale = (typeof UI_SCALES)[number];

/** Tamaño de la interfaz (HUD y barra inferior); por defecto 100 %. */
export function loadUiScale(): UiScale {
  try {
    const raw = Number(window.localStorage.getItem(UI_SCALE_KEY));
    if (raw === 110 || raw === 125) return raw;
  } catch { /* storage unavailable */ }
  return 100;
}
export function saveUiScale(scale: UiScale): void {
  try { window.localStorage.setItem(UI_SCALE_KEY, String(scale)); } catch { /* ignore */ }
}

/** Sensibilidad DAS/ARR (teclado, táctil y mando). Por defecto: Normal (150/45 ms). */
export function loadDasTiming(): DasTiming {
  try {
    return parseDasTiming(window.localStorage.getItem(DAS_TIMING_KEY));
  } catch {
    return parseDasTiming(null);
  }
}
export function saveDasTiming(timing: DasTiming): void {
  try { window.localStorage.setItem(DAS_TIMING_KEY, serializeDasTiming(timing)); } catch { /* ignore */ }
}

/** Indica si el usuario ya cerró la ayuda inicial al menos una vez. */
export function loadHelpSeen(): boolean {
  try {
    return window.localStorage.getItem(HELP_SEEN_KEY) === '1';
  } catch { return false; }
}
export function saveHelpSeen(seen: boolean): void {
  try { window.localStorage.setItem(HELP_SEEN_KEY, seen ? '1' : '0'); } catch { /* ignore */ }
}

/** Vibración háptica en controles táctiles; por defecto activa salvo movimiento reducido. */
export function loadHapticsEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(HAPTICS_KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* storage unavailable */ }
  return !prefersReducedMotion();
}
export function saveHapticsEnabled(on: boolean): void {
  try { window.localStorage.setItem(HAPTICS_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

const TOUCH_SOFT_DROP_KEY = 'tetris-3d:touch-soft-drop';
const TOUCH_LEFT_HANDED_KEY = 'tetris-3d:touch-left-handed';

/** Botón dedicado de caída suave (▼) en controles táctiles; activo por defecto. */
export function loadTouchSoftDrop(): boolean {
  try {
    const v = window.localStorage.getItem(TOUCH_SOFT_DROP_KEY);
    if (v === '0') return false;
    if (v === '1') return true;
  } catch { /* ignore */ }
  return true;
}
export function saveTouchSoftDrop(on: boolean): void {
  try { window.localStorage.setItem(TOUCH_SOFT_DROP_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

/** Modo zurdo para controles táctiles (intercambia los clusters izquierdo y derecho). */
export function loadTouchLeftHanded(): boolean {
  try {
    return window.localStorage.getItem(TOUCH_LEFT_HANDED_KEY) === '1';
  } catch { return false; }
}
export function saveTouchLeftHanded(on: boolean): void {
  try { window.localStorage.setItem(TOUCH_LEFT_HANDED_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}
