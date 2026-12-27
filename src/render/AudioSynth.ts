export const MUTE_STORAGE_KEY = 'vectorstorm.muted.v1';
const MAX_VOICES = 12;

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): void;
  disconnect(): void;
}

export interface AudioParamLike {
  setValueAtTime(value: number, startTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

export interface OscillatorLike extends AudioNodeLike {
  type: string;
  frequency: AudioParamLike;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface GainLike extends AudioNodeLike {
  gain: { value: number } & AudioParamLike;
}

export interface BufferSourceLike extends AudioNodeLike {
  buffer: unknown;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface FilterLike extends AudioNodeLike {
  type: string;
  frequency: AudioParamLike;
}

export interface AudioContextLike {
  currentTime: number;
  state: string;
  sampleRate: number;
  destination: AudioNodeLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  createBufferSource(): BufferSourceLike;
  createBiquadFilter(): FilterLike;
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(ch: number): Float32Array };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AudioSynthDeps {
  createContext?: () => AudioContextLike;
  storage?: StorageLike | null;
}

interface ActiveVoice {
  stop: () => void;
  disconnect: () => void;
}

export interface AudioSynth {
  unlock(): void;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  getPulseBpm(runTimeMs: number): number;
  schedulePulse(runTimeMs: number, isPlaying: boolean): void;
  playGraze(multiplier: number): void;
  playPhase(): void;
  playDash(): void;
  playDashReady(): void;
  playHit(): void;
  playAdaptation(): void;
  playDeath(): void;
  playClear(): void;
  setPaused(paused: boolean): void;
  activeVoiceCount(): number;
  dispose(): void;
}

function defaultCreateContext(): AudioContextLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const Ctor =
    (window as unknown as { AudioContext?: new () => AudioContextLike; webkitAudioContext?: new () => AudioContextLike })
      .AudioContext ??
    (window as unknown as { webkitAudioContext?: new () => AudioContextLike }).webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  return new Ctor();
}

function defaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createAudioSynth(deps: AudioSynthDeps = {}): AudioSynth {
  const storage = deps.storage !== undefined ? deps.storage : defaultStorage();
  let ctx: AudioContextLike | null = null;
  let muted = false;
  let paused = false;
  let nextPulseTime = 0;
  let pulseStep = 0;
  const activeVoices: ActiveVoice[] = [];

  try {
    muted = storage?.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    muted = false;
  }

  const removeVoice = (voice: ActiveVoice) => {
    const idx = activeVoices.indexOf(voice);
    if (idx !== -1) {
      activeVoices.splice(idx, 1);
    }
    voice.disconnect();
  };

  const registerVoice = (voice: ActiveVoice) => {
    while (activeVoices.length >= MAX_VOICES) {
      const oldest = activeVoices.shift();
      if (oldest) {
        try {
          oldest.stop();
        } catch {
          // Ignore already stopped
        }
        oldest.disconnect();
      }
    }
    activeVoices.push(voice);
  };

  const ensureContext = (): AudioContextLike | null => {
    if (!ctx) {
      return null;
    }
    if (ctx.state === 'suspended' && !paused) {
      ctx.resume().catch(() => {});
    }
    return ctx;
  };

  const playTone = (
    type: string,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    peakGain: number,
    startTimeOffset = 0,
  ) => {
    if (muted || paused) {
      return;
    }
    const audio = ensureContext();
    if (!audio) {
      return;
    }
    const t0 = audio.currentTime + startTimeOffset;
    const t1 = t0 + durationSec;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t1);

    gain.gain.setValueAtTime(Math.max(0.0001, peakGain), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(gain);
    gain.connect(audio.destination);

    const voice: ActiveVoice = {
      stop: () => {
        osc.stop();
      },
      disconnect: () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      },
    };
    osc.onended = () => removeVoice(voice);
    registerVoice(voice);
    osc.start(t0);
    osc.stop(t1);
  };

  const getPulseBpm = (runTimeMs: number): number => {
    const frac = Math.max(0, Math.min(1, runTimeMs / 60_000));
    return 110 + frac * 22;
  };

  return {
    unlock() {
      if (!ctx) {
        ctx = deps.createContext ? deps.createContext() : defaultCreateContext();
      }
      if (ctx && ctx.state === 'suspended' && !paused) {
        ctx.resume().catch(() => {});
      }
    },

    isMuted() {
      return muted;
    },

    setMuted(nextMuted: boolean) {
      muted = nextMuted;
      try {
        storage?.setItem(MUTE_STORAGE_KEY, nextMuted ? 'true' : 'false');
      } catch {
        // Ignore storage failure
      }
    },

    getPulseBpm,

    schedulePulse(runTimeMs: number, isPlaying: boolean) {
      if (!isPlaying || muted || paused) {
        nextPulseTime = 0;
        return;
      }
      const audio = ensureContext();
      if (!audio) {
        return;
      }
      if (nextPulseTime < audio.currentTime) {
        nextPulseTime = audio.currentTime + 0.02;
      }
      const bpm = getPulseBpm(runTimeMs);
      const stepSec = 60 / bpm / 2;
      const bassNotes = [110, 110, 146.83, 130.81];
      while (nextPulseTime < audio.currentTime + 0.1) {
        const freq = bassNotes[pulseStep % bassNotes.length];
        const offset = Math.max(0, nextPulseTime - audio.currentTime);
        playTone('triangle', freq, freq * 0.98, Math.min(0.14, stepSec * 0.8), 0.055, offset);
        pulseStep += 1;
        nextPulseTime += stepSec;
      }
    },

    playGraze(multiplier: number) {
      const pitch = 520 + Math.min(4, Math.max(0, multiplier - 1)) * 110;
      playTone('sine', pitch, pitch * 1.25, 0.12, 0.09);
    },

    playPhase() {
      playTone('triangle', 420, 1050, 0.18, 0.1);
    },

    playDash() {
      if (muted || paused) {
        return;
      }
      const audio = ensureContext();
      if (!audio) {
        return;
      }
      const t0 = audio.currentTime;
      const dur = 0.16;
      const len = Math.max(1, Math.floor(audio.sampleRate * dur));
      const buffer = audio.createBuffer(1, len, audio.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = ((i * 7919) % 101) / 50 - 1;
      }
      const src = audio.createBufferSource();
      src.buffer = buffer;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, t0);
      filter.frequency.exponentialRampToValueAtTime(420, t0 + dur);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.08, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio.destination);

      const voice: ActiveVoice = {
        stop: () => src.stop(),
        disconnect: () => {
          try {
            src.disconnect();
            filter.disconnect();
            gain.disconnect();
          } catch {
            // Ignore
          }
        },
      };
      src.onended = () => removeVoice(voice);
      registerVoice(voice);
      src.start(t0);
      src.stop(t0 + dur);
    },

    playHit() {
      playTone('sawtooth', 140, 45, 0.24, 0.16);
    },

    playDashReady() {
      playTone('sine', 1350, 980, 0.045, 0.03);
    },

    playAdaptation() {
      playTone('triangle', 220, 164, 0.16, 0.1, 0);
      playTone('triangle', 164, 110, 0.22, 0.1, 0.14);
    },

    playDeath() {
      playTone('sawtooth', 110, 32, 0.6, 0.18);
      playTone('sine', 55, 24, 0.58, 0.09);
    },

    playClear() {
      playTone('triangle', 261.63, 261.63, 0.45, 0.09, 0);
      playTone('triangle', 329.63, 329.63, 0.45, 0.09, 0.04);
      playTone('triangle', 392.0, 392.0, 0.55, 0.09, 0.08);
      playTone('sine', 523.25, 523.25, 0.65, 0.1, 0.12);
    },

    setPaused(nextPaused: boolean) {
      paused = nextPaused;
      if (!ctx) {
        return;
      }
      if (paused && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      } else if (!paused && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    },

    activeVoiceCount() {
      return activeVoices.length;
    },

    dispose() {
      while (activeVoices.length > 0) {
        const v = activeVoices.pop();
        if (v) {
          try {
            v.stop();
          } catch {
            // Ignore
          }
          v.disconnect();
        }
      }
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
