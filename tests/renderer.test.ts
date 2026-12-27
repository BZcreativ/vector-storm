import { describe, expect, it } from 'vitest';
import { spawnPulseRing, spawnSweepBeam } from '../src/engine/Hazards';
import { createSimulation, resetRun } from '../src/engine/Simulation';
import { renderFrame } from '../src/render/Renderer';

type Stroke = { alpha: number; color: string; lineWidth: number; closed: boolean };
type CanvasState = {
  globalAlpha: number;
  strokeStyle: string;
  fillStyle: string;
  lineWidth: number;
  globalCompositeOperation: string;
};

function createFakeContext(): { context: CanvasRenderingContext2D; strokes: Stroke[] } {
  const state: CanvasState = {
    globalAlpha: 1,
    strokeStyle: '#000000',
    fillStyle: '#000000',
    lineWidth: 1,
    globalCompositeOperation: 'source-over',
  };
  const stack: CanvasState[] = [];
  const strokes: Stroke[] = [];
  let closedPath = false;
  const context = {
    canvas: { width: 800, height: 800 },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value: number) {
      state.globalAlpha = value;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value: string) {
      state.strokeStyle = value;
    },
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value: string) {
      state.fillStyle = value;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value: number) {
      state.lineWidth = value;
    },
    get globalCompositeOperation() {
      return state.globalCompositeOperation;
    },
    set globalCompositeOperation(value: string) {
      state.globalCompositeOperation = value;
    },
    save() {
      stack.push({ ...state });
    },
    restore() {
      const previous = stack.pop();
      if (previous) {
        Object.assign(state, previous);
      }
    },
    setTransform() {},
    fillRect() {},
    strokeRect() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {
      closedPath = false;
    },
    closePath() {
      closedPath = true;
    },
    rect() {},
    clip() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() {
      strokes.push({
        alpha: state.globalAlpha,
        color: state.strokeStyle,
        lineWidth: state.lineWidth,
        closed: closedPath,
      });
    },
    fill() {},
    fillText() {},
    setLineDash() {},
  } as unknown as CanvasRenderingContext2D;
  return { context, strokes };
}

function createRun() {
  const simulation = createSimulation();
  resetRun(simulation, 1);
  return simulation;
}

function renderedStrokeAlphas(
  simulation: ReturnType<typeof createSimulation>,
  fake: ReturnType<typeof createFakeContext>,
  colors: string[],
): number[] {
  fake.strokes.length = 0;
  renderFrame(fake.context, simulation, 1, { dpr: 1 });
  return fake.strokes.filter(stroke => colors.includes(stroke.color)).map(stroke => stroke.alpha);
}

describe('hazard fade rendering', () => {
  it('multiplies every beam stroke alpha by its fade progress', () => {
    const simulation = createRun();
    const beam = spawnSweepBeam(simulation, { x: 0, y: 200 }, { x: 800, y: 200 });
    expect(beam).toBeDefined();
    beam!.phase = 'LETHAL';
    const fake = createFakeContext();
    const colors = ['#FFB800', '#FFF6D6'];
    const lethal = renderedStrokeAlphas(simulation, fake, colors);

    beam!.phase = 'FADE';
    beam!.fadeMs = 100;
    beam!.elapsedMs = 50;
    const fading = renderedStrokeAlphas(simulation, fake, colors);
    beam!.elapsedMs = 99;
    const nearlyGone = renderedStrokeAlphas(simulation, fake, colors);

    expect(fading).toHaveLength(3);
    expect(fading.every((alpha, index) => alpha < lethal[index])).toBe(true);
    expect(nearlyGone.every((alpha, index) => alpha < fading[index])).toBe(true);
    expect(nearlyGone[2]).toBeCloseTo(0.0095);
  });

  it('multiplies every ring stroke alpha by its fade progress', () => {
    const simulation = createRun();
    const ring = spawnPulseRing(simulation, { x: 400, y: 200 }, 240, 200);
    expect(ring).toBeDefined();
    ring!.radius = 120;
    ring!.phase = 'LETHAL';
    const fake = createFakeContext();
    const colors = ['#FF2A85', '#FFD9EA'];
    const lethal = renderedStrokeAlphas(simulation, fake, colors);

    ring!.phase = 'FADE';
    ring!.fadeMs = 100;
    ring!.elapsedMs = 50;
    const fading = renderedStrokeAlphas(simulation, fake, colors);
    ring!.elapsedMs = 99;
    const nearlyGone = renderedStrokeAlphas(simulation, fake, colors);

    expect(fading).toHaveLength(3);
    expect(fading.every((alpha, index) => alpha < lethal[index])).toBe(true);
    expect(nearlyGone.every((alpha, index) => alpha < fading[index])).toBe(true);
    expect(nearlyGone[2]).toBeCloseTo(0.0095);
  });
});

describe('reduced-flash player rendering', () => {
  it('draws the player steadily at half alpha on every invulnerability tick', () => {
    const simulation = createRun();
    simulation.player.invulnerabilityMs = 1000;
    const fake = createFakeContext();

    for (let tick = 0; tick < 12; tick += 1) {
      simulation.runTicks = tick;
      fake.strokes.length = 0;
      renderFrame(fake.context, simulation, 1, { dpr: 1, reducedFlash: true });
      const ship = fake.strokes.filter(stroke => stroke.closed && ['#060B19', '#00AEEF'].includes(stroke.color));
      expect(ship).toHaveLength(2);
      expect(ship.every(stroke => stroke.alpha === 0.5)).toBe(true);
    }
  });
});