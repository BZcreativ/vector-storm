import { describe, expect, it } from 'vitest';
import * as balanceModule from '../src/engine/BalanceSim';

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('500-run headless balance simulation', () => {
  it('passes fairness, skill target (25%-45%), booth pacing (>=90% 20s), and Director engagement (>=80%)', async () => {
    const runBalanceSimulation = getFunction(balanceModule, 'runBalanceSimulation') as (
      seed: number,
      runs: number,
      reactionDelayMs: number,
    ) => {
      runs: number;
      fairnessViolations: number;
      clearRate: number;
      survival20sRate: number;
      directorEngagementRate: number;
    };
    const runBalanceSimulationAsync = getFunction(balanceModule, 'runBalanceSimulationAsync') as (
      seed: number,
      runs: number,
      reactionDelayMs: number,
      batchSize?: number,
    ) => Promise<{
      runs: number;
      fairnessViolations: number;
      clearRate: number;
      survival20sRate: number;
      directorEngagementRate: number;
    }>;

    // Parity check between synchronous and batched runner on 10 runs
    const sync10 = runBalanceSimulation(2026, 10, 250);
    const async10 = await runBalanceSimulationAsync(2026, 10, 250, 5);
    expect(async10).toEqual(sync10);

    const metrics = await runBalanceSimulationAsync(2026, 500, 250, 25);
    expect(metrics.runs).toBe(500);
    expect(metrics.fairnessViolations).toBe(0);
    expect(metrics.clearRate).toBeGreaterThanOrEqual(0.25);
    expect(metrics.clearRate).toBeLessThanOrEqual(0.45);
    expect(metrics.survival20sRate).toBeGreaterThanOrEqual(0.9);
    expect(metrics.directorEngagementRate).toBeGreaterThanOrEqual(0.8);
  }, 120_000);
});
