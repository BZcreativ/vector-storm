import { describe, expect, it, vi } from 'vitest';
import * as sessionModule from '../src/engine/SessionController';
import * as simulationModule from '../src/engine/Simulation';

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('game state transitions and kiosk safeguards', () => {
  it('parses ?kiosk=1 and enforces kiosk visibility and fullscreen on first user gesture', () => {
    const parseKioskFlag = getFunction(sessionModule, 'parseKioskFlag') as (search: string) => boolean;
    const createSession = getFunction(sessionModule, 'createSessionState') as (kiosk: boolean) => {
      kiosk: boolean;
      fullscreenRequested: boolean;
      initialsOpen: boolean;
    };
    const handleFirstGesture = getFunction(sessionModule, 'requestKioskFullscreenIfNeeded') as (
      session: object,
      requestFullscreen: () => void,
    ) => void;

    expect(parseKioskFlag('?kiosk=1')).toBe(true);
    expect(parseKioskFlag('')).toBe(false);

    const requestFullscreen = vi.fn();
    const nonKiosk = createSession(false);
    handleFirstGesture(nonKiosk, requestFullscreen);
    expect(requestFullscreen).not.toHaveBeenCalled();

    const kiosk = createSession(true);
    handleFirstGesture(kiosk, requestFullscreen);
    handleFirstGesture(kiosk, requestFullscreen);
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('handles blur/focus pause, 10s abandoned-run/paused timeout, and 20s results timeout with ??? fallback', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => {
      state: string;
      runTicks: number;
      player: { shields: number };
    };
    const createSession = getFunction(sessionModule, 'createSessionState') as (kiosk: boolean) => {
      titleIdleMs: number;
      runIdleMs: number;
      pausedMs: number;
      resultsIdleMs: number;
      initialsOpen: boolean;
      manualPause: boolean;
    };
    const startRun = getFunction(sessionModule, 'startSessionRun') as (
      session: object,
      sim: object,
      seed: number,
    ) => void;
    const startAttract = getFunction(sessionModule, 'startAttractDemo') as (
      session: object,
      sim: object,
      seed: number,
    ) => void;
    const returnTitle = getFunction(sessionModule, 'returnToTitle') as (session: object, sim: object) => void;
    const blurPause = getFunction(sessionModule, 'pauseSessionOnBlur') as (session: object, sim: object) => void;
    const focusResume = getFunction(sessionModule, 'resumeSessionOnFocus') as (session: object, sim: object) => void;
    const advanceTimers = getFunction(sessionModule, 'advanceSessionTimers') as (
      session: object,
      sim: object,
      dtMs: number,
      onAutoSaveAnonymous?: () => void,
    ) => void;

    const sim = createSimulation();
    const session = createSession(true);

    session.manualPause = true;
    startRun(session, sim, 100);
    expect(sim.state).toBe('PLAYING');
    expect(session.manualPause).toBe(false);

    sim.state = 'PAUSED';
    session.manualPause = true;
    focusResume(session, sim);
    expect(sim.state).toBe('PAUSED');
    expect(session.manualPause).toBe(true);

    session.manualPause = false;
    sim.state = 'PLAYING';
    blurPause(session, sim);
    expect(sim.state).toBe('PAUSED');
    expect(session.manualPause).toBe(false);
    focusResume(session, sim);
    expect(sim.state).toBe('PLAYING');

    // 10s paused timeout in kiosk mode returns to TITLE
    sim.state = 'PAUSED';
    session.manualPause = true;
    advanceTimers(session, sim, 10_000);
    expect(sim.state).toBe('TITLE');
    expect(session.manualPause).toBe(false);

    // 10s abandoned run in kiosk mode returns to TITLE
    startRun(session, sim, 101);
    advanceTimers(session, sim, 10_000);
    expect(sim.state).toBe('TITLE');

    // 20s idle on RESULTS saves anonymous '???' and returns to TITLE
    sim.state = 'RESULTS';
    session.initialsOpen = true;
    const autoSave = vi.fn();
    advanceTimers(session, sim, 20_000, autoSave);
    expect(autoSave).toHaveBeenCalledTimes(1);
    expect(sim.state).toBe('TITLE');
    expect(session.initialsOpen).toBe(false);

    session.manualPause = true;
    startAttract(session, sim, 102);
    expect(session.manualPause).toBe(false);
    session.manualPause = true;
    returnTitle(session, sim);
    expect(sim.state).toBe('TITLE');
    expect(session.manualPause).toBe(false);
  });

  it('maps global keys by state while respecting open initials entry', () => {
    const createSimulation = getFunction(simulationModule, 'createSimulation') as () => {
      state: string;
    };
    const createSession = getFunction(sessionModule, 'createSessionState') as (kiosk: boolean) => {
      initialsOpen: boolean;
    };
    const resolveKeyAction = getFunction(sessionModule, 'resolveGlobalKeyAction') as (
      key: string,
      session: object,
      sim: object,
    ) => string;

    const sim = createSimulation();
    const session = createSession(false);

    sim.state = 'TITLE';
    expect(resolveKeyAction('Enter', session, sim)).toBe('START_RUN');
    expect(resolveKeyAction('m', session, sim)).toBe('TOGGLE_MUTE');
    expect(resolveKeyAction('p', session, sim)).toBe('NONE');
    expect(resolveKeyAction('Escape', session, sim)).toBe('NONE');

    sim.state = 'PLAYING';
    expect(resolveKeyAction('r', session, sim)).toBe('RESTART_RUN');
    expect(resolveKeyAction('p', session, sim)).toBe('TOGGLE_PAUSE');
    expect(resolveKeyAction('Escape', session, sim)).toBe('TOGGLE_PAUSE');

    sim.state = 'PAUSED';
    expect(resolveKeyAction('R', session, sim)).toBe('RESTART_RUN');
    expect(resolveKeyAction('P', session, sim)).toBe('TOGGLE_PAUSE');
    expect(resolveKeyAction('Escape', session, sim)).toBe('TOGGLE_PAUSE');

    sim.state = 'OUTRO';
    expect(resolveKeyAction('p', session, sim)).toBe('NONE');
    expect(resolveKeyAction('Escape', session, sim)).toBe('NONE');

    sim.state = 'ATTRACT';
    expect(resolveKeyAction('p', session, sim)).toBe('EXIT_ATTRACT');
    expect(resolveKeyAction('Escape', session, sim)).toBe('EXIT_ATTRACT');

    sim.state = 'RESULTS';
    session.initialsOpen = true;
    expect(resolveKeyAction('r', session, sim)).toBe('NONE');
    expect(resolveKeyAction('m', session, sim)).toBe('NONE');
    expect(resolveKeyAction('p', session, sim)).toBe('NONE');
    expect(resolveKeyAction('Escape', session, sim)).toBe('SKIP_INITIALS');

    session.initialsOpen = false;
    expect(resolveKeyAction('r', session, sim)).toBe('RESTART_RUN');
    expect(resolveKeyAction('m', session, sim)).toBe('TOGGLE_MUTE');
    expect(resolveKeyAction('p', session, sim)).toBe('NONE');
    expect(resolveKeyAction('Escape', session, sim)).toBe('NONE');
  });
});
