import { describe, expect, it } from 'vitest';
import { parsePerfFlag } from '../src/engine/SessionController';
import { createPerfMonitor } from '../src/utils/perfMonitor';

/** Feed `n` frames of `ms` each, 1 per `stepMs` of fake clock, starting at t0. */
function feed(m: ReturnType<typeof createPerfMonitor>, n: number, ms: number, t0 = 0, stepMs = 1000) {
  for (let i = 0; i < n; i++) m.recordFrame(ms, t0 + i * stepMs);
}

describe('perfMonitor', () => {
  it('computes avg, max, fps and p99 on synthetic samples', () => {
    const m = createPerfMonitor(() => null);
    for (let i = 1; i <= 100; i++) m.recordFrame(i, i);
    const s = m.getSnapshot(100);
    expect(s.sampleCount).toBe(100);
    expect(s.avgFrameMs).toBeCloseTo(50.5);
    expect(s.maxFrameMs).toBe(100);
    expect(s.p99FrameMs).toBe(99);
    expect(s.fps).toBeCloseTo(1000 / 50.5);
  });

  it('keeps only the last 3600 samples', () => {
    const m = createPerfMonitor(() => null);
    feed(m, 3600, 100, 0, 1);
    feed(m, 3600, 10, 3600, 1);
    const s = m.getSnapshot(7200);
    expect(s.sampleCount).toBe(3600);
    expect(s.maxFrameMs).toBe(10);
  });

  it('captures heap baseline only once, after 5 minutes', () => {
    let heap = 100;
    const m = createPerfMonitor(() => heap);
    feed(m, 100, 10, 0, 1000); // t = 0..99s
    expect(m.getSnapshot(299_000).heapGrowthPct).toBeNull();
    expect(m.getSnapshot(299_000).baselineHeapMB).toBeNull();
    expect(m.getSnapshot(300_000).baselineHeapMB).toBe(100);
    heap = 105;
    const s = m.getSnapshot(400_000);
    expect(s.baselineHeapMB).toBe(100);
    expect(s.heapGrowthPct).toBeCloseTo(5);
  });

  it('heap growth <=10% passes at 30 min, >10% fails', () => {
    let heap = 100;
    const m = createPerfMonitor(() => heap);
    feed(m, 100, 10, 0, 1000);
    m.getSnapshot(300_000);
    heap = 110;
    expect(m.getSnapshot(1_800_000).soakStatus).toBe('PASS');
    heap = 110.5;
    expect(m.getSnapshot(1_800_000).soakStatus).toBe('FAIL');
  });

  it('is WARMING before 30 min, PASS with no memory API', () => {
    const m = createPerfMonitor(() => null);
    feed(m, 100, 10, 0, 1000);
    expect(m.getSnapshot(1_000_000).soakStatus).toBe('WARMING');
    const s = m.getSnapshot(1_800_000);
    expect(s.heapGrowthPct).toBeNull();
    expect(s.soakStatus).toBe('PASS');
  });

  it('fails when p99 >= 16.7ms with >= 60 samples, not before', () => {
    const m = createPerfMonitor(() => null);
    feed(m, 59, 20);
    expect(m.getSnapshot(59_000).soakStatus).toBe('WARMING');
    m.recordFrame(20, 59_000);
    expect(m.getSnapshot(60_000).soakStatus).toBe('FAIL');

    const ok = createPerfMonitor(() => null);
    feed(ok, 100, 16.6);
    expect(ok.getSnapshot(100_000).soakStatus).toBe('WARMING');
    feed(ok, 1, 16.7);
    feed(ok, 99, 16.6, 101_000);
    expect(ok.getSnapshot(1_800_000).soakStatus).toBe('PASS');
  });

  it('reset() clears samples, clock and baseline', () => {
    let heap = 100;
    const m = createPerfMonitor(() => heap);
    feed(m, 100, 20, 0, 1000);
    m.getSnapshot(300_000);
    m.reset();
    const s = m.getSnapshot(300_000);
    expect(s.sampleCount).toBe(0);
    expect(s.elapsedSec).toBe(0);
    expect(s.baselineHeapMB).toBeNull();
    expect(s.soakStatus).toBe('WARMING');
  });
});

describe('parsePerfFlag', () => {
  it('detects ?perf=1 alongside kiosk', () => {
    expect(parsePerfFlag('?perf=1')).toBe(true);
    expect(parsePerfFlag('?kiosk=1&perf=1')).toBe(true);
    expect(parsePerfFlag('?perf=0')).toBe(false);
    expect(parsePerfFlag('')).toBe(false);
  });
});
