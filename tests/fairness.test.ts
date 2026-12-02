import { describe, expect, it } from 'vitest';
import * as simulationModule from '../src/engine/Simulation';
import * as hazardsModule from '../src/engine/Hazards';
import * as spawnerModule from '../src/engine/WaveSpawner';

type Vector2 = { x: number; y: number };
type HazardCandidate =
  | { kind: 'SWEEP_BEAM'; start: Vector2; end: Vector2 }
  | { kind: 'PULSE_RING'; center: Vector2; speed: number; maxRadius: number };
type HazardBeat = { hazards: HazardCandidate[] };
type SafeGrid = { steps: number; cells: Uint8Array };
type Simulation = {
  player: { position: Vector2; dashCooldownMs: number };
  hazardPool: { activeCount: number };
  deferredBeatMs: number;
};

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

function createRun(): Simulation {
  const createSimulation = getFunction(simulationModule, 'createSimulation') as () => Simulation;
  const resetRun = getFunction(simulationModule, 'resetRun') as (simulation: Simulation, seed: number) => void;
  const simulation = createSimulation();
  resetRun(simulation, 42);
  return simulation;
}

function createGrid(steps: number): SafeGrid {
  const cells = new Uint8Array((steps + 1) * 256);
  cells.fill(1);
  return { steps, cells };
}

function safeAt(grid: SafeGrid, step: number, x: number, y: number): boolean {
  return grid.cells[step * 256 + y * 16 + x] === 1;
}

const topEdgeBeam: HazardBeat = {
  hazards: [{ kind: 'SWEEP_BEAM', start: { x: 0, y: 0 }, end: { x: 800, y: 0 } }],
};

describe('fairness grid', () => {
  it('uses 16×16 cells at 50 ms samples and requires the whole cell to clear lethal geometry', () => {
    const buildSafeGrid = getFunction(spawnerModule, 'buildSafeGrid') as (
      candidate: HazardBeat,
      simulation: Simulation,
    ) => SafeGrid;
    const grid = buildSafeGrid(topEdgeBeam, createRun());

    expect(grid.steps).toBe(23);
    expect(safeAt(grid, 14, 8, 8)).toBe(true);
    expect(safeAt(grid, 14, 0, 0)).toBe(false);
    for (let step = 0; step <= grid.steps; step += 1) {
      let safeCells = 0;
      for (let cell = 0; cell < 256; cell += 1) {
        safeCells += grid.cells[step * 256 + cell];
      }
      expect(safeCells).toBeGreaterThanOrEqual(39);
    }
  });

  it('includes hazards already scheduled in the simulation', () => {
    const spawnSweepBeam = getFunction(hazardsModule, 'spawnSweepBeam') as (
      simulation: Simulation,
      start: Vector2,
      end: Vector2,
    ) => unknown;
    const buildSafeGrid = getFunction(spawnerModule, 'buildSafeGrid') as (
      candidate: HazardBeat,
      simulation: Simulation,
    ) => SafeGrid;
    const simulation = createRun();
    spawnSweepBeam(simulation, { x: 400, y: 0 }, { x: 400, y: 800 });

    const grid = buildSafeGrid(topEdgeBeam, simulation);
    expect(safeAt(grid, 14, 8, 8)).toBe(false);
  });

  it('rejects a beat that leaves fewer than 15% safe cells at one sample', () => {
    const isCandidateFair = getFunction(spawnerModule, 'isCandidateFair') as (
      candidate: HazardBeat,
      simulation: Simulation,
    ) => boolean;
    const hazards: HazardCandidate[] = [];
    for (let index = 0; index < 16; index += 1) {
      const coordinate = index * 50 + 25;
      hazards.push({ kind: 'SWEEP_BEAM', start: { x: coordinate, y: 0 }, end: { x: coordinate, y: 800 } });
      hazards.push({ kind: 'SWEEP_BEAM', start: { x: 0, y: coordinate }, end: { x: 800, y: coordinate } });
    }

    expect(isCandidateFair({ hazards }, createRun())).toBe(false);
  });
});

