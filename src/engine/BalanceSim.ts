import { createBotState, resetBotState, stepBot } from './Bot';
import { createSimulation, getAvailableWaveProfiles, resetRun, stepSimulation } from './Simulation';

export interface BalanceMetrics {
  runs: number;
  fairnessViolations: number;
  clearRate: number;
  survival20sRate: number;
  directorEngagementRate: number;
  avgSurvivalSec: number;
  avgScore: number;
}

export function runBalanceSimulation(
  seed: number,
  runs = 500,
  reactionDelayMs = 250,
): BalanceMetrics {
  const simulation = createSimulation();
  const bot = createBotState();
  const profiles = getAvailableWaveProfiles();

  let clears = 0;
  let survival20s = 0;
  let engagedRuns = 0;
  let fairnessViolations = 0;
  let totalSurvivalSec = 0;
  let totalScore = 0;

  for (let i = 0; i < runs; i += 1) {
    const profile = profiles[(seed + i) % profiles.length];
    resetBotState(bot);
    resetRun(simulation, seed + i, {
      spawnWaves: true,
      profileId: profile.id,
      enableShouldClassifiers: true,
    });

    while (simulation.state === 'PLAYING') {
      const input = stepBot(bot, simulation, reactionDelayMs);
      stepSimulation(simulation, input, 1 / 60);
    }

    if (simulation.cleared) clears += 1;
    if (simulation.runTimeMs >= 20_000) survival20s += 1;
    if (simulation.director.adaptationsTriggered >= 1) engagedRuns += 1;
    fairnessViolations += simulation.fairnessViolations;
    totalSurvivalSec += simulation.runTimeMs / 1000;
    totalScore += simulation.score;
  }

  return {
    runs,
    fairnessViolations,
    clearRate: clears / runs,
    survival20sRate: survival20s / runs,
    directorEngagementRate: engagedRuns / runs,
    avgSurvivalSec: totalSurvivalSec / runs,
    avgScore: totalScore / runs,
  };
}

export async function runBalanceSimulationAsync(
  seed: number,
  runs = 500,
  reactionDelayMs = 250,
  batchSize = 25,
): Promise<BalanceMetrics> {
  const simulation = createSimulation();
  const bot = createBotState();
  const profiles = getAvailableWaveProfiles();

  let clears = 0;
  let survival20s = 0;
  let engagedRuns = 0;
  let fairnessViolations = 0;
  let totalSurvivalSec = 0;
  let totalScore = 0;

  for (let i = 0; i < runs; i += 1) {
    const profile = profiles[(seed + i) % profiles.length];
    resetBotState(bot);
    resetRun(simulation, seed + i, {
      spawnWaves: true,
      profileId: profile.id,
      enableShouldClassifiers: true,
    });

    while (simulation.state === 'PLAYING') {
      const input = stepBot(bot, simulation, reactionDelayMs);
      stepSimulation(simulation, input, 1 / 60);
    }

    if (simulation.cleared) clears += 1;
    if (simulation.runTimeMs >= 20_000) survival20s += 1;
    if (simulation.director.adaptationsTriggered >= 1) engagedRuns += 1;
    fairnessViolations += simulation.fairnessViolations;
    totalSurvivalSec += simulation.runTimeMs / 1000;
    totalScore += simulation.score;

    if ((i + 1) % batchSize === 0 && i + 1 < runs) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  }

  return {
    runs,
    fairnessViolations,
    clearRate: clears / runs,
    survival20sRate: survival20s / runs,
    directorEngagementRate: engagedRuns / runs,
    avgSurvivalSec: totalSurvivalSec / runs,
    avgScore: totalScore / runs,
  };
}
