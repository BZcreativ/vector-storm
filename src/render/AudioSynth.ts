export const MUTE_STORAGE_KEY = 'vectorstorm.muted.v1';
const MAX_VOICES = 12;

export const SFX_FILES = {
  introThump: 'intro-thump.mp3',
  dash: 'dash.mp3',
  graze: 'graze.mp3',
  phaseThrough: 'phase-through.mp3',
  directorCue: 'director-cue.mp3',
  hit: 'hit.mp3',
  shieldsDown: 'shields-down.mp3',
  victoryChord: 'victory-chord.mp3',
  overdriveHit: 'overdrive-hit.mp3',
  telegraph: 'telegraph.mp3',
  beamFire: 'beam-fire.mp3',
  ringFire: 'ring-fire.mp3',
  uiClick: 'ui-click.mp3',
  musicMenu: 'music-menu.mp3',
  musicRun: 'music-run.mp3',
  musicOverdrive: 'music-overdrive.mp3',
  voiceCenter: 'voice-center.mp3',
  voiceCorner: 'voice-corner.mp3',
  voiceEdge: 'voice-edge.mp3',
  voiceDash: 'voice-dash.mp3',
  voiceOverdrive: 'voice-overdrive.mp3',
  voiceCleared: 'voice-cleared.mp3',
  voiceShieldsDown: 'voice-shields-down.mp3',
} as const;

export type SfxKey = keyof typeof SFX_FILES;
export type MusicKey = 'musicMenu' | 'musicRun' | 'musicOverdrive';

const MUSIC_GAIN: Record<MusicKey, number> = { musicMenu: 0.9, musicRun: 0.34, musicOverdrive: 0.42 };
const MASTER_GAIN = 0.65;
const MUSIC_FADE_SEC = 0.15;
const BEAT_SEC = 60 / 128; // music-run and music-overdrive are both 128 BPM
const MUSIC_DUCK_LEVEL = 0.4;
// Volleys fire several hazards within a few ticks; one sound per window reads as one volley.
const HAZARD_CUE_GAP_SEC = 0.12;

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
  gain: { value: number; setTargetAtTime(target: number, startTime: number, timeConstant: number): void } & AudioParamLike;
}

export interface BufferSourceLike extends AudioNodeLike {
  buffer: unknown;
  playbackRate?: { value: number } & Partial<AudioParamLike>;
  loop?: boolean;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface FilterLike extends AudioNodeLike {
  type: string;
  frequency: AudioParamLike;
}

export interface CompressorLike extends AudioNodeLike {
  threshold: { value: number };
  knee: { value: number };
  ratio: { value: number };
  attack: { value: number };
  release: { value: number };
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
  createDynamicsCompressor(): CompressorLike;
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(ch: number): Float32Array };
  decodeAudioData?(audioData: ArrayBuffer): Promise<unknown>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AudioSynthDeps {
  createContext?: () => AudioContextLike;
  storage?: StorageLike | null;
  loadSample?: (url: string) => Promise<ArrayBuffer | null>;
  audioBasePath?: string;
}

interface ActiveVoice {
  stop: () => void;
  disconnect: () => void;
}

export interface AudioSynth {
  prefetch(): void;
  unlock(): void;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  getPulseBpm(runTimeMs: number): number;
  schedulePulse(runTimeMs: number, isPlaying: boolean): void;
  playGraze(multiplier: number): void;
  playDash(): void;
  playPhaseThrough(): void;
  playDashReady(): void;
  playHit(): void;
  playClear(): void;
  playIntroThump(): void;
  playTelegraph(): void;
  playBeamFire(): void;
  playRingFire(): void;
  playClick(): void;
  playDirectorCue(classifierId?: string): void;
  playOverdriveCue(): void;
  playVictoryChord(): void;
  playShieldsDown(): void;
  setMusic(track: MusicKey | null): void;
  setPaused(paused: boolean): void;
  activeVoiceCount(): number;
  loadedSampleCount(): number;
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

function defaultAudioBasePath(): string {
  const metaEnv = (import.meta as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL ?? './';
  return base.endsWith('/') ? `${base}audio/` : `${base}/audio/`;
}

async function defaultLoadSample(url: string): Promise<ArrayBuffer | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return null;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) {
      return null;
    }
    return await res.arrayBuffer();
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
  const sampleBuffers = new Map<SfxKey, unknown>();
  const sampleBasePath = deps.audioBasePath ?? defaultAudioBasePath();
  const sampleLoader = deps.loadSample ?? defaultLoadSample;
  let preloadStarted = false;
  const sampleData = new Map<SfxKey, Promise<ArrayBuffer | null>>();
  let output: AudioNodeLike | null = null;
  let musicBus: GainLike | null = null;
  let wantedMusic: MusicKey | null = null;
  let music: { key: MusicKey; src: BufferSourceLike; gain: GainLike; startedAt: number } | null = null;
  const lastHazardCueAt = new Map<SfxKey, number>();
  let activeVoiceLine: {
    src: BufferSourceLike;
    stop: () => void;
  } | null = null;
  let lastDirectorVoiceAt = -Infinity;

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
    gain.connect(output ?? audio.destination);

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

