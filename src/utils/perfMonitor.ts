export type SoakStatus = 'WARMING' | 'PASS' | 'FAIL';

export interface PerfSnapshot {
  fps: number;
  avgFrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  elapsedSec: number;
  sampleCount: number;
  baselineHeapMB: number | null;
  currentHeapMB: number | null;
  heapGrowthPct: number | null;
  soakStatus: SoakStatus;
}

export interface PerfMonitor {
  recordFrame(frameMs: number, nowMs?: number): void;
  getSnapshot(nowMs?: number): PerfSnapshot;
  reset(): void;
}

export const PERF_WINDOW = 3600;
export const BASELINE_AT_SEC = 300;
export const SOAK_PASS_SEC = 1800;
export const P99_LIMIT_MS = 16.7;
export const HEAP_GROWTH_LIMIT_PCT = 10;
const MIN_SAMPLES_FOR_P99_FAIL = 60;

interface PerformanceWithMemory extends Performance {
  memory?: { usedJSHeapSize: number };
}

export function defaultMemoryReader(): number | null {
  const mem = (typeof performance !== 'undefined' ? (performance as PerformanceWithMemory).memory : undefined);
  return mem ? mem.usedJSHeapSize / (1024 * 1024) : null;
}

export function createPerfMonitor(memoryReader: () => number | null = defaultMemoryReader): PerfMonitor {
  const ring = new Float64Array(PERF_WINDOW);
  const scratch = new Float64Array(PERF_WINDOW);
  let head = 0;
  let count = 0;
  let startMs: number | null = null;
  let baselineHeapMB: number | null = null;

  const now = () => performance.now();

  return {
    recordFrame(frameMs, nowMs = now()) {
      if (startMs === null) startMs = nowMs;
      ring[head] = frameMs;
      head = (head + 1) % PERF_WINDOW;
      if (count < PERF_WINDOW) count++;
    },

    getSnapshot(nowMs = now()) {
      const elapsedSec = startMs === null ? 0 : Math.max(0, (nowMs - startMs) / 1000);

      let sum = 0;
      let max = 0;
      for (let i = 0; i < count; i++) {
        const v = ring[i];
        sum += v;
        if (v > max) max = v;
      }
      const avgFrameMs = count ? sum / count : 0;
      let p99FrameMs = 0;
      if (count) {
        const view = scratch.subarray(0, count);
        view.set(ring.subarray(0, count));
        view.sort();
        p99FrameMs = view[Math.ceil(0.99 * count) - 1];
      }

      let currentHeapMB: number | null = null;
      let heapGrowthPct: number | null = null;
      if (elapsedSec >= BASELINE_AT_SEC) {
        currentHeapMB = memoryReader();
        if (baselineHeapMB === null) baselineHeapMB = currentHeapMB;
        if (currentHeapMB !== null && baselineHeapMB) {
          heapGrowthPct = ((currentHeapMB - baselineHeapMB) / baselineHeapMB) * 100;
        }
      }

      const failing =
        (count >= MIN_SAMPLES_FOR_P99_FAIL && p99FrameMs >= P99_LIMIT_MS) ||
        (heapGrowthPct !== null && heapGrowthPct > HEAP_GROWTH_LIMIT_PCT);
      const soakStatus: SoakStatus = failing ? 'FAIL' : elapsedSec >= SOAK_PASS_SEC ? 'PASS' : 'WARMING';

      return {
        fps: avgFrameMs > 0 ? 1000 / avgFrameMs : 0,
        avgFrameMs,
        p99FrameMs,
        maxFrameMs: max,
        elapsedSec,
        sampleCount: count,
        baselineHeapMB,
        currentHeapMB,
        heapGrowthPct,
        soakStatus,
      };
    },

    reset() {
      head = 0;
      count = 0;
      startMs = null;
      baselineHeapMB = null;
    },
  };
}
