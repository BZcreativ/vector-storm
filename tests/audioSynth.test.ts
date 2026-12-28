import {describe, expect, it, vi} from 'vitest';
import * as audioModule from '../src/render/AudioSynth';

class FakeAudioNode {
  disconnected = false;
  connect(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeOscillator extends FakeAudioNode {
  type = 'sine';
  frequency = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
  onended: (() => void) | null = null;
  started = false;
  stopped = false;
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
    this.onended?.();
  }
}

class FakeCompressor extends FakeAudioNode {
  threshold = { value: 0 };
  knee = { value: 0 };
  ratio = { value: 0 };
  attack = { value: 0 };
  release = { value: 0 };
}

class FakeGain extends FakeAudioNode {
  gain = { value: 1, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
}

class FakeBufferSource extends FakeAudioNode {
  buffer: unknown = null;
  playbackRate = { value: 1 };
  loop = false;
  onended: (() => void) | null = null;
  started = false;
  stopped = false;
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
    this.onended?.();
  }
}

class FakeBiquadFilter extends FakeAudioNode {
  type = 'lowpass';
  frequency = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
}

class FakeAudioContext {
  currentTime = 1.0;
  state: 'running' | 'suspended' = 'running';
  sampleRate = 44100;
  destination = new FakeAudioNode();
  oscillators: FakeOscillator[] = [];
  gains: FakeGain[] = [];
  bufferSources: FakeBufferSource[] = [];
  biquadFilters: FakeBiquadFilter[] = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  close = vi.fn(async () => {});
  createOscillator(): FakeOscillator {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBufferSource(): FakeBufferSource {
    const src = new FakeBufferSource();
    this.bufferSources.push(src);
    return src;
  }
  createBiquadFilter(): FakeBiquadFilter {
    const f = new FakeBiquadFilter();
    this.biquadFilters.push(f);
    return f;
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  createBuffer(_ch: number, len: number): { getChannelData: () => Float32Array } {
    return { getChannelData: () => new Float32Array(len) };
  }
  async decodeAudioData(audioData: ArrayBuffer): Promise<unknown> {
    return { decodedBytes: audioData.byteLength };
  }
}

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('Web Audio AudioSynth', () => {
  it('lazily initializes on user gesture, enforces a 12-voice cap, and disconnects finished nodes', () => {
    const createAudioSynth = getFunction(audioModule, 'createAudioSynth') as (deps: {
      createContext: () => FakeAudioContext;
      storage: MemoryStorage;
    }) => {
      unlock: () => void;
      playGraze: (multiplier: number) => void;
      playDash: () => void;
      playHit: () => void;
      playClear: () => void;
      activeVoiceCount: () => number;
      dispose: () => void;
    };

    const ctx = new FakeAudioContext();
    const createCtx = vi.fn(() => ctx);
    const storage = new MemoryStorage();
    const synth = createAudioSynth({ createContext: createCtx, storage });

    // Before unlock, calling SFX does not construct AudioContext
    synth.playGraze(1.5);
    expect(createCtx).not.toHaveBeenCalled();

    synth.unlock();
    expect(createCtx).toHaveBeenCalledTimes(1);

    // Spam 20 grazes -> activeVoiceCount never exceeds 12 and stolen voices disconnect
    for (let i = 0; i < 20; i += 1) {
      synth.playGraze(1 + i * 0.25);
    }
    expect(synth.activeVoiceCount()).toBeLessThanOrEqual(12);
    expect(ctx.oscillators.slice(0, 8).every(o => o.stopped && o.disconnected)).toBe(true);

    synth.dispose();
    expect(synth.activeVoiceCount()).toBe(0);
  });

  it('persists mute state, ramps BPM from 110 to 132, and suspends/resumes on pause', () => {
    const createAudioSynth = getFunction(audioModule, 'createAudioSynth') as (deps: {
      createContext: () => FakeAudioContext;
      storage: MemoryStorage;
    }) => {
      unlock: () => void;
      isMuted: () => boolean;
      setMuted: (muted: boolean) => void;
      getPulseBpm: (runTimeMs: number) => number;
      setPaused: (paused: boolean) => void;
      schedulePulse: (runTimeMs: number, isPlaying: boolean) => void;
    };

    const ctx = new FakeAudioContext();
    const storage = new MemoryStorage();
    storage.setItem('vectorstorm.muted.v1', 'true');

    const synth = createAudioSynth({ createContext: () => ctx, storage });
    expect(synth.isMuted()).toBe(true);
    synth.setMuted(false);
    expect(storage.getItem('vectorstorm.muted.v1')).toBe('false');

    expect(synth.getPulseBpm(0)).toBeCloseTo(110);
    expect(synth.getPulseBpm(30_000)).toBeCloseTo(121);
    expect(synth.getPulseBpm(60_000)).toBeCloseTo(132);

    synth.unlock();
    synth.setPaused(true);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    synth.setPaused(false);
    expect(ctx.resume).toHaveBeenCalled();
  });

  it('lazily decodes local offline SFX stems, scales graze pitch, throttles voice lines, and caps sample voices at 12', async () => {
    expect(Object.values(audioModule.SFX_FILES)).toHaveLength(23);
    for (const file of Object.values(audioModule.SFX_FILES)) {
      expect(file).toMatch(/\.mp3$/);
      expect(file).not.toMatch(/^https?:\/\//i);
    }

    const ctx = new FakeAudioContext();
    const storage = new MemoryStorage();
    const loadSample = vi.fn(async (url: string) => new TextEncoder().encode(url).buffer);
    const synth = audioModule.createAudioSynth({
      createContext: () => ctx,
      storage,
      loadSample,
      audioBasePath: './audio/',
    });

    // Zero fetches before user-gesture unlock()
    expect(loadSample).not.toHaveBeenCalled();
    expect(synth.loadedSampleCount()).toBe(0);

    synth.unlock();
    await vi.waitFor(() => {
      expect(synth.loadedSampleCount()).toBe(23);
    });
    expect(loadSample).toHaveBeenCalledTimes(23);

    // Play sample cues cleanly through BufferSource (+ dedicated AI voice callout lines)
    synth.playIntroThump();
    synth.playDash();
    synth.playGraze(3.0);
    synth.playPhaseThrough();
    synth.playDirectorCue('CENTER_HUGGER'); // +1 directorCue sting +1 voiceCenter
    synth.playDirectorCue('DASH_SPAMMER'); // +1 directorCue sting (voice throttled within 4.5s)
    ctx.currentTime += 5.0;
    synth.playOverdriveCue(); // +1 overdriveHit +1 voiceOverdrive
    synth.playHit();
    synth.playShieldsDown(); // +1 shieldsDown +1 voiceShieldsDown (interrupts voiceOverdrive cleanly)
    synth.playVictoryChord(); // +1 victoryChord +1 voiceCleared
    expect(ctx.bufferSources).toHaveLength(14);
    expect(ctx.oscillators).toHaveLength(0);
    expect(ctx.bufferSources[2]?.playbackRate.value).toBeGreaterThan(1);
    expect(ctx.bufferSources[4]?.playbackRate.value).toBeLessThan(1);
    expect(ctx.bufferSources[6]?.playbackRate.value).toBeGreaterThan(1.15);

    // Voice cap (12) still enforced when spamming sample cues
    for (let i = 0; i < 10; i += 1) {
      synth.playDash();
    }
    expect(synth.activeVoiceCount()).toBeLessThanOrEqual(12);
    expect(ctx.bufferSources.slice(0, 8).every(s => s.stopped && s.disconnected)).toBe(true);

    synth.dispose();
    expect(synth.loadedSampleCount()).toBe(0);
  });

  it('crossfades music by game state, ducks it under voice lines and mutes it on its own bus', async () => {
    const ctx = new FakeAudioContext();
    const synth = audioModule.createAudioSynth({
      createContext: () => ctx,
      storage: new MemoryStorage(),
      loadSample: async (url: string) => new TextEncoder().encode(url).buffer,
    });

    // Requested before the samples load: the track starts as soon as it is decoded
    synth.setMusic('musicMenu');
    synth.unlock();
    await vi.waitFor(() => expect(ctx.bufferSources).toHaveLength(1));
    await vi.waitFor(() => expect(synth.loadedSampleCount()).toBe(23));
    const musicBus = ctx.gains[1]; // gains[0] is the master
    expect(ctx.bufferSources[0]?.loop).toBe(true);

    synth.setMusic('musicRun');
    synth.setMusic('musicRun');
    expect(ctx.bufferSources).toHaveLength(2);
    expect(ctx.bufferSources[0]?.stopped).toBe(true);
    synth.schedulePulse(1000, true);
    expect(ctx.oscillators).toHaveLength(0);

    synth.playOverdriveCue();
    expect(musicBus?.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.4, ctx.currentTime, 0.04);
    ctx.bufferSources[3]?.stop();
    expect(musicBus?.gain.setTargetAtTime).toHaveBeenLastCalledWith(1, ctx.currentTime, 0.2);

    synth.setMuted(true);
    expect(musicBus?.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, ctx.currentTime, 0.03);
    synth.setMuted(false);
    synth.setMusic(null);
    expect(ctx.bufferSources[1]?.stopped).toBe(true);
    synth.dispose();
  });

  it('downloads before unlock and starts the overdrive track on a beat of the run track', async () => {
    const ctx = new FakeAudioContext();
    const loadSample = vi.fn(async (url: string) => new TextEncoder().encode(url).buffer);
    const synth = audioModule.createAudioSynth({createContext: () => ctx, storage: new MemoryStorage(), loadSample});
    synth.prefetch();
    expect(loadSample).toHaveBeenCalledTimes(23);
    synth.unlock();
    synth.schedulePulse(0, true);
    expect(ctx.oscillators).toHaveLength(0); // no stand-in pulse while the music is still loading
    await vi.waitFor(() => expect(synth.loadedSampleCount()).toBe(23));
    expect(loadSample).toHaveBeenCalledTimes(23);

    const start = vi.spyOn(FakeBufferSource.prototype, 'start');
    synth.setMusic('musicRun');
    expect(start).toHaveBeenLastCalledWith(1);
    ctx.currentTime = 5; // 8.53 beats in at 128 BPM, so the next beat is the 9th
    synth.setMusic('musicOverdrive');
    expect(start).toHaveBeenLastCalledWith(1 + 9 * (60 / 128));
    start.mockRestore();
    synth.dispose();
  });

  it('plays one sound per volley for hazard cues', async () => {
    const ctx = new FakeAudioContext();
    const synth = audioModule.createAudioSynth({
      createContext: () => ctx,
      storage: new MemoryStorage(),
      loadSample: async (url: string) => new TextEncoder().encode(url).buffer,
    });
    synth.unlock();
    await vi.waitFor(() => expect(synth.loadedSampleCount()).toBe(23));

    synth.playBeamFire();
    synth.playBeamFire();
    synth.playRingFire();
    expect(ctx.bufferSources).toHaveLength(2);
    ctx.currentTime += 0.2;
    synth.playBeamFire();
    expect(ctx.bufferSources).toHaveLength(3);
  });

  it('falls back silently to procedural synth when sample loading fails offline', async () => {
    const ctx = new FakeAudioContext();
    const loadSample = vi.fn(async () => {
      throw new Error('offline fail');
    });
    const synth = audioModule.createAudioSynth({
      createContext: () => ctx,
      storage: new MemoryStorage(),
      loadSample,
    });

    synth.unlock();
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(synth.loadedSampleCount()).toBe(0);

    synth.playPhaseThrough();
    synth.playOverdriveCue();
    expect(ctx.oscillators.length).toBeGreaterThanOrEqual(4);
  });

  it('creates a dash-ready voice only when active and unmuted', () => {
    const createAudioSynth = getFunction(audioModule, 'createAudioSynth') as (deps: {
      createContext: () => FakeAudioContext;
      storage: MemoryStorage;
    }) => {
      unlock: () => void;
      setMuted: (muted: boolean) => void;
      setPaused: (paused: boolean) => void;
      playDashReady: () => void;
    };

    const ctx = new FakeAudioContext();
    const synth = createAudioSynth({ createContext: () => ctx, storage: new MemoryStorage() });
    synth.unlock();
    const sounds = [() => synth.playDashReady()];

    for (const play of sounds) {
      const voicesBefore = ctx.oscillators.length;
      play();
      expect(ctx.oscillators.length).toBeGreaterThan(voicesBefore);
    }

    const unmutedVoices = ctx.oscillators.length;
    synth.setMuted(true);
    for (const play of sounds) play();
    expect(ctx.oscillators).toHaveLength(unmutedVoices);

    synth.setMuted(false);
    synth.setPaused(true);
    for (const play of sounds) play();
    expect(ctx.oscillators).toHaveLength(unmutedVoices);
  });
});
