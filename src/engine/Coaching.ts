import type { ScoutReport } from './ScoutReport';
import type { PersonalBestRecord } from '../utils/personalBestStore';

export type RunBadge = 'NEW PERSONAL BEST' | 'STORM SOLVED' | 'GHOST STEP' | 'BEAM PHASER' | 'CLUTCH 3x+' | 'UNPREDICTABLE';

const HABIT_TIPS: Readonly<Record<string, string>> = {
  'CORNER CAMPER': 'Leave the corner before the telegraph locks in. Keep two escape routes open.',
  'CENTER HUGGER': 'Cross the center, then change lanes. Make the Director aim somewhere new.',
  'EDGE SKIRTER': 'Cut inward between telegraphs. The perimeter is not your only escape route.',
  'DASH SPAMMER': 'Save your Phase Dash for a Vermilion beam. Walk through safe gaps while it recharges.',
};

export function buildCoachingLine(report: ScoutReport, priorPb: PersonalBestRecord | null, dailyTopScore?: number | null): string {
  const hasPrior = priorPb !== null && priorPb.totalRuns > 0;
  if (hasPrior && (report.score > priorPb.bestScore || report.survivalMs > priorPb.longestSurvivalMs)) {
    return `New personal best: ${Math.floor(report.survivalMs / 1000)}s (${Math.round(report.score).toLocaleString('en-US')} pts). The Storm Loom remembers.`;
  }
  if (hasPrior && report.survivalMs <= priorPb.longestSurvivalMs && priorPb.longestSurvivalMs - report.survivalMs <= 5000) {
    return `Your longest survival is ${Math.floor(priorPb.longestSurvivalMs / 1000)}s — just ${Math.ceil((priorPb.longestSurvivalMs - report.survivalMs) / 1000)}s away. One more clean dodge beats it.`;
  }
  if (dailyTopScore != null && Number.isFinite(dailyTopScore) && dailyTopScore > 0 && report.score >= dailyTopScore * 0.9 && report.score <= dailyTopScore) {
    return `Just ${Math.ceil(dailyTopScore - report.score).toLocaleString('en-US')} pts from today's #1. One clean Phase Dash could close the gap.`;
  }
  if (!report.cleared && report.survivalMs < 12000) {
    return 'Phase Dash (Space / Click) passes straight through Vermilion beams. Use it early.';
  }
  if (report.scoutRead !== 'UNPREDICTABLE GHOST' && Object.prototype.hasOwnProperty.call(HABIT_TIPS, report.scoutRead)) {
    return HABIT_TIPS[report.scoutRead];
  }
  if ((report.grazes >= 5 && report.peakMultiplier < 2) || report.phaseThroughs === 0) {
    return `${report.grazes} close grazes — Phase Dash through a Vermilion beam to spike your Clutch multiplier.`;
  }
  return hasPrior && priorPb.longestSurvivalMs < 60000
    ? `Next target: beat your ${Math.floor(priorPb.longestSurvivalMs / 1000)}s survival. Keep an escape lane open and dash with purpose.`
    : 'Next target: solve the 60-second storm. Keep moving, read the telegraphs, and make every Phase Dash count.';
}

export function computeRunBadges(report: ScoutReport, isNewPb = false): RunBadge[] {
  const badges: RunBadge[] = [];
  if (isNewPb) badges.push('NEW PERSONAL BEST');
  if (report.cleared) badges.push('STORM SOLVED');
  if (report.closestCallU !== null && report.closestCallU < 12) badges.push('GHOST STEP');
  if (report.phaseThroughs >= 3) badges.push('BEAM PHASER');
  if (report.peakMultiplier >= 3) badges.push('CLUTCH 3x+');
  if (report.scoutRead === 'UNPREDICTABLE GHOST') badges.push('UNPREDICTABLE');
  return badges;
}

export type StormGrade = 'S' | 'A' | 'B' | 'C' | 'D';

/** One shareable skill grade: 60 pts survival, 20 pts early dodging (400 ms = full), 20 pts adaptations beaten. */
export function computeStormGrade(report: ScoutReport): StormGrade {
  const survival = Math.min(1, report.survivalMs / 60_000) * 60;
  const lead = Math.min(1, (report.avgDodgeLeadMs ?? 0) / 400) * 20;
  const adapted =
    report.adaptationsTriggered > 0 ? (report.adaptationsSurvived / report.adaptationsTriggered) * 20 : 0;
  const points = survival + lead + adapted;
  if (report.cleared && points >= 90) return 'S';
  if (points >= 75) return 'A';
  if (points >= 55) return 'B';
  if (points >= 30) return 'C';
  return 'D';
}