  // Downloading needs no user input, so it can finish while the title screen is up; only decoding waits for unlock.
  const fetchSample = (key: SfxKey): Promise<ArrayBuffer | null> => {
    let data = sampleData.get(key);
    if (!data) {
      data = sampleLoader(`${sampleBasePath}${SFX_FILES[key]}`);
      sampleData.set(key, data);
    }
    return data;
  };

  const preloadSamples = () => {
    if (preloadStarted || !ctx || typeof ctx.decodeAudioData !== 'function') {
      return;
    }
    preloadStarted = true;
    const targetCtx = ctx;
    for (const key of Object.keys(SFX_FILES) as SfxKey[]) {
      void (async () => {
        try {
          const data = await fetchSample(key);
          if (!data || !targetCtx.decodeAudioData || ctx !== targetCtx) {
            return;
          }
          const decoded = await targetCtx.decodeAudioData(data);
          if (decoded && ctx === targetCtx) {
            sampleBuffers.set(key, decoded);
            if (key === wantedMusic) {
              syncMusic();
            }
          }
        } catch {
          // Offline/decode failure safely falls back to procedural Web Audio tones
        } finally {
          sampleData.delete(key);
        }
      })();
    }
  };

  const playSample = (key: SfxKey, gainLevel: number, playbackRate = 1): boolean => {
    if (muted || paused) {
      return true;
    }
    const audio = ensureContext();
    if (!audio) {
      return false;
    }
    const buffer = sampleBuffers.get(key);
    if (!buffer) {
      return false;
    }
    const t0 = audio.currentTime;
    const src = audio.createBufferSource();
    const gain = audio.createGain();
    src.buffer = buffer;
    if (src.playbackRate) {
      src.playbackRate.value = playbackRate;
    }
    gain.gain.setValueAtTime(Math.max(0.0001, gainLevel), t0);
    src.connect(gain);
    gain.connect(output ?? audio.destination);

    const voice: ActiveVoice = {
      stop: () => src.stop(),
      disconnect: () => {
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      },
    };
    src.onended = () => removeVoice(voice);
    registerVoice(voice);
    src.start(t0);
    return true;
  };

  const syncMusic = () => {
    if (!ctx || !musicBus || music?.key === wantedMusic) {
      return;
    }
    let t0 = ctx.currentTime;
    if (music) {
      if (music.key === 'musicRun' && wantedMusic === 'musicOverdrive') {
        t0 += BEAT_SEC - ((t0 - music.startedAt) % BEAT_SEC);
      }
      music.gain.gain.setTargetAtTime(0, t0, MUSIC_FADE_SEC);
      music.src.stop(t0 + MUSIC_FADE_SEC * 6);
      music = null;
    }
    const buffer = wantedMusic && sampleBuffers.get(wantedMusic);
    if (!wantedMusic || !buffer) {
      return;
    }
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    if (wantedMusic === 'musicMenu') {
      gain.gain.setValueAtTime(0, t0);
      gain.gain.setTargetAtTime(MUSIC_GAIN[wantedMusic], t0, 0.8);
    } else {
      gain.gain.setValueAtTime(MUSIC_GAIN[wantedMusic], t0);
    }
    src.connect(gain);
    gain.connect(musicBus);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
    };
    music = { key: wantedMusic, src, gain, startedAt: t0 };
    src.start(t0);
  };

  const applyMusicLevel = (level: number, timeConstantSec: number) => {
    if (ctx && musicBus) {
      musicBus.gain.setTargetAtTime(muted ? 0 : level, ctx.currentTime, timeConstantSec);
    }
  };

