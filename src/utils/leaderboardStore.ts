export const LEADERBOARD_STORAGE_KEY = 'vectorstorm.scores.v1';

export interface ScoreRecord {
  initials: string;
  score: number;
  cleared: boolean;
  survivalMs: number;
  grazes: number;
  peakMult: number;
  scoutRead: string;
  timestamp: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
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

function isValidScoreRecord(value: unknown): value is ScoreRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.initials === 'string' &&
    rec.initials.length > 0 &&
    typeof rec.score === 'number' &&
    Number.isFinite(rec.score) &&
    typeof rec.cleared === 'boolean' &&
    typeof rec.survivalMs === 'number' &&
    Number.isFinite(rec.survivalMs) &&
    typeof rec.grazes === 'number' &&
    Number.isFinite(rec.grazes) &&
    typeof rec.peakMult === 'number' &&
    Number.isFinite(rec.peakMult) &&
    typeof rec.scoutRead === 'string' &&
    typeof rec.timestamp === 'number' &&
    Number.isFinite(rec.timestamp)
  );
}

function sameLocalDate(aMs: number, b: Date): boolean {
  const a = new Date(aMs);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function sortRecords(records: ScoreRecord[]): ScoreRecord[] {
  return [...records].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.cleared !== a.cleared) return b.cleared ? 1 : -1;
    return a.timestamp - b.timestamp;
  });
}

export function loadScores(storage: StorageLike | null = defaultStorage()): ScoreRecord[] {
  if (!storage) {
    return [];
  }
  try {
    const raw = storage.getItem(LEADERBOARD_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidScoreRecord);
  } catch {
    return [];
  }
}

function writeScores(records: ScoreRecord[], storage: StorageLike | null = defaultStorage()): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors gracefully in booth mode
  }
}

export function saveScore(
  record: ScoreRecord,
  storage: StorageLike | null = defaultStorage(),
): ScoreRecord[] {
  const existing = loadScores(storage);
  const next = sortRecords([...existing, record]);
  writeScores(next, storage);
  return next;
}

export function getDailyScores(
  now: Date = new Date(),
  storage: StorageLike | null = defaultStorage(),
  limit = 10,
): ScoreRecord[] {
  const all = loadScores(storage);
  return sortRecords(all.filter(r => sameLocalDate(r.timestamp, now))).slice(0, limit);
}

export function getAllTimeScores(
  storage: StorageLike | null = defaultStorage(),
  limit = 10,
): ScoreRecord[] {
  return sortRecords(loadScores(storage)).slice(0, limit);
}

export function qualifiesForDailyTopTen(
  score: number,
  now: Date = new Date(),
  storage: StorageLike | null = defaultStorage(),
): boolean {
  const daily = getDailyScores(now, storage, 10);
  if (daily.length < 10) {
    return true;
  }
  return score > daily[daily.length - 1].score;
}

export function getDailyRank(
  score: number,
  now: Date = new Date(),
  storage: StorageLike | null = defaultStorage(),
): number {
  const daily = sortRecords(loadScores(storage).filter(r => sameLocalDate(r.timestamp, now)));
  let rank = 1;
  for (const rec of daily) {
    if (rec.score > score) {
      rank += 1;
    }
  }
  return rank;
}

export function clearTodayScores(
  now: Date = new Date(),
  storage: StorageLike | null = defaultStorage(),
): ScoreRecord[] {
  const remaining = loadScores(storage).filter(r => !sameLocalDate(r.timestamp, now));
  writeScores(remaining, storage);
  return remaining;
}

export function exportScoresToCsv(records: readonly ScoreRecord[]): string {
  const header = 'initials,score,cleared,survivalMs,grazes,peakMult,scoutRead,timestamp';
  const rows = records.map(r => {
    const safeRead = `"${r.scoutRead.replace(/"/g, '""')}"`;
    return [
      r.initials,
      Math.round(r.score),
      r.cleared ? 'true' : 'false',
      Math.round(r.survivalMs),
      r.grazes,
      r.peakMult.toFixed(2),
      safeRead,
      r.timestamp,
    ].join(',');
  });
  return [header, ...rows].join('\n');
}
