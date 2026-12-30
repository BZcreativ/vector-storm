import { describe, expect, it } from 'vitest';
import { buildScoutReport } from '../src/engine/ScoutReport';
import { createSimulation } from '../src/engine/Simulation';
import { buildCoachingLine, computeRunBadges, computeStormGrade } from '../src/engine/Coaching';
import type { ScoutReport } from '../src/engine/ScoutReport';
import type { PersonalBestRecord } from '../src/utils/personalBestStore';

const base: ScoutReport = { ...buildScoutReport(createSimulation()), score: 100, survivalMs: 20000, scoutRead: 'UNPREDICTABLE GHOST', phaseThroughs: 1 };
const pb: PersonalBestRecord = { bestScore: 200, longestSurvivalMs: 30000, bestPeakMultiplier: 1, bestGrazes: 0, totalRuns: 1, clearedRuns: 0, dayKey: '2026-12-02' };

describe('coaching priority', () => {
  it.each([
    ['score PB beats early defeat and daily proximity', { score: 201, survivalMs: 1000 }, pb, 210, 'New personal best'],
    ['survival PB beats habit', { survivalMs: 31000, scoutRead: 'CORNER CAMPER' }, pb, null, 'New personal best'],
    ['near survival beats early defeat', { survivalMs: 10000 }, { ...pb, longestSurvivalMs: 15000 }, null, '5s away'],
    ['daily proximity beats early defeat', { survivalMs: 1000, score: 90 }, null, 100, '#1'],
    ['early defeat beats habits', { survivalMs: 11999, scoutRead: 'DASH SPAMMER' }, null, null, 'Use it early'],
    ['habit beats graze tip', { scoutRead: 'CORNER CAMPER', grazes: 8, phaseThroughs: 0 }, null, null, 'Leave the corner'],
    ['grazes with low clutch', { grazes: 5, peakMultiplier: 1.99 }, null, null, '5 close grazes'],
    ['no phase-throughs', { grazes: 0, phaseThroughs: 0, peakMultiplier: 3 }, null, null, '0 close grazes'],
    ['fallback with PB target', {}, pb, null, '30s'],
    ['fallback without PB', {}, null, null, '60'],
  ] satisfies [string, Partial<ScoutReport>, PersonalBestRecord | null, number | null, string][])('%s', (_name, patch, prior, top, expected) => {
    expect(buildCoachingLine({ ...base, ...patch }, prior, top)).toContain(expected);
  });
  it.each([
    ['CORNER CAMPER', 'Leave the corner'],
    ['CENTER HUGGER', 'Cross the center'],
    ['EDGE SKIRTER', 'Cut inward'],
    ['DASH SPAMMER', 'Save your Phase Dash'],
  ])('gives actionable advice for %s', (scoutRead, expected) => {
    expect(buildCoachingLine({ ...base, scoutRead }, null)).toContain(expected);
  });
  it('does not award first-run PB, ties, zero daily scores or out-of-range proximity', () => {
    expect(buildCoachingLine(base, { ...pb, totalRuns: 0, bestScore: 0 })).not.toContain('New personal best');
    expect(buildCoachingLine({ ...base, score: 200, survivalMs: 30000 }, pb)).not.toContain('New personal best');
    expect(buildCoachingLine(base, null, 0)).toContain('60');
    expect(buildCoachingLine({ ...base, score: 89 }, null, 100)).not.toContain('#1');
    expect(buildCoachingLine({ ...base, survivalMs: 24999 }, pb)).not.toContain('away');
  });
  it('is deterministic without mutating inputs', () => {
    const report = Object.freeze({ ...base });
    const prior = Object.freeze({ ...pb });
    const first = buildCoachingLine(report, prior, 200);
    for (let i = 0; i < 50; i++) expect(buildCoachingLine(report, prior, 200)).toBe(first);
  });
});

describe('run badges', () => {
  it('awards every eligible tag in stable order', () => {
    expect(computeRunBadges({ ...base, cleared: true, closestCallU: 11.9, phaseThroughs: 3, peakMultiplier: 3 }, true)).toEqual([
      'NEW PERSONAL BEST', 'STORM SOLVED', 'GHOST STEP', 'BEAM PHASER', 'CLUTCH 3x+', 'UNPREDICTABLE',
    ]);
  });
  it('excludes badges below thresholds and null closest call', () => {
    expect(computeRunBadges({ ...base, scoutRead: 'CENTER HUGGER', closestCallU: null, phaseThroughs: 2, peakMultiplier: 2.99 })).toEqual([]);
    expect(computeRunBadges({ ...base, scoutRead: 'CENTER HUGGER', closestCallU: 12 })).toEqual([]);
  });
});

describe('storm grade', () => {
  it('needs a clear for S, rewards early dodging and copes with an empty run', () => {
    const clear = { ...base, cleared: true, survivalMs: 60000, avgDodgeLeadMs: 400, adaptationsTriggered: 2, adaptationsSurvived: 2 };
    expect(computeStormGrade(clear)).toBe('S');
    expect(computeStormGrade({ ...clear, cleared: false })).toBe('A');
    expect(computeStormGrade({ ...clear, avgDodgeLeadMs: 0 })).toBe('A');
    expect(computeStormGrade({ ...clear, cleared: false, survivalMs: 15000, avgDodgeLeadMs: 267, adaptationsSurvived: 0 })).toBe('D');
    expect(computeStormGrade(buildScoutReport(createSimulation()))).toBe('D');
  });
});
