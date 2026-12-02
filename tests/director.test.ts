import { describe, expect, it } from 'vitest';
import * as directorModule from '../src/engine/AdaptiveDirector';
import * as hazardsModule from '../src/engine/Hazards';
import * as spawnerModule from '../src/engine/WaveSpawner';
import * as simulationModule from '../src/engine/Simulation';
import * as botModule from '../src/engine/Bot';

type Vector2 = { x: number; y: number };
type Simulation = {
  score: number;
  runTimeMs: number;
  hazardPool: { activeCount: number };
  player: { position: Vector2 };
  director: {
    heatmap: Float32Array;
    adaptationsTriggered: number;
    activeCallout: { label: string; classifierId: string; targetCells: number[] } | null;
  };
};

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('Adaptive AI Director', () => {
  it('maintains a normalized 5x5 heatmap with a 3.0 second half-life and silent 15 second warmup', () => {
    const createDirectorState = getFunction(directorModule, 'createDirectorState') as () => {
      heatmap: Float32Array;
      adaptationsTriggered: number;
    };
    const updateDirector = getFunction(directorModule, 'updateDirector') as (
      director: object,
      player: { position: Vector2; dashCooldownMs: number; isDashing: boolean },
      runTimeMs: number,
      dtSeconds: number,
    ) => { triggered: string | null; beat: object | null };

    const director = createDirectorState();
    const cornerPlayer = { position: { x: 40, y: 40 }, dashCooldownMs: 0, isDashing: false };

    for (let step = 1; step <= 149; step += 1) {
      const result = updateDirector(director, cornerPlayer, step * 100, 0.1);
      expect(result.triggered).toBeNull();
    }
    expect(director.adaptationsTriggered).toBe(0);

    let sum = 0;
    for (let cell = 0; cell < 25; cell += 1) {
      sum += director.heatmap[cell];
    }
    expect(sum).toBeCloseTo(1, 5);
    expect(director.heatmap[0]).toBeGreaterThan(0.95);

    // Move to center (cell 12) for 3.0 s (30 steps at 10 Hz); corner mass halves, center gains >= 0.5
    const centerPlayer = { position: { x: 400, y: 400 }, dashCooldownMs: 0, isDashing: false };
    for (let step = 0; step < 30; step += 1) {
      updateDirector(director, centerPlayer, 15_000 + step * 100, 0.1);
    }
    expect(director.heatmap[12]).toBeGreaterThan(0.45);
    expect(director.heatmap[0]).toBeLessThan(0.55);
  });

  it('triggers CORNER_CAMPER above 45%, respects 10% hysteresis (<35%) and 4.0 second cooldown', () => {
    const createDirectorState = getFunction(directorModule, 'createDirectorState') as () => {
      heatmap: Float32Array;
      adaptationsTriggered: number;
      activeCallout: { label: string; classifierId: string; targetCells: number[] } | null;
    };
    const updateDirector = getFunction(directorModule, 'updateDirector') as (
      director: object,
      player: { position: Vector2; dashCooldownMs: number; isDashing: boolean },
      runTimeMs: number,
      dtSeconds: number,
    ) => { triggered: string | null; targetCells: number[]; beat: { hazards: unknown[] } | null };

    const director = createDirectorState();
    const cornerPlayer = { position: { x: 40, y: 40 }, dashCooldownMs: 0, isDashing: false };

    // Warmup occupancy in corner (0..14.9s)
    for (let step = 1; step < 150; step += 1) {
      updateDirector(director, cornerPlayer, step * 100, 0.1);
    }
    const first = updateDirector(director, cornerPlayer, 15_000, 0.1);
    expect(first.triggered).toBe('CORNER_CAMPER');
    expect(first.targetCells).toContain(0);
    expect(first.beat?.hazards.length).toBeGreaterThan(0);
    expect(director.activeCallout?.classifierId).toBe('CORNER_CAMPER');

    // Within 4.0 s cooldown, does not re-fire
    const duringCooldown = updateDirector(director, cornerPlayer, 17_000, 0.1);
    expect(duringCooldown.triggered).toBeNull();

    // Move to edge cell (2, 0 -> x=400, y=40) to drop corners below 45% but keep above 35% (still latched)
    const edgePlayer = { position: { x: 400, y: 40 }, dashCooldownMs: 0, isDashing: false };
    let t = 15_100;
    let stepsInCooldown = 0;
    while (director.heatmap[0] + director.heatmap[4] + director.heatmap[20] + director.heatmap[24] > 0.38) {
      t += 100;
      stepsInCooldown += 1;
      expect(updateDirector(director, edgePlayer, t, 0.1).triggered).toBeNull();
    }
    // Wait out remaining 4.0s cooldown while corner stays between 35%-45% (still latched, must not re-fire)
    while (stepsInCooldown < 45) {
      t += 100;
      stepsInCooldown += 1;
      expect(updateDirector(director, cornerPlayer, t, 0.1).triggered).toBeNull();
    }

    // Release below 35%, then re-enter corner -> triggers again
    while (director.heatmap[0] + director.heatmap[4] + director.heatmap[20] + director.heatmap[24] >= 0.34) {
      t += 100;
      updateDirector(director, edgePlayer, t, 0.1);
    }
    // Ensure 4.0s cooldown is fully elapsed after any earlier trigger
    for (let i = 0; i < 40; i += 1) {
      t += 100;
      updateDirector(director, edgePlayer, t, 0.1);
    }
    let reTriggeredClassifier: string | null = null;
    for (let i = 0; i < 60; i += 1) {
      t += 100;
      const res = updateDirector(director, cornerPlayer, t, 0.1);
      if (res.triggered) {
        reTriggeredClassifier = res.triggered;
        break;
      }
    }
    expect(reTriggeredClassifier).toBe('CORNER_CAMPER');
  });

  it('triggers CENTER_HUGGER above 55% in the center 3x3 and spawns converging Pulse Rings', () => {
    const createDirectorState = getFunction(directorModule, 'createDirectorState') as () => object;
    const updateDirector = getFunction(directorModule, 'updateDirector') as (
      director: object,
      player: { position: Vector2; dashCooldownMs: number; isDashing: boolean },
      runTimeMs: number,
      dtSeconds: number,
    ) => { triggered: string | null; targetCells: number[]; beat: { hazards: Array<{ kind: string }> } | null };

    const director = createDirectorState();
    const centerPlayer = { position: { x: 400, y: 400 }, dashCooldownMs: 0, isDashing: false };
    for (let step = 1; step < 150; step += 1) {
      updateDirector(director, centerPlayer, step * 100, 0.1);
    }
    const result = updateDirector(director, centerPlayer, 15_000, 0.1);
    expect(result.triggered).toBe('CENTER_HUGGER');
    expect(result.targetCells).toContain(12);
    expect(result.beat?.hazards.some(h => h.kind === 'PULSE_RING')).toBe(true);
  });

  it('produces identical outcomes for identical seed + bot inputs and schedules fair modulated waves', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => Simulation;
    const resetRun = getFunction(simulationModule, 'resetRun') as (
      simulation: Simulation,
      seed: number,
      options?: { spawnWaves?: boolean },
    ) => void;
    const stepSimulation = getFunction(simulationModule, 'stepSimulation') as (
      simulation: Simulation,
      input: object,
      dt: number,
    ) => void;
    const createBotState = getFunction(botModule, 'createBotState') as () => object;
    const stepBot = getFunction(botModule, 'stepBot') as (
      bot: object,
      simulation: Simulation,
      reactionDelayMs: number,
    ) => object;

    const run = () => {
      const sim = createSimulation();
      const bot = createBotState();
      resetRun(sim, 777, { spawnWaves: true });
      for (let tick = 0; tick < 1800; tick += 1) {
        const input = stepBot(bot, sim, 250);
        stepSimulation(sim, input, 1 / 60);
      }
      return {
        score: sim.score,
        time: sim.runTimeMs,
        adaptations: sim.director.adaptationsTriggered,
        activeHazards: sim.hazardPool.activeCount,
      };
    };

    const a = run();
    const b = run();
    expect(a).toEqual(b);
    expect(a.activeHazards).toBeLessThanOrEqual(64);
  });

  it('triggers EDGE_SKIRTER above 70% in perimeter cells and releases below 60%', () => {
    const createDirectorState = getFunction(directorModule, 'createDirectorState') as (
      enableShould?: boolean,
    ) => { heatmap: Float32Array };
    const updateDirector = getFunction(directorModule, 'updateDirector') as (
      director: object,
      player: { position: Vector2; dashCooldownMs: number; isDashing: boolean },
      runTimeMs: number,
      dtSeconds: number,
    ) => { triggered: string | null; targetCells: number[] };

    const director = createDirectorState(true);
    const edgePlayer = { position: { x: 400, y: 40 }, dashCooldownMs: 0, isDashing: false };
    for (let step = 1; step < 150; step += 1) {
      updateDirector(director, edgePlayer, step * 100, 0.1);
    }
    const trigger = updateDirector(director, edgePlayer, 15_000, 0.1);
    expect(trigger.triggered).toBe('EDGE_SKIRTER');
    expect(trigger.targetCells).toContain(2);

    // Move to center until edge share drops below 60%, wait past cooldown, return to edge -> triggers again
    const centerPlayer = { position: { x: 400, y: 400 }, dashCooldownMs: 0, isDashing: false };
    let t = 15_100;
    for (let i = 0; i < 60; i += 1) {
      t += 100;
      updateDirector(director, centerPlayer, t, 0.1);
    }
    let reTriggered = false;
    for (let i = 0; i < 80; i += 1) {
      t += 100;
      const res = updateDirector(director, edgePlayer, t, 0.1);
      if (res.triggered === 'EDGE_SKIRTER') {
        reTriggered = true;
        break;
      }
    }
    expect(reTriggered).toBe(true);
  });

  it('triggers DASH_SPAMMER after 3 dashes within 150ms of cooldown end and schedules staggered double beams', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => Simulation & {
      director: { activeCallout: { classifierId: string } | null; pendingAdaptationBeat: { followUpDelayMs?: number } | null };
    };
    const resetRun = getFunction(simulationModule, 'resetRun') as (
      sim: object,
      seed: number,
      options?: { spawnWaves?: boolean; enableShouldClassifiers?: boolean },
    ) => void;
    const stepSimulation = getFunction(simulationModule, 'stepSimulation') as (
      sim: object,
      input: object,
      dt: number,
    ) => void;

    const sim = createSimulation();
    resetRun(sim, 321, { spawnWaves: false, enableShouldClassifiers: true });
    // Advance past 15s warmup while drifting in a non-camping cycle
    for (let tick = 0; tick < 910; tick += 1) {
      const angle = tick * 0.08;
      stepSimulation(sim, { movement: { x: Math.cos(angle), y: Math.sin(angle) } }, 1 / 60);
    }

    // Perform 4 dashes immediately as cooldown completes (0ms delay after ready -> 3 consecutive quick re-dashes)
    let sawDashSpam = false;
    let sawStaggered400 = false;
    for (let dashIdx = 0; dashIdx < 4; dashIdx += 1) {
      stepSimulation(sim, { movement: { x: 1, y: 0 }, dashPressed: true }, 1 / 60);
      if (sim.director.activeCallout?.classifierId === 'DASH_SPAMMER') {
        sawDashSpam = true;
        if (sim.director.pendingAdaptationBeat?.followUpDelayMs === 400) {
          sawStaggered400 = true;
        }
      }
      for (let t = 0; t < 84; t += 1) {
        stepSimulation(sim, { movement: { x: Math.cos(t * 0.1), y: Math.sin(t * 0.1) } }, 1 / 60);
        if (sim.director.activeCallout?.classifierId === 'DASH_SPAMMER') {
          sawDashSpam = true;
          if (sim.director.pendingAdaptationBeat?.followUpDelayMs === 400) {
            sawStaggered400 = true;
          }
        }
      }
    }
    expect(sawDashSpam).toBe(true);
    expect(sawStaggered400).toBe(true);
  });

  it('spawns and validates CROSSFIRE_VECTOR paired beams with 0.60s telegraph and segment collision', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => Simulation & {
      player: { position: Vector2; shields: number };
    };
    const resetRun = getFunction(simulationModule, 'resetRun') as (sim: object, seed: number) => void;
    const stepSimulation = getFunction(simulationModule, 'stepSimulation') as (
      sim: object,
      input: object,
      dt: number,
    ) => void;
    const spawnCrossfireBeam = getFunction(hazardsModule, 'spawnCrossfireBeam') as (
      sim: object,
      start: Vector2,
      end: Vector2,
      variant?: 'CYAN' | 'RED',
    ) => { kind: string; phase: string; telegraphMs: number; variant?: string } | undefined;
    const isCandidateFair = getFunction(spawnerModule, 'isCandidateFair') as (
      beat: { hazards: Array<Record<string, unknown>> },
      sim: object,
    ) => boolean;

    const sim = createSimulation();
    resetRun(sim, 55);
    const beam = spawnCrossfireBeam(sim, { x: 0, y: 0 }, { x: 800, y: 800 }, 'CYAN');
    expect(beam).toBeDefined();
    expect(beam?.kind).toBe('CROSSFIRE_VECTOR');
    expect(beam?.telegraphMs).toBe(600);

    // Harmless during 600ms telegraph (35 ticks = 583ms), lethal at 36 ticks (600ms)
    for (let t = 0; t < 35; t += 1) {
      stepSimulation(sim, {}, 1 / 60);
    }
    expect(beam?.phase).toBe('TELEGRAPH');
    expect(sim.player.shields).toBe(3);

    stepSimulation(sim, {}, 1 / 60);
    expect(beam?.phase).toBe('LETHAL');
    expect(sim.player.shields).toBe(2);

    const freshSim = createSimulation();
    resetRun(freshSim, 56);
    const fairCross = isCandidateFair(
      {
        hazards: [
          { kind: 'CROSSFIRE_VECTOR', start: { x: 0, y: 0 }, end: { x: 800, y: 800 }, variant: 'CYAN' },
          { kind: 'CROSSFIRE_VECTOR', start: { x: 800, y: 0 }, end: { x: 0, y: 800 }, variant: 'RED' },
        ],
      },
      freshSim,
    );
    expect(fairCross).toBe(true);
  });
});
