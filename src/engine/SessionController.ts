import type {ArenaShapeId} from './ArenaShape';
import {resetRun, type ResetRunOptions, type Simulation} from './Simulation';

export interface SessionState {
  kiosk: boolean;
  fullscreenRequested: boolean;
  initialsOpen: boolean;
  manualPause: boolean;
  titleIdleMs: number;
  runIdleMs: number;
  pausedMs: number;
  resultsIdleMs: number;
}

export type GlobalKeyAction =
  | 'START_RUN'
  | 'RESTART_RUN'
  | 'TOGGLE_PAUSE'
  | 'TOGGLE_MUTE'
  | 'SKIP_INITIALS'
  | 'EXIT_ATTRACT'
  | 'NONE';

export const TITLE_ATTRACT_MS = 30_000;
export const ABANDONED_RUN_MS = 10_000;
export const PAUSED_TIMEOUT_MS = 10_000;
export const RESULTS_IDLE_MS = 20_000;

export function parseKioskFlag(search: string): boolean {
  const params = new URLSearchParams(search);
  return params.get('kiosk') === '1';
}

export function parsePerfFlag(search: string): boolean {
  const params = new URLSearchParams(search);
  return params.get('perf') === '1';
}

export function resolveInitialReducedFlash(
  matchMediaFn?: (query: string) => { matches: boolean },
): boolean {
  if (!matchMediaFn) {
    return false;
  }
  try {
    return Boolean(matchMediaFn('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export function createSessionState(kiosk: boolean): SessionState {
  return {
    kiosk,
    fullscreenRequested: false,
    initialsOpen: false,
    manualPause: false,
    titleIdleMs: 0,
    runIdleMs: 0,
    pausedMs: 0,
    resultsIdleMs: 0,
  };
}

export function requestKioskFullscreenIfNeeded(session: SessionState, requestFullscreen: () => void): void {
  if (!session.kiosk || session.fullscreenRequested) {
    return;
  }
  session.fullscreenRequested = true;
  requestFullscreen();
}

export function startSessionRun(
  session: SessionState,
  simulation: Simulation,
  seed: number,
  options: ResetRunOptions = { spawnWaves: true, enableShouldClassifiers: true },
): void {
  resetRun(simulation, seed, {
    spawnWaves: options.spawnWaves ?? true,
    profileId: options.profileId,
    arenaShape: options.arenaShape,
    enableShouldClassifiers: options.enableShouldClassifiers ?? true,
  });
  session.initialsOpen = false;
  session.manualPause = false;
  session.titleIdleMs = 0;
  session.runIdleMs = 0;
  session.pausedMs = 0;
  session.resultsIdleMs = 0;
}

export function startAttractDemo(
  session: SessionState,
  simulation: Simulation,
  seed: number,
  profileId?: string,
  arenaShape?: ArenaShapeId,
): void {
  resetRun(simulation, seed, {
    spawnWaves: true,
    profileId,
    arenaShape,
    enableShouldClassifiers: true,
  });
  simulation.state = 'ATTRACT';
  session.initialsOpen = false;
  session.manualPause = false;
  session.titleIdleMs = 0;
  session.runIdleMs = 0;
  session.pausedMs = 0;
  session.resultsIdleMs = 0;
}

export function returnToTitle(session: SessionState, simulation: Simulation): void {
  simulation.hazardPool.reset();
  simulation.particlePool.reset();
  simulation.calloutPool.reset();
  simulation.state = 'TITLE';
  session.initialsOpen = false;
  session.manualPause = false;
  session.titleIdleMs = 0;
  session.runIdleMs = 0;
  session.pausedMs = 0;
  session.resultsIdleMs = 0;
}

export function pauseSessionOnBlur(session: SessionState, simulation: Simulation): void {
  if (simulation.state === 'PLAYING') {
    simulation.state = 'PAUSED';
    session.manualPause = false;
    session.pausedMs = 0;
  }
}

export function resumeSessionOnFocus(session: SessionState, simulation: Simulation): void {
  if (simulation.state === 'PAUSED' && !session.manualPause) {
    simulation.state = 'PLAYING';
    session.manualPause = false;
    session.pausedMs = 0;
  }
}

export function markSessionRunInput(session: SessionState): void {
  session.runIdleMs = 0;
}

export function markSessionResultsInput(session: SessionState): void {
  session.resultsIdleMs = 0;
}

export function advanceSessionTimers(
  session: SessionState,
  simulation: Simulation,
  dtMs: number,
  onAutoSaveAnonymous?: () => void,
  onStartAttract?: () => void,
): void {
  if (simulation.state === 'TITLE') {
    session.titleIdleMs += dtMs;
    if (session.titleIdleMs >= TITLE_ATTRACT_MS) {
      session.titleIdleMs = 0;
      onStartAttract?.();
    }
    return;
  }

  if (simulation.state === 'PLAYING') {
    if (session.kiosk) {
      session.runIdleMs += dtMs;
      if (session.runIdleMs >= ABANDONED_RUN_MS) {
        returnToTitle(session, simulation);
      }
    }
    return;
  }

  if (simulation.state === 'PAUSED') {
    if (session.kiosk) {
      session.pausedMs += dtMs;
      if (session.pausedMs >= PAUSED_TIMEOUT_MS) {
        returnToTitle(session, simulation);
      }
    }
    return;
  }

  if (simulation.state === 'RESULTS') {
    session.resultsIdleMs += dtMs;
    if (session.resultsIdleMs >= RESULTS_IDLE_MS) {
      if (session.initialsOpen) {
        onAutoSaveAnonymous?.();
      }
      returnToTitle(session, simulation);
    }
  }
}

export function resolveGlobalKeyAction(
  key: string,
  session: SessionState,
  simulation: Readonly<Simulation>,
): GlobalKeyAction {
  const lower = key.toLowerCase();

  if (simulation.state === 'ATTRACT') {
    return 'EXIT_ATTRACT';
  }

  if (simulation.state === 'RESULTS' && session.initialsOpen) {
    if (key === 'Escape') {
      return 'SKIP_INITIALS';
    }
    return 'NONE';
  }

  if (
    (key === 'Escape' || lower === 'p') &&
    (simulation.state === 'PLAYING' || simulation.state === 'PAUSED')
  ) {
    return 'TOGGLE_PAUSE';
  }

  if (lower === 'm') {
    return 'TOGGLE_MUTE';
  }

  if (simulation.state === 'TITLE' && key === 'Enter') {
    return 'START_RUN';
  }

  if (
    lower === 'r' &&
    (simulation.state === 'PLAYING' || simulation.state === 'PAUSED' || simulation.state === 'RESULTS')
  ) {
    return 'RESTART_RUN';
  }

  return 'NONE';
}
