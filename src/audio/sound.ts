import { resumeSharedAudioContext, sharedAudioContext } from './audioContext.js';

export type SoundName = 'move' | 'rotate' | 'lock' | 'clear' | 'tetris' | 'tspin' | 'perfectclear' | 'levelup' | 'harddrop' | 'hold' | 'gameover' | 'pause' | 'thunder' | 'explosion' | 'wind' | 'drill' | 'junk' | 'quake' | 'debris' | 'fizzle';
export class SoundFX {
  /** Contexto compartido con la música (ver `audioContext.ts`). */
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** true desde el primer gesto de usuario: la política de autoplay exige crear
      y reanudar el AudioContext dentro de un gesto (si no, Chrome lo bloquea). */
  private unlocked = false;
  enabled = true;
  private ensure(): AudioContext | null {
    // Sin gesto previo no se usa el contexto: el navegador lo bloquearía y
    // mostraría el warning "The AudioContext was not allowed to start".
    if (!this.enabled || !this.unlocked) return null;
    try {
      const ctx = sharedAudioContext();
      if (!ctx) return null;
      // Un `master` propio por contexto: la música tiene su propio máster y
      // ambos cuelgan del destino del contexto compartido.
      if (this.ctx !== ctx || !this.master) {
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = 0.18;
        this.master.connect(ctx.destination);
      }
      // Tras un gesto ya ha habido interacción: reanudar es seguro (sin warning).
      if (ctx.state === 'suspended') resumeSharedAudioContext();
      return ctx;
    } catch { return null; }
  }
  /** Llamar desde un gesto de usuario (pointerdown/keydown/touchend/click). */
  unlock(): void {
    this.unlocked = true;
    this.ensure();
  }
  private tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 1, when = 0, slide = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  play(name: SoundName, lines = 1): void {
    if (!this.enabled) return;
    switch (name) {
      case 'move': this.tone(220, 0.05, 'square', 0.35); break;
      case 'rotate': this.tone(330, 0.07, 'square', 0.4, 0, 120); break;
      case 'lock': this.tone(140, 0.09, 'triangle', 0.8, 0, -40); break;
      case 'harddrop': this.tone(480, 0.12, 'sawtooth', 0.5, 0, -320); this.tone(120, 0.14, 'triangle', 0.9, 0.02); break;
      case 'clear': { const base = 440 + lines * 110; this.tone(base, 0.12, 'square', 0.5); this.tone(base * 1.335, 0.14, 'square', 0.5, 0.08); break; }
      case 'tetris': { const seq = [523, 659, 784, 1046]; seq.forEach((f, i) => this.tone(f, 0.16, 'square', 0.55, i * 0.09)); break; }
      case 'tspin': { const seq = [784, 988, 1175]; seq.forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.55, i * 0.06)); break; }
      case 'perfectclear': { const seq = [523, 659, 784, 1046, 1318, 1568]; seq.forEach((f, i) => this.tone(f, 0.16, 'square', 0.5, i * 0.075)); break; }
      case 'levelup': { const seq = [392, 523, 659, 784, 1046, 1318]; seq.forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.6, i * 0.07)); break; }
      case 'hold': this.tone(300, 0.08, 'sine', 0.6, 0, 150); break;
      case 'pause': this.tone(260, 0.1, 'sine', 0.5); break;
      // Synth rumble for the storm flashes (no assets, WebAudio only).
      case 'thunder': this.tone(92, 0.5, 'sawtooth', 0.5, 0, -55); this.tone(58, 0.75, 'triangle', 0.8, 0.06, -18); break;
      // Explosion de la bomba: golpe grave + chasquido de escombros.
      case 'explosion': this.tone(90, 0.35, 'sawtooth', 1.0, 0, -55); this.tone(52, 0.5, 'triangle', 1.0, 0.02, -20); this.tone(220, 0.18, 'square', 0.55, 0, -170); break;
      // Rafaga de viento: silbido que cae de tono (sin ruido, solo osciladores).
      case 'wind': this.tone(720, 0.34, 'sine', 0.32, 0, -540); this.tone(1180, 0.22, 'triangle', 0.16, 0.03, -820); break;
      case 'gameover': { const seq = [400, 350, 300, 220, 150]; seq.forEach((f, i) => this.tone(f, 0.22, 'sawtooth', 0.45, i * 0.14, -30)); break; }
      // Taladro: perforador metálico que baja en tono.
      case 'drill': this.tone(440, 0.15, 'square', 0.4); this.tone(330, 0.15, 'square', 0.4, 0.08); this.tone(220, 0.2, 'sawtooth', 0.5, 0.16, -100); break;
      // Chatarra: golpe sordo + cascabeleo de bloques grises.
      case 'junk': this.tone(78, 0.24, 'square', 0.8, 0, -26); this.tone(150, 0.1, 'triangle', 0.5, 0.03, -45); this.tone(420, 0.06, 'square', 0.25, 0, -220); break;
      // Terremoto: retumbar grave que se apaga despacio.
      case 'quake': this.tone(48, 0.65, 'sawtooth', 0.9, 0, -12); this.tone(72, 0.5, 'triangle', 0.7, 0.02, -20); this.tone(36, 0.8, 'sine', 0.8, 0.04, -6); break;
      // Golpe de un cubo de papel contra la plataforma.
      case 'debris': this.tone(160, 0.06, 'triangle', 0.35, 0, -70); this.tone(95, 0.08, 'sine', 0.3, 0.01, -30); break;
      // Powerup sin objetivo: soplo corto que se apaga (el objeto se consume sin efecto).
      case 'fizzle': this.tone(520, 0.12, 'sine', 0.3, 0, -300); this.tone(300, 0.16, 'triangle', 0.22, 0.05, -150); break;
    }
  }
}
