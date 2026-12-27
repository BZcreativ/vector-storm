import { describe, expect, it } from 'vitest';
import * as simulationModule from '../src/engine/Simulation';
import * as hazardsModule from '../src/engine/Hazards';

type Vector2 = { x: number; y: number };
type InputFrame = {
  movement?: Vector2;
  dashPressed?: boolean;
  activity?: boolean;
  pointerPosition?: Vector2;
  mouseFollow?: boolean;
};
type Hazard = { phase: string; radius: number; elapsedMs: number };
type Simulation = {
  state: string;
  runTimeMs: number;
  outroTicks: number;
  phase: string;
  score: number;
  multiplier: number;
  grazes: number;
  phaseThroughs: number;
  cleared: boolean;
  hitStopTicks: number;
  dashReadyFlashMs: number;
  shieldFlashMs: number;
  adaptationFlashMs: number;
  screenFlashMs: number;
  shakeMs: number;
  random: () => number;
  cues: { dash: boolean; hit: boolean; clear: boolean; death: boolean };
  player: {
    position: Vector2;
    prevPosition: Vector2;
    lastDirection: Vector2;
    dashDirection: Vector2;
    shields: number;
    invulnerabilityMs: number;
    dashCooldownMs: number;
    dashRemainingMs: number;
    isDashing: boolean;
  };
  hazardPool: { activeCount: number };
  particlePool: { activeCount: number };
  calloutPool: { forEachActive: (callback: (item: { text: string }) => void) => void };
};

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

function createRun(seed = 123): Simulation {
  const createSimulation = getFunction(simulationModule, 'createSimulation') as () => Simulation;
  const resetRun = getFunction(simulationModule, 'resetRun') as (simulation: Simulation, seed: number) => void;
  const simulation = createSimulation();
  resetRun(simulation, seed);
  return simulation;
}

function step(simulation: Simulation, input: InputFrame = {}): void {
  const stepSimulation = getFunction(simulationModule, 'stepSimulation') as (
    simulation: Simulation,
    input: InputFrame,
    dt: number,
  ) => void;
  stepSimulation(simulation, input, 1 / 60);
}

function stepFor(simulation: Simulation, ticks: number, input: InputFrame = {}): void {
  for (let tick = 0; tick < ticks; tick += 1) {
    step(simulation, input);
  }
}

function spawnSweep(simulation: Simulation, start: Vector2, end: Vector2): Hazard {
  const spawnSweepBeam = getFunction(hazardsModule, 'spawnSweepBeam') as (
    simulation: Simulation,
    start: Vector2,
    end: Vector2,
  ) => Hazard | undefined;
  const hazard = spawnSweepBeam(simulation, start, end);
  expect(hazard).toBeDefined();
  return hazard!;
}

function hitThreeShields(simulation: Simulation): Hazard {
  let finalHazard: Hazard | undefined;
  for (let hit = 0; hit < 3; hit += 1) {
    finalHazard = spawnSweep(simulation, { x: 400, y: 0 }, { x: 400, y: 800 });
    stepFor(simulation, 39);
    if (hit < 2) stepFor(simulation, 70);
  }
  return finalHazard!;
}

function activeCallouts(simulation: Simulation): string[] {
  const texts: string[] = [];
  simulation.calloutPool.forEachActive(item => texts.push(item.text));
  return texts;
}

