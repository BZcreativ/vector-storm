import type { HazardBeat, HazardCandidate } from './WaveSpawner';
import type { Vector2 } from './Vector';

export type ClassifierId = 'CORNER_CAMPER' | 'CENTER_HUGGER' | 'EDGE_SKIRTER' | 'DASH_SPAMMER';

export interface DirectorCallout {
  classifierId: ClassifierId;
  label: string;
  targetCells: number[];
  remainingMs: number;
}

export interface AdaptiveDirectorState {
  heatmap: Float32Array;
  rawWeights: Float32Array;
  visitedCells: Uint8Array;
  cooldownsMs: Record<ClassifierId, number>;
  latched: Record<ClassifierId, boolean>;
  classifierActiveMs: Record<ClassifierId, number>;
  postWarmupMs: number;
  activeCallout: DirectorCallout | null;
  adaptationsTriggered: number;
  adaptationsSurvived: number;
  nextAdaptationId: number;
  pendingAdaptationBeat: HazardBeat | null;
  pendingAdaptationId: number;
  lastDashCooldownMs: number;
  cooldownReadyElapsedMs: number;
  dashSpamStreak: number;
  enableShouldClassifiers: boolean;
}

export interface DirectorUpdate {
  triggered: ClassifierId | null;
  targetCells: number[];
  beat: HazardBeat | null;
}

const GRID_SIDE = 5;
const CELL_SIZE = 160;
const HALF_LIFE_S = 3.0;
const WARMUP_MS = 15_000;
const COOLDOWN_MS = 4_000;
const CALLOUT_MS = 1_500;

const CORNER_CELLS = [0, 4, 20, 24];
const CENTER_CELLS = [6, 7, 8, 11, 12, 13, 16, 17, 18];
const EDGE_CELLS = [1, 2, 3, 5, 9, 10, 14, 15, 19, 21, 22, 23];

function createRecord<T>(value: T): Record<ClassifierId, T> {
  return {
    CORNER_CAMPER: value,
    CENTER_HUGGER: value,
    EDGE_SKIRTER: value,
    DASH_SPAMMER: value,
  };
}

export function createDirectorState(enableShouldClassifiers = false): AdaptiveDirectorState {
  return {
    heatmap: new Float32Array(25),
    rawWeights: new Float32Array(25),
    visitedCells: new Uint8Array(25),
    cooldownsMs: createRecord(0),
    latched: createRecord(false),
    classifierActiveMs: createRecord(0),
    postWarmupMs: 0,
    activeCallout: null,
    adaptationsTriggered: 0,
    adaptationsSurvived: 0,
    nextAdaptationId: 1,
    pendingAdaptationBeat: null,
    pendingAdaptationId: 0,
    lastDashCooldownMs: 0,
    cooldownReadyElapsedMs: 0,
    dashSpamStreak: 0,
    enableShouldClassifiers,
  };
}

export function resetDirectorState(director: AdaptiveDirectorState): void {
  director.heatmap.fill(0);
  director.rawWeights.fill(0);
  director.visitedCells.fill(0);
  director.cooldownsMs.CORNER_CAMPER = 0;
  director.cooldownsMs.CENTER_HUGGER = 0;
  director.cooldownsMs.EDGE_SKIRTER = 0;
  director.cooldownsMs.DASH_SPAMMER = 0;
  director.latched.CORNER_CAMPER = false;
  director.latched.CENTER_HUGGER = false;
  director.latched.EDGE_SKIRTER = false;
  director.latched.DASH_SPAMMER = false;
  director.classifierActiveMs.CORNER_CAMPER = 0;
  director.classifierActiveMs.CENTER_HUGGER = 0;
  director.classifierActiveMs.EDGE_SKIRTER = 0;
  director.classifierActiveMs.DASH_SPAMMER = 0;
  director.postWarmupMs = 0;
  director.activeCallout = null;
  director.adaptationsTriggered = 0;
  director.adaptationsSurvived = 0;
  director.nextAdaptationId = 1;
  director.pendingAdaptationBeat = null;
  director.pendingAdaptationId = 0;
  director.lastDashCooldownMs = 0;
  director.cooldownReadyElapsedMs = 0;
  director.dashSpamStreak = 0;
}

export function cellIndexAtPosition(position: Vector2): number {
  const cx = Math.max(0, Math.min(GRID_SIDE - 1, Math.floor(position.x / CELL_SIZE)));
  const cy = Math.max(0, Math.min(GRID_SIDE - 1, Math.floor(position.y / CELL_SIZE)));
  return cy * GRID_SIDE + cx;
}

function cellCenter(index: number): Vector2 {
  const cx = index % GRID_SIDE;
  const cy = Math.floor(index / GRID_SIDE);
  return { x: (cx + 0.5) * CELL_SIZE, y: (cy + 0.5) * CELL_SIZE };
}

function sumCells(heatmap: Float32Array, cells: number[]): number {
  let total = 0;
  for (const idx of cells) {
    total += heatmap[idx];
  }
  return total;
}

