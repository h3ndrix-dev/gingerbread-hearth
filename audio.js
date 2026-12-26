// Procedural Web Audio API hearth fire synthesizer (zero external audio files)
export class HearthAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = false;
    this.intensity = 0.58; // 0..1 oven intensity
    this.volume = 0.72;
    this.isReady = false;

    this.rumbleGain = null;
    this.rumbleFilter = null;
    this.roarGain = null;
    this.roarFilter = null;
    this.steamGain = null;
    this.windGain = null;
    this.stirBoost = 0;

    this._crackleTimer = null;
    this._popTimer = null;
    this._stirTimer = null;
  }

  _ensureContext() {
    if (this.isReady) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.0001;

    // Gentle compressor so pops & crackles stay warm and never clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 24;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.16;

    this.master.connect(comp);
    comp.connect(ctx.destination);

    // Pre-generate 4-second brown & pink noise buffers
    const brownBuf = this._makeBrownNoise(4);
    const pinkBuf = this._makePinkNoise(4);
    this._whiteBuf = this._makeWhiteNoise(1.5);

    // 1. Deep brick-oven rumble (lowpass brown noise + slow breathing LFO)
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = brownBuf;
    rumbleSrc.loop = true;

    this.rumbleFilter = ctx.createBiquadFilter();
    this.rumbleFilter.type = 'lowpass';
    this.rumbleFilter.frequency.value = 145;
    this.rumbleFilter.Q.value = 0.9;

    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0.22;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.21;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 38;
    lfo.connect(lfoGain);
    lfoGain.connect(this.rumbleFilter.frequency);
    lfo.start();

    rumbleSrc.connect(this.rumbleFilter);
    this.rumbleFilter.connect(this.rumbleGain);
    this.rumbleGain.connect(this.master);
    rumbleSrc.start();

    // 2. Mid-range hearth convection flame roar (bandpass pink noise + subtle swell)
    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = pinkBuf;
    roarSrc.loop = true;

    this.roarFilter = ctx.createBiquadFilter();
    this.roarFilter.type = 'bandpass';
    this.roarFilter.frequency.value = 440;
    this.roarFilter.Q.value = 0.7;

    this.roarGain = ctx.createGain();
    this.roarGain.gain.value = 0.08;

    const roarLfo = ctx.createOscillator();
    roarLfo.type = 'sine';
    roarLfo.frequency.value = 0.37;
    const roarLfoGain = ctx.createGain();
    roarLfoGain.gain.value = 110;
    roarLfo.connect(roarLfoGain);
    roarLfoGain.connect(this.roarFilter.frequency);
    roarLfo.start();

    roarSrc.connect(this.roarFilter);
    this.roarFilter.connect(this.roarGain);
    this.roarGain.connect(this.master);
    roarSrc.start();

    // 3. Soft baking-oven steam whisper (scales up smoothly above ~35% intensity)
    const steamSrc = ctx.createBufferSource();
    steamSrc.buffer = pinkBuf;
    steamSrc.loop = true;

    const steamFilter = ctx.createBiquadFilter();
    steamFilter.type = 'bandpass';
    steamFilter.frequency.value = 2650;
    steamFilter.Q.value = 0.55;

    this.steamGain = ctx.createGain();
    this.steamGain.gain.value = 0.004;

    steamSrc.connect(steamFilter);
    steamFilter.connect(this.steamGain);
    this.steamGain.connect(this.master);
    steamSrc.start();

    // 4. Barely-there muffled winter window breeze
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = brownBuf;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 2.8;

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.09;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 95;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    windLfo.start();

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.028;

    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    windSrc.start();

    this.isReady = true;
    this._applyIntensity();
  }

  _makeWhiteNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _makeBrownNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.028 * white) / 1.028;
      data[i] = last * 3.2;
    }
    return buf;
  }

  _makePinkNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }
    return buf;
  }

  async toggle() {
    if (this.enabled) {
      this.setEnabled(false);
    } else {
      await this.setEnabled(true);
    }
    return this.enabled;
  }

  async setEnabled(on) {
    if (on) {
      this._ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          return false;
        }
      }
      this.enabled = true;
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.volume, now, 0.25);
      this._applyIntensity();
      this._startSchedulers();
    } else {
      this.enabled = false;
      this._stopSchedulers();
      if (this.ctx && this.master) {
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setTargetAtTime(0.0001, now, 0.18);
      }
    }
    return this.enabled;
  }

  setIntensity(val) {
    this.intensity = Math.max(0, Math.min(1, val));
    if (this.isReady) this._applyIntensity();
  }

  _applyIntensity() {
    if (!this.ctx || !this.isReady) return;
    const now = this.ctx.currentTime;
    const t = Math.min(1.25, this.intensity + this.stirBoost);

    this.rumbleGain.gain.setTargetAtTime(0.14 + t * 0.24, now, 0.18);
    this.rumbleFilter.frequency.setTargetAtTime(105 + t * 115, now, 0.2);

    this.roarGain.gain.setTargetAtTime(0.03 + t * 0.13, now, 0.16);
    this.roarFilter.frequency.setTargetAtTime(310 + t * 440, now, 0.18);

    const steamAmt = Math.max(0, t - 0.22);
    this.steamGain.gain.setTargetAtTime(steamAmt * steamAmt * 0.048, now, 0.25);
  }

  _startSchedulers() {
    this._stopSchedulers();
    this._scheduleNextCrackle();
    this._scheduleNextPop();
  }

  _stopSchedulers() {
    if (this._crackleTimer) {
      clearTimeout(this._crackleTimer);
      this._crackleTimer = null;
    }
    if (this._popTimer) {
      clearTimeout(this._popTimer);
      this._popTimer = null;
    }
  }

  _scheduleNextCrackle() {
    if (!this.enabled) return;
    // Higher oven intensity -> much faster crackle cadence
    const rate = 1.6 + Math.min(1.2, this.intensity + this.stirBoost) * 8.5;
    const jitter = 0.25 + Math.random() * 1.45;
    const delayMs = Math.max(28, (1000 / rate) * jitter);

    this._crackleTimer = setTimeout(() => {
      if (!this.enabled) return;
      this._playCrackle(false);
      // Occasional tight double/triple snap cluster
      if (Math.random() < 0.22 + this.intensity * 0.22) {
        setTimeout(() => this.enabled && this._playCrackle(false), 18 + Math.random() * 48);
      }
      this._scheduleNextCrackle();
    }, delayMs);
  }

  _scheduleNextPop() {
    if (!this.enabled) return;
    const minDelay = 1600 - this.intensity * 950;
    const maxDelay = 5200 - this.intensity * 2600;
    const delayMs = minDelay + Math.random() * (maxDelay - minDelay);

    this._popTimer = setTimeout(() => {
      if (!this.enabled) return;
      this._playWoodPop();
      this._scheduleNextPop();
    }, Math.max(450, delayMs));
  }

  _playCrackle(bright = false) {
    if (!this.ctx || !this.enabled || !this._whiteBuf) return;
    const now = this.ctx.currentTime;
    const dur = 0.005 + Math.random() * (bright ? 0.014 : 0.018);

    const src = this.ctx.createBufferSource();
    src.buffer = this._whiteBuf;
    const offset = Math.random() * Math.max(0.1, this._whiteBuf.duration - 0.1);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const baseFreq = bright ? 3000 : 1850;
    bp.frequency.value = baseFreq + Math.random() * (bright ? 4200 : 3200);
    bp.Q.value = 1.6 + Math.random() * 4.2;

    const gain = this.ctx.createGain();
    const amp = (bright ? 0.22 : 0.09 + this.intensity * 0.12) * (0.45 + Math.random() * 0.8);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.0012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (pan) {
      // Slightly left-of-center to match the brick oven hearth!
      pan.pan.value = -0.35 + (Math.random() - 0.5) * 0.48;
      src.connect(bp);
      bp.connect(gain);
      gain.connect(pan);
      pan.connect(this.master);
    } else {
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.master);
    }

    src.start(now, offset, dur + 0.01);
  }

  _playWoodPop() {
    if (!this.ctx || !this.enabled || !this._whiteBuf) return;
    const now = this.ctx.currentTime;

    // Warm hollow woody knock / sap burst
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startFreq = 190 + Math.random() * 240;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52 + Math.random() * 32, now + 0.085);

    const ogain = this.ctx.createGain();
    const oamp = (0.14 + this.intensity * 0.11) * (0.65 + Math.random() * 0.55);
    ogain.gain.setValueAtTime(0.0001, now);
    ogain.gain.linearRampToValueAtTime(oamp, now + 0.0025);
    ogain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = -0.3 + (Math.random() - 0.5) * 0.35;
      osc.connect(ogain);
      ogain.connect(pan);
      pan.connect(this.master);
    } else {
      osc.connect(ogain);
      ogain.connect(this.master);
    }
    osc.start(now);
    osc.stop(now + 0.12);

    // Pair with a sharp high bark snap
    this._playCrackle(true);
    if (Math.random() < 0.6) {
      setTimeout(() => this.enabled && this._playCrackle(true), 12 + Math.random() * 24);
    }
  }

  triggerStir(strength = 1.0) {
    if (!this.enabled || !this.ctx || !this._whiteBuf) return;
    const now = this.ctx.currentTime;

    // Brief warm draft boost
    this.stirBoost = Math.min(0.55, this.stirBoost + 0.35 * strength);
    this._applyIntensity();
    clearTimeout(this._stirTimer);
    this._stirTimer = setTimeout(() => {
      this.stirBoost = 0;
      this._applyIntensity();
    }, 950);

    // Ash-rake brush + flame whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this._whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.42);
    bp.Q.value = 0.9;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18 * strength, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = -0.3;
      src.connect(bp);
      bp.connect(g);
      g.connect(pan);
      pan.connect(this.master);
    } else {
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
    }
    src.start(now, Math.random() * 0.4, 0.5);

    // Flurry of bright stirred-ember snaps
    const count = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        if (this.enabled) this._playCrackle(true);
      }, i * (28 + Math.random() * 44));
    }
  }
}
