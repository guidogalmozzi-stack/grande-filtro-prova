// Progetto Mech - musica di sottofondo.
// Per ora è generata dal codice con WebAudio: un brano calmo per quando si costruisce, a cui si aggiunge
// uno strato più teso durante i combattimenti. Le melodie sono composte al momento, quindi il giro
// completo (circa cinque minuti) non si ripete mai uguale.
//
// Per usare brani veri (MP3) al posto di questa musica basta indicarli qui sotto: il resto del gioco
// conosce solo start(), stop() e setIntensity().
export const TRACKS = { calm: null, tense: null }; // es. { calm: 'audio/calma.mp3', tense: 'audio/battaglia.mp3' }

const BPM = 76,
  STEP = 60 / BPM / 2; // un passo = una croma
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
// accordi in re minore: fondamentale (nota MIDI) e tipo
const CH = {
  Dm: [38, 'm'],
  Gm: [43, 'm'],
  Am: [45, 'm'],
  Bb: [46, 'M'],
  C: [36, 'M'],
  F: [41, 'M'],
  A: [45, 's'],
};
const PROG = {
  A: ['Dm', 'Bb', 'F', 'C'],
  B: ['Dm', 'Gm', 'Bb', 'A'],
  C: ['F', 'C', 'Gm', 'Dm'],
  D: ['Bb', 'C', 'Dm', 'Dm'],
  E: ['Gm', 'Dm', 'Bb', 'Am'],
};
// forma del brano: giro di accordi e strumenti accesi (a = arpeggio, m = melodia, b = basso)
const FORM = [
  ['A', ''],
  ['A', 'a'],
  ['B', 'ab'],
  ['A', 'abm'],
  ['C', 'bm'],
  ['B', 'ab'],
  ['D', 'a'],
  ['E', 'abm'],
  ['A', 'bm'],
  ['C', 'ab'],
  ['E', 'am'],
  ['D', 'b'],
];
const SCALE = [0, 2, 3, 5, 7, 8, 10]; // re minore naturale
const BARS_PER_CHORD = 2,
  STEPS_PER_BAR = 8;

export class Music {
  constructor(sound) {
    this.snd = sound;
    this.playing = false;
    this.timer = 0;
    this.step = 0;
    this.next = 0;
    this.intensity = 0;
    this.seed = (Date.now() % 9973) + 1;
    this.lead = 74;
    this.files = null;
  }
  rnd() {
    // piccolo generatore di numeri casuali, indipendente da quello della partita
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  start() {
    const c = this.snd.ctx;
    if (!c || this.playing) return;
    this.playing = true;
    this.out = c.createGain();
    this.out.gain.value = 1;
    this.out.connect(this.snd.musicBus);
    if (TRACKS.calm) {
      this._startFiles();
      return;
    }
    // eco leggera per arpeggio e melodia
    this.delay = c.createDelay(1.5);
    this.delay.delayTime.value = STEP * 3;
    const fb = c.createGain();
    fb.gain.value = 0.32;
    const wet = c.createGain();
    wet.gain.value = 0.35;
    this.delay.connect(fb);
    fb.connect(this.delay);
    this.delay.connect(wet);
    wet.connect(this.out);
    this.tense = c.createGain();
    this.tense.gain.value = 0;
    this.tense.connect(this.out);
    this.padFilter = c.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 650;
    this.padFilter.connect(this.out);
    this.step = 0;
    this.next = c.currentTime + 0.15;
    this.timer = setInterval(() => this._tick(), 110);
  }
  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    const c = this.snd.ctx,
      o = this.out;
    o.gain.setTargetAtTime(0, c.currentTime, 0.2);
    setTimeout(() => {
      try {
        o.disconnect();
      } catch (e) {
        /* già staccato */
      }
    }, 1200);
    if (this.files) {
      for (const s of this.files.src) {
        try {
          s.stop(c.currentTime + 1);
        } catch (e) {
          /* già fermo */
        }
      }
      this.files = null;
    }
  }
  // 0 = calma, 1 = battaglia
  setIntensity(x) {
    if (!this.playing || Math.abs(x - this.intensity) < 0.01) return;
    this.intensity = x;
    const t = this.snd.ctx.currentTime;
    if (this.files) {
      this.files.gCalm.gain.setTargetAtTime(1 - x * 0.8, t, 1.2);
      this.files.gTense.gain.setTargetAtTime(x, t, 1.2);
      return;
    }
    this.tense.gain.setTargetAtTime(x, t, 1.4);
    this.padFilter.frequency.setTargetAtTime(650 + x * 500, t, 1.4);
  }

  _tick() {
    const c = this.snd.ctx;
    if (!c || c.state !== 'running') return;
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.1; // dopo una sospensione si riparte da adesso
    while (this.next < c.currentTime + 0.45) {
      this._step(this.step, this.next);
      this.step++;
      this.next += STEP;
    }
  }

  _env(node, t, a, hold, r, vol) {
    const g = this.snd.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    node.connect(g);
    return g;
  }
  _osc(type, freq, t, dur, detune = 0) {
    const o = this.snd.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }
  _chordNotes(name) {
    const [root, kind] = CH[name];
    return [root, root + (kind === 'M' ? 4 : kind === 's' ? 5 : 3), root + 7];
  }