describe('time-expanded escape search', () => {
  it('finds a path through safe cells and rejects an unsafe next step', () => {
    const findSafePath = getFunction(spawnerModule, 'findSafePath') as (
      startCell: { x: number; y: number },
      safeGrid: SafeGrid,
      movementSpeed: number,
      dashReadyInMs: number,
    ) => boolean;
    const safeGrid = createGrid(1);
    expect(findSafePath({ x: 8, y: 8 }, safeGrid, 340, Number.POSITIVE_INFINITY)).toBe(true);

    safeGrid.cells.fill(0, 256);
    expect(findSafePath({ x: 8, y: 8 }, safeGrid, 340, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('does not traverse a 50 u cell in one 50 ms step at 340 u/s', () => {
    const findSafePath = getFunction(spawnerModule, 'findSafePath') as (
      startCell: { x: number; y: number },
      safeGrid: SafeGrid,
      movementSpeed: number,
      dashReadyInMs: number,
    ) => boolean;
    const grid = createGrid(1);
    grid.cells.fill(0, 256);
    grid.cells[256 + 1] = 1;

    expect(findSafePath({ x: 0, y: 0 }, grid, 340, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('allows one 150 u dash only after its cooldown has elapsed', () => {
    const findSafePath = getFunction(spawnerModule, 'findSafePath') as (
      startCell: { x: number; y: number },
      safeGrid: SafeGrid,
      movementSpeed: number,
      dashReadyInMs: number,
    ) => boolean;
    const grid = createGrid(4);
    grid.cells.fill(0);
    for (let step = 0; step < grid.steps; step += 1) {
      for (let x = 0; x <= 3; x += 1) {
        grid.cells[step * 256 + x] = 1;
      }
    }
    grid.cells[4 * 256 + 3] = 1;

    expect(findSafePath({ x: 0, y: 0 }, grid, 340, 0)).toBe(true);
    expect(findSafePath({ x: 0, y: 0 }, grid, 340, 50)).toBe(false);
  });

  it('allows dashing across a lethal vertical beam wall when dash is ready', () => {
    const findSafePath = getFunction(spawnerModule, 'findSafePath') as (
      startCell: { x: number; y: number },
      safeGrid: SafeGrid,
      movementSpeed: number,
      dashReadyInMs: number,
    ) => boolean;
    const grid = createGrid(4);
    for (let step = 1; step <= grid.steps; step += 1) {
      grid.cells[step * 256 + 0] = 0;
      grid.cells[step * 256 + 1] = 0;
    }
    grid.cells[4 * 256 + 2] = 0;

    expect(findSafePath({ x: 0, y: 0 }, grid, 340, 0)).toBe(true);
    expect(findSafePath({ x: 0, y: 0 }, grid, 340, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('fair beat scheduling', () => {
  it('spawns a fair beat and defers an unshiftable beat by 200 ms', () => {
    const spawnFairBeat = getFunction(spawnerModule, 'spawnFairBeat') as (
      simulation: Simulation,
      candidate: HazardBeat,
    ) => unknown[] | undefined;
    const simulation = createRun();
    const spawned = spawnFairBeat(simulation, topEdgeBeam);
    expect(spawned).toHaveLength(1);
    expect(simulation.hazardPool.activeCount).toBe(1);
    expect(simulation.deferredBeatMs).toBe(0);

    const hazards: HazardCandidate[] = [];
    for (let index = 0; index < 16; index += 1) {
      const coordinate = index * 50 + 25;
      hazards.push({ kind: 'SWEEP_BEAM', start: { x: coordinate, y: 0 }, end: { x: coordinate, y: 800 } });
      hazards.push({ kind: 'SWEEP_BEAM', start: { x: 0, y: coordinate }, end: { x: 800, y: coordinate } });
    }
    expect(spawnFairBeat(simulation, { hazards })).toBeUndefined();
    expect(simulation.deferredBeatMs).toBe(200);
  });
});