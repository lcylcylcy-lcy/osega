import type { SoundPackId } from '../types/rhythm';

class RhythmAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private taikoDonBuf: AudioBuffer | null = null;
  private taikoBigDonBuf: AudioBuffer | null = null;
  private taikoKatBuf: AudioBuffer | null = null;
  private taikoBigKatBuf: AudioBuffer | null = null;
  private taikoBalloonPopBuf: AudioBuffer | null = null;
  private metronomeLowBuf: AudioBuffer | null = null;
  private metronomeHighBuf: AudioBuffer | null = null;
  public masterGain: GainNode | null = null;
  public sfxGain: GainNode | null = null;
  public bgmGain: GainNode | null = null;
  public soundPack: SoundPackId = 'sekai';

  private buildTaikoBuffers(ctx: AudioContext) {
    const sr = ctx.sampleRate;

    // 1. Pre-rendered PCM Don drumhead (normal & big)
    const makeDon = (big: boolean) => {
      const dur = big ? 0.19 : 0.145;
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const out = buf.getChannelData(0);
      const fStart = big ? 172 : 210;
      const fEnd = big ? 58 : 78;
      let phase = 0;
      // Smooth one-pole bandpass-like noise transient
      let lp = 0;
      let hp = 0;
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const p = Math.min(1, t / (big ? 0.13 : 0.095));
        const freq = fStart * Math.pow(fEnd / fStart, p);
        phase += (2 * Math.PI * freq) / sr;
        const bodyEnv = Math.exp(-t / (big ? 0.068 : 0.048));
        const attack = Math.min(1, t / 0.0015);
        const body = Math.sin(phase) * bodyEnv * attack * (big ? 0.88 : 0.72);
        // Subtle wooden bachi skin slap
        const nRaw = Math.random() * 2 - 1;
        lp += (nRaw - lp) * (big ? 0.12 : 0.16);
        hp = lp - prev;
        prev = lp;
        const slapEnv = Math.exp(-t / 0.014);
        const slap = hp * slapEnv * (big ? 1.55 : 1.25);
        out[i] = Math.max(-0.98, Math.min(0.98, body + slap));
      }
      return buf;
    };

    // 2. Pre-rendered PCM Kat wooden rim clack (normal & big)
    const makeKat = (big: boolean) => {
      const dur = big ? 0.095 : 0.075;
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const out = buf.getChannelData(0);
      const fStart = big ? 1080 : 1360;
      const fEnd = big ? 390 : 510;
      let phase = 0;
      let phase2 = 0;
      let prevN = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const p = Math.min(1, t / 0.042);
        const freq = fStart * Math.pow(fEnd / fStart, p);
        phase += (2 * Math.PI * freq) / sr;
        phase2 += (2 * Math.PI * freq * 1.92) / sr;
        const env = Math.exp(-t / (big ? 0.025 : 0.019));
        const attack = Math.min(1, t / 0.0008);
        const wood = (Math.sin(phase) * 0.65 + Math.sin(phase2) * 0.25) * env * attack * (big ? 0.68 : 0.54);
        const nRaw = Math.random() * 2 - 1;
        const hp = nRaw - prevN * 0.72;
        prevN = nRaw;
        const crackEnv = Math.exp(-t / 0.01);
        const crack = hp * crackEnv * (big ? 0.34 : 0.26);
        out[i] = Math.max(-0.98, Math.min(0.98, wood + crack));
      }
      return buf;
    };

    // 3. Balloon pop chime arpeggio PCM
    const makeBalloonPop = () => {
      const dur = 0.26;
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const out = buf.getChannelData(0);
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const startIdx = Math.floor(idx * 0.022 * sr);
        for (let i = startIdx; i < len; i++) {
          const lt = (i - startIdx) / sr;
          if (lt > 0.16) break;
          const env = Math.exp(-lt / 0.045) * Math.min(1, lt / 0.002);
          out[i] = Math.max(-0.98, Math.min(0.98, out[i] + Math.sin(2 * Math.PI * freq * lt) * env * 0.26));
        }
      });
      return buf;
    };

    // 4. Metronome wood-block ticks for offset calibrator
    const makeTick = (high: boolean) => {
      const dur = 0.055;
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const out = buf.getChannelData(0);
      const freq = high ? 1320 : 880;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t / 0.012) * Math.min(1, t / 0.0008);
        out[i] = Math.sin(2 * Math.PI * freq * t) * env * (high ? 0.55 : 0.42);
      }
      return buf;
    };

    this.taikoDonBuf = makeDon(false);
    this.taikoBigDonBuf = makeDon(true);
    this.taikoKatBuf = makeKat(false);
    this.taikoBigKatBuf = makeKat(true);
    this.taikoBalloonPopBuf = makeBalloonPop();
    this.metronomeLowBuf = makeTick(false);
    this.metronomeHighBuf = makeTick(true);
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.72;
      this.bgmGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.72;
      this.sfxGain.connect(this.masterGain);

      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 0.14);
      const buffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.022));
      }
      this.noiseBuffer = buffer;
      this.buildTaikoBuffers(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public async decodeAudio(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    const copy = arrayBuffer.slice(0);
    return new Promise<AudioBuffer>((resolve, reject) => {
      const maybePromise = ctx.decodeAudioData(
        copy,
        (decoded) => resolve(decoded),
        (err) => {
          reject(
            new Error(
              err instanceof Error && err.message
                ? `音訊解碼失敗：${err.message}`
                : '無法解碼此音訊格式（部分行動裝置瀏覽器不支援 .ogg，建議改用 .mp3 / .m4a / .wav）'
            )
          );
        }
      );
      if (maybePromise && typeof (maybePromise as Promise<AudioBuffer>).then === 'function') {
        void (maybePromise as Promise<AudioBuffer>).then(resolve, (err) => {
          reject(
            new Error(
              err instanceof Error && err.message
                ? `音訊解碼失敗：${err.message}`
                : '無法解碼此音訊格式（部分行動裝置瀏覽器不支援 .ogg，建議改用 .mp3 / .m4a / .wav）'
            )
          );
        });
      }
    });
  }

  public playOsuHit(hitSound = 0) {
    if (this.soundPack === 'sekai') {
      this.playSekaiTap(Boolean(hitSound & 2));
      return;
    }
    if (this.soundPack === 'synth') {
      this.playSynthTap(Boolean(hitSound & 2));
      return;
    }

    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.065);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.075);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = hitSound & 8 ? 3200 : 1800;
      filter.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(hitSound & 8 ? 0.35 : 0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.06);
    }

    if (hitSound & 2) {
      const wOsc = ctx.createOscillator();
      const wGain = ctx.createGain();
      wOsc.type = 'triangle';
      wOsc.frequency.setValueAtTime(1320, now);
      wOsc.frequency.exponentialRampToValueAtTime(1760, now + 0.08);
      wGain.gain.setValueAtTime(0.14, now);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      wOsc.connect(wGain);
      wGain.connect(this.sfxGain);
      wOsc.start(now);
      wOsc.stop(now + 0.095);
    }
  }

  public playSekaiTap(critical = false) {
    if (this.soundPack === 'synth') {
      this.playSynthTap(critical);
      return;
    }
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    // Crisp transient pop + bright harmonic snap
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = critical ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(critical ? 1560 : 1080, now);
    osc.frequency.exponentialRampToValueAtTime(critical ? 780 : 440, now + 0.052);
    gain.gain.setValueAtTime(critical ? 0.36 : 0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.062);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 2400;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.032);
    }

    if (critical) {
      // Twin-bell shimmer for SEKAI Critical note
      [2093, 2793].forEach((freq, i) => {
        const shimmer = ctx.createOscillator();
        const sGain = ctx.createGain();
        shimmer.type = 'sine';
        shimmer.frequency.setValueAtTime(freq, now + i * 0.012);
        shimmer.frequency.exponentialRampToValueAtTime(freq * 1.15, now + 0.11);
        sGain.gain.setValueAtTime(0.14, now + i * 0.012);
        sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        shimmer.connect(sGain);
        sGain.connect(this.sfxGain!);
        shimmer.start(now + i * 0.012);
        shimmer.stop(now + 0.125);
      });
    }
  }

  private playSynthTap(critical = false) {
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(critical ? 1320 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.06);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 3200;
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playSekaiFlick(critical = false) {
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(critical ? 920 : 640, now);
    osc.frequency.exponentialRampToValueAtTime(critical ? 2600 : 1900, now + 0.075);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 700;

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.095);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      noise.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.07);
    }
  }

  public playTick() {
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.025);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playEmptyTap(engine: 'sekai' | 'osu' = 'sekai') {
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    // Subtle dry muted keycap/glass touch sound: clearly distinct from bright hit SFX and miss buzz
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(engine === 'sekai' ? 370 : 270, now);
    osc.frequency.exponentialRampToValueAtTime(engine === 'sekai' ? 175 : 125, now + 0.032);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.04);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.055, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.025);
    }
  }

  public playCountdownBeep(isGo = false) {
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 1318.5 : 880, now);
    gain.gain.setValueAtTime(isGo ? 0.2 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.16 : 0.11));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.17 : 0.12));
  }

  public playMiss() {
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.125);
  }

  private playBufferImmediate(buf: AudioBuffer | null, gainScale = 1, atTime?: number) {
    const ctx = this.ensureContext();
    if (!this.sfxGain || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (gainScale === 1) {
      src.connect(this.sfxGain);
    } else {
      const g = ctx.createGain();
      g.gain.value = gainScale;
      src.connect(g);
      g.connect(this.sfxGain);
    }
    src.start(atTime ?? ctx.currentTime);
  }

  public playTaikoDon(big = false) {
    this.ensureContext();
    this.playBufferImmediate(big ? this.taikoBigDonBuf : this.taikoDonBuf, big ? 1.1 : 1);
  }

  public playTaikoKat(big = false) {
    this.ensureContext();
    this.playBufferImmediate(big ? this.taikoBigKatBuf : this.taikoKatBuf, big ? 1.05 : 1);
  }

  public playTaikoBalloonPop() {
    this.ensureContext();
    this.playBufferImmediate(this.taikoBalloonPopBuf, 1);
  }

  public playMetronomeClick(accent = false, atTime?: number) {
    this.ensureContext();
    this.playBufferImmediate(accent ? this.metronomeHighBuf : this.metronomeLowBuf, 1, atTime);
  }
}

export const rhythmAudio = new RhythmAudioEngine();
