import { describe, expect, it } from 'vitest';
import { buildScoutReport } from '../src/engine/ScoutReport';
import { createSimulation } from '../src/engine/Simulation';
import { clearPersonalBest, loadPersonalBest, PB_STORAGE_KEY, recordPersonalBest } from '../src/utils/personalBestStore';
import type { StorageLike } from '../src/utils/leaderboardStore';

const now = new Date(2026, 11, 2, 13);
const report = () => ({ ...buildScoutReport(createSimulation()), score: 100, survivalMs: 20000, peakMultiplier: 3, grazes: 6 });
function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: key => { data.delete(key); } };
}

describe('personal best store', () => {
  it('saves maxima, counts runs and clears without mutating previous records', () => {
    const storage = memoryStorage();
    const first = recordPersonalBest(report(), now, storage);
    expect(first.previous.totalRuns).toBe(0);
    expect(first.isNewBestScore).toBe(true);
    expect(first.isNewLongestSurvival).toBe(true);
    const second = recordPersonalBest({ ...report(), score: 90, survivalMs: 19000, cleared: true, grazes: 2, peakMultiplier: 1 }, now, storage);
    expect(second.current).toMatchObject({ bestScore: 100, longestSurvivalMs: 20000, bestPeakMultiplier: 3, bestGrazes: 6, totalRuns: 2, clearedRuns: 1, dayKey: '2026-12-02' });
    expect(second.isNewBestScore).toBe(false);
    expect(second.isNewLongestSurvival).toBe(false);
    expect(loadPersonalBest(now, storage)).toEqual(second.current);
    clearPersonalBest(storage);
    expect(loadPersonalBest(now, storage).totalRuns).toBe(0);
  });
  it('resets at local midnight and records the new day independently', () => {
    const storage = memoryStorage();
    recordPersonalBest(report(), now, storage);
    const tomorrow = new Date(2026, 11, 3);
    expect(loadPersonalBest(tomorrow, storage)).toMatchObject({ totalRuns: 0, bestScore: 0, dayKey: '2026-12-03' });
    expect(recordPersonalBest({ ...report(), score: 1 }, tomorrow, storage).current.bestScore).toBe(1);
  });
  it('uses strict improvements and independent score/survival flags', () => {
    const storage = memoryStorage();
    recordPersonalBest(report(), now, storage);
    expect(recordPersonalBest(report(), now, storage)).toMatchObject({ isNewBestScore: false, isNewLongestSurvival: false });
    expect(recordPersonalBest({ ...report(), score: 101 }, now, storage)).toMatchObject({ isNewBestScore: true, isNewLongestSurvival: false });
    expect(recordPersonalBest({ ...report(), survivalMs: 21000 }, now, storage)).toMatchObject({ isNewBestScore: false, isNewLongestSurvival: true });
  });
  it.each(['{', 'null', '[]', '{}', '{"bestScore":-1}'])('rejects corrupt or invalid storage: %s', raw => {
    const storage = memoryStorage();
    storage.setItem(PB_STORAGE_KEY, raw);
    expect(loadPersonalBest(now, storage).totalRuns).toBe(0);
  });
  it('survives null, absent and throwing storage', () => {
    const broken: StorageLike = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('blocked'); } };
    for (const storage of [null, broken]) {
      expect(loadPersonalBest(now, storage).totalRuns).toBe(0);
      expect(recordPersonalBest(report(), now, storage).current.totalRuns).toBe(1);
      expect(() => clearPersonalBest(storage)).not.toThrow();
    }
    expect(() => loadPersonalBest()).not.toThrow();
  });
});