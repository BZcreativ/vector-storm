import type { ScoutReport } from '../engine/ScoutReport';
import type { StorageLike } from './leaderboardStore';

export const PB_STORAGE_KEY = 'vectorstorm.pb.v1';

export interface PersonalBestRecord {
  bestScore: number;
  longestSurvivalMs: number;
  bestPeakMultiplier: number;
  bestGrazes: number;
  totalRuns: number;
  clearedRuns: number;
  dayKey: string;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function emptyRecord(now: Date): PersonalBestRecord {
  return {
    bestScore: 0, longestSurvivalMs: 0, bestPeakMultiplier: 0, bestGrazes: 0,
    totalRuns: 0, clearedRuns: 0,
    dayKey: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
  };
}

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isRecord(value: unknown): value is PersonalBestRecord {
  return typeof value === 'object' && value !== null &&
    'bestScore' in value && nonnegative(value.bestScore) &&
    'longestSurvivalMs' in value && nonnegative(value.longestSurvivalMs) &&
    'bestPeakMultiplier' in value && nonnegative(value.bestPeakMultiplier) &&
    'bestGrazes' in value && nonnegative(value.bestGrazes) && Number.isInteger(value.bestGrazes) &&
    'totalRuns' in value && nonnegative(value.totalRuns) && Number.isInteger(value.totalRuns) &&
    'clearedRuns' in value && nonnegative(value.clearedRuns) && Number.isInteger(value.clearedRuns) &&
    value.clearedRuns <= value.totalRuns &&
    'dayKey' in value && typeof value.dayKey === 'string';
}

export function loadPersonalBest(now: Date = new Date(), storage: StorageLike | null = defaultStorage()): PersonalBestRecord {
  const empty = emptyRecord(now);
  try {
    const raw = storage?.getItem(PB_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isRecord(parsed) && parsed.dayKey === empty.dayKey ? parsed : empty;
  } catch {
    return empty;
  }
}

export function recordPersonalBest(report: ScoutReport, now: Date = new Date(), storage: StorageLike | null = defaultStorage()) {
  const previous = loadPersonalBest(now, storage);
  const current: PersonalBestRecord = {
    ...previous,
    bestScore: Math.max(previous.bestScore, report.score),
    longestSurvivalMs: Math.max(previous.longestSurvivalMs, report.survivalMs),
    bestPeakMultiplier: Math.max(previous.bestPeakMultiplier, report.peakMultiplier),
    bestGrazes: Math.max(previous.bestGrazes, report.grazes),
    totalRuns: previous.totalRuns + 1,
    clearedRuns: previous.clearedRuns + (report.cleared ? 1 : 0),
  };
  try {
    storage?.setItem(PB_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage may be disabled or full on booth kiosks.
  }
  return { previous, current, isNewBestScore: report.score > previous.bestScore, isNewLongestSurvival: report.survivalMs > previous.longestSurvivalMs };
}

export function clearPersonalBest(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(PB_STORAGE_KEY);
  } catch {
    // Storage may be disabled on booth kiosks.
  }
}