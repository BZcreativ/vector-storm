import {type ArenaShapeId, isPointInsideArena} from './ArenaShape';
import {distanceToSegment} from './Collision';
import {type CrossfireVariant, type Hazard, spawnCrossfireBeam, spawnPulseRing, spawnSweepBeam,} from './Hazards';
import type {Simulation} from './Simulation';
import type {Vector2} from './Vector';

export interface GridCell {
  x: number;
  y: number;
}

export type HazardCandidate =
  | { kind: 'SWEEP_BEAM'; start: Vector2; end: Vector2 }
  | { kind: 'CROSSFIRE_VECTOR'; start: Vector2; end: Vector2; variant?: CrossfireVariant }
  | { kind: 'PULSE_RING'; center: Vector2; speed: number; maxRadius: number };

export interface HazardBeat {
  hazards: HazardCandidate[];
  followUpDelayMs?: number;
  followUpBeat?: HazardBeat;
}

export interface SafeGrid {
  steps: number;
  cells: Uint8Array;
}

const GRID_SIDE = 16;
const CELL_PITCH = 50;
const SAMPLE_MS = 50;
const SAFE_CELL_COUNT = Math.ceil(GRID_SIDE * GRID_SIDE * 0.15);
const BEAM_HALF_WIDTH = 11;
const RING_HALF_WIDTH = 7;
const PLAYER_RADIUS = 8;
const DASH_DISTANCE = 150;
const DASH_DURATION_MS = 180;
const MAX_SEARCH_STEPS = 128;
const REUSABLE_GRID_CELLS = new Uint8Array(MAX_SEARCH_STEPS * GRID_SIDE * GRID_SIDE);
const REUSABLE_VISITED = new Uint8Array(MAX_SEARCH_STEPS * GRID_SIDE * GRID_SIDE * 2);
const REUSABLE_QUEUE = new Int32Array(MAX_SEARCH_STEPS * GRID_SIDE * GRID_SIDE * 2);
const SHAPE_MASK_CACHE = new Map<ArenaShapeId, { mask: Uint8Array; playableCount: number }>();

function getShapeCellMask(shape: ArenaShapeId): { mask: Uint8Array; playableCount: number } {
  const cached = SHAPE_MASK_CACHE.get(shape);
  if (cached) {
    return cached;
  }
  const mask = new Uint8Array(GRID_SIDE * GRID_SIDE);
  let playableCount = 0;
  for (let y = 0; y < GRID_SIDE; y += 1) {
    for (let x = 0; x < GRID_SIDE; x += 1) {
      const cx = (x + 0.5) * CELL_PITCH;
      const cy = (y + 0.5) * CELL_PITCH;
      const inside = isPointInsideArena(shape, cx, cy, PLAYER_RADIUS) ? 1 : 0;
      mask[y * GRID_SIDE + x] = inside;
      playableCount += inside;
    }
  }
  const entry = { mask, playableCount: Math.max(1, playableCount) };
  SHAPE_MASK_CACHE.set(shape, entry);
  return entry;
}

const WALK_OFFSETS: ReadonlyArray<readonly [number, number, number]> = (() => {
  const list: Array<readonly [number, number, number]> = [];
  const normalSpeed = 340;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const distance = Math.hypot(dx * CELL_PITCH, dy * CELL_PITCH);
      const duration = Math.max(1, Math.ceil(distance / (normalSpeed * SAMPLE_MS / 1000) - 1e-9));
      list.push([dx, dy, duration]);
    }
  }
  list.push([0, 0, 1]); // Push stay last so DFS pops stay-in-safe-cell first!
  return list;
})();

const DASH_OFFSETS: ReadonlyArray<readonly [number, number, number]> = (() => {
  const list: Array<readonly [number, number, number]> = [];
  const dashSpeed = DASH_DISTANCE / DASH_DURATION_MS;
  for (let dy = -3; dy <= 3; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const distance = Math.hypot(dx * CELL_PITCH, dy * CELL_PITCH);
      if (distance > 0 && distance <= DASH_DISTANCE) {
        const duration = Math.max(1, Math.ceil(distance / (dashSpeed * SAMPLE_MS) - 1e-9));
        list.push([dx, dy, duration]);
      }
    }
  }
  return list;
})();
const SHIFT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [50, 0],
  [-50, 0],
  [0, 50],
  [0, -50],
  [100, 0],
  [-100, 0],
  [0, 100],
  [0, -100],
];

