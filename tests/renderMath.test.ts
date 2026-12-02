import { describe, expect, it } from 'vitest';
import * as coordinatesModule from '../src/render/Coordinates';

function getFunction(module: object, name: string): (...args: never[]) => unknown {
  const value = (module as Record<string, unknown>)[name];
  expect(value).toBeTypeOf('function');
  return value as (...args: never[]) => unknown;
}

describe('arena coordinate letterboxing and DPR scaling', () => {
  it('centers an 800x800 arena cleanly inside 16:9 and portrait viewports', () => {
    const computeArenaViewport = getFunction(coordinatesModule, 'computeArenaViewport') as (
      cssWidth: number,
      cssHeight: number,
      dpr: number,
    ) => {
      canvasWidth: number;
      canvasHeight: number;
      originX: number;
      originY: number;
      size: number;
      scale: number;
    };

    const landscape = computeArenaViewport(1920, 1080, 2);
    expect(landscape.canvasWidth).toBe(3840);
    expect(landscape.canvasHeight).toBe(2160);
    expect(landscape.size).toBe(1080);
    expect(landscape.originX).toBe(420);
    expect(landscape.originY).toBe(0);
    expect(landscape.scale).toBeCloseTo(1080 / 800);

    const portrait = computeArenaViewport(600, 900, 1);
    expect(portrait.size).toBe(600);
    expect(portrait.originX).toBe(0);
    expect(portrait.originY).toBe(150);
    expect(portrait.scale).toBeCloseTo(600 / 800);
  });

  it('converts between world coordinates [0, 800] and CSS screen coordinates independent of DPR', () => {
    const computeArenaViewport = getFunction(coordinatesModule, 'computeArenaViewport') as (
      cssWidth: number,
      cssHeight: number,
      dpr: number,
    ) => object;
    const worldToScreen = getFunction(coordinatesModule, 'worldToScreen') as (
      world: { x: number; y: number },
      viewport: object,
    ) => { x: number; y: number };
    const screenToWorld = getFunction(coordinatesModule, 'screenToWorld') as (
      screen: { x: number; y: number },
      viewport: object,
    ) => { x: number; y: number };

    const vp1 = computeArenaViewport(1200, 800, 1);
    const vp2 = computeArenaViewport(1200, 800, 2);
    const screen1 = worldToScreen({ x: 400, y: 400 }, vp1);
    const screen2 = worldToScreen({ x: 400, y: 400 }, vp2);

    expect(screen1).toEqual({ x: 600, y: 400 });
    expect(screen2).toEqual({ x: 600, y: 400 });

    const roundTrip = screenToWorld(screen2, vp2);
    expect(roundTrip.x).toBeCloseTo(400);
    expect(roundTrip.y).toBeCloseTo(400);
  });
});
