import { describe, expect, it } from 'vitest';
import * as storeModule from '../src/utils/leaderboardStore';

type ScoreRecord = {
  initials: string;
  score: number;
  cleared: boolean;
  survivalMs: number;
  grazes: number;
  peakMult: number;
  scoutRead: string;
  timestamp: number;
};

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('leaderboardStore', () => {
  it('starts empty and safely falls back on corrupt or malformed localStorage payloads', () => {
    const loadScores = getFunction(storeModule, 'loadScores') as (storage?: MemoryStorage) => ScoreRecord[];
    const storage = new MemoryStorage();
    expect(loadScores(storage)).toEqual([]);

    storage.setItem('vectorstorm.scores.v1', '{bad json');
    expect(loadScores(storage)).toEqual([]);

    storage.setItem('vectorstorm.scores.v1', JSON.stringify({ notAnArray: true }));
    expect(loadScores(storage)).toEqual([]);

    storage.setItem(
      'vectorstorm.scores.v1',
      JSON.stringify([
        { initials: 'OK1', score: 1200, cleared: false, survivalMs: 12000, grazes: 1, peakMult: 1.25, scoutRead: 'CORNER CAMPER', timestamp: 1000 },
        { initials: 123, score: 'bad' },
      ]),
    );
    const loaded = loadScores(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].initials).toBe('OK1');
  });

  it('filters daily scores by local calendar date, ranks top 10, qualifies top-10, clears today, and exports CSV', () => {
    const saveScore = getFunction(storeModule, 'saveScore') as (record: ScoreRecord, storage?: MemoryStorage) => ScoreRecord[];
    const getDailyScores = getFunction(storeModule, 'getDailyScores') as (now: Date, storage?: MemoryStorage) => ScoreRecord[];
    const getAllTimeScores = getFunction(storeModule, 'getAllTimeScores') as (storage?: MemoryStorage) => ScoreRecord[];
    const qualifiesForDailyTopTen = getFunction(storeModule, 'qualifiesForDailyTopTen') as (
      score: number,
      now: Date,
      storage?: MemoryStorage,
    ) => boolean;
    const clearTodayScores = getFunction(storeModule, 'clearTodayScores') as (now: Date, storage?: MemoryStorage) => ScoreRecord[];
    const exportScoresToCsv = getFunction(storeModule, 'exportScoresToCsv') as (records: ScoreRecord[]) => string;

    const storage = new MemoryStorage();
    const today = new Date(2026, 11, 2, 14, 0, 0);
    const yesterday = new Date(2026, 11, 1, 14, 0, 0);

    saveScore(
      { initials: 'OLD', score: 99999, cleared: true, survivalMs: 60000, grazes: 10, peakMult: 5, scoutRead: 'UNPREDICTABLE GHOST', timestamp: yesterday.getTime() },
      storage,
    );

    for (let i = 0; i < 12; i += 1) {
      saveScore(
        {
          initials: `P${String(i).padStart(2, '0')}`,
          score: (i + 1) * 500,
          cleared: i >= 8,
          survivalMs: 30000 + i * 1000,
          grazes: i,
          peakMult: 2,
          scoutRead: 'CENTER HUGGER',
          timestamp: today.getTime() + i,
        },
        storage,
      );
    }

    const daily = getDailyScores(today, storage);
    expect(daily).toHaveLength(10);
    expect(daily[0].score).toBe(6000);
    expect(daily[9].score).toBe(1500);
    expect(getAllTimeScores(storage)[0].initials).toBe('OLD');

    expect(qualifiesForDailyTopTen(1600, today, storage)).toBe(true);
    expect(qualifiesForDailyTopTen(1400, today, storage)).toBe(false);

    const csv = exportScoresToCsv(daily);
    expect(csv.split('\n')[0]).toContain('initials,score,cleared');
    expect(csv).toContain('P11,6000');

    clearTodayScores(today, storage);
    expect(getDailyScores(today, storage)).toEqual([]);
    expect(getAllTimeScores(storage)).toHaveLength(1);
    expect(getAllTimeScores(storage)[0].initials).toBe('OLD');
  });
});