function pointInsideRect(point: Vector2, minX: number, minY: number, maxX: number, maxY: number): boolean {
  return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
}

function orientation(a: Vector2, b: Vector2, c: Vector2): number {
  const value = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  if (Math.abs(value) < 1e-9) {
    return 0;
  }
  return value > 0 ? 1 : 2;
}

function onSegment(a: Vector2, b: Vector2, point: Vector2): boolean {
  return point.x <= Math.max(a.x, b.x) && point.x >= Math.min(a.x, b.x) &&
    point.y <= Math.max(a.y, b.y) && point.y >= Math.min(a.y, b.y);
}

function segmentsIntersect(a: Vector2, b: Vector2, c: Vector2, d: Vector2): boolean {
  const first = orientation(a, b, c);
  const second = orientation(a, b, d);
  const third = orientation(c, d, a);
  const fourth = orientation(c, d, b);
  if (first !== second && third !== fourth) {
    return true;
  }
  return (first === 0 && onSegment(a, b, c)) || (second === 0 && onSegment(a, b, d)) ||
    (third === 0 && onSegment(c, d, a)) || (fourth === 0 && onSegment(c, d, b));
}

function distancePointToRect(point: Vector2, minX: number, minY: number, maxX: number, maxY: number): number {
  const dx = Math.max(minX - point.x, 0, point.x - maxX);
  const dy = Math.max(minY - point.y, 0, point.y - maxY);
  return Math.hypot(dx, dy);
}

function distanceSegmentToRect(
  start: Vector2,
  end: Vector2,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): number {
  if (pointInsideRect(start, minX, minY, maxX, maxY) || pointInsideRect(end, minX, minY, maxX, maxY)) {
    return 0;
  }

  const topLeft = { x: minX, y: minY };
  const topRight = { x: maxX, y: minY };
  const bottomLeft = { x: minX, y: maxY };
  const bottomRight = { x: maxX, y: maxY };
  if (
    segmentsIntersect(start, end, topLeft, topRight) ||
    segmentsIntersect(start, end, topRight, bottomRight) ||
    segmentsIntersect(start, end, bottomRight, bottomLeft) ||
    segmentsIntersect(start, end, bottomLeft, topLeft)
  ) {
    return 0;
  }

  return Math.min(
    distanceToSegment(topLeft, start, end),
    distanceToSegment(topRight, start, end),
    distanceToSegment(bottomLeft, start, end),
    distanceToSegment(bottomRight, start, end),
    distancePointToRect(start, minX, minY, maxX, maxY),
    distancePointToRect(end, minX, minY, maxX, maxY),
  );
}

function ringDistanceRange(center: Vector2, minX: number, minY: number, maxX: number, maxY: number): [number, number] {
  const minimum = distancePointToRect(center, minX, minY, maxX, maxY);
  const topLeft = Math.hypot(center.x - minX, center.y - minY);
  const topRight = Math.hypot(center.x - maxX, center.y - minY);
  const bottomLeft = Math.hypot(center.x - minX, center.y - maxY);
  const bottomRight = Math.hypot(center.x - maxX, center.y - maxY);
  return [minimum, Math.max(topLeft, topRight, bottomLeft, bottomRight)];
}

function cellIsClear(
  kind: HazardCandidate['kind'],
  start: Vector2,
  end: Vector2,
  center: Vector2,
  radius: number,
  x: number,
  y: number,
): boolean {
  const minX = x * CELL_PITCH;
  const minY = y * CELL_PITCH;
  const maxX = minX + CELL_PITCH;
  const maxY = minY + CELL_PITCH;
  const isBeam = kind === 'SWEEP_BEAM' || kind === 'CROSSFIRE_VECTOR';
  const clearance = PLAYER_RADIUS + (isBeam ? BEAM_HALF_WIDTH : RING_HALF_WIDTH);
  if (isBeam) {
    const beamMinX = Math.min(start.x, end.x) - clearance;
    const beamMaxX = Math.max(start.x, end.x) + clearance;
    if (maxX < beamMinX || minX > beamMaxX) {
      return true;
    }
    const beamMinY = Math.min(start.y, end.y) - clearance;
    const beamMaxY = Math.max(start.y, end.y) + clearance;
    if (maxY < beamMinY || minY > beamMaxY) {
      return true;
    }
    return distanceSegmentToRect(start, end, minX, minY, maxX, maxY) > clearance;
  }

  const [minimum, maximum] = ringDistanceRange(center, minX, minY, maxX, maxY);
  return minimum > radius + clearance || maximum < radius - clearance;
}

