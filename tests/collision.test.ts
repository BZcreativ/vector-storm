import { describe, expect, it } from 'vitest';
import * as collision from '../src/engine/Collision';

type Vector2 = { x: number; y: number };

describe('collision geometry', () => {
  it('measures a point against a finite segment', () => {
    const distanceToSegment = (collision as unknown as { distanceToSegment?: unknown }).distanceToSegment;
    expect(distanceToSegment).toBeTypeOf('function');

    expect((distanceToSegment as (point: Vector2, start: Vector2, end: Vector2) => number)(
      { x: 3, y: 4 }, { x: 0, y: 0 }, { x: 6, y: 0 },
    )).toBe(4);
  });

  it('handles a zero-length segment without producing NaN', () => {
    const distanceToSegment = (collision as unknown as { distanceToSegment?: unknown }).distanceToSegment;
    expect(distanceToSegment).toBeTypeOf('function');

    expect((distanceToSegment as (point: Vector2, start: Vector2, end: Vector2) => number)(
      { x: 4, y: 5 }, { x: 1, y: 1 }, { x: 1, y: 1 },
    )).toBe(5);
  });

  it('measures the gap from a point to a ring', () => {
    const distanceToRing = (collision as unknown as { distanceToRing?: unknown }).distanceToRing;
    expect(distanceToRing).toBeTypeOf('function');

    expect((distanceToRing as (point: Vector2, center: Vector2, radius: number) => number)(
      { x: 13, y: 0 }, { x: 0, y: 0 }, 6,
    )).toBe(7);
  });

  it('treats the lethal and graze boundaries as inclusive', () => {
    const segmentHit = (collision as unknown as { segmentHit?: unknown }).segmentHit;
    const segmentGraze = (collision as unknown as { segmentGraze?: unknown }).segmentGraze;
    const ringHit = (collision as unknown as { ringHit?: unknown }).ringHit;
    const ringGraze = (collision as unknown as { ringGraze?: unknown }).ringGraze;
    expect(segmentHit).toBeTypeOf('function');
    expect(segmentGraze).toBeTypeOf('function');
    expect(ringHit).toBeTypeOf('function');
    expect(ringGraze).toBeTypeOf('function');

    const lineStart = { x: 0, y: 0 };
    const lineEnd = { x: 100, y: 0 };
    const center = { x: 0, y: 0 };
    expect((segmentHit as (point: Vector2, start: Vector2, end: Vector2, halfWidth: number, hurtboxRadius: number) => boolean)(
      { x: 50, y: 19 }, lineStart, lineEnd, 11, 8,
    )).toBe(true);
    expect((segmentGraze as (point: Vector2, start: Vector2, end: Vector2, halfWidth: number, grazeRadius: number) => boolean)(
      { x: 50, y: 37 }, lineStart, lineEnd, 11, 26,
    )).toBe(true);
    expect((ringHit as (point: Vector2, center: Vector2, radius: number, halfWidth: number, hurtboxRadius: number) => boolean)(
      { x: 15, y: 0 }, center, 0, 7, 8,
    )).toBe(true);
    expect((ringGraze as (point: Vector2, center: Vector2, radius: number, halfWidth: number, grazeRadius: number) => boolean)(
      { x: 33, y: 0 }, center, 0, 7, 26,
    )).toBe(true);
  });
});