describe('Solo Storm simulation', () => {
  it('moves normalized 8-way input at 340 u/s and clamps the hurtbox inside the arena', () => {
    const simulation = createRun();
    const start = { ...simulation.player.position };
    step(simulation, { movement: { x: 1, y: 1 } });
    const diagonalDistance = Math.hypot(
      simulation.player.position.x - start.x,
      simulation.player.position.y - start.y,
    );
    expect(diagonalDistance).toBeCloseTo(340 / 60);

    stepFor(simulation, 100, { movement: { x: 1, y: 0 } });
    expect(simulation.player.position.x).toBe(792);
  });

  it('uses the mouse-follow deadzone and caps cursor movement at 340 u/s', () => {
    const simulation = createRun();
    const start = { ...simulation.player.position };
    step(simulation, {
      movement: { x: 0, y: 0 },
      mouseFollow: true,
      pointerPosition: { x: start.x + 5.9, y: start.y },
    });
    expect(simulation.player.position).toEqual(start);

    step(simulation, {
      movement: { x: 0, y: 0 },
      mouseFollow: true,
      pointerPosition: { x: start.x + 100, y: start.y },
    });
    expect(simulation.player.position.x - start.x).toBeCloseTo(340 / 60);
  });

  it('dashes 150 u over 180 ms with i-frames and retains stationary last direction', () => {
    const simulation = createRun();
    const startX = simulation.player.position.x;
    step(simulation, { movement: { x: 1, y: 0 }, dashPressed: true });
    expect(simulation.player.isDashing).toBe(true);
    expect(simulation.player.invulnerabilityMs).toBeGreaterThan(0);
    stepFor(simulation, 10);
    expect(simulation.player.position.x - startX).toBeCloseTo(150);
    expect(simulation.player.isDashing).toBe(false);

    const verticalRun = createRun();
    step(verticalRun, { movement: { x: 0, y: -1 } });
    const startY = verticalRun.player.position.y;
    step(verticalRun, { dashPressed: true });
    stepFor(verticalRun, 10);
    expect(startY - verticalRun.player.position.y).toBeCloseTo(150);
  });

  it('fires a buffered dash when cooldown becomes ready within the 100 ms buffer', () => {
    const simulation = createRun();
    step(simulation, { movement: { x: 1, y: 0 }, dashPressed: true });
    for (let tick = 0; tick < 100 && simulation.player.dashCooldownMs > 100; tick += 1) {
      step(simulation);
    }
    expect(simulation.player.dashCooldownMs).toBeGreaterThan(0);
    expect(simulation.player.dashCooldownMs).toBeLessThanOrEqual(100);

    step(simulation, { dashPressed: true });
    expect(simulation.player.isDashing).toBe(false);
    stepFor(simulation, 6);
    expect(simulation.player.isDashing).toBe(true);
  });

  it('advances through warmup, patterns, overdrive, clear outro, and results on schedule', () => {
    const simulation = createRun();
    stepFor(simulation, 900);
    expect(simulation.runTimeMs).toBeCloseTo(15_000);
    expect(simulation.phase).toBe('PATTERNS');

    stepFor(simulation, 1_500);
    expect(simulation.runTimeMs).toBeCloseTo(40_000);
    expect(simulation.phase).toBe('OVERDRIVE');

    stepFor(simulation, 1_200);
    expect(simulation.runTimeMs).toBeCloseTo(60_000);
    expect(simulation.state).toBe('OUTRO');
    expect(simulation.cues.clear).toBe(true);
    expect(simulation.cues.death).toBe(false);
    expect(simulation.score).toBeCloseTo(9_000);
    stepFor(simulation, 48);
    expect(simulation.state).toBe('RESULTS');
    expect(simulation.cues.death).toBe(false);
  });

  it('enters the 0.8 second outro after the third shield hit and decays visual timers', () => {
    const simulation = createRun();
    for (let hit = 0; hit < 3; hit += 1) {
      spawnSweep(simulation, { x: 400, y: 0 }, { x: 400, y: 800 });
      stepFor(simulation, 39);
      expect(simulation.player.shields).toBe(2 - hit);
      if (hit < 2) {
        stepFor(simulation, 70);
      }
    }

    expect(simulation.state).toBe('OUTRO');
    expect(simulation.shakeMs).toBeGreaterThan(0);
    expect(simulation.screenFlashMs).toBeGreaterThan(0);
    simulation.adaptationFlashMs = 350;
    simulation.dashReadyFlashMs = 350;
    stepFor(simulation, 24);
    expect([
      simulation.shakeMs,
      simulation.screenFlashMs,
      simulation.shieldFlashMs,
      simulation.adaptationFlashMs,
      simulation.dashReadyFlashMs,
    ]).toEqual([0, 0, 0, 0, 0]);
    expect(simulation.state).toBe('OUTRO');
    stepFor(simulation, 24);
    expect(simulation.state).toBe('RESULTS');
  });

  for (const pressedTick of [0, 1]) {
    it(`buffers a dash pressed on hit-stop tick ${pressedTick + 1} until the first live tick`, () => {
      const simulation = createRun();
      spawnSweep(simulation, { x: 0, y: 437 }, { x: 800, y: 437 });
      stepFor(simulation, 39);
      expect(simulation.hitStopTicks).toBe(2);

      for (let tick = 0; tick < 2; tick += 1) {
        step(simulation, {
          movement: { x: 0, y: 1 },
          dashPressed: tick === pressedTick,
        });
      }
      expect(simulation.player.isDashing).toBe(false);

      step(simulation, { movement: { x: 0, y: 1 } });
      expect(simulation.cues.dash).toBe(true);
      expect(simulation.player.isDashing).toBe(true);
      expect(simulation.player.dashDirection).toEqual({ x: 0, y: 1 });

      let dashCueCount = 1;
      for (let tick = 0; tick < 12; tick += 1) {
        step(simulation, { movement: { x: 0, y: 1 } });
        if (simulation.cues.dash) dashCueCount += 1;
      }
      expect(dashCueCount).toBe(1);
    });
  }

  it('clears a dash pressed during hit-stop when a new run starts', () => {
    const simulation = createRun();
    spawnSweep(simulation, { x: 0, y: 437 }, { x: 800, y: 437 });
    stepFor(simulation, 39);
    step(simulation, { dashPressed: true });

    const resetRun = getFunction(simulationModule, 'resetRun') as (simulation: Simulation, seed: number) => void;
    resetRun(simulation, 456);
    step(simulation, { movement: { x: 0, y: 1 } });
    expect(simulation.player.isDashing).toBe(false);
    expect(simulation.cues.dash).toBe(false);
  });

  it('keeps previous player position synchronized during hit-stop and OUTRO', () => {
    const grazed = createRun();
    spawnSweep(grazed, { x: 0, y: 437 }, { x: 800, y: 437 });
    stepFor(grazed, 39);
    grazed.player.prevPosition.x = grazed.player.position.x - 12;
    step(grazed);
    expect(grazed.player.prevPosition).toEqual(grazed.player.position);

    const fatal = createRun();
    hitThreeShields(fatal);
    expect(fatal.state).toBe('OUTRO');
    expect(fatal.player.prevPosition).toEqual(fatal.player.position);
    step(fatal);
    expect(fatal.player.prevPosition).toEqual(fatal.player.position);
  });
});

