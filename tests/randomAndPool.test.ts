import { describe, expect, it } from 'vitest';
import * as randomModule from '../src/engine/Random';
import * as poolModule from '../src/engine/ObjectPool';

describe('deterministic random generator', () => {
  it('replays the same seeded sequence with values in [0, 1)', () => {
    const createRandom = (randomModule as unknown as { createRandom?: unknown }).createRandom;
    expect(createRandom).toBeTypeOf('function');

    const makeRandom = createRandom as (seed: number) => () => number;
    const first = makeRandom(42);
    const second = makeRandom(42);
    const firstValues = [first(), first(), first(), first()];
    const secondValues = [second(), second(), second(), second()];

    expect(firstValues).toEqual(secondValues);
    expect(firstValues.every(value => value >= 0 && value < 1)).toBe(true);
  });
});

describe('fixed-capacity object pool', () => {
  it('preallocates capacity, reuses released objects, and clears active state', () => {
    type Entity = { value: number };
    type Pool = {
      acquire(): Entity | undefined;
      release(entity: Entity): void;
      reset(): void;
      forEachActive(callback: (entity: Entity) => void): void;
      readonly activeCount: number;
    };
    type PoolConstructor = new (capacity: number, factory: (index: number) => Entity) => Pool;
    const ObjectPool = (poolModule as unknown as { ObjectPool?: unknown }).ObjectPool;
    expect(ObjectPool).toBeTypeOf('function');

    let factoryCalls = 0;
    const pool = new (ObjectPool as PoolConstructor)(2, index => {
      factoryCalls += 1;
      return { value: index };
    });
    const first = pool.acquire();
    const second = pool.acquire();

    expect(factoryCalls).toBe(2);
    expect(pool.acquire()).toBeUndefined();
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    pool.release(first!);
    expect(pool.acquire()).toBe(first);
    expect(factoryCalls).toBe(2);
    expect(pool.activeCount).toBe(2);

    const active: Entity[] = [];
    pool.forEachActive(entity => active.push(entity));
    expect(active).toHaveLength(2);
    expect(active).toContain(first);
    expect(active).toContain(second);

    pool.reset();
    expect(pool.activeCount).toBe(0);
    expect(factoryCalls).toBe(2);
  });
});