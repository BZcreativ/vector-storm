import { describe, expect, it } from 'vitest';
import * as vector from '../src/engine/Vector';

type Vector2 = { x: number; y: number };

describe('vector helpers', () => {
  it('normalizes a non-zero vector to unit length', () => {
    const normalize = (vector as unknown as { normalize?: unknown }).normalize;
    expect(normalize).toBeTypeOf('function');

    expect((normalize as (value: Vector2) => Vector2)({ x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 });
  });

  it('keeps the zero vector finite when normalized', () => {
    const normalize = (vector as unknown as { normalize?: unknown }).normalize;
    expect(normalize).toBeTypeOf('function');

    expect((normalize as (value: Vector2) => Vector2)({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
});