describe('hazard timing, scoring, and activation locks', () => {
  it('keeps a Sweep Beam telegraph harmless, then transitions through lethal and fade windows', () => {
    const simulation = createRun();
    const beam = spawnSweep(simulation, { x: 700, y: 0 }, { x: 700, y: 800 });
    stepFor(simulation, 38);
    expect(beam.phase).toBe('TELEGRAPH');
    expect(simulation.player.shields).toBe(3);
    step(simulation);
    expect(beam.phase).toBe('LETHAL');
    stepFor(simulation, 21);
    expect(beam.phase).toBe('FADE');
    stepFor(simulation, 9);
    expect(simulation.hazardPool.activeCount).toBe(0);
  });

  it('expands a Pulse Ring at its specified speed and stops at its maximum radius', () => {
    const simulation = createRun();
    const spawnPulseRing = getFunction(hazardsModule, 'spawnPulseRing') as (
      simulation: Simulation,
      center: Vector2,
      speed: number,
      maxRadius: number,
    ) => Hazard | undefined;
    const ring = spawnPulseRing(simulation, { x: 100, y: 100 }, 240, 200);
    expect(ring).toBeDefined();
    stepFor(simulation, 36);
    expect(ring!.phase).toBe('LETHAL');
    stepFor(simulation, 50);
    expect(ring!.radius).toBeCloseTo(200);
    expect(ring!.phase).toBe('FADE');
  });

  it('scores one graze per activation, caps the multiplier, and does not decay it', () => {
    const simulation = createRun();
    const beam = spawnSweep(simulation, { x: 0, y: 437 }, { x: 800, y: 437 });
    stepFor(simulation, 39);
    expect(beam.phase).toBe('LETHAL');
    expect(simulation.grazes).toBe(1);
    expect(simulation.multiplier).toBe(1.25);
    expect(simulation.hitStopTicks).toBe(2);
    stepFor(simulation, 2);
    const scoreBefore = simulation.score;
    stepFor(simulation, 60);
    expect(simulation.score - scoreBefore).toBeCloseTo(125);
    expect(simulation.multiplier).toBe(1.25);
    expect(simulation.grazes).toBe(1);

    const capped = createRun();
    for (let index = 0; index < 20; index += 1) {
      spawnSweep(capped, { x: 0, y: 437 }, { x: 800, y: 437 });
    }
    stepFor(capped, 39);
    expect(capped.multiplier).toBe(5);
  });

  it('shows the max-multiplier callout only when a graze starts at the cap', () => {
    const belowCap = createRun();
    spawnSweep(belowCap, { x: 0, y: 437 }, { x: 800, y: 437 });
    stepFor(belowCap, 39);
    expect(activeCallouts(belowCap)).toContain('+0.25x');

    const atCap = createRun();
    atCap.multiplier = 5;
    spawnSweep(atCap, { x: 0, y: 437 }, { x: 800, y: 437 });
    stepFor(atCap, 39);
    expect(activeCallouts(atCap)).toContain('MAX 5x');
    expect(activeCallouts(atCap)).not.toContain('+0.25x');
  });

  it('freezes two whole simulation ticks on graze hit-stop', () => {
    const simulation = createRun();
    spawnSweep(simulation, { x: 0, y: 437 }, { x: 800, y: 437 });
    stepFor(simulation, 39);
    const frozenAt = simulation.runTimeMs;
    step(simulation);
    step(simulation);
    expect(simulation.runTimeMs).toBe(frozenAt);
    step(simulation);
    expect(simulation.runTimeMs).toBeGreaterThan(frozenAt);
  });

  it('freezes four ticks on a shield hit and does not let a same-tick graze shorten it', () => {
    const simulation = createRun();
    spawnSweep(simulation, { x: 400, y: 0 }, { x: 400, y: 800 });
    spawnSweep(simulation, { x: 425, y: 0 }, { x: 425, y: 800 });
    stepFor(simulation, 39);

    expect(simulation.player.shields).toBe(2);
    expect(simulation.grazes).toBe(1);
    expect(simulation.hitStopTicks).toBe(4);
    const frozenAt = simulation.runTimeMs;
    stepFor(simulation, 4);
    expect(simulation.runTimeMs).toBe(frozenAt);
    step(simulation);
    expect(simulation.runTimeMs).toBeGreaterThan(frozenAt);
  });

  it('holds fatal hazards and effects for eight ticks, then cues death once and finishes at 48', () => {
    const simulation = createRun();
    const beam = hitThreeShields(simulation);
    expect(simulation.state).toBe('OUTRO');
    expect(simulation.cues.hit).toBe(true);
    expect(simulation.cues.death).toBe(false);
    expect(simulation.hazardPool.activeCount).toBe(1);

    const heldElapsedMs = beam.elapsedMs;
    const heldParticleCount = simulation.particlePool.activeCount;
    for (let tick = 1; tick <= 48; tick += 1) {
      step(simulation);
      if (tick < 8) {
        expect(simulation.hazardPool.activeCount).toBe(1);
        expect(beam.elapsedMs).toBe(heldElapsedMs);
        expect(simulation.particlePool.activeCount).toBe(heldParticleCount);
        expect(simulation.cues.death).toBe(false);
      } else if (tick === 8) {
        expect(simulation.hazardPool.activeCount).toBe(0);
        expect(simulation.particlePool.activeCount).toBe(heldParticleCount + 24);
        expect(simulation.cues.death).toBe(true);
      } else {
        expect(simulation.cues.death).toBe(false);
      }

      expect(simulation.state).toBe(tick === 48 ? 'RESULTS' : 'OUTRO');
    }
  });

  it('awards Phase-Through instead of Graze and prevents repeat rewards after a hit', () => {
    const dashing = createRun();
    spawnSweep(dashing, { x: 400, y: 0 }, { x: 400, y: 800 });
    stepFor(dashing, 38);
    step(dashing, { movement: { x: 1, y: 0 }, dashPressed: true });
    expect(dashing.phaseThroughs).toBe(1);
    expect(dashing.grazes).toBe(0);
    expect(dashing.player.shields).toBe(3);
    stepFor(dashing, 5);
    expect(dashing.phaseThroughs).toBe(1);

    const hit = createRun();
    spawnSweep(hit, { x: 400, y: 0 }, { x: 400, y: 800 });
    stepFor(hit, 39);
    expect(hit.player.shields).toBe(2);
    expect(hit.multiplier).toBe(1);
    expect(hit.player.invulnerabilityMs).toBeGreaterThan(0);
    stepFor(hit, 10);
    expect(hit.grazes).toBe(0);
    expect(hit.phaseThroughs).toBe(0);
    expect(hit.player.shields).toBe(2);
  });

  it('awards 100 survival points per second at 1.0x', () => {
    const simulation = createRun();
    stepFor(simulation, 60);
    expect(simulation.score).toBeCloseTo(100);
  });
});