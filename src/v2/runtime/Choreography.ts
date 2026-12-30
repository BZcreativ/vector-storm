export type ActiveClassifierId =
  | 'CORNER_CAMPER'
  | 'CENTER_HUGGER'
  | 'EDGE_SKIRTER'
  | 'DASH_SPAMMER';

export type OutroMode = 'none' | 'cleared' | 'failed';

export interface ChoreographyState {
  introElapsedMs: number;
  introSnapped: boolean;
  playerActed: boolean;
  curbFadeMs: number;
  outroMode: OutroMode;
  outroElapsedMs: number;
  grazePulseMs: number;
}

export interface ChoreographySample {
  introSnap: number; // 0..1 overall intro completion
  gimbalSnap: number; // 0..1 eased over 0-300 ms
  spawnRipple: number; // 0..1 active during 300-700 ms, 0 outside
  curbSweepStage: 0 | 1 | 2 | 3; // 0-1100 ms sequential segment illumination
  curbOpacity: number; // 0..1 fades cleanly over 550 ms once player acts
  convergence: number; // 0..1 across 50,000..60,000 ms
  outroMode: OutroMode;
  outroProgress: number; // 0..1 over 800 ms outro
  curbPulse: number; // 0..1 over 0-400 ms on STORM CLEARED
  visualTimeScale: number; // 0.25 during first 300 ms of SHIELDS DOWN, else 1.0
  grazePulse: number; // 0..1 decaying over 320 ms
}

const INTRO_TOTAL_MS = 1100;
const CURB_FADE_MS = 550;
const OUTRO_DURATION_MS = 800;
const GRAZE_PULSE_MS = 320;

const VALID_CLASSIFIERS: ReadonlySet<string> = new Set<ActiveClassifierId>([
  'CORNER_CAMPER',
  'CENTER_HUGGER',
  'EDGE_SKIRTER',
  'DASH_SPAMMER',
]);

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = 1 - clamp01(t);
  return 1 - x * x * x;
}

export function createChoreographyState(): ChoreographyState {
  return {
    introElapsedMs: INTRO_TOTAL_MS,
    introSnapped: true,
    playerActed: false,
    curbFadeMs: 0,
    outroMode: 'none',
    outroElapsedMs: 0,
    grazePulseMs: 0,
  };
}

export function startIntro(state: ChoreographyState): void {
  state.introElapsedMs = 0;
  state.introSnapped = false;
  state.playerActed = false;
  state.curbFadeMs = 0;
  state.outroMode = 'none';
  state.outroElapsedMs = 0;
  state.grazePulseMs = 0;
}

export function snapIntro(state: ChoreographyState): void {
  state.introElapsedMs = INTRO_TOTAL_MS;
  state.introSnapped = true;
  state.outroMode = 'none';
  state.outroElapsedMs = 0;
  state.grazePulseMs = 0;
}

export function markPlayerActed(state: ChoreographyState): void {
  state.playerActed = true;
}

export function startOutro(state: ChoreographyState, mode: 'cleared' | 'failed'): void {
  state.outroMode = mode;
  state.outroElapsedMs = 0;
}

export function triggerGrazePulse(state: ChoreographyState): void {
  state.grazePulseMs = GRAZE_PULSE_MS;
}

export function stepChoreography(state: ChoreographyState, dtMs: number): void {
  const safeDt = Math.max(0, dtMs);
  if (!state.introSnapped && state.introElapsedMs < INTRO_TOTAL_MS) {
    state.introElapsedMs = Math.min(INTRO_TOTAL_MS, state.introElapsedMs + safeDt);
  }
  if (state.playerActed && state.curbFadeMs < CURB_FADE_MS) {
    state.curbFadeMs = Math.min(CURB_FADE_MS, state.curbFadeMs + safeDt);
  }
  if (state.outroMode !== 'none' && state.outroElapsedMs < OUTRO_DURATION_MS) {
    state.outroElapsedMs = Math.min(OUTRO_DURATION_MS, state.outroElapsedMs + safeDt);
  }
  if (state.grazePulseMs > 0) {
    state.grazePulseMs = Math.max(0, state.grazePulseMs - safeDt);
  }
}

export function computeConvergence(runTimeMs: number): number {
  if (runTimeMs <= 50_000) {
    return 0;
  }
  return clamp01((runTimeMs - 50_000) / 10_000);
}

export function resolveSingleClassifier(classifierId: string | null | undefined): ActiveClassifierId | null {
  if (!classifierId || !VALID_CLASSIFIERS.has(classifierId)) {
    return null;
  }
  return classifierId as ActiveClassifierId;
}

export function sampleChoreography(
  state: Readonly<ChoreographyState>,
  runTimeMs: number,
): ChoreographySample {
  const t = state.introElapsedMs;
  const introSnap = state.introSnapped ? 1 : clamp01(t / INTRO_TOTAL_MS);

  // 0-300 ms: eased gimbal snap
  const gimbalSnap = state.introSnapped || t >= 300 ? 1 : easeOutCubic(t / 300);

  // 300-700 ms: plumb reticle drop & spawn ripple across y = 0
  const spawnRipple =
    state.introSnapped || t < 300 || t >= 700 ? 0 : clamp01((t - 300) / 400);

  // 700-1100 ms: sequential 3-segment curb onboarding sweep (MOVE / DASH / SURVIVE 60S)
  let curbSweepStage: 0 | 1 | 2 | 3 = 0;
  if (t >= 1100 || state.introSnapped) {
    curbSweepStage = 3;
  } else if (t >= 960) {
    curbSweepStage = 3;
  } else if (t >= 830) {
    curbSweepStage = 2;
  } else if (t >= 700) {
    curbSweepStage = 1;
  }

  const curbOpacity = state.playerActed ? 1 - clamp01(state.curbFadeMs / CURB_FADE_MS) : 1;
  const convergence = computeConvergence(runTimeMs);

  const outroProgress =
    state.outroMode === 'none' ? 0 : clamp01(state.outroElapsedMs / OUTRO_DURATION_MS);
  const curbPulse =
    state.outroMode === 'cleared' && state.outroElapsedMs <= 400
      ? Math.sin((state.outroElapsedMs / 400) * Math.PI)
      : 0;
  const visualTimeScale =
    state.outroMode === 'failed' && state.outroElapsedMs < 300 ? 0.25 : 1.0;

  return {
    introSnap,
    gimbalSnap,
    spawnRipple,
    curbSweepStage,
    curbOpacity,
    convergence,
    outroMode: state.outroMode,
    outroProgress,
    curbPulse,
    visualTimeScale,
    grazePulse: clamp01(state.grazePulseMs / GRAZE_PULSE_MS),
  };
}
