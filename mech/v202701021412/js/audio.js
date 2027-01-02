// Progetto Mech - suoni generati al momento con WebAudio (nessun file audio).
// L'audio parte solo dopo il primo tocco, come richiedono i browser dei telefoni.
// Due canali separati: effetti (this.master) e musica (this.musicBus), ognuno con il suo interruttore.

export class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.last = {};
    this.noise = null;
    this.onReady = null; // chiamata una volta, quando l'audio è stato sbloccato dal primo tocco
  }
  unlock() {
    if (this.ctx) {
      // su iPhone dopo una telefonata o un cambio di app lo stato può essere "interrupted": si riparte al tocco
      if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      const comp = c.createDynamicsCompressor();
      comp.connect(c.destination);
      this.master = c.createGain();
      this.master.gain.value = this.sfxOn ? 0.5 : 0;
      this.master.connect(comp);
      this.musicBus = c.createGain();
      this.musicBus.gain.value = this.musicOn ? MUSIC_LEVEL : 0;
      this.musicBus.connect(comp);
      const len = c.sampleRate,
        buf = c.createBuffer(1, len, len),
        d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      // un suono muto dentro il gesto: su iOS è questo che sblocca davvero l'uscita
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, 22050);
      s.connect(c.destination);
      s.start(0);
      if (c.state !== 'running') c.resume().catch(() => {});
      if (this.onReady) this.onReady();
    } catch (e) {
      this.ctx = null;
    }
  }
  setSfx(on) {
    this.sfxOn = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
  }
  setMusic(on) {
    this.musicOn = on;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? MUSIC_LEVEL : 0, this.ctx.currentTime, 0.25);
  }
  get muted() {
    return !this.sfxOn;
  }
  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }
  resume() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  _tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx,
      t = c.currentTime + delay,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  _noise(dur, vol, f0, f1, q = 1, type = 'lowpass') {
    const c = this.ctx,
      t = c.currentTime,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }
  // Raggio laser: un solo ronzio che resta acceso finché c'è almeno un raggio e cambia volume senza stacchi.
  // Va chiamata a ogni fotogramma; vol 0 lo spegne dolcemente.
  ray(vol) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    let r = this.hum;
    if (!r) {
      if (vol <= 0.02) return;
      const g = c.createGain(),
        f = c.createBiquadFilter();
      g.gain.value = 0;
      f.type = 'lowpass';
      f.frequency.value = 1500;
      f.connect(g);
      g.connect(this.master);
      for (const [type, hz, k] of [['sawtooth', 148, 0.5], ['sawtooth', 149.5, 0.5], ['sine', 592, 0.55], ['sine', 1186, 0.22]]) {
        const o = c.createOscillator(),
          v = c.createGain();
        o.type = type;
        o.frequency.value = hz;
        v.gain.value = k;
        o.connect(v);
        v.connect(f);
        o.start();
      }
      r = this.hum = { g, v: -1, off: 0 };
    }
    // fra un nemico e il successivo il ronzio non si interrompe
    const now = c.currentTime;
    if (vol > 0.02) r.off = now + 0.35;
    else if (now < r.off) return;
    const v = vol > 0.02 ? 0.11 * Math.min(1, vol) : 0;
    if (Math.abs(v - r.v) < 0.004 && !(v === 0 && r.v !== 0)) return;
    r.v = v;
    r.g.gain.setTargetAtTime(v, now, v ? 0.06 : 0.12);
  }
  // vol: 0..1 secondo la distanza dal centro della visuale
  play(name, vol = 1) {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running' || vol <= 0.02) return;
    const now = this.ctx.currentTime,
      gap = GAPS[name] || 0.05;
    if (now - (this.last[name] || 0) < gap) return;
    this.last[name] = now;
    switch (name) {
      case 'supermitra':
      case 'mitra':
        this._noise(0.05, 0.22 * vol, 2600, 900, 1.5, 'bandpass');
        this._tone('square', 190, 90, 0.04, 0.07 * vol);
        break;
      case 'laser': // solo l'evoluzione elettrica: una scarica. Il raggio continuo ha un suono suo, ray()
        this._noise(0.09, 0.16 * vol, 4200, 1500, 4, 'bandpass');
        this._tone('sawtooth', 900, 260, 0.07, 0.03 * vol);
        break;
      case 'cannone':
        this._noise(0.22, 0.4 * vol, 900, 120);
        this._tone('sine', 150, 45, 0.2, 0.3 * vol);
        break;
      case 'lame':
        this._noise(0.1, 0.24 * vol, 5200, 1800, 3, 'bandpass');
        this._tone('triangle', 1900, 700, 0.12, 0.12 * vol);
        break;
      case 'lanciamissili':
      case 'missili':
        this._noise(0.4, 0.2 * vol, 500, 2400, 2, 'bandpass');
        break;
      case 'centro':
      case 'torretta':
        this._noise(0.07, 0.26 * vol, 1800, 500, 1.2, 'bandpass');
        this._tone('square', 140, 70, 0.06, 0.09 * vol);
        break;
      case 'hit':
        this._noise(0.12, 0.2 * vol, 1400, 200);
        break;
      case 'mine':
        this._noise(0.28, 0.4 * vol, 1500, 110);
        this._tone('sine', 130, 40, 0.22, 0.3 * vol);
        break;
      case 'merge':
        this._noise(0.14, 0.2 * vol, 3000, 700, 3, 'bandpass');
        this._tone('square', 220, 440, 0.16, 0.08 * vol);
        break;
      case 'boom':
        this._noise(0.5, 0.5 * vol, 1100, 70);
        this._tone('sine', 110, 32, 0.4, 0.4 * vol);
        break;
      case 'boomBig':
        this._noise(1.1, 0.7 * vol, 900, 45);
        this._tone('sine', 85, 26, 0.9, 0.55 * vol);
        break;
      case 'click':
        this._tone('square', 880, 660, 0.04, 0.06);
        break;
      case 'order':
        this._tone('triangle', 520, 700, 0.07, 0.09);
        break;
      case 'error':
        this._tone('square', 200, 140, 0.14, 0.09);
        break;
      case 'place':
        this._noise(0.2, 0.25, 500, 100);
        this._tone('sine', 140, 60, 0.15, 0.2);
        break;
      case 'built':
        this._tone('triangle', 520, 520, 0.1, 0.12);
        this._tone('triangle', 780, 780, 0.16, 0.12, 0.09);
        break;
      case 'upgrade':
        this._tone('triangle', 440, 440, 0.09, 0.11);
        this._tone('triangle', 660, 660, 0.09, 0.11, 0.08);
        this._tone('triangle', 990, 990, 0.2, 0.11, 0.16);
        break;
      case 'step':
        this._tone('triangle', 700, 700, 0.08, 0.09);
        this._tone('triangle', 1050, 1050, 0.14, 0.09, 0.08);
        break;
      case 'ready':
        this._tone('triangle', 660, 660, 0.07, 0.1);
        this._tone('triangle', 880, 880, 0.1, 0.1, 0.07);
        break;
      case 'cash':
        this._tone('sine', 1250, 1700, 0.09, 0.05 * vol);
        break;
      case 'alert':
        this._tone('square', 620, 620, 0.12, 0.1);
        this._tone('square', 470, 470, 0.16, 0.1, 0.14);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this._tone('triangle', f, f, 0.3, 0.14, i * 0.14));
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) => this._tone('sawtooth', f, f * 0.97, 0.35, 0.09, i * 0.18));
        break;
    }
  }
}
const MUSIC_LEVEL = 0.2; // la musica resta sotto gli effetti
const GAPS = {
  mitra: 0.06,
  supermitra: 0.05,
  laser: 0.19,
  cannone: 0.09,
  missili: 0.12,
  lanciamissili: 0.12,
  lame: 0.09,
  centro: 0.09,
  torretta: 0.09,
  hit: 0.07,
  boom: 0.08,
  boomBig: 0.2,
  cash: 0.15,
  alert: 4,
  ready: 0.3,
};