function candidateIsLethalAt(candidate: HazardCandidate, timeMs: number): boolean {
  const telegraphMs = candidate.kind === 'SWEEP_BEAM' ? 650 : 600;
  const lethalTime = timeMs - telegraphMs;
  if (lethalTime < 0) {
    return false;
  }
  if (candidate.kind === 'SWEEP_BEAM' || candidate.kind === 'CROSSFIRE_VECTOR') {
    return lethalTime < 350;
  }
  return (candidate.speed * lethalTime) / 1000 <= candidate.maxRadius;
}

function candidateRingRadius(candidate: Extract<HazardCandidate, { kind: 'PULSE_RING' }>, timeMs: number): number {
  return Math.min(candidate.maxRadius, (candidate.speed * (timeMs - 600)) / 1000);
}

function existingLethalOffsetMs(hazard: Hazard, timeMs: number): number | undefined {
  if (hazard.phase === 'INACTIVE' || hazard.phase === 'FADE' || hazard.kind === 'NONE') {
    return undefined;
  }

  let elapsedLethalMs = timeMs;
  if (hazard.phase === 'TELEGRAPH') {
    const remainingTelegraph = Math.max(0, hazard.telegraphMs - hazard.elapsedMs);
    if (timeMs < remainingTelegraph) {
      return undefined;
    }
    elapsedLethalMs = timeMs - remainingTelegraph;
  } else {
    elapsedLethalMs += hazard.elapsedMs;
  }

  if (hazard.kind === 'SWEEP_BEAM' || hazard.kind === 'CROSSFIRE_VECTOR') {
    return elapsedLethalMs < hazard.lethalMs ? elapsedLethalMs : undefined;
  }
  const baseRadius = hazard.phase === 'TELEGRAPH' ? 0 : hazard.radius;
  const radius = baseRadius + (hazard.speed * elapsedLethalMs) / 1000;
  return radius <= hazard.maxRadius ? elapsedLethalMs : undefined;
}

function candidateDurationMs(candidate: HazardCandidate): number {
  if (candidate.kind === 'SWEEP_BEAM') {
    return 650 + 350 + 150;
  }
  if (candidate.kind === 'CROSSFIRE_VECTOR') {
    return 600 + 350 + 150;
  }
  return 600 + (candidate.maxRadius / candidate.speed) * 1000 + 150;
}

function markHazardUnsafeCells(
  gridCells: Uint8Array,
  stepOffset: number,
  kind: HazardCandidate['kind'],
  start: Vector2,
  end: Vector2,
  center: Vector2,
  radius: number,
): void {
  const clearance = PLAYER_RADIUS + (kind === 'SWEEP_BEAM' ? BEAM_HALF_WIDTH : RING_HALF_WIDTH);
  if (kind === 'SWEEP_BEAM') {
    const minCellX = Math.max(0, Math.floor((Math.min(start.x, end.x) - clearance) / CELL_PITCH));
    const maxCellX = Math.min(GRID_SIDE - 1, Math.floor((Math.max(start.x, end.x) + clearance) / CELL_PITCH));
    const minCellY = Math.max(0, Math.floor((Math.min(start.y, end.y) - clearance) / CELL_PITCH));
    const maxCellY = Math.min(GRID_SIDE - 1, Math.floor((Math.max(start.y, end.y) + clearance) / CELL_PITCH));
    for (let y = minCellY; y <= maxCellY; y += 1) {
      for (let x = minCellX; x <= maxCellX; x += 1) {
        const idx = stepOffset + y * GRID_SIDE + x;
        if (gridCells[idx] === 1 && !cellIsClear('SWEEP_BEAM', start, end, center, 0, x, y)) {
          gridCells[idx] = 0;
        }
      }
    }
    return;
  }

  const outer = radius + clearance;
  const minCellX = Math.max(0, Math.floor((center.x - outer) / CELL_PITCH));
  const maxCellX = Math.min(GRID_SIDE - 1, Math.floor((center.x + outer) / CELL_PITCH));
  const minCellY = Math.max(0, Math.floor((center.y - outer) / CELL_PITCH));
  const maxCellY = Math.min(GRID_SIDE - 1, Math.floor((center.y + outer) / CELL_PITCH));
  for (let y = minCellY; y <= maxCellY; y += 1) {
    for (let x = minCellX; x <= maxCellX; x += 1) {
      const idx = stepOffset + y * GRID_SIDE + x;
      if (gridCells[idx] === 1 && !cellIsClear('PULSE_RING', start, end, center, radius, x, y)) {
        gridCells[idx] = 0;
      }
    }
  }
}