function dominantCell(heatmap: Float32Array, cells: number[]): number {
  let best = cells[0];
  let bestVal = -1;
  for (const idx of cells) {
    if (heatmap[idx] > bestVal) {
      bestVal = heatmap[idx];
      best = idx;
    }
  }
  return best;
}

function buildCornerCounterBeat(cornerCell: number): HazardBeat {
  const target = cellCenter(cornerCell);
  const cx = cornerCell % GRID_SIDE;
  const cy = Math.floor(cornerCell / GRID_SIDE);
  const offsetX = cx === 0 ? 180 : -180;
  const offsetY = cy === 0 ? 180 : -180;
  const clampedStart = {
    x: Math.max(0, Math.min(800, target.x - offsetX * 1.4)),
    y: Math.max(0, Math.min(800, target.y + offsetY * 1.4)),
  };
  const clampedEnd = {
    x: Math.max(0, Math.min(800, target.x + offsetX * 1.4)),
    y: Math.max(0, Math.min(800, target.y - offsetY * 1.4)),
  };
  const hazards: HazardCandidate[] = [
    { kind: 'SWEEP_BEAM', start: clampedStart, end: clampedEnd },
    { kind: 'PULSE_RING', center: target, speed: 260, maxRadius: 230 },
  ];
  return { hazards };
}

function buildCenterCounterBeat(centerCell: number): HazardBeat {
  const target = cellCenter(centerCell);
  return {
    hazards: [
      { kind: 'PULSE_RING', center: target, speed: 270, maxRadius: 260 },
      { kind: 'SWEEP_BEAM', start: { x: 0, y: target.y }, end: { x: 800, y: target.y } },
    ],
  };
}

function buildEdgeCounterBeat(edgeCell: number): HazardBeat {
  const cx = edgeCell % GRID_SIDE;
  const cy = Math.floor(edgeCell / GRID_SIDE);
  const target = cellCenter(edgeCell);
  const beam: HazardCandidate =
    cy === 0 || cy === 4
      ? { kind: 'SWEEP_BEAM', start: { x: 0, y: target.y }, end: { x: 800, y: target.y } }
      : { kind: 'SWEEP_BEAM', start: { x: target.x, y: 0 }, end: { x: target.x, y: 800 } };
  const inward = {
    x: Math.max(160, Math.min(640, target.x + (cx === 0 ? 110 : cx === 4 ? -110 : 0))),
    y: Math.max(160, Math.min(640, target.y + (cy === 0 ? 110 : cy === 4 ? -110 : 0))),
  };
  return {
    hazards: [beam, { kind: 'PULSE_RING', center: inward, speed: 260, maxRadius: 240 }],
  };
}

function buildDashSpamCounterBeat(playerPosition: Vector2): HazardBeat {
  const clampedY = Math.max(100, Math.min(700, playerPosition.y));
  return {
    hazards: [
      { kind: 'SWEEP_BEAM', start: { x: 0, y: clampedY - 50 }, end: { x: 800, y: clampedY - 50 } },
    ],
    followUpDelayMs: 400,
    followUpBeat: {
      hazards: [
        { kind: 'SWEEP_BEAM', start: { x: 0, y: clampedY + 50 }, end: { x: 800, y: clampedY + 50 } },
      ],
    },
  };
}

export function recordDirectorDashTick(
  director: AdaptiveDirectorState,
  dashStarted: boolean,
  dashCooldownMs: number,
  dtMs: number,
): void {
  if (dashStarted) {
    if (director.lastDashCooldownMs <= 0 && director.cooldownReadyElapsedMs <= 150) {
      director.dashSpamStreak += 1;
    } else if (director.lastDashCooldownMs > 0 && director.lastDashCooldownMs <= 100) {
      director.dashSpamStreak += 1;
    } else {
      director.dashSpamStreak = 0;
    }
    director.cooldownReadyElapsedMs = 0;
  } else if (dashCooldownMs <= 0) {
    director.cooldownReadyElapsedMs += dtMs;
    if (director.cooldownReadyElapsedMs > 400 && director.dashSpamStreak > 0) {
      director.dashSpamStreak = 0;
    }
  } else {
    director.cooldownReadyElapsedMs = 0;
  }
  director.lastDashCooldownMs = dashCooldownMs;
}

