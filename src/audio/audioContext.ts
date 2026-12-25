/**
 * `AudioContext` único compartido por los efectos (`SoundFX`) y la música
 * (`MusicEngine`).
 *
 * Antes cada `MusicEngine` creaba el suyo (y el crossfade de género creaba un
 * segundo motor, o sea un segundo contexto, cerrándolo al acabar el fundido),
 * además del contexto propio de `SoundFX`. En Chrome es tolerable, pero en
 * Safari/iOS los contextos simultáneos están muy limitados y crear/cerrar
 * contextos repetidamente provoca cortes.
 *
 * Aquí hay uno solo para toda la app; cada subsistema cuelga sus nodos con sus
 * propios `GainNode` y al liberarse **desconecta sus nodos**, nunca cierra el
 * contexto compartido.
 */
type AudioContextCtor = typeof AudioContext;

let shared: AudioContext | null = null;
let unavailable = false;

function audioContextCtor(): AudioContextCtor | null {
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * Devuelve el contexto compartido (lo crea la primera vez). Devuelve `null` si
 * el navegador no soporta WebAudio o la creación falla; quien llama debe tratar
 * el audio como opcional, nunca romper el juego.
 */
export function sharedAudioContext(): AudioContext | null {
  if (shared) return shared;
  if (unavailable) return null;
  const Ctor = audioContextCtor();
  if (!Ctor) { unavailable = true; return null; }
  try {
    shared = new Ctor();
    return shared;
  } catch {
    unavailable = true;
    return null;
  }
}

/** Reanuda el contexto compartido si está suspendido (dentro de un gesto). */
export function resumeSharedAudioContext(): void {
  const ctx = sharedAudioContext();
  if (ctx && ctx.state === 'suspended') void ctx.resume();
}

/** Estado del contexto compartido (para diagnóstico y pruebas). */
export function sharedAudioContextState(): AudioContextState | 'unavailable' {
  if (!shared) return 'unavailable';
  return shared.state;
}