interface ActiveGridContext {
  cells: Uint8Array;
  steps: number;
}

const REUSABLE_BEAM_MASK = new Uint8Array(GRID_SIDE * GRID_SIDE);

function markBeamAcrossStepRange(
  gridCells: Uint8Array,
  startStep: number,
  endStep: number,
  start: Vector2,
  end: Vector2,
): void {
  if (endStep < startStep) {
    return;
  }
  const clearance = PLAYER_RADIUS + BEAM_HALF_WIDTH;
  const minCellX = Math.max(0, Math.floor((Math.min(start.x, end.x) - clearance) / CELL_PITCH));
  const maxCellX = Math.min(GRID_SIDE - 1, Math.floor((Math.max(start.x, end.x) + clearance) / CELL_PITCH));
  const minCellY = Math.max(0, Math.floor((Math.min(start.y, end.y) - clearance) / CELL_PITCH));
  const maxCellY = Math.min(GRID_SIDE - 1, Math.floor((Math.max(start.y, end.y) + clearance) / CELL_PITCH));
  REUSABLE_BEAM_MASK.fill(0);
  for (let y = minCellY; y <= maxCellY; y += 1) {
    for (let x = minCellX; x <= maxCellX; x += 1) {
      if (!cellIsClear('SWEEP_BEAM', start, end, start, 0, x, y)) {
        REUSABLE_BEAM_MASK[y * GRID_SIDE + x] = 1;
      }
    }
  }
  for (let step = startStep; step <= endStep; step += 1) {
    const stepOffset = step * GRID_SIDE * GRID_SIDE;
    for (let y = minCellY; y <= maxCellY; y += 1) {
      const rowOff = y * GRID_SIDE;
      for (let x = minCellX; x <= maxCellX; x += 1) {
        if (REUSABLE_BEAM_MASK[rowOff + x] === 1) {
          gridCells[stepOffset + rowOff + x] = 0;
        }
      }
    }
  }
}

function markScheduledHazardAcrossSteps(hazard: Hazard, context: ActiveGridContext): void {
  if (hazard.phase === 'INACTIVE' || hazard.phase === 'FADE' || hazard.kind === 'NONE') {
    return;
  }
  if (hazard.kind === 'SWEEP_BEAM' || hazard.kind === 'CROSSFIRE_VECTOR') {
    const startMs = hazard.phase === 'TELEGRAPH' ? Math.max(0, hazard.telegraphMs - hazard.elapsedMs) : 0;
    const endMs = hazard.phase === 'TELEGRAPH' ? startMs + hazard.lethalMs : Math.max(0, hazard.lethalMs - hazard.elapsedMs);
    const startStep = Math.max(0, Math.ceil(startMs / SAMPLE_MS));
    const endStep = Math.min(context.steps, Math.floor((endMs - 1e-6) / SAMPLE_MS));
    markBeamAcrossStepRange(context.cells, startStep, endStep, hazard.start, hazard.end);
    return;
  }

  const baseRadius = hazard.phase === 'TELEGRAPH' ? 0 : hazard.radius;
  for (let step = 0; step <= context.steps; step += 1) {
    const timeMs = step * SAMPLE_MS;
    const elapsedLethalMs = existingLethalOffsetMs(hazard, timeMs);
    if (elapsedLethalMs === undefined) {
      continue;
    }
    const radius = baseRadius + (hazard.speed * elapsedLethalMs) / 1000;
    markHazardUnsafeCells(
      context.cells,
      step * GRID_SIDE * GRID_SIDE,
      hazard.kind,
      hazard.start,
      hazard.end,
      hazard.center,
      radius,
    );
  }
}

