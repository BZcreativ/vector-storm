import { describe, expect, it } from 'vitest';
import { spawnPulseRing, spawnSweepBeam } from '../src/engine/Hazards';
import { createSimulation, resetRun, stepSimulation } from '../src/engine/Simulation';

describe('hazard sound cues', () => {
  it('cues the warning on spawn, then each shot exactly once when it turns lethal', () => {
    const sim = createSimulation();
    resetRun(sim, 123);
    spawnSweepBeam(sim, { x: 0, y: 40 }, { x: 800, y: 40 });
    spawnPulseRing(sim, { x: 60, y: 60 }, 240, 100);
    expect(sim.cues.telegraph).toBe(true);

    const fired = { beam: [] as number[], ring: [] as number[] };
    for (let tick = 1; tick <= 60; tick += 1) {
      stepSimulation(sim, {}, 1 / 60);
      expect(sim.cues.telegraph).toBe(false);
      if (sim.cues.beamFire) fired.beam.push(tick);
      if (sim.cues.ringFire) fired.ring.push(tick);
    }
    expect(fired).toEqual({ beam: [39], ring: [36] });
  });
});
