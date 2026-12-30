import type { RunPhase } from '../../engine/Simulation';
import { ARENA_LOGICAL_SIZE, WORLD_UNITS_PER_LOGICAL } from '../explorations/palette';

export type RendererMode = '3d' | '2d';
export type QualityMode = 'full' | 'perf';

const MAX_RENDER_PIXELS = 1920 * 1080;

export function computeRenderPixelRatio(devicePixelRatio: number, width: number, height: number): number {
  return Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(MAX_RENDER_PIXELS / (width * height)));
}

export function parseRendererMode(search: string): RendererMode {
  const params = new URLSearchParams(search);
  return params.get('renderer')?.toLowerCase() === '2d' ? '2d' : '3d';
}

export function parseQualityMode(search: string): QualityMode {
  const params = new URLSearchParams(search);
  const q = params.get('quality')?.toLowerCase() ?? params.get('perfMode')?.toLowerCase();
  return q === 'perf' ? 'perf' : 'full';
}

export function worldToLogicalClamped(worldX: number, worldZ: number): { x: number; y: number } {
  const half = ARENA_LOGICAL_SIZE * 0.5;
  const rawX = worldX / WORLD_UNITS_PER_LOGICAL + half;
  const rawY = worldZ / WORLD_UNITS_PER_LOGICAL + half;
  return {
    x: Math.min(ARENA_LOGICAL_SIZE, Math.max(0, rawX)),
    y: Math.min(ARENA_LOGICAL_SIZE, Math.max(0, rawY)),
  };
}

/**
 * Smooth monotonic curve mapping the 60s match arc (Warmup 0-15s, Patterns 15-40s,
 * Overdrive 40-60s) into [0, 1] for kinetic spatial instrument response.
 */
export function computeStormEscalation(runTimeMs: number, phase: RunPhase): number {
  const clampedMs = Math.min(60_000, Math.max(0, runTimeMs));
  if (phase === 'WARMUP' || clampedMs <= 15_000) {
    return (clampedMs / 15_000) * 0.2;
  }
  if (phase === 'PATTERNS' || clampedMs <= 40_000) {
    return 0.2 + ((clampedMs - 15_000) / 25_000) * 0.48;
  }
  return 0.68 + ((clampedMs - 40_000) / 20_000) * 0.32;
}