export function buildSafeGrid(
  candidate: HazardBeat,
  simulation: Simulation,
  targetBuffer?: Uint8Array,
): SafeGrid {
  let durationMs = 0;
  for (const hazard of candidate.hazards) {
    durationMs = Math.max(durationMs, candidateDurationMs(hazard));
  }
  const steps = Math.ceil(durationMs / SAMPLE_MS);
  const needed = (steps + 1) * GRID_SIDE * GRID_SIDE;
  const cells = targetBuffer && needed <= targetBuffer.length ? targetBuffer : new Uint8Array(needed);
  cells.fill(1, 0, needed);
  const shape = simulation.arenaShape ?? 'square';
  if (shape !== 'square') {
    const { mask } = getShapeCellMask(shape);
    const stride = GRID_SIDE * GRID_SIDE;
    for (let step = 0; step <= steps; step += 1) {
      const base = step * stride;
      for (let i = 0; i < stride; i += 1) {
        if (mask[i] === 0) {
          cells[base + i] = 0;
        }
      }
    }
  }

  for (const hazard of candidate.hazards) {
    if (hazard.kind === 'SWEEP_BEAM') {
      markBeamAcrossStepRange(cells, Math.ceil(650 / SAMPLE_MS), Math.min(steps, Math.floor((1000 - 1e-6) / SAMPLE_MS)), hazard.start, hazard.end);
    } else if (hazard.kind === 'CROSSFIRE_VECTOR') {
      markBeamAcrossStepRange(cells, Math.ceil(600 / SAMPLE_MS), Math.min(steps, Math.floor((950 - 1e-6) / SAMPLE_MS)), hazard.start, hazard.end);
    } else {
      for (let step = 0; step <= steps; step += 1) {
        const timeMs = step * SAMPLE_MS;
        if (!candidateIsLethalAt(hazard, timeMs)) {
          continue;
        }
        const radius = candidateRingRadius(hazard, timeMs);
        markHazardUnsafeCells(cells, step * GRID_SIDE * GRID_SIDE, 'PULSE_RING', hazard.center, hazard.center, hazard.center, radius);
      }
    }
  }

  if (simulation.hazardPool.activeCount > 0) {
    simulation.hazardPool.forEachActive(markScheduledHazardAcrossSteps, { cells, steps });
  }

  return { steps, cells };
}

function cellSafe(grid: SafeGrid, step: number, cell: number): boolean {
  return grid.cells[step * GRID_SIDE * GRID_SIDE + cell] === 1;
}

function cellAtPosition(x: number, y: number): number {
  const cellX = Math.max(0, Math.min(GRID_SIDE - 1, Math.floor(x / CELL_PITCH)));
  const cellY = Math.max(0, Math.min(GRID_SIDE - 1, Math.floor(y / CELL_PITCH)));
  return cellY * GRID_SIDE + cellX;
}

function pathIsClear(
  grid: SafeGrid,
  time: number,
  fromCell: number,
  toCell: number,
  durationSteps: number,
  dash: boolean,
): boolean {
  const fromX = ((fromCell % GRID_SIDE) + 0.5) * CELL_PITCH;
  const fromY = (Math.floor(fromCell / GRID_SIDE) + 0.5) * CELL_PITCH;
  const toX = ((toCell % GRID_SIDE) + 0.5) * CELL_PITCH;
  const toY = (Math.floor(toCell / GRID_SIDE) + 0.5) * CELL_PITCH;
  const distanceX = toX - fromX;
  const distanceY = toY - fromY;
  const totalDistance = Math.hypot(distanceX, distanceY);

  for (let offset = 1; offset <= durationSteps; offset += 1) {
    const timeMs = offset * SAMPLE_MS;
    if (dash && offset < durationSteps && timeMs <= DASH_DURATION_MS) {
      continue;
    }
    const travelled = dash
      ? Math.min(totalDistance, (DASH_DISTANCE / DASH_DURATION_MS) * timeMs)
      : totalDistance * (offset / durationSteps);
    const fraction = totalDistance === 0 ? 0 : travelled / totalDistance;
    const stepCell = cellAtPosition(fromX + distanceX * fraction, fromY + distanceY * fraction);
    if (!cellSafe(grid, time + offset, stepCell)) {
      return false;
    }
  }
  return true;
}

