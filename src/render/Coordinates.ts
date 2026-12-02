import type { Vector2 } from '../engine/Vector';

export interface ArenaViewport {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  canvasWidth: number;
  canvasHeight: number;
  originX: number;
  originY: number;
  size: number;
  scale: number;
}

export const LOGICAL_ARENA_SIZE = 800;

export function computeArenaViewport(cssWidth: number, cssHeight: number, dpr = 1): ArenaViewport {
  const safeWidth = Math.max(1, cssWidth);
  const safeHeight = Math.max(1, cssHeight);
  const safeDpr = Math.max(1, dpr);
  const size = Math.min(safeWidth, safeHeight);
  const originX = (safeWidth - size) * 0.5;
  const originY = (safeHeight - size) * 0.5;
  return {
    cssWidth: safeWidth,
    cssHeight: safeHeight,
    dpr: safeDpr,
    canvasWidth: Math.round(safeWidth * safeDpr),
    canvasHeight: Math.round(safeHeight * safeDpr),
    originX,
    originY,
    size,
    scale: size / LOGICAL_ARENA_SIZE,
  };
}

export function worldToScreen(world: Vector2, viewport: ArenaViewport): Vector2 {
  return {
    x: viewport.originX + world.x * viewport.scale,
    y: viewport.originY + world.y * viewport.scale,
  };
}

export function screenToWorld(screen: Vector2, viewport: ArenaViewport): Vector2 {
  const x = (screen.x - viewport.originX) / viewport.scale;
  const y = (screen.y - viewport.originY) / viewport.scale;
  return {
    x: Math.max(0, Math.min(LOGICAL_ARENA_SIZE, x)),
    y: Math.max(0, Math.min(LOGICAL_ARENA_SIZE, y)),
  };
}
