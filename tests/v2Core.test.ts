import { describe, expect, it } from 'vitest';
import { createSimulation, resetRun, stepSimulation } from '../src/engine/Simulation';
import { logicalToWorldX, logicalToWorldZ } from '../src/v2/explorations/palette';
import {
  computeRenderPixelRatio,
  computeStormEscalation,
  parseQualityMode,
  parseRendererMode,
  worldToLogicalClamped,
} from '../src/v2/runtime/v2Flags';

describe('VECTOR STORM V2 core runtime helpers', () => {
  it('parses renderer and quality flags cleanly with 3d/full defaults', () => {
    expect(parseRendererMode('')).toBe('3d');
    expect(parseRendererMode('?kiosk=1&perf=1')).toBe('3d');
    expect(parseRendererMode('?renderer=2d')).toBe('2d');
    expect(parseRendererMode('?renderer=2D')).toBe('2d');

    expect(parseQualityMode('')).toBe('full');
    expect(parseQualityMode('?quality=perf')).toBe('perf');
    expect(parseQualityMode('?perfMode=perf')).toBe('perf');
    expect(parseQualityMode('?perf=1')).toBe('full');
  });

  it('caps renderer pixel ratio to the display pixel budget', () => {
    expect(computeRenderPixelRatio(1, 1920, 1080)).toBe(1);
    expect(computeRenderPixelRatio(1, 3840, 2160)).toBe(0.5);
    expect(computeRenderPixelRatio(3, 800, 600)).toBe(1.5);
  });

  it('round-trips logical <-> world coordinates and clamps outside points to [0, 800]', () => {
    for (const [lx, ly] of [
      [0, 0],
      [400, 400],
      [332, 460],
      [799, 12],
    ]) {
      const wx = logicalToWorldX(lx);
      const wz = logicalToWorldZ(ly);
      const back = worldToLogicalClamped(wx, wz);
      expect(back.x).toBeCloseTo(lx, 5);
      expect(back.y).toBeCloseTo(ly, 5);
    }

    expect(worldToLogicalClamped(-25, 25)).toEqual({ x: 0, y: 800 });
    expect(worldToLogicalClamped(19, -40)).toEqual({ x: 800, y: 0 });
  });

  it('computes monotonically non-decreasing storm escalation across Warmup, Patterns, and Overdrive', () => {
    expect(computeStormEscalation(0, 'WARMUP')).toBe(0);
    const midWarmup = computeStormEscalation(7500, 'WARMUP');
    const patStart = computeStormEscalation(15000, 'PATTERNS');
    const patMid = computeStormEscalation(27500, 'PATTERNS');
    const overStart = computeStormEscalation(40000, 'OVERDRIVE');
    const overEnd = computeStormEscalation(60000, 'OVERDRIVE');

    expect(midWarmup).toBeGreaterThan(0);
    expect(patStart).toBeCloseTo(0.2, 4);
    expect(patMid).toBeGreaterThan(patStart);
    expect(overStart).toBeCloseTo(0.68, 4);
    expect(overEnd).toBe(1);
    expect(computeStormEscalation(90000, 'OVERDRIVE')).toBe(1);
  });

  it('keeps Simulation deterministic across identical seeded runs regardless of external observers', () => {
    const runScript = () => {
      const sim = createSimulation();
      resetRun(sim, 2026, { spawnWaves: true, enableShouldClassifiers: true });
      for (let tick = 0; tick < 300; tick += 1) {
        const angle = tick * 0.05;
        stepSimulation(
          sim,
          {
            movement: { x: Math.cos(angle), y: Math.sin(angle) },
            dashPressed: tick % 95 === 10,
            activity: true,
          },
          1 / 60,
        );
      }
      const activeKinds: string[] = [];
      sim.hazardPool.forEachActive(h => activeKinds.push(`${h.kind}:${h.phase}:${h.activationId}`));
      return {
        score: sim.score,
        x: sim.player.position.x,
        y: sim.player.position.y,
        shields: sim.player.shields,
        adaptations: sim.director.adaptationsTriggered,
        activeKinds,
      };
    };

    expect(runScript()).toEqual(runScript());
  });
});