export function findSafePath(
  startCell: GridCell,
  safeGrid: SafeGrid,
  movementSpeed = 340,
  dashReadyInMs = Number.POSITIVE_INFINITY,
): boolean {
  const startX = Math.max(0, Math.min(GRID_SIDE - 1, startCell.x));
  const startY = Math.max(0, Math.min(GRID_SIDE - 1, startCell.y));
  const startCellIndex = startY * GRID_SIDE + startX;
  if (!cellSafe(safeGrid, 0, startCellIndex)) {
    return false;
  }

  let lastUnsafeStep = 0;
  for (let step = safeGrid.steps; step >= 0; step -= 1) {
    const start = step * GRID_SIDE * GRID_SIDE;
    let allSafe = true;
    for (let i = 0; i < GRID_SIDE * GRID_SIDE; i += 1) {
      if (safeGrid.cells[start + i] === 0) {
        allSafe = false;
        break;
      }
    }
    if (!allSafe) {
      lastUnsafeStep = step;
      break;
    }
  }

  let staySafe = true;
  for (let step = 1; step <= lastUnsafeStep; step += 1) {
    if (!cellSafe(safeGrid, step, startCellIndex)) {
      staySafe = false;
      break;
    }
  }
  if (staySafe) {
    return true;
  }

  const stateCount = (safeGrid.steps + 1) * GRID_SIDE * GRID_SIDE * 2;
  const visited = stateCount <= REUSABLE_VISITED.length
    ? (REUSABLE_VISITED.fill(0, 0, stateCount), REUSABLE_VISITED)
    : new Uint8Array(stateCount);
  const stack = stateCount <= REUSABLE_QUEUE.length ? REUSABLE_QUEUE : new Int32Array(stateCount);
  let sp = 0;
  const startState = startCellIndex * 2;
  stack[sp++] = startState;
  visited[startState] = 1;
  const normalSpeed = Math.max(0, movementSpeed);
  const usePrecomputedWalk = normalSpeed === 340;

  while (sp > 0) {
    const state = stack[--sp];
    const usedDash = state % 2;
    const indexedCell = Math.floor(state / 2);
    const cell = indexedCell % (GRID_SIDE * GRID_SIDE);
    const time = Math.floor(indexedCell / (GRID_SIDE * GRID_SIDE));
    if (time >= lastUnsafeStep) {
      return true;
    }

    const x = cell % GRID_SIDE;
    const y = Math.floor(cell / GRID_SIDE);

    if (usedDash === 0 && time * SAMPLE_MS >= dashReadyInMs) {
      for (let i = 0; i < DASH_OFFSETS.length; i += 1) {
        const [dx, dy, duration] = DASH_OFFSETS[i];
        const nextX = x + dx;
        const nextY = y + dy;
        if (nextX < 0 || nextX >= GRID_SIDE || nextY < 0 || nextY >= GRID_SIDE || time + duration > safeGrid.steps) {
          continue;
        }
        const nextCell = nextY * GRID_SIDE + nextX;
        const nextState = ((time + duration) * GRID_SIDE * GRID_SIDE + nextCell) * 2 + 1;
        if (visited[nextState] !== 0 || !pathIsClear(safeGrid, time, cell, nextCell, duration, true)) {
          continue;
        }
        visited[nextState] = 1;
        stack[sp++] = nextState;
      }
    }

    if (usePrecomputedWalk) {
      for (let i = 0; i < WALK_OFFSETS.length; i += 1) {
        const [dx, dy, duration] = WALK_OFFSETS[i];
        const nextX = x + dx;
        const nextY = y + dy;
        if (nextX < 0 || nextX >= GRID_SIDE || nextY < 0 || nextY >= GRID_SIDE || time + duration > safeGrid.steps) {
          continue;
        }
        const nextCell = nextY * GRID_SIDE + nextX;
        const nextState = ((time + duration) * GRID_SIDE * GRID_SIDE + nextCell) * 2 + usedDash;
        if (visited[nextState] !== 0 || !pathIsClear(safeGrid, time, cell, nextCell, duration, false)) {
          continue;
        }
        visited[nextState] = 1;
        stack[sp++] = nextState;
      }
    } else {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nextX = x + dx;
          const nextY = y + dy;
          if (nextX < 0 || nextX >= GRID_SIDE || nextY < 0 || nextY >= GRID_SIDE) {
            continue;
          }
          const nextCell = nextY * GRID_SIDE + nextX;
          const distance = Math.hypot(dx * CELL_PITCH, dy * CELL_PITCH);
          const duration = Math.max(1, Math.ceil(distance / (normalSpeed * SAMPLE_MS / 1000) - 1e-9));
          if (time + duration > safeGrid.steps) {
            continue;
          }
          const nextState = ((time + duration) * GRID_SIDE * GRID_SIDE + nextCell) * 2 + usedDash;
          if (visited[nextState] !== 0 || !pathIsClear(safeGrid, time, cell, nextCell, duration, false)) {
            continue;
          }
          visited[nextState] = 1;
          stack[sp++] = nextState;
        }
      }
    }
  }

  return false;
}

