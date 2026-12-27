import { describe, expect, it } from 'vitest';
import {
  computeConvergence,
  createChoreographyState,
  markPlayerActed,
  resolveSingleClassifier,
  sampleChoreography,
  snapIntro,
  startIntro,
  startOutro,
  stepChoreography,
  triggerGrazePulse,
} from '../src/v2/runtime/Choreography';

describe('VECTOR STORM V2 presentation Choreography', () => {
  it('advances 1.1s non-blocking intro stages cleanly from gimbal snap -> ripple -> curb sweep -> steady', () => {
    const state = createChoreographyState();
    startIntro(state);

    // 0-300 ms: gimbal snap phase
    stepChoreography(state, 150);
    const early = sampleChoreography(state, 0);
    expect(early.gimbalSnap).toBeGreaterThan(0);
    expect(early.gimbalSnap).toBeLessThan(1);
    expect(early.spawnRipple).toBe(0);
    expect(early.curbSweepStage).toBe(0);

    // 300-700 ms: plumb reticle drop + y=0 spawn ripple
    stepChoreography(state, 350); // total 500 ms
    const mid = sampleChoreography(state, 0);
    expect(mid.gimbalSnap).toBe(1);
    expect(mid.spawnRipple).toBeGreaterThan(0);
    expect(mid.spawnRipple).toBeLessThanOrEqual(1);

    // 700-1100 ms: 3-segment curb highlight
    stepChoreography(state, 350); // total 850 ms
    const late = sampleChoreography(state, 0);
    expect(late.curbSweepStage).toBeGreaterThanOrEqual(1);
    expect(late.curbSweepStage).toBeLessThanOrEqual(3);

    // Past 1100 ms: steady state
    stepChoreography(state, 400); // total 1250 ms
    const steady = sampleChoreography(state, 0);
    expect(steady.gimbalSnap).toBe(1);
    expect(steady.spawnRipple).toBe(0);
    expect(steady.curbOpacity).toBe(1);
  });

  it('snaps all intro and outro tweens to steady-state in a single frame on instant R restart', () => {
    const state = createChoreographyState();
    startIntro(state);
    stepChoreography(state, 120);
    startOutro(state, 'failed');
    stepChoreography(state, 180);

    snapIntro(state);
    const snap = sampleChoreography(state, 0);
    expect(snap.introSnap).toBe(1);
    expect(snap.gimbalSnap).toBe(1);
    expect(snap.spawnRipple).toBe(0);
    expect(snap.outroMode).toBe('none');
    expect(snap.visualTimeScale).toBe(1);
  });

  it('fades the 3-segment curb onboarding cue out cleanly after first player movement or dash', () => {
    const state = createChoreographyState();
    startIntro(state);
    stepChoreography(state, 1200);
    expect(sampleChoreography(state, 0).curbOpacity).toBe(1);

    markPlayerActed(state);
    stepChoreography(state, 300);
    const fading = sampleChoreography(state, 0);
    expect(fading.curbOpacity).toBeGreaterThan(0);
    expect(fading.curbOpacity).toBeLessThan(1);

    stepChoreography(state, 600);
    expect(sampleChoreography(state, 0).curbOpacity).toBe(0);
  });

  it('computes 50s-60s gimbal convergence ramp clamped cleanly to [0, 1]', () => {
    expect(computeConvergence(0)).toBe(0);
    expect(computeConvergence(49_999)).toBe(0);
    expect(computeConvergence(55_000)).toBeCloseTo(0.5, 5);
    expect(computeConvergence(60_000)).toBe(1);
    expect(computeConvergence(72_000)).toBe(1);
  });

  it('drives STORM CLEARED curb pulse and SHIELDS DOWN 0.25x visual slow-mo cleanly', () => {
    const state = createChoreographyState();
    startOutro(state, 'cleared');
    stepChoreography(state, 200);
    const clearedMid = sampleChoreography(state, 60_000);
    expect(clearedMid.outroMode).toBe('cleared');
    expect(clearedMid.curbPulse).toBeGreaterThan(0);
    expect(clearedMid.visualTimeScale).toBe(1);

    startOutro(state, 'failed');
    stepChoreography(state, 150);
    const failedEarly = sampleChoreography(state, 32_000);
    expect(failedEarly.outroMode).toBe('failed');
    expect(failedEarly.visualTimeScale).toBe(0.25);

    stepChoreography(state, 300); // total 450 ms (> 300 ms slow-mo window)
    const failedLate = sampleChoreography(state, 32_000);
    expect(failedLate.visualTimeScale).toBe(1);
  });

  it('gates AI Director environmental reactions to at most 1 valid classifier and decays graze pulse', () => {
    expect(resolveSingleClassifier(null)).toBeNull();
    expect(resolveSingleClassifier('CORNER_CAMPER')).toBe('CORNER_CAMPER');
    expect(resolveSingleClassifier('UNKNOWN')).toBeNull();

    const state = createChoreographyState();
    triggerGrazePulse(state);
    expect(sampleChoreography(state, 0).grazePulse).toBe(1);
    stepChoreography(state, 175);
    const decayed = sampleChoreography(state, 0).grazePulse;
    expect(decayed).toBeGreaterThan(0);
    expect(decayed).toBeLessThan(1);
    stepChoreography(state, 500);
    expect(sampleChoreography(state, 0).grazePulse).toBe(0);
  });
});