  _step(n, t) {
    const perChord = BARS_PER_CHORD * STEPS_PER_BAR,
      perSection = perChord * 4;
    const sec = FORM[Math.floor(n / perSection) % FORM.length];
    const k = n % perSection,
      ci = Math.floor(k / perChord),
      s = k % perChord,
      inBar = s % STEPS_PER_BAR;
    const name = PROG[sec[0]][ci],
      notes = this._chordNotes(name),
      flags = sec[1];
    const c = this.snd.ctx;
    if (s === 0) {
      // tappeto: tre voci morbide per tutta la durata dell'accordo
      const dur = perChord * STEP;
      for (let i = 0; i < 3; i++) {
        const f = midi(notes[i] + 12 + (i === 1 ? 12 : 0));
        for (const det of [-7, 7]) {
          const o = this._osc('sawtooth', f, t, dur + 1.2, det);
          this._env(o, t, 1.3, dur - 1.6, 1.4, 0.05).connect(this.padFilter);
        }
      }
    }
    if (flags.includes('b') && (inBar === 0 || inBar === 5)) {
      // basso
      const o = this._osc('triangle', midi(notes[0]), t, STEP * 3);
      this._env(o, t, 0.02, STEP * 1.6, 0.5, 0.2).connect(this.out);
    }
    if (flags.includes('a') && this.rnd() < 0.78) {
      // arpeggio
      const up = [0, 1, 2, 1, 2, 0, 1, 2][inBar];
      const o = this._osc('triangle', midi(notes[up] + 24 + (inBar === 4 ? 12 : 0)), t, 0.4);
      const g = this._env(o, t, 0.008, 0.03, 0.32, 0.07);
      g.connect(this.out);
      g.connect(this.delay);
    }
    if (flags.includes('m') && inBar % 2 === 0 && this.rnd() < 0.62) {
      // melodia: passi vicini, attratta dalle note dell'accordo
      let nt = this.lead + Math.round((this.rnd() - 0.5) * 4);
      if (inBar === 0) nt = notes[Math.floor(this.rnd() * 3)] + 36;
      while (nt > 84) nt -= 12;
      while (nt < 69) nt += 12;
      // riporta la nota nella scala
      const rel = (((nt - 62) % 12) + 12) % 12;
      let best = 0,
        bd = 99;
      for (const sc of SCALE) {
        const d = Math.abs(sc - rel);
        if (d < bd) {
          bd = d;
          best = sc;
        }
      }
      nt += best - rel;
      this.lead = nt;
      const len = STEP * (this.rnd() < 0.4 ? 4 : 2);
      const o = this._osc('sine', midi(nt), t, len + 0.5),
        o2 = this._osc('triangle', midi(nt), t, len + 0.5, 5);
      const g = this._env(o, t, 0.04, len * 0.6, 0.5, 0.075),
        g2 = this._env(o2, t, 0.04, len * 0.6, 0.4, 0.02);
      g.connect(this.out);
      g.connect(this.delay);
      g2.connect(this.out);
    }
    // ---- strato teso (si sente solo durante i combattimenti)
    const o = this._osc('sawtooth', midi(notes[0] + (inBar === 6 ? 12 : 0)), t, STEP);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    this._env(o, t, 0.01, STEP * 0.35, 0.12, 0.2).connect(lp);
    lp.connect(this.tense);
    if (inBar % 4 === 0 || inBar === 3) {
      // colpo di tamburo
      const d = c.createOscillator();
      d.frequency.setValueAtTime(105, t);
      d.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      d.start(t);
      d.stop(t + 0.25);
      this._env(d, t, 0.004, 0.02, 0.18, inBar === 3 ? 0.22 : 0.4).connect(this.tense);
    }
    if (inBar % 2 === 1 && this.snd.noise) {
      // fruscio sui tempi deboli
      const h = c.createBufferSource();
      h.buffer = this.snd.noise;
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6000;
      h.connect(hp);
      h.start(t, this.rnd() * 0.5);
      h.stop(t + 0.08);
      this._env(hp, t, 0.002, 0.01, 0.05, 0.1).connect(this.tense);
    }
  }

  // ---- brani da file (non usati finché TRACKS è vuoto)
  _startFiles() {
    const c = this.snd.ctx;
    const f = (this.files = { src: [], gCalm: c.createGain(), gTense: c.createGain() });
    f.gCalm.connect(this.out);
    f.gTense.gain.value = 0;
    f.gTense.connect(this.out);
    const load = (url, gain) =>
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((b) => c.decodeAudioData(b))
        .then((buf) => {
          if (this.files !== f) return;
          const s = c.createBufferSource();
          s.buffer = buf;
          s.loop = true;
          s.connect(gain);
          s.start();
          f.src.push(s);
        })
        .catch(() => {});
    load(TRACKS.calm, f.gCalm);
    if (TRACKS.tense) load(TRACKS.tense, f.gTense);
  }
}