export function isCandidateFair(candidate: HazardBeat, simulation: Simulation): boolean {
  const safeGrid = buildSafeGrid(candidate, simulation, REUSABLE_GRID_CELLS);
  const shape = simulation.arenaShape ?? 'square';
  const requiredSafeCells =
    shape === 'square'
      ? SAFE_CELL_COUNT
      : Math.max(16, Math.ceil(getShapeCellMask(shape).playableCount * 0.15));
  for (let step = 0; step <= safeGrid.steps; step += 1) {
    let safeCount = 0;
    const start = step * GRID_SIDE * GRID_SIDE;
    for (let cell = 0; cell < GRID_SIDE * GRID_SIDE; cell += 1) {
      safeCount += safeGrid.cells[start + cell];
    }
    if (safeCount < requiredSafeCells) {
      return false;
    }
  }

  const startCell = {
    x: Math.floor(simulation.player.position.x / CELL_PITCH),
    y: Math.floor(simulation.player.position.y / CELL_PITCH),
  };
  const dashReadyInMs = Math.max(simulation.player.dashCooldownMs, simulation.player.dashRemainingMs);
  return findSafePath(startCell, safeGrid, 340, dashReadyInMs);
}

function shiftCandidate(candidate: HazardBeat, xOffset: number, yOffset: number): HazardBeat {
  const hazards: HazardCandidate[] = [];
  for (const hazard of candidate.hazards) {
    if (hazard.kind === 'SWEEP_BEAM') {
      hazards.push({
        kind: 'SWEEP_BEAM',
        start: { x: hazard.start.x + xOffset, y: hazard.start.y + yOffset },
        end: { x: hazard.end.x + xOffset, y: hazard.end.y + yOffset },
      });
    } else if (hazard.kind === 'CROSSFIRE_VECTOR') {
      hazards.push({
        kind: 'CROSSFIRE_VECTOR',
        start: { x: hazard.start.x + xOffset, y: hazard.start.y + yOffset },
        end: { x: hazard.end.x + xOffset, y: hazard.end.y + yOffset },
        variant: hazard.variant,
      });
    } else {
      hazards.push({
        kind: 'PULSE_RING',
        center: { x: hazard.center.x + xOffset, y: hazard.center.y + yOffset },
        speed: hazard.speed,
        maxRadius: hazard.maxRadius,
      });
    }
  }
  return {
    hazards,
    followUpDelayMs: candidate.followUpDelayMs,
    followUpBeat: candidate.followUpBeat,
  };
}

function spawnCandidate(simulation: Simulation, candidate: HazardBeat, adaptationId = 0): Hazard[] {
  const spawned: Hazard[] = [];
  for (const hazard of candidate.hazards) {
    const instance = hazard.kind === 'SWEEP_BEAM'
      ? spawnSweepBeam(simulation, hazard.start, hazard.end, adaptationId)
      : hazard.kind === 'CROSSFIRE_VECTOR'
        ? spawnCrossfireBeam(simulation, hazard.start, hazard.end, hazard.variant ?? 'CYAN', adaptationId)
        : spawnPulseRing(simulation, hazard.center, hazard.speed, hazard.maxRadius, adaptationId);
    if (instance) {
      spawned.push(instance);
    }
  }
  return spawned;
}

export function spawnFairBeat(
  simulation: Simulation,
  candidate: HazardBeat,
  adaptationId = 0,
): Hazard[] | undefined {
  if (simulation.hazardPool.activeCount + candidate.hazards.length > 64) {
    simulation.deferredBeatMs = 200;
    return undefined;
  }

  for (const [xOffset, yOffset] of SHIFT_OFFSETS) {
    const shifted = shiftCandidate(candidate, xOffset, yOffset);
    if (!isCandidateFair(shifted, simulation)) {
      continue;
    }
    simulation.deferredBeatMs = 0;
    return spawnCandidate(simulation, shifted, adaptationId);
  }

  simulation.deferredBeatMs = 200;
  return undefined;
}

function makeChordEndpoints(anchor: Vector2, angleRad: number): { start: Vector2; end: Vector2 } {
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const span = 1200;
  const x0 = anchor.x - dx * span;
  const y0 = anchor.y - dy * span;
  const x1 = anchor.x + dx * span;
  const y1 = anchor.y + dy * span;
  // Clip segment to [0, 800] x [0, 800] using Liang-Barsky
  let t0 = 0;
  let t1 = 1;
  const p = [-(x1 - x0), x1 - x0, -(y1 - y0), y1 - y0];
  const q = [x0, 800 - x0, y0, 800 - y0];
  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) {
        return { start: { x: 0, y: anchor.y }, end: { x: 800, y: anchor.y } };
      }
      continue;
    }
    const r = q[i] / p[i];
    if (p[i] < 0) {
      if (r > t1) return { start: { x: 0, y: anchor.y }, end: { x: 800, y: anchor.y } };
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return { start: { x: 0, y: anchor.y }, end: { x: 800, y: anchor.y } };
      if (r < t1) t1 = r;
    }
  }
  return {
    start: { x: x0 + t0 * (x1 - x0), y: y0 + t0 * (y1 - y0) },
    end: { x: x0 + t1 * (x1 - x0), y: y0 + t1 * (y1 - y0) },
  };
}

