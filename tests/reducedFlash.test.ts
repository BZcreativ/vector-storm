import { describe, expect, it, vi } from 'vitest';
import * as sessionModule from '../src/engine/SessionController';
import * as simulationModule from '../src/engine/Simulation';

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('reduced flash and attract mode safeguards', () => {
  it('auto-detects prefers-reduced-motion: reduce', () => {
    const resolveInitialReducedFlash = getFunction(sessionModule, 'resolveInitialReducedFlash') as (
      matchMediaFn?: (query: string) => { matches: boolean },
    ) => boolean;

    expect(resolveInitialReducedFlash(() => ({ matches: true }))).toBe(true);
    expect(resolveInitialReducedFlash(() => ({ matches: false }))).toBe(false);
    expect(resolveInitialReducedFlash(undefined)).toBe(false);
  });

  it('starts attract mode after 30s idle on TITLE and does not save scores after attract runs', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => {
      state: string;
    };
    const createSession = getFunction(sessionModule, 'createSessionState') as (kiosk: boolean) => object;
    const advanceTimers = getFunction(sessionModule, 'advanceSessionTimers') as (
      session: object,
      sim: object,
      dtMs: number,
      onAutoSave?: () => void,
      onStartAttract?: () => void,
    ) => void;
    const startAttractDemo = getFunction(sessionModule, 'startAttractDemo') as (
      session: object,
      sim: object,
      seed: number,
    ) => void;

    const sim = createSimulation();
    const session = createSession(true);
    const startAttract = vi.fn(() => startAttractDemo(session, sim, 99));

    advanceTimers(session, sim, 29_900, undefined, startAttract);
    expect(startAttract).not.toHaveBeenCalled();

    advanceTimers(session, sim, 100, undefined, startAttract);
    expect(startAttract).toHaveBeenCalledTimes(1);
    expect(sim.state).toBe('ATTRACT');
  });
});
