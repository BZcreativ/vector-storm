import { describe, expect, it } from 'vitest';
import { OUTRO_HOLD_TICKS, OUTRO_TICKS } from '../src/engine/Simulation';
import { deathBurstProgress, splitCallout } from '../src/v2/runtime/ArenaEffects3D';

describe('VECTOR STORM V2 arena effects', () => {
  it('breaks the ship only after the impact hold of a failed run', () => {
    expect(deathBurstProgress('PLAYING', false, OUTRO_TICKS, 0)).toBe(0);
    expect(deathBurstProgress('OUTRO', false, OUTRO_HOLD_TICKS - 1, 0.9)).toBe(0);
    expect(deathBurstProgress('OUTRO', true, OUTRO_TICKS, 0)).toBe(0);
    expect(deathBurstProgress('OUTRO', false, OUTRO_HOLD_TICKS + 1, 0)).toBeGreaterThan(0);
    expect(deathBurstProgress('OUTRO', false, OUTRO_TICKS, 0.9)).toBe(1);
  });

  it('splits a Director label into habit and counter', () => {
    expect(splitCallout('CORNER CAMP DETECTED → FLANK BEAM')).toEqual(['CORNER CAMP DETECTED', 'FLANK BEAM']);
  });
});
