import type { Vector2 } from './Vector';
import type { Simulation } from './Simulation';

export type HazardKind = 'SWEEP_BEAM' | 'PULSE_RING' | 'CROSSFIRE_VECTOR';
export type HazardPhase = 'TELEGRAPH' | 'LETHAL' | 'FADE' | 'INACTIVE';
export type CrossfireVariant = 'CYAN' | 'RED';

export interface Hazard {
  kind: HazardKind | 'NONE';
  phase: HazardPhase;
  variant: CrossfireVariant;
  elapsedMs: number;
  activationId: number;
  adaptationId: number;
  start: Vector2;
  end: Vector2;
  center: Vector2;
  radius: number;
  speed: number;
  maxRadius: number;
  telegraphMs: number;
  lethalMs: number;
  fadeMs: number;
  grazeAwarded: boolean;
  phaseAwarded: boolean;
  hitAwarded: boolean;
  telegraphCoveredPlayer: boolean;
  dodgeLeadRecorded: boolean;
}

export function createHazard(): Hazard {
  return {
    kind: 'NONE',
    phase: 'INACTIVE',
    variant: 'CYAN',
    elapsedMs: 0,
    activationId: 0,
    adaptationId: 0,
    start: { x: 0, y: 0 },
    end: { x: 0, y: 0 },
    center: { x: 0, y: 0 },
    radius: 0,
    speed: 0,
    maxRadius: 0,
    telegraphMs: 0,
    lethalMs: 0,
    fadeMs: 0,
    grazeAwarded: false,
    phaseAwarded: false,
    hitAwarded: false,
    telegraphCoveredPlayer: false,
    dodgeLeadRecorded: false,
  };
}

function prepareHazard(hazard: Hazard, kind: HazardKind, simulation: Simulation, adaptationId = 0): void {
  hazard.kind = kind;
  hazard.phase = 'TELEGRAPH';
  hazard.variant = 'CYAN';
  hazard.elapsedMs = 0;
  hazard.activationId = simulation.nextActivationId;
  simulation.nextActivationId += 1;
  hazard.adaptationId = adaptationId;
  hazard.radius = 0;
  hazard.speed = 0;
  hazard.maxRadius = 0;
  hazard.grazeAwarded = false;
  hazard.phaseAwarded = false;
  hazard.hitAwarded = false;
  hazard.telegraphCoveredPlayer = false;
  hazard.dodgeLeadRecorded = false;
  simulation.cues.telegraph = true;
}

export function spawnSweepBeam(
  simulation: Simulation,
  start: Vector2,
  end: Vector2,
  adaptationId = 0,
): Hazard | undefined {
  const hazard = simulation.hazardPool.acquire();
  if (!hazard) {
    return undefined;
  }

  prepareHazard(hazard, 'SWEEP_BEAM', simulation, adaptationId);
  hazard.start.x = start.x;
  hazard.start.y = start.y;
  hazard.end.x = end.x;
  hazard.end.y = end.y;
  hazard.telegraphMs = 650;
  hazard.lethalMs = 350;
  hazard.fadeMs = 150;
  return hazard;
}

export function spawnCrossfireBeam(
  simulation: Simulation,
  start: Vector2,
  end: Vector2,
  variant: CrossfireVariant = 'CYAN',
  adaptationId = 0,
): Hazard | undefined {
  const hazard = simulation.hazardPool.acquire();
  if (!hazard) {
    return undefined;
  }

  prepareHazard(hazard, 'CROSSFIRE_VECTOR', simulation, adaptationId);
  hazard.variant = variant;
  hazard.start.x = start.x;
  hazard.start.y = start.y;
  hazard.end.x = end.x;
  hazard.end.y = end.y;
  hazard.telegraphMs = 600;
  hazard.lethalMs = 350;
  hazard.fadeMs = 150;
  return hazard;
}

export function spawnPulseRing(
  simulation: Simulation,
  center: Vector2,
  speed: number,
  maxRadius: number,
  adaptationId = 0,
): Hazard | undefined {
  const hazard = simulation.hazardPool.acquire();
  if (!hazard) {
    return undefined;
  }

  prepareHazard(hazard, 'PULSE_RING', simulation, adaptationId);
  hazard.center.x = center.x;
  hazard.center.y = center.y;
  hazard.speed = speed;
  hazard.maxRadius = maxRadius;
  hazard.telegraphMs = 600;
  hazard.lethalMs = (maxRadius / speed) * 1000;
  hazard.fadeMs = 150;
  return hazard;
}

export function advanceHazard(hazard: Hazard, dtMs: number): boolean {
  if (hazard.phase === 'TELEGRAPH') {
    hazard.elapsedMs += dtMs;
    if (hazard.elapsedMs + 1e-9 >= hazard.telegraphMs) {
      hazard.phase = 'LETHAL';
      hazard.elapsedMs = 0;
    }
    return true;
  }

  if (hazard.phase === 'LETHAL') {
    if (hazard.kind === 'PULSE_RING') {
      hazard.radius = Math.min(hazard.maxRadius, hazard.radius + (hazard.speed * dtMs) / 1000);
      if (hazard.radius >= hazard.maxRadius) {
        hazard.phase = 'FADE';
        hazard.elapsedMs = 0;
      }
    } else {
      hazard.elapsedMs += dtMs;
      if (hazard.elapsedMs + 1e-9 >= hazard.lethalMs) {
        hazard.phase = 'FADE';
        hazard.elapsedMs = 0;
      }
    }
    return true;
  }

  if (hazard.phase === 'FADE') {
    hazard.elapsedMs += dtMs;
    if (hazard.elapsedMs + 1e-9 >= hazard.fadeMs) {
      hazard.phase = 'INACTIVE';
      return false;
    }
  }
  return hazard.phase !== 'INACTIVE';
}