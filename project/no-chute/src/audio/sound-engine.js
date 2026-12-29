// Procedural Web Audio engine (zero external audio files, zero sharp hiss):
// - Original warm low strings + piano score that STOPS INSTANTLY at the catch!
// - Deep wind strictly low-pass filtered below 1.2 kHz (ducks inside Fjord waterfall)
// - Rhythmic wingsuit drumming driven by real airspeed & proximity
// - Subtle breath + deep heartbeat ramping up near the ground (< 250 m AGL)
// - Soft two-note pack call panned toward the pack, faster when closer
// - Buckle click-click, ONE rich full chord when canopy opens, landing steps & propwash flyby.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.windGain = null;
    this.windFilter = null;
    this.drumGain = null;
    this.drumFilter = null;
    this.muted = false;
    this.volume = 0.75;
    this.unlocked = false;

    this.musicPlaying = false;
    this.musicTimer = 0;
    this.chordIndex = 0;
    this.callTimer = 0;
    this.heartTimer = 0;
    this.drumPhase = 0;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.42;
      this.musicBus.connect(this.master);

      this._setupWind();
      this.unlocked = true;
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  _setupWind() {
    const ctx = this.ctx;
    // Brown-ish noise buffer (strictly warm, zero sharp hiss!)
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.032 * white) / 1.032;
      data[i] = last * 3.1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    // Deep wind filter strictly rolled off below 1100 Hz
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 260;
    this.windFilter.Q.value = 0.7;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();

    // Suit cloth drumming layer
    const dSrc = ctx.createBufferSource();
    dSrc.buffer = buf;
    dSrc.loop = true;
    this.drumFilter = ctx.createBiquadFilter();
    this.drumFilter.type = 'bandpass';
    this.drumFilter.frequency.value = 140;
    this.drumFilter.Q.value = 1.6;
    this.drumGain = ctx.createGain();
    this.drumGain.gain.value = 0;
    dSrc.connect(this.drumFilter).connect(this.drumGain).connect(this.master);
    dSrc.start();
  }

  startMusic() {
    this.musicPlaying = true;
    this.musicTimer = 0;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicBus.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.25);
    }
  }

  stopMusicInstant() {
    this.musicPlaying = false;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicBus.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    }
  }

  _playStringAndPiano(freqs) {
    if (!this.ctx || !this.musicPlaying) return;
    const now = this.ctx.currentTime;
    // Low bowed warm string pad
    const str = this.ctx.createOscillator();
    str.type = 'sawtooth';
    str.frequency.value = freqs[0] * 0.5;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
    str.connect(lp).connect(g).connect(this.musicBus);
    str.start(now);
    str.stop(now + 3.3);

    // Gentle piano arpeggio
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const pg = this.ctx.createGain();
      const t0 = now + idx * 0.42;
      pg.gain.setValueAtTime(0.0001, t0);
      pg.gain.linearRampToValueAtTime(0.18, t0 + 0.03);
      pg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.9);
      osc.connect(pg).connect(this.musicBus);
      osc.start(t0);
      osc.stop(t0 + 2.0);
    });
  }

  playPackCall(pan = 0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      panner.connect(this.master);
    }
    const dest = panner || this.master;

    [523.25, 659.25].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      const t0 = now + i * 0.14;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.075, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      osc.connect(g).connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  playBuckleClick(which = 0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(which === 0 ? 1420 : 1780, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 1100;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(lp).connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // One rich full chord when the canopy opens!
  playCanopyChord() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const chord = [130.81, 196.0, 261.63, 329.63, 392.0, 493.88]; // Cmaj7 lush open bloom
    chord.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, now);
      lp.frequency.exponentialRampToValueAtTime(980, now + 0.35);
      lp.frequency.exponentialRampToValueAtTime(420, now + 3.4);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(i < 2 ? 0.14 : 0.09, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.6);
      osc.connect(lp).connect(g).connect(this.master);
      osc.start(now);
      osc.stop(now + 3.8);
    });
  }

  playHeartbeat() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    [0, 0.21].forEach((delay, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 74 : 58, now + delay);
      osc.frequency.exponentialRampToValueAtTime(36, now + delay + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.17, now + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.18);
      osc.connect(g).connect(this.master);
      osc.start(now + delay);
      osc.stop(now + delay + 0.2);
    });
  }

  update(dt, { speed = 32, proximity = 0, agl = 900, hasPack = false, packDist = 30, packPan = 0, inWaterMute = false, canopyOpen = false, inFlight = false }) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;

    // Update deep wind & suit drumming
    const spdNorm = Math.max(0, Math.min(1, speed / 76));
    const muteFactor = inWaterMute ? 0.16 : 1.0;
    const windVol = inFlight ? (0.08 + spdNorm * 0.42 + proximity * 0.18) * muteFactor * (canopyOpen ? 0.42 : 1.0) : 0.05;
    this.windGain?.gain.setTargetAtTime(windVol, now, 0.08);
    this.windFilter?.frequency.setTargetAtTime(180 + spdNorm * 720 + proximity * 180, now, 0.08);

    this.drumPhase += dt * (10 + spdNorm * 22);
    const flutter = 0.65 + 0.35 * Math.sin(this.drumPhase);
    const drumVol = inFlight && !canopyOpen ? spdNorm * 0.22 * flutter * muteFactor : 0;
    this.drumGain?.gain.setTargetAtTime(drumVol, now, 0.06);

    // Original music progression before catch
    if (this.musicPlaying && inFlight && !hasPack) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        const prog = [
          [146.83, 220.0, 261.63, 329.63], // Dm7
          [130.81, 196.0, 246.94, 293.66], // Cmaj7
          [116.54, 174.61, 220.0, 261.63], // Bbmaj7
          [110.0, 164.81, 196.0, 246.94],  // Am7
        ];
        this._playStringAndPiano(prog[this.chordIndex % prog.length]);
        this.chordIndex += 1;
        this.musicTimer = 2.9;
      }
    }

    // Soft two-note pack beacon call (faster when pack is close)
    if (inFlight && !hasPack && !inWaterMute) {
      this.callTimer -= dt;
      if (this.callTimer <= 0) {
        this.playPackCall(packPan);
        const interval = Math.max(0.45, Math.min(2.1, packDist / 26));
        this.callTimer = interval;
      }
    }

    // Heartbeat ramping up near ground after catch
    if (inFlight && hasPack && !canopyOpen && agl < 260) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.playHeartbeat();
        this.heartTimer = Math.max(0.46, 0.55 + (agl / 260) * 0.55);
      }
    }
  }
}
