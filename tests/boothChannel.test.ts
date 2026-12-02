import { describe, expect, it, vi } from 'vitest';
import * as boothModule from '../src/utils/boothChannel';

class FakeBroadcastChannel {
  static channels = new Map<string, Set<FakeBroadcastChannel>>();
  name: string;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  closed = false;

  constructor(name: string) {
    this.name = name;
    const group = FakeBroadcastChannel.channels.get(name) ?? new Set();
    group.add(this);
    FakeBroadcastChannel.channels.set(name, group);
  }

  postMessage(data: unknown): void {
    const group = FakeBroadcastChannel.channels.get(this.name);
    if (!group) return;
    for (const peer of group) {
      if (peer !== this && !peer.closed) {
        peer.onmessage?.({ data });
      }
    }
  }

  close(): void {
    this.closed = true;
    FakeBroadcastChannel.channels.get(this.name)?.delete(this);
  }
}

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('boothChannel and #/leaderboard routing', () => {
  it('routes #/leaderboard to leaderboard view and everything else to game view', () => {
    const getBoothRoute = getFunction(boothModule, 'getBoothRoute') as (hash: string) => string;
    expect(getBoothRoute('#/leaderboard')).toBe('leaderboard');
    expect(getBoothRoute('#/LEADERBOARD/')).toBe('leaderboard');
    expect(getBoothRoute('')).toBe('game');
    expect(getBoothRoute('#/')).toBe('game');
  });

  it('syncs telemetry and high-score events on vectorstorm-booth without failing if BroadcastChannel is absent', () => {
    FakeBroadcastChannel.channels.clear();
    const createBoothChannel = getFunction(boothModule, 'createBoothChannel') as (
      factory?: (name: string) => FakeBroadcastChannel,
    ) => {
      publishTelemetry: (payload: object) => void;
      publishScoreSaved: (record: object, isNewHighScore: boolean) => void;
      subscribe: (handler: (msg: { type: string; payload: unknown }) => void) => () => void;
      close: () => void;
    };

    const sender = createBoothChannel(name => new FakeBroadcastChannel(name));
    const receiver = createBoothChannel(name => new FakeBroadcastChannel(name));
    const received: Array<{ type: string; payload: unknown }> = [];
    const unsub = receiver.subscribe(msg => received.push(msg));

    sender.publishTelemetry({ score: 1500, multiplier: 2.25, runTimeMs: 12000 });
    sender.publishScoreSaved({ initials: 'ACE', score: 9999 }, true);

    expect(received).toHaveLength(2);
    expect(received[0].type).toBe('TELEMETRY');
    expect(received[1].type).toBe('NEW_HIGH_SCORE');

    unsub();
    sender.close();
    receiver.close();

    // No BroadcastChannel fallback
    const fallback = createBoothChannel(() => {
      throw new Error('unsupported');
    });
    expect(() => fallback.publishTelemetry({ score: 100 })).not.toThrow();
    const stop = fallback.subscribe(vi.fn());
    expect(() => stop()).not.toThrow();
    expect(() => fallback.close()).not.toThrow();
  });
});
