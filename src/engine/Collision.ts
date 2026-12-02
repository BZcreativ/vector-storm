import type { Vector2 } from './Vector';

export function distanceToSegment(point: Vector2, start: Vector2, end: Vector2): number {
  const segmentX = end.x - start.x;
  const segmentY = end.y - start.y;
  const lengthSquared = segmentX * segmentX + segmentY * segmentY;
  if (lengthSquared === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }

  const projection = Math.max(0, Math.min(1, ((point.x - start.x) * segmentX + (point.y - start.y) * segmentY) / lengthSquared));
  const closestX = start.x + projection * segmentX;
  const closestY = start.y + projection * segmentY;
  return Math.hypot(point.x - closestX, point.y - closestY);
}

export function distanceToRing(point: Vector2, center: Vector2, radius: number): number {
  return Math.abs(Math.hypot(point.x - center.x, point.y - center.y) - radius);
}

export function segmentHit(point: Vector2, start: Vector2, end: Vector2, halfWidth: number, hurtboxRadius: number): boolean {
  return distanceToSegment(point, start, end) <= halfWidth + hurtboxRadius;
}

export function segmentGraze(point: Vector2, start: Vector2, end: Vector2, halfWidth: number, grazeRadius: number): boolean {
  return distanceToSegment(point, start, end) <= halfWidth + grazeRadius;
}

export function ringHit(point: Vector2, center: Vector2, radius: number, halfWidth: number, hurtboxRadius: number): boolean {
  return distanceToRing(point, center, radius) <= halfWidth + hurtboxRadius;
}

export function ringGraze(point: Vector2, center: Vector2, radius: number, halfWidth: number, grazeRadius: number): boolean {
  return distanceToRing(point, center, radius) <= halfWidth + grazeRadius;
}