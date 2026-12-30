import {describe, expect, it} from 'vitest';
import {ARENA_SHAPES, clampPointToArena, isPointInsideArena, parseArenaShape,} from '../src/engine/ArenaShape';
import {createBotState, resetBotState, stepBot} from '../src/engine/Bot';
import {createSimulation, resetRun, stepSimulation} from '../src/engine/Simulation';

describe('Playable Geometric Arena Chambers (Square, Circle, Hexagon, Triangle, Ellipsoid, Cone)', () => {
  it('lists all 6 chambers and parses ?arena= query flags with square fallback', () => {
    expect(ARENA_SHAPES.map(s => s.id)).toEqual([
      'square',
      'circle',
      'hexagon',
      'triangle',
      'ellipsoid',
      'cone',
    ]);
    expect(parseArenaShape('')).toBe('square');
    expect(parseArenaShape('?arena=hexagon')).toBe('hexagon');
    expect(parseArenaShape('?arena=TRIANGLE')).toBe('triangle');
    expect(parseArenaShape('?arena=ellipsoid')).toBe('ellipsoid');
    expect(parseArenaShape('?arena=cone')).toBe('cone');
    expect(parseArenaShape('?arena=circle')).toBe('circle');
    expect(parseArenaShape('?arena=unknown')).toBe('square');
  });

  it('keeps center spawn inside every chamber and clamps extreme points back inside bounds', () => {
    const extremes = [
      [-300, -300],
      [400, -250],
      [1150, -100],
      [1200, 400],
      [1100, 1100],
      [400, 1200],
      [-250, 1100],
      [-300, 400],
      [15, 15],
      [785, 785],
      [785, 15],
    ];

    for (const shape of ARENA_SHAPES) {
      expect(isPointInsideArena(shape.id, 400, 400, 100)).toBe(true);
      for (const [x, y] of extremes) {
        const clamped = clampPointToArena(shape.id, x, y, 8);
        expect(
          isPointInsideArena(shape.id, clamped.x, clamped.y, 7.99),
          `clamped point (${x}, ${y}) -> (${clamped.x.toFixed(2)}, ${clamped.y.toFixed(2)}) for ${shape.id}`,
        ).toBe(true);
      }
    }

    // Square clamping remains exact [8, 792]
    expect(clampPointToArena('square', -20, 950, 8)).toEqual({ x: 8, y: 792 });
  });

  it('runs fair headless gameplay simulations across all 6 geometric chambers with zero fairness violations', () => {
    for (const shape of ARENA_SHAPES) {
      const sim = createSimulation();
      const bot = createBotState();
      resetBotState(bot);
      resetRun(sim, 2026, {
        spawnWaves: true,
        enableShouldClassifiers: true,
        arenaShape: shape.id,
      });

      for (let tick = 0; tick < 60 * 15; tick += 1) {
        const input = stepBot(bot, sim, 250);
        stepSimulation(sim, input, 1 / 60);
        expect(isPointInsideArena(shape.id, sim.player.position.x, sim.player.position.y, 7.99)).toBe(true);
        if (sim.state === 'OUTRO' || sim.state === 'RESULTS') {
          break;
        }
      }

      expect(sim.fairnessViolations, `fairness violations for ${shape.id}`).toBe(0);
    }
  });
});
