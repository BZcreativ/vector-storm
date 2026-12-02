import { describe, expect, it } from 'vitest';
import * as simulationModule from '../src/engine/Simulation';
import * as hazardsModule from '../src/engine/Hazards';

type Vector2 = { x: number; y: number };
type Simulation = {
  state: string;
  runTimeMs: number;
  score: number;
  random: () => number;
  hazardPool: { activeCount: number };
};

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('clean run reset', () => {
  it('reuses pools and clears hazards, score, timers, and seeded random state', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => Simulation;
    const resetRun = getFunction(simulationModule, 'resetRun') as (simulation: Simulation, seed: number) => void;
    const spawnSweepBeam = getFunction(hazardsModule, 'spawnSweepBeam') as (
      simulation: Simulation,
      start: Vector2,
      end: Vector2,
    ) => unknown;
    const stepSimulation = getFunction(simulationModule, 'stepSimulation') as (
      simulation: Simulation,
      input: object,
      dt: number,
    ) => void;
    const simulation = createSimulation();
    resetRun(simulation, 987);
    const pool = simulation.hazardPool;
    const expectedRandom = simulation.random();
    spawnSweepBeam(simulation, { x: 400, y: 0 }, { x: 400, y: 800 });
    for (let tick = 0; tick < 10; tick += 1) {
      stepSimulation(simulation, {}, 1 / 60);
    }
    expect(simulation.hazardPool.activeCount).toBe(1);

    resetRun(simulation, 987);
    expect(simulation.hazardPool).toBe(pool);
    expect(simulation.hazardPool.activeCount).toBe(0);
    expect(simulation.runTimeMs).toBe(0);
    expect(simulation.score).toBe(0);
    expect(simulation.state).toBe('PLAYING');
    expect(simulation.random()).toBe(expectedRandom);
  });

  it('clears ten consecutive hazard sets without exceeding the 200 ms reset budget', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => Simulation;
    const resetRun = getFunction(simulationModule, 'resetRun') as (simulation: Simulation, seed: number) => void;
    const spawnSweepBeam = getFunction(hazardsModule, 'spawnSweepBeam') as (
      simulation: Simulation,
      start: Vector2,
      end: Vector2,
    ) => unknown;
    const simulation = createSimulation();
    let longestResetMs = 0;

    for (let run = 0; run < 10; run += 1) {
      resetRun(simulation, run);
      spawnSweepBeam(simulation, { x: 400, y: 0 }, { x: 400, y: 800 });
      const start = performance.now();
      resetRun(simulation, run + 1);
      longestResetMs = Math.max(longestResetMs, performance.now() - start);
      expect(simulation.hazardPool.activeCount).toBe(0);
      expect(simulation.score).toBe(0);
    }

    expect(longestResetMs).toBeLessThan(200);
  });
});