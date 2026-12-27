// Progetto Mech - suoni generati al momento con WebAudio (nessun file audio).
// L'audio parte solo dopo il primo tocco, come richiedono i browser dei telefoni.

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.last = {}; this.noise = null; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.5;
      const comp = this.ctx.createDynamicsCompressor(); this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, len, len), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    } catch (e) { this.ctx = null; }
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }

  _tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  _noise(dur, vol, f0, f1, q = 1, type = 'lowpass') {
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  // vol: 0..1 secondo la distanza dal centro della visuale
  play(name, vol = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running' || vol <= 0.02) return;
    const now = this.ctx.currentTime, gap = GAPS[name] || 0.05;
    if (now - (this.last[name] || 0) < gap) return;
    this.last[name] = now;
    switch (name) {
      case 'mitra': this._noise(0.05, 0.22 * vol, 2600, 900, 1.5, 'bandpass'); this._tone('square', 190, 90, 0.04, 0.07 * vol); break;
      case 'laser': this._tone('sawtooth', 1500, 320, 0.16, 0.09 * vol); this._tone('sine', 2200, 600, 0.12, 0.06 * vol); break;
      case 'cannone': this._noise(0.22, 0.4 * vol, 900, 120); this._tone('sine', 150, 45, 0.2, 0.3 * vol); break;
      case 'missili': this._noise(0.4, 0.2 * vol, 500, 2400, 2, 'bandpass'); break;
      case 'centro': case 'torretta': this._noise(0.07, 0.26 * vol, 1800, 500, 1.2, 'bandpass'); this._tone('square', 140, 70, 0.06, 0.09 * vol); break;
      case 'hit': this._noise(0.12, 0.2 * vol, 1400, 200); break;
      case 'boom': this._noise(0.5, 0.5 * vol, 1100, 70); this._tone('sine', 110, 32, 0.4, 0.4 * vol); break;
      case 'boomBig': this._noise(1.1, 0.7 * vol, 900, 45); this._tone('sine', 85, 26, 0.9, 0.55 * vol); break;
      case 'click': this._tone('square', 880, 660, 0.04, 0.06); break;
      case 'order': this._tone('triangle', 520, 700, 0.07, 0.09); break;
      case 'error': this._tone('square', 200, 140, 0.14, 0.09); break;
      case 'place': this._noise(0.2, 0.25, 500, 100); this._tone('sine', 140, 60, 0.15, 0.2); break;
      case 'built': this._tone('triangle', 520, 520, 0.1, 0.12); this._tone('triangle', 780, 780, 0.16, 0.12, 0.09); break;
      case 'ready': this._tone('triangle', 660, 660, 0.07, 0.1); this._tone('triangle', 880, 880, 0.1, 0.1, 0.07); break;
      case 'cash': this._tone('sine', 1250, 1700, 0.09, 0.05 * vol); break;
      case 'alert': this._tone('square', 620, 620, 0.12, 0.1); this._tone('square', 470, 470, 0.16, 0.1, 0.14); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this._tone('triangle', f, f, 0.3, 0.14, i * 0.14)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => this._tone('sawtooth', f, f * 0.97, 0.35, 0.09, i * 0.18)); break;
    }
  }
}
const GAPS = { mitra: 0.06, laser: 0.08, cannone: 0.09, missili: 0.12, centro: 0.09, torretta: 0.09, hit: 0.07, boom: 0.08, boomBig: 0.2, cash: 0.15, alert: 4, ready: 0.3 };
