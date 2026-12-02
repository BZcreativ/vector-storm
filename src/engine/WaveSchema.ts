export type HazardWeights = Partial<Record<'sweepBeam' | 'pulseRing' | 'crossfireVector' | 'staticFogZone', number>>;

export interface WavePhase {
  startSec: number;
  endSec: number;
  burstIntervalMs: number;
  angularSpreadDeg: number;
  density: number;
  hazardWeights: HazardWeights;
}

export interface WaveProfile {
  id: string;
  name: string;
  source: 'authored' | 'grid-aggregate';
  phases: WavePhase[];
}

const profileKeys = ['id', 'name', 'source', 'phases'];
const phaseKeys = ['startSec', 'endSec', 'burstIntervalMs', 'angularSpreadDeg', 'density', 'hazardWeights'];
const hazardKinds = new Set(['sweepBeam', 'pulseRing', 'crossfireVector', 'staticFogZone']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowedKeys: string[]): boolean {
  return Object.keys(value).every(key => allowedKeys.includes(key));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateWaveProfiles(value: unknown): WaveProfile[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Wave profiles must be a non-empty array');
  }

  const ids = new Set<string>();
  for (const [profileIndex, profile] of value.entries()) {
    if (!isRecord(profile) || !hasOnlyKeys(profile, profileKeys)) {
      throw new Error(`Invalid wave profile at index ${profileIndex}`);
    }
    if (
      typeof profile.id !== 'string' || profile.id.length === 0 || ids.has(profile.id) ||
      typeof profile.name !== 'string' || profile.name.length === 0 ||
      (profile.source !== 'authored' && profile.source !== 'grid-aggregate') ||
      !Array.isArray(profile.phases) || profile.phases.length === 0
    ) {
      throw new Error(`Invalid wave profile at index ${profileIndex}`);
    }
    ids.add(profile.id);

    let previousEnd = -1;
    for (const [phaseIndex, phase] of profile.phases.entries()) {
      if (!isRecord(phase) || !hasOnlyKeys(phase, phaseKeys) || !isRecord(phase.hazardWeights)) {
        throw new Error(`Invalid phase ${phaseIndex} in wave profile ${profile.id}`);
      }

      const { startSec, endSec, burstIntervalMs, angularSpreadDeg, density, hazardWeights } = phase;
      if (
        !isFiniteNumber(startSec) || !isFiniteNumber(endSec) || startSec < 0 || endSec <= startSec || endSec > 60 ||
        startSec < previousEnd || !isFiniteNumber(burstIntervalMs) || burstIntervalMs <= 0 ||
        !isFiniteNumber(angularSpreadDeg) || angularSpreadDeg < 0 || angularSpreadDeg > 360 ||
        !isFiniteNumber(density) || density < 0
      ) {
        throw new Error(`Invalid phase ${phaseIndex} in wave profile ${profile.id}`);
      }

      const weights = Object.entries(hazardWeights);
      if (weights.length === 0 || weights.some(([kind, weight]) => !hazardKinds.has(kind) || !isFiniteNumber(weight) || weight < 0)) {
        throw new Error(`Invalid hazard weights in phase ${phaseIndex} of wave profile ${profile.id}`);
      }
      previousEnd = endSec;
    }
  }

  return value as WaveProfile[];
}