  // Warnings and shots have no procedural fallback: a missing file stays silent instead of beeping.
  const playHazardCue = (key: SfxKey, gainLevel: number) => {
    if (!ctx || ctx.currentTime - (lastHazardCueAt.get(key) ?? -Infinity) < HAZARD_CUE_GAP_SEC) {
      return;
    }
    lastHazardCueAt.set(key, ctx.currentTime);
    playSample(key, gainLevel, 0.95 + Math.random() * 0.1);
  };

  const stopVoiceLine = () => {
    if (!activeVoiceLine) {
      return;
    }
    try {
      activeVoiceLine.stop();
    } catch {
      // Ignore already stopped voice clip
    }
    activeVoiceLine = null;
  };

  const playVoiceLine = (key: SfxKey, priority: 'director' | 'state') => {
    if (muted || paused) {
      return;
    }
    const audio = ensureContext();
    if (!audio) {
      return;
    }
    if (priority === 'director' && audio.currentTime - lastDirectorVoiceAt < 4.5) {
      return;
    }
    const buffer = sampleBuffers.get(key);
    if (!buffer) {
      return;
    }
    stopVoiceLine();
    const t0 = audio.currentTime;
    const src = audio.createBufferSource();
    const gain = audio.createGain();
    src.buffer = buffer;
    gain.gain.setValueAtTime(priority === 'state' ? 0.56 : 0.48, t0);
    applyMusicLevel(MUSIC_DUCK_LEVEL, 0.04);
    src.connect(gain);
    gain.connect(output ?? audio.destination);
    const cleanup = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    src.onended = () => {
      if (activeVoiceLine?.src === src) {
        activeVoiceLine = null;
        applyMusicLevel(1, 0.2);
      }
      cleanup();
    };
    activeVoiceLine = {
      src,
      stop: () => {
        src.stop();
        cleanup();
      },
    };
    if (priority === 'director') {
      lastDirectorVoiceAt = t0;
    }
    src.start(t0);
  };

  const getPulseBpm = (runTimeMs: number): number => {
    const frac = Math.max(0, Math.min(1, runTimeMs / 60_000));
    return 110 + frac * 22;
  };

  return {
    prefetch() {
      (Object.keys(SFX_FILES) as SfxKey[]).forEach(key => void fetchSample(key).catch(() => {}));
    },

    unlock() {
      if (!ctx) {
        ctx = deps.createContext ? deps.createContext() : defaultCreateContext();
        if (ctx) {
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -6;
          limiter.knee.value = 0;
          limiter.ratio.value = 20;
          limiter.attack.value = 0.002;
          limiter.release.value = 0.15;
          limiter.connect(ctx.destination);
          const master = ctx.createGain();
          master.gain.value = MASTER_GAIN;
          master.connect(limiter);
          output = master;
          musicBus = ctx.createGain();
          musicBus.gain.value = muted ? 0 : 1;
          musicBus.connect(master);
        }
      }
      if (ctx && ctx.state === 'suspended' && !paused) {
        ctx.resume().catch(() => {});
      }
      preloadSamples();
    },

    isMuted() {
      return muted;
    },

    setMuted(nextMuted: boolean) {
      muted = nextMuted;
      if (muted) {
        stopVoiceLine();
      }
      applyMusicLevel(1, 0.03);
      try {
        storage?.setItem(MUTE_STORAGE_KEY, nextMuted ? 'true' : 'false');
      } catch {
        // Ignore storage failure
      }
    },

    getPulseBpm,

    schedulePulse(runTimeMs: number, isPlaying: boolean) {
      // The procedural pulse only covers for a run track that failed to load, not one still on its way.
      if (!isPlaying || muted || paused || music || sampleData.has('musicRun')) {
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
      const rate = 1 + Math.min(4, Math.max(0, multiplier - 1)) * 0.11;
      if (playSample('graze', 0.42, rate)) {
        return;
      }
      const pitch = 520 + Math.min(4, Math.max(0, multiplier - 1)) * 110;
      playTone('sine', pitch, pitch * 1.25, 0.12, 0.09);
    },

    playDash() {
      if (playSample('dash', 0.46, 0.96 + Math.random() * 0.08)) {
        return;
      }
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
      gain.connect(output ?? audio.destination);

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

    playPhaseThrough() {
      if (playSample('phaseThrough', 0.50, 1.0)) {
        return;
      }
      playTone('sine', 660, 990, 0.14, 0.075, 0);
      playTone('triangle', 880, 1320, 0.16, 0.055, 0.03);
    },

    playHit() {
      if (playSample('hit', 0.56, 1.0)) {
        return;
      }
      playTone('sawtooth', 140, 45, 0.24, 0.16);
    },

    playDashReady() {
      playTone('sine', 1350, 980, 0.045, 0.03);
    },

    playClear() {
      if (playSample('victoryChord', 0.55, 1.0)) {
        return;
      }
      playTone('triangle', 261.63, 261.63, 0.45, 0.09, 0);
      playTone('triangle', 329.63, 329.63, 0.45, 0.09, 0.04);
      playTone('triangle', 392.0, 392.0, 0.55, 0.09, 0.08);
      playTone('sine', 523.25, 523.25, 0.65, 0.1, 0.12);
    },

    playIntroThump() {
      if (playSample('introThump', 0.58, 1.0)) {
        return;
      }
      playTone('sine', 92, 46, 0.28, 0.14, 0);
      playTone('triangle', 220, 440, 0.18, 0.06, 0.12);
    },

    playTelegraph() {
      playHazardCue('telegraph', 0.8);
    },

    playBeamFire() {
      playHazardCue('beamFire', 0.34);
    },

    playRingFire() {
      playHazardCue('ringFire', 0.42);
    },

    playClick() {
      playSample('uiClick', 0.4);
    },

    playDirectorCue(classifierId?: string) {
      const pitchByClassifier: Record<string, number> = {
        CENTER_HUGGER: 0.94,
        CORNER_CAMPER: 1.04,
        EDGE_SKIRTER: 1.12,
        DASH_SPAMMER: 1.22,
      };
      const voiceByClassifier: Record<string, SfxKey> = {
        CENTER_HUGGER: 'voiceCenter',
        CORNER_CAMPER: 'voiceCorner',
        EDGE_SKIRTER: 'voiceEdge',
        DASH_SPAMMER: 'voiceDash',
      };
      const rate = classifierId && pitchByClassifier[classifierId] ? pitchByClassifier[classifierId] : 1.0;
      if (!playSample('directorCue', 0.46, rate)) {
        playTone('triangle', 311.13 * rate, 466.16 * rate, 0.14, 0.075, 0);
        playTone('sine', 622.25 * rate, 587.33 * rate, 0.16, 0.06, 0.06);
      }
      if (classifierId && voiceByClassifier[classifierId]) {
        playVoiceLine(voiceByClassifier[classifierId], 'director');
      }
    },

    playOverdriveCue() {
      if (!playSample('overdriveHit', 0.50, 1.0)) {
        playTone('triangle', 220, 440, 0.28, 0.08, 0);
        playTone('sine', 330, 660, 0.34, 0.07, 0.06);
      }
      playVoiceLine('voiceOverdrive', 'state');
    },

    playVictoryChord() {
      if (!playSample('victoryChord', 0.55, 1.0)) {
        playTone('triangle', 293.66, 293.66, 0.5, 0.09, 0);
        playTone('triangle', 369.99, 369.99, 0.5, 0.09, 0.04);
        playTone('triangle', 440.0, 440.0, 0.6, 0.09, 0.08);
        playTone('sine', 587.33, 587.33, 0.72, 0.11, 0.12);
      }
      playVoiceLine('voiceCleared', 'state');
    },

    playShieldsDown() {
      if (!playSample('shieldsDown', 0.58, 1.0)) {
        playTone('sawtooth', 185, 52, 0.34, 0.15, 0);
        playTone('triangle', 120, 40, 0.42, 0.12, 0.06);
      }
      playVoiceLine('voiceShieldsDown', 'state');
    },

    setMusic(track: MusicKey | null) {
      wantedMusic = track;
      syncMusic();
    },

    setPaused(nextPaused: boolean) {
      paused = nextPaused;
      if (paused) {
        stopVoiceLine();
        applyMusicLevel(1, 0.2);
      }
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

    loadedSampleCount() {
      return sampleBuffers.size;
    },

    dispose() {
      stopVoiceLine();
      music?.src.stop();
      music = null;
      musicBus = null;
      output = null;
      lastHazardCueAt.clear();
      lastDirectorVoiceAt = -Infinity;
      sampleBuffers.clear();
      sampleData.clear();
      preloadStarted = false;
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
