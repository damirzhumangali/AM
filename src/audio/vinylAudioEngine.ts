import type { SynthPreset, Track, TurntableSpeed } from '../types/vinyl';

const MIDI_TO_HZ = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/**
 * Self-contained Web Audio API vinyl turntable sound engine.
 * Combines tactile mechanical/vinyl foley, continuous warm vinyl surface noise,
 * custom HTML5 audio playback (with real 33/45 RPM pitch+speed shifting),
 * and a multi-voice analog synthesizer for every built-in album track.
 */
class VinylAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private crackleGain: GainNode | null = null;
  private crackleSource: AudioBufferSourceNode | null = null;
  private vinylNoiseBuffer: AudioBuffer | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;

  private audioElement: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private currentAudioUrl: string | null = null;
  private usingDirectVolume = false;
  private pendingSeekSeconds: number | null = null;
  private realAudioFailed = false;

  private isPlaying = false;
  private isNeedleOnRecord = false;
  private volume = 0.72;
  private isMuted = false;
  private rpm: TurntableSpeed = 33;
  private crackleEnabled = true;

  private currentTrack: Track | null = null;
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private barIndex = 0;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      // Master dynamics & warm analog vinyl voicing
      const lowShelf = this.ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 150;
      lowShelf.gain.value = 2.4;

      const highRoll = this.ctx.createBiquadFilter();
      highRoll.type = 'lowpass';
      highRoll.frequency.value = 10500;
      highRoll.Q.value = 0.5;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.volume;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.9;

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createRoomImpulse(this.ctx, 1.5, 2.6);
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.24;

      this.crackleGain = this.ctx.createGain();
      this.crackleGain.gain.value = 0;

      this.musicBus.connect(lowShelf);
      this.musicBus.connect(this.reverbSend);
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(lowShelf);

      lowShelf.connect(highRoll);
      highRoll.connect(compressor);
      this.crackleGain.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.vinylNoiseBuffer = this.createVinylSurfaceBuffer(this.ctx);
      this.distortionCurve = this.createWarmSaturationCurve(28);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createRoomImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    return impulse;
  }

  private createVinylSurfaceBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.055;
        b1 = 0.963 * b1 + white * 0.14;
        b2 = 0.57 * b2 + white * 0.25;
        let sample = (b0 + b1 + b2) * 0.014;
        // Occasional gentle dust crackles
        if (Math.random() < 0.00055) {
          sample += (Math.random() * 2 - 1) * 0.22;
        } else if (Math.random() < 0.0022) {
          sample += (Math.random() * 2 - 1) * 0.045;
        }
        data[i] = sample;
      }
    }
    return buffer;
  }

  private createWarmSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
    const curve = new Float32Array(buffer);
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; ++i) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  private getSpeedRatio(): number {
    return this.rpm === 45 ? 45 / 33.3333 : 1;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain) {
      const target = this.isMuted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
    if (this.audioElement && this.usingDirectVolume) {
      this.audioElement.volume = this.isMuted ? 0 : this.volume;
    }
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.ctx && this.masterGain) {
      const target = this.isMuted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
    if (this.audioElement && this.usingDirectVolume) {
      this.audioElement.volume = this.isMuted ? 0 : this.volume;
    }
  }

  public setSpeed(rpm: TurntableSpeed) {
    this.rpm = rpm;
    if (this.audioElement) {
      this.applyPlaybackRate(this.audioElement);
    }
  }

  public setCrackleEnabled(enabled: boolean) {
    this.crackleEnabled = enabled;
    this.updateCrackleState();
  }

  private applyPlaybackRate(el: HTMLAudioElement) {
    const rate = this.getSpeedRatio();
    el.playbackRate = rate;
    el.preservesPitch = false;
    (el as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = false;
  }

  private updateCrackleState() {
    if (!this.ctx || !this.crackleGain) return;
    const shouldSound = this.isPlaying && this.isNeedleOnRecord && this.crackleEnabled;
    if (shouldSound && !this.crackleSource && this.vinylNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.vinylNoiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850;
      filter.Q.value = 0.65;

      src.connect(filter);
      filter.connect(this.crackleGain);
      src.start();
      this.crackleSource = src;
    }
    this.crackleGain.gain.setTargetAtTime(shouldSound ? 0.55 : 0, this.ctx.currentTime, 0.08);
  }

  public playButtonClick() {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.024);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  public playRecordPlace() {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playNeedleDrop() {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;

    // Warm low-end cartridge touch thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(84, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.11);
    thumpGain.gain.setValueAtTime(0.28, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thump.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.14);

    // Groove entry scuff burst
    const len = Math.floor(ctx.sampleRate * 0.16);
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1600;
    bp.Q.value = 0.8;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
  }

  public playNeedleLift() {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.045);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public start(track: Track, currentTimeSeconds: number, needleOnRecord: boolean) {
    const ctx = this.ensureContext();
    this.currentTrack = track;
    this.isPlaying = true;
    this.isNeedleOnRecord = needleOnRecord;
    this.updateCrackleState();

    // Stop any previous audio first without resetting isPlaying
    this.stopSynthScheduler();

    if (track.audioUrl) {
      this.startCustomAudio(track.audioUrl, currentTimeSeconds, ctx);
    } else {
      this.stopCustomAudio();
      if (needleOnRecord) {
        this.startSynthScheduler(currentTimeSeconds);
      }
    }
  }

  public pause() {
    this.isPlaying = false;
    this.updateCrackleState();
    this.stopSynthScheduler();
    if (this.audioElement && !this.audioElement.paused) {
      this.audioElement.pause();
    }
  }

  public syncNeedleState(needleOnRecord: boolean, track: Track | null, currentTimeSeconds: number) {
    this.isNeedleOnRecord = needleOnRecord;
    this.updateCrackleState();
    if (this.isPlaying && needleOnRecord && track) {
      if (track.audioUrl) {
        const ctx = this.ensureContext();
        this.startCustomAudio(track.audioUrl, currentTimeSeconds, ctx);
      } else if (this.schedulerTimer === null) {
        this.currentTrack = track;
        this.startSynthScheduler(currentTimeSeconds);
      }
    } else if (!needleOnRecord) {
      this.stopSynthScheduler();
      if (this.audioElement && !this.audioElement.paused) {
        this.audioElement.pause();
      }
    }
  }

  public seek(seconds: number) {
    if (this.currentTrack?.audioUrl && this.audioElement && !this.realAudioFailed) {
      if (this.audioElement.readyState >= 1) {
        const dur = Number.isFinite(this.audioElement.duration) ? this.audioElement.duration : seconds;
        this.audioElement.currentTime = Math.max(0, Math.min(seconds, dur));
        this.pendingSeekSeconds = null;
      } else {
        this.pendingSeekSeconds = Math.max(0, seconds);
      }
    } else if (this.currentTrack) {
      const preset = this.currentTrack.synthPreset;
      const stepDur = 60 / (preset.bpm * this.getSpeedRatio()) / 4;
      const totalSteps = Math.floor(seconds / stepDur);
      this.stepIndex = totalSteps % 16;
      this.barIndex = Math.floor(totalSteps / 16);
    }
  }

  public getRealAudioClock(): {
    active: boolean;
    currentTime: number;
    duration: number | null;
    ended: boolean;
    paused: boolean;
  } {
    if (
      this.currentTrack?.audioUrl &&
      this.audioElement &&
      !this.realAudioFailed
    ) {
      const dur =
        Number.isFinite(this.audioElement.duration) && this.audioElement.duration > 0
          ? this.audioElement.duration
          : null;
      return {
        active: true,
        currentTime: this.audioElement.currentTime || 0,
        duration: dur,
        ended: this.audioElement.ended,
        paused: this.audioElement.paused,
      };
    }
    return {
      active: false,
      currentTime: 0,
      duration: null,
      ended: false,
      paused: true,
    };
  }

  private startCustomAudio(url: string, startAt: number, ctx: AudioContext) {
    if (!this.musicBus) return;
    if (!this.audioElement || this.currentAudioUrl !== url) {
      this.stopCustomAudio();
      this.realAudioFailed = false;
      this.pendingSeekSeconds = startAt > 0.2 ? startAt : null;

      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.src = url;
      el.loop = false;
      this.audioElement = el;
      this.currentAudioUrl = url;

      el.addEventListener('loadedmetadata', () => {
        if (this.audioElement !== el) return;
        this.applyPlaybackRate(el);
        if (this.pendingSeekSeconds !== null) {
          const maxDur = Number.isFinite(el.duration) ? el.duration : this.pendingSeekSeconds;
          el.currentTime = Math.max(0, Math.min(this.pendingSeekSeconds, maxDur));
          this.pendingSeekSeconds = null;
        }
      });

      el.addEventListener('error', () => {
        if (this.audioElement !== el) return;
        this.realAudioFailed = true;
        if (this.isPlaying && this.isNeedleOnRecord && this.currentTrack) {
          this.startSynthScheduler(startAt);
        }
      });

      try {
        this.mediaSource = ctx.createMediaElementSource(el);
        this.mediaSource.connect(this.musicBus);
        this.usingDirectVolume = false;
      } catch {
        this.usingDirectVolume = true;
        el.volume = this.isMuted ? 0 : this.volume;
      }
    }

    this.applyPlaybackRate(this.audioElement);
    if (
      this.audioElement.readyState >= 1 &&
      (startAt === 0 || Math.abs(this.audioElement.currentTime - startAt) > 0.08)
    ) {
      const dur = Number.isFinite(this.audioElement.duration) ? this.audioElement.duration : startAt;
      this.audioElement.currentTime = Math.max(0, Math.min(startAt, dur));
    } else if (startAt > 0.08 && this.audioElement.readyState === 0) {
      this.pendingSeekSeconds = startAt;
    } else if (startAt === 0 && this.audioElement.readyState === 0) {
      this.pendingSeekSeconds = 0;
    }

    if (this.isNeedleOnRecord && this.isPlaying) {
      const activeEl = this.audioElement;
      void activeEl.play().catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // If CORS or playback blocked, retry cleanly without crossOrigin
        if (this.audioElement === activeEl && activeEl.crossOrigin) {
          this.stopCustomAudio();
          const fallbackEl = new Audio(url);
          fallbackEl.preload = 'auto';
          this.audioElement = fallbackEl;
          this.currentAudioUrl = url;
          this.usingDirectVolume = true;
          fallbackEl.volume = this.isMuted ? 0 : this.volume;
          this.applyPlaybackRate(fallbackEl);
          void fallbackEl.play().catch(() => {
            this.realAudioFailed = true;
            if (this.isPlaying && this.isNeedleOnRecord && this.currentTrack) {
              this.startSynthScheduler(startAt);
            }
          });
        }
      });
    }
  }

  private stopCustomAudio() {
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement.removeAttribute('src');
      this.audioElement.load();
      this.audioElement = null;
    }
    if (this.mediaSource) {
      try {
        this.mediaSource.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.mediaSource = null;
    }
    this.currentAudioUrl = null;
    this.usingDirectVolume = false;
    this.pendingSeekSeconds = null;
    this.realAudioFailed = false;
  }

  private startSynthScheduler(currentTimeSeconds: number) {
    const ctx = this.ensureContext();
    if (!this.currentTrack) return;

    const preset = this.currentTrack.synthPreset;
    const stepDur = 60 / (preset.bpm * this.getSpeedRatio()) / 4;
    const totalSteps = Math.floor(currentTimeSeconds / stepDur);
    this.stepIndex = totalSteps % 16;
    this.barIndex = Math.floor(totalSteps / 16);
    this.nextStepTime = ctx.currentTime + 0.03;

    this.schedulerTimer = window.setInterval(() => {
      this.scheduleLookahead();
    }, 30);
  }

  private stopSynthScheduler() {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private scheduleLookahead() {
    if (!this.ctx || !this.currentTrack || !this.isPlaying || !this.isNeedleOnRecord) return;
    const preset = this.currentTrack.synthPreset;
    const lookahead = 0.14;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      const baseStepDur = 60 / (preset.bpm * this.getSpeedRatio()) / 4;
      const swing = preset.swing ?? 0;
      const isOffbeat = this.stepIndex % 2 === 1;
      const swingOffset = isOffbeat ? baseStepDur * swing : 0;

      this.triggerStep(preset, this.stepIndex, this.barIndex, this.nextStepTime + swingOffset, baseStepDur);

      this.nextStepTime += baseStepDur;
      this.stepIndex++;
      if (this.stepIndex >= 16) {
        this.stepIndex = 0;
        this.barIndex++;
      }
    }
  }

  private triggerStep(
    preset: SynthPreset,
    step: number,
    bar: number,
    time: number,
    stepDur: number
  ) {
    if (!this.ctx || !this.musicBus) return;
    const pitchScale = this.getSpeedRatio();
    const chordIdx = bar % preset.chords.length;
    const chord = preset.chords[chordIdx];

    // 1. Drums
    this.triggerDrums(preset.style, step, time);

    // 2. Chords / Harmonic Pad (on downbeat and syncopated accents)
    if (step === 0 || (preset.style === 'french-disco' && step === 6) || (preset.style === 'modal-jazz' && step === 10)) {
      const dur = preset.style === 'french-disco' ? stepDur * 5.5 : stepDur * 13;
      this.triggerChord(preset, chord, time, dur, pitchScale);
    }

    // 3. Bassline
    const bassOffset = preset.bassPattern[step];
    if (bassOffset !== undefined && bassOffset !== -1) {
      const midi = preset.rootMidi + bassOffset;
      const freq = MIDI_TO_HZ(midi) * pitchScale;
      this.triggerBass(preset.style, freq, time, stepDur * 1.6);
    }

    // 4. Melodic motif / Lead (plays gracefully across phrases with breathing room on bar 4)
    const leadOffset = preset.leadPattern[step];
    const allowLead = preset.style !== 'modal-jazz' || bar % 2 === 0 || step >= 4;
    if (leadOffset !== null && leadOffset !== undefined && allowLead) {
      const octaveBoost = preset.style === 'arctic-fuzz' ? 12 : 24;
      const midi = preset.rootMidi + octaveBoost + leadOffset;
      const freq = MIDI_TO_HZ(midi) * pitchScale;
      this.triggerLead(preset.style, freq, time, stepDur * 1.85);
    }
  }

  private triggerDrums(style: SynthPreset['style'], step: number, time: number) {
    if (!this.ctx || !this.musicBus) return;

    const kickSteps =
      style === 'french-disco' || style === 'psych-synth'
        ? [0, 4, 8, 12]
        : style === 'modal-jazz'
        ? [0, 10]
        : style === 'lofi-soul'
        ? [0, 7, 10]
        : [0, 3, 8, 11];

    const snareSteps = style === 'modal-jazz' ? [4, 12] : [4, 12];

    if (kickSteps.includes(step)) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const startFreq = style === 'modal-jazz' ? 88 : 132;
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
      const peak = style === 'modal-jazz' ? 0.2 : 0.42;
      gain.gain.setValueAtTime(peak, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
      osc.connect(gain);
      gain.connect(this.musicBus);
      osc.start(time);
      osc.stop(time + 0.24);
    }

    if (snareSteps.includes(step)) {
      const isBrush = style === 'modal-jazz';
      const len = Math.floor(this.ctx.sampleRate * (isBrush ? 0.12 : 0.16));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isBrush ? 3200 : 1450;
      bp.Q.value = isBrush ? 1.2 : 0.7;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(isBrush ? 0.08 : 0.22, time);
      nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.musicBus);
      noise.start(time);

      if (!isBrush) {
        const body = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(185, time);
        body.frequency.exponentialRampToValueAtTime(95, time + 0.07);
        bGain.gain.setValueAtTime(0.18, time);
        bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
        body.connect(bGain);
        bGain.connect(this.musicBus);
        body.start(time);
        body.stop(time + 0.09);
      }
    }

    // Hi-hat / Ride cymbal
    const hatSteps =
      style === 'modal-jazz'
        ? [0, 2, 4, 7, 8, 12, 15]
        : style === 'arctic-fuzz'
        ? [0, 2, 4, 6, 8, 10, 12, 14]
        : [0, 2, 4, 6, 8, 10, 12, 14];

    if (hatSteps.includes(step)) {
      const open = (style === 'french-disco' && step % 4 === 2) || (style === 'modal-jazz' && step % 4 === 0);
      const dur = open ? 0.14 : 0.045;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.36));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = style === 'modal-jazz' ? 5200 : 7200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(open ? 0.075 : 0.042, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + dur);
      noise.connect(hp);
      hp.connect(g);
      g.connect(this.musicBus);
      noise.start(time);
    }
  }

  private triggerChord(
    preset: SynthPreset,
    chordIntervals: number[],
    time: number,
    duration: number,
    pitchScale: number
  ) {
    if (!this.ctx || !this.musicBus) return;
    const isKeys = preset.style === 'modal-jazz' || preset.style === 'lofi-soul' || preset.style === 'french-disco';

    chordIntervals.forEach((interval, idx) => {
      if (!this.ctx || !this.musicBus) return;
      const midi = preset.rootMidi + 12 + interval;
      const freq = MIDI_TO_HZ(midi) * pitchScale;

      const osc = this.ctx.createOscillator();
      osc.type = isKeys ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.setValueAtTime((idx - 1.5) * 4.5, time);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isKeys ? 1850 : 980, time);
      lp.frequency.exponentialRampToValueAtTime(isKeys ? 700 : 420, time + duration);

      const g = this.ctx.createGain();
      const level = isKeys ? 0.045 : 0.028;
      g.gain.setValueAtTime(0.0005, time);
      g.gain.linearRampToValueAtTime(level, time + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0005, time + duration);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.musicBus);
      osc.start(time);
      osc.stop(time + duration + 0.03);
    });
  }

  private triggerBass(style: SynthPreset['style'], freq: number, time: number, duration: number) {
    if (!this.ctx || !this.musicBus) return;

    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const isFuzz = style === 'arctic-fuzz' || style === 'garage-rock';
    osc.type = isFuzz ? 'sawtooth' : 'triangle';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq, time);

    lp.type = 'lowpass';
    lp.Q.value = isFuzz ? 3.2 : 1.2;
    lp.frequency.setValueAtTime(isFuzz ? 880 : 480, time);
    lp.frequency.exponentialRampToValueAtTime(isFuzz ? 240 : 180, time + duration);

    const peak = isFuzz ? 0.22 : 0.25;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    if (isFuzz && this.distortionCurve) {
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.distortionCurve;
      osc.connect(shaper);
      shaper.connect(lp);
    } else {
      osc.connect(lp);
    }
    sub.connect(lp);
    lp.connect(gain);
    gain.connect(this.musicBus);

    osc.start(time);
    sub.start(time);
    osc.stop(time + duration + 0.02);
    sub.stop(time + duration + 0.02);
  }

  private triggerLead(style: SynthPreset['style'], freq: number, time: number, duration: number) {
    if (!this.ctx || !this.musicBus) return;

    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = style === 'arctic-fuzz' || style === 'garage-rock' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    // Subtle analog vibrato for expressive feel
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 5.2;
    lfoGain.gain.value = style === 'modal-jazz' ? 4.5 : 2.2;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.detune);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(style === 'arctic-fuzz' ? 1450 : 2200, time);
    lp.frequency.exponentialRampToValueAtTime(620, time + duration);

    const peak = style === 'modal-jazz' ? 0.085 : 0.095;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.musicBus);

    osc.start(time);
    lfo.start(time);
    osc.stop(time + duration + 0.03);
    lfo.stop(time + duration + 0.03);
  }
}

export const vinylAudio = new VinylAudioEngine();