export function updateDirector(
  director: AdaptiveDirectorState,
  player: { position: Vector2; dashCooldownMs: number; isDashing: boolean },
  runTimeMs: number,
  dtSeconds: number,
): DirectorUpdate {
  const dtMs = dtSeconds * 1000;
  const decay = Math.pow(0.5, dtSeconds / HALF_LIFE_S);
  let total = 0;
  for (let i = 0; i < 25; i += 1) {
    director.rawWeights[i] *= decay;
    total += director.rawWeights[i];
  }

  const currentCell = cellIndexAtPosition(player.position);
  director.visitedCells[currentCell] = 1;
  director.rawWeights[currentCell] += dtSeconds;
  total += dtSeconds;

  if (total > 0) {
    for (let i = 0; i < 25; i += 1) {
      director.heatmap[i] = director.rawWeights[i] / total;
    }
  }

  if (director.activeCallout) {
    director.activeCallout.remainingMs = Math.max(0, director.activeCallout.remainingMs - dtMs);
    if (director.activeCallout.remainingMs === 0) {
      director.activeCallout = null;
    }
  }

  for (const key of ['CORNER_CAMPER', 'CENTER_HUGGER', 'EDGE_SKIRTER', 'DASH_SPAMMER'] as const) {
    director.cooldownsMs[key] = Math.max(0, director.cooldownsMs[key] - dtMs);
  }

  if (runTimeMs < WARMUP_MS) {
    return { triggered: null, targetCells: [], beat: null };
  }

  director.postWarmupMs += dtMs;

  const cornerShare = sumCells(director.heatmap, CORNER_CELLS);
  const centerShare = sumCells(director.heatmap, CENTER_CELLS);
  const edgeShare = sumCells(director.heatmap, EDGE_CELLS);

  // Hysteresis release
  if (director.latched.CORNER_CAMPER && cornerShare < 0.35) {
    director.latched.CORNER_CAMPER = false;
  }
  if (director.latched.CENTER_HUGGER && centerShare < 0.45) {
    director.latched.CENTER_HUGGER = false;
  }
  if (director.latched.EDGE_SKIRTER && edgeShare < 0.60) {
    director.latched.EDGE_SKIRTER = false;
  }
  if (director.latched.DASH_SPAMMER && director.dashSpamStreak < 3) {
    director.latched.DASH_SPAMMER = false;
  }

  // Track active durations for Scout Report
  if (cornerShare > 0.45 || director.latched.CORNER_CAMPER) {
    director.classifierActiveMs.CORNER_CAMPER += dtMs;
  }
  if (centerShare > 0.55 || director.latched.CENTER_HUGGER) {
    director.classifierActiveMs.CENTER_HUGGER += dtMs;
  }
  if (director.enableShouldClassifiers && (edgeShare > 0.70 || director.latched.EDGE_SKIRTER)) {
    director.classifierActiveMs.EDGE_SKIRTER += dtMs;
  }
  if (director.enableShouldClassifiers && (director.dashSpamStreak >= 3 || director.latched.DASH_SPAMMER)) {
    director.classifierActiveMs.DASH_SPAMMER += dtMs;
  }

  const trigger = (
    classifierId: ClassifierId,
    label: string,
    targetCells: number[],
    beat: HazardBeat,
  ): DirectorUpdate => {
    director.latched[classifierId] = true;
    director.cooldownsMs[classifierId] = COOLDOWN_MS;
    director.adaptationsTriggered += 1;
    const adaptationId = director.nextAdaptationId;
    director.nextAdaptationId += 1;
    director.pendingAdaptationBeat = beat;
    director.pendingAdaptationId = adaptationId;
    director.activeCallout = {
      classifierId,
      label,
      targetCells,
      remainingMs: CALLOUT_MS,
    };
    return { triggered: classifierId, targetCells, beat };
  };

  if (cornerShare > 0.45 && !director.latched.CORNER_CAMPER && director.cooldownsMs.CORNER_CAMPER <= 0) {
    const cell = dominantCell(director.heatmap, CORNER_CELLS);
    return trigger('CORNER_CAMPER', 'CORNER CAMP DETECTED → FLANK BEAM', [cell], buildCornerCounterBeat(cell));
  }

  if (centerShare > 0.55 && !director.latched.CENTER_HUGGER && director.cooldownsMs.CENTER_HUGGER <= 0) {
    const cell = dominantCell(director.heatmap, CENTER_CELLS);
    return trigger('CENTER_HUGGER', 'CENTER ANCHOR DETECTED → CONVERGING RINGS', CENTER_CELLS.slice(), buildCenterCounterBeat(cell));
  }

  if (
    director.enableShouldClassifiers &&
    edgeShare > 0.70 &&
    !director.latched.EDGE_SKIRTER &&
    director.cooldownsMs.EDGE_SKIRTER <= 0
  ) {
    const cell = dominantCell(director.heatmap, EDGE_CELLS);
    return trigger('EDGE_SKIRTER', 'EDGE SKIRT DETECTED → PERIMETER SWEEP', [cell], buildEdgeCounterBeat(cell));
  }

  if (
    director.enableShouldClassifiers &&
    director.dashSpamStreak >= 3 &&
    !director.latched.DASH_SPAMMER &&
    director.cooldownsMs.DASH_SPAMMER <= 0
  ) {
    director.dashSpamStreak = 0;
    return trigger('DASH_SPAMMER', 'DASH SPAM DETECTED → STAGGERED DOUBLE', [currentCell], buildDashSpamCounterBeat(player.position));
  }

  return { triggered: null, targetCells: [], beat: null };
}
