import { describe, expect, it, vi } from 'vitest';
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

class FakeGain extends FakeAudioNode {
  gain = { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
}

class FakeBufferSource extends FakeAudioNode {
  buffer: unknown = null;
  onended: (() => void) | null = null;
  start(): void {}
  stop(): void {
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
    return new FakeBufferSource();
  }
  createBiquadFilter(): FakeBiquadFilter {
    return new FakeBiquadFilter();
  }
  createBuffer(_ch: number, len: number): { getChannelData: () => Float32Array } {
    return { getChannelData: () => new Float32Array(len) };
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

  it('creates phase, dash-ready, adaptation, and death voices only when active and unmuted', () => {
    const createAudioSynth = getFunction(audioModule, 'createAudioSynth') as (deps: {
      createContext: () => FakeAudioContext;
      storage: MemoryStorage;
    }) => {
      unlock: () => void;
      setMuted: (muted: boolean) => void;
      setPaused: (paused: boolean) => void;
      playPhase: () => void;
      playDashReady: () => void;
      playAdaptation: () => void;
      playDeath: () => void;
    };

    const ctx = new FakeAudioContext();
    const synth = createAudioSynth({ createContext: () => ctx, storage: new MemoryStorage() });
    synth.unlock();
    const sounds = [
      () => synth.playPhase(),
      () => synth.playDashReady(),
      () => synth.playAdaptation(),
      () => synth.playDeath(),
    ];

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
