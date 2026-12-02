import { describe, expect, it } from 'vitest';
import * as scoutModule from '../src/engine/ScoutReport';
import * as simulationModule from '../src/engine/Simulation';

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('ScoutReport telemetry', () => {
  it('computes closestCall < 40u, avgDodgeLeadMs, arena coverage, and UNPREDICTABLE GHOST fallback', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => {
      closestCallU: number;
      dodgeLeadSumMs: number;
      dodgeLeadCount: number;
      cleared: boolean;
      score: number;
      grazes: number;
      phaseThroughs: number;
      peakMultiplier: number;
      runTicks: number;
      director: {
        visitedCells: Uint8Array;
        postWarmupMs: number;
        classifierActiveMs: Record<string, number>;
        adaptationsTriggered: number;
        adaptationsSurvived: number;
      };
    };
    const resetRun = getFunction(simulationModule, 'resetRun') as (sim: object, seed: number) => void;
    const buildScoutReport = getFunction(scoutModule, 'buildScoutReport') as (sim: object) => {
      headline: string;
      closestCallU: number | null;
      avgDodgeLeadMs: number | null;
      arenaCoveragePct: number;
      scoutRead: string;
      adaptationsSurvived: number;
      adaptationsTriggered: number;
    };

    const sim = createSimulation();
    resetRun(sim, 1);
    sim.cleared = true;
    sim.runTicks = 3600;
    sim.closestCallU = 45;
    sim.dodgeLeadSumMs = 900;
    sim.dodgeLeadCount = 3;
    sim.director.visitedCells[0] = 1;
    sim.director.visitedCells[1] = 1;
    sim.director.visitedCells[2] = 1;
    sim.director.visitedCells[3] = 1;
    sim.director.visitedCells[4] = 1;
    sim.director.postWarmupMs = 45_000;
    sim.director.classifierActiveMs.CORNER_CAMPER = 10_000; // <= 30% -> UNPREDICTABLE GHOST
    sim.director.adaptationsTriggered = 4;
    sim.director.adaptationsSurvived = 3;

    const first = buildScoutReport(sim);
    expect(first.headline).toBe('STORM CLEARED');
    expect(first.closestCallU).toBeNull();
    expect(first.avgDodgeLeadMs).toBe(300);
    expect(first.arenaCoveragePct).toBe(20);
    expect(first.scoutRead).toBe('UNPREDICTABLE GHOST');
    expect(first.adaptationsSurvived).toBe(3);

    sim.closestCallU = 11.4;
    sim.cleared = false;
    sim.runTicks = 42 * 60;
    sim.director.classifierActiveMs.CORNER_CAMPER = 20_000; // > 30%
    const second = buildScoutReport(sim);
    expect(second.headline).toBe('SHIELDS DOWN at 0:42');
    expect(second.closestCallU).toBeCloseTo(11.4);
    expect(second.scoutRead).toBe('CORNER CAMPER');
  });
});