export function buildProfileBeat(
  phaseConfig: {
    angularSpreadDeg: number;
    density: number;
    hazardWeights: Partial<Record<string, number>>;
  },
  runTimeMs: number,
  playerPosition: Vector2,
  random: () => number,
): HazardBeat {
  const hazards: HazardCandidate[] = [];
  if (runTimeMs < 1_500) {
    // First warmup beam aims along player's position so dashing through is intuitive
    const y = Math.max(80, Math.min(720, playerPosition.y));
    hazards.push({ kind: 'SWEEP_BEAM', start: { x: 0, y }, end: { x: 800, y } });
    return { hazards };
  }

  const hazardCount = runTimeMs < 15_000
    ? 1
    : phaseConfig.density >= 1.35 && random() < 0.55
      ? 3
      : phaseConfig.density >= 0.95 && random() < 0.7
        ? 2
        : 1;

  const sweepW = phaseConfig.hazardWeights.sweepBeam ?? 0.5;
  const ringW = phaseConfig.hazardWeights.pulseRing ?? 0.5;
  const crossW = phaseConfig.hazardWeights.crossfireVector ?? 0;
  const totalW = Math.max(0.001, sweepW + ringW + crossW);
  const spreadRad = (phaseConfig.angularSpreadDeg * Math.PI) / 180;

  if (crossW > 0 && runTimeMs >= 15_000 && random() < crossW / totalW) {
    const cx = Math.max(180, Math.min(620, playerPosition.x + (random() - 0.5) * 140));
    const cy = Math.max(180, Math.min(620, playerPosition.y + (random() - 0.5) * 140));
    const a = makeChordEndpoints({ x: cx, y: cy }, Math.PI / 4);
    const b = makeChordEndpoints({ x: cx, y: cy }, -Math.PI / 4);
    const followA = makeChordEndpoints({ x: cx + 65, y: cy - 65 }, Math.PI / 4);
    const followB = makeChordEndpoints({ x: cx - 65, y: cy - 65 }, -Math.PI / 4);
    return {
      hazards: [
        { kind: 'CROSSFIRE_VECTOR', start: a.start, end: a.end, variant: 'CYAN' },
        { kind: 'CROSSFIRE_VECTOR', start: b.start, end: b.end, variant: 'RED' },
      ],
      followUpDelayMs: 280,
      followUpBeat: {
        hazards: [
          { kind: 'CROSSFIRE_VECTOR', start: followA.start, end: followA.end, variant: 'CYAN' },
          { kind: 'CROSSFIRE_VECTOR', start: followB.start, end: followB.end, variant: 'RED' },
        ],
      },
    };
  }

  for (let i = 0; i < hazardCount; i += 1) {
    const roll = random() * Math.max(0.001, sweepW + ringW);
    if (roll <= sweepW) {
      const baseAngle = Math.floor(random() * 4) * (Math.PI / 4);
      const angle = baseAngle + (random() - 0.5) * spreadRad;
      const aimAtPlayer = i === 0 && random() < 0.65;
      const anchor = aimAtPlayer
        ? {
            x: Math.max(60, Math.min(740, playerPosition.x + (random() - 0.5) * 90)),
            y: Math.max(60, Math.min(740, playerPosition.y + (random() - 0.5) * 90)),
          }
        : { x: 100 + random() * 600, y: 100 + random() * 600 };
      const { start, end } = makeChordEndpoints(anchor, angle);
      hazards.push({ kind: 'SWEEP_BEAM', start, end });
    } else {
      const center = i === 0 && random() < 0.5
        ? {
            x: Math.max(80, Math.min(720, playerPosition.x + (random() - 0.5) * 140)),
            y: Math.max(80, Math.min(720, playerPosition.y + (random() - 0.5) * 140)),
          }
        : { x: 120 + random() * 560, y: 120 + random() * 560 };
      const speed = 240 + random() * 80;
      const maxRadius = 200 + random() * 120;
      hazards.push({ kind: 'PULSE_RING', center, speed, maxRadius });
    }
  }

  return { hazards };
}