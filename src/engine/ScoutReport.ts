import type { ClassifierId } from '../engine/AdaptiveDirector';
import type { Simulation } from '../engine/Simulation';

export interface ScoutReport {
  headline: string;
  score: number;
  cleared: boolean;
  survivalMs: number;
  grazes: number;
  peakMultiplier: number;
  phaseThroughs: number;
  closestCallU: number | null;
  avgDodgeLeadMs: number | null;
  arenaCoveragePct: number;
  scoutRead: string;
  adaptationsSurvived: number;
  adaptationsTriggered: number;
}

const CLASSIFIER_LABELS: Record<ClassifierId, string> = {
  CORNER_CAMPER: 'CORNER CAMPER',
  CENTER_HUGGER: 'CENTER HUGGER',
  EDGE_SKIRTER: 'EDGE SKIRTER',
  DASH_SPAMMER: 'DASH SPAMMER',
};

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export function buildScoutReport(simulation: Readonly<Simulation>): ScoutReport {
  const survivalMs = simulation.runTimeMs;
  const headline = simulation.cleared ? 'STORM CLEARED' : `SHIELDS DOWN at ${formatClock(survivalMs)}`;

  let visitedCount = 0;
  for (let i = 0; i < 25; i += 1) {
    if (simulation.director.visitedCells[i] > 0) {
      visitedCount += 1;
    }
  }
  const arenaCoveragePct = Math.round((visitedCount / 25) * 100);

  let dominantId: ClassifierId | null = null;
  let maxMs = 0;
  for (const id of ['CORNER_CAMPER', 'CENTER_HUGGER', 'EDGE_SKIRTER', 'DASH_SPAMMER'] as const) {
    const activeMs = simulation.director.classifierActiveMs[id];
    if (activeMs > maxMs) {
      maxMs = activeMs;
      dominantId = id;
    }
  }

  const postWarmupMs = simulation.director.postWarmupMs;
  const scoutRead =
    dominantId !== null && postWarmupMs > 0 && maxMs / postWarmupMs > 0.3
      ? CLASSIFIER_LABELS[dominantId]
      : 'UNPREDICTABLE GHOST';

  const closestCallU =
    Number.isFinite(simulation.closestCallU) && simulation.closestCallU < 40
      ? Number(simulation.closestCallU.toFixed(1))
      : null;

  const avgDodgeLeadMs =
    simulation.dodgeLeadCount > 0 ? Math.round(simulation.dodgeLeadSumMs / simulation.dodgeLeadCount) : null;

  return {
    headline,
    score: Math.round(simulation.score),
    cleared: simulation.cleared,
    survivalMs,
    grazes: simulation.grazes,
    peakMultiplier: simulation.peakMultiplier,
    phaseThroughs: simulation.phaseThroughs,
    closestCallU,
    avgDodgeLeadMs,
    arenaCoveragePct,
    scoutRead,
    adaptationsSurvived: simulation.director.adaptationsSurvived,
    adaptationsTriggered: simulation.director.adaptationsTriggered,
  };
}
