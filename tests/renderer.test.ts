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

function createFakeContext(): {
  context: CanvasRenderingContext2D;
  strokes: Stroke[];
  translations: { x: number; y: number }[];
} {
  const state: CanvasState = {
    globalAlpha: 1,
    strokeStyle: '#000000',
    fillStyle: '#000000',
    lineWidth: 1,
    globalCompositeOperation: 'source-over',
  };
  const stack: CanvasState[] = [];
  const strokes: Stroke[] = [];
  const translations: { x: number; y: number }[] = [];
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
    translate(x: number, y: number) {
      translations.push({ x, y });
    },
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
  return { context, strokes, translations };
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

describe('fatal outro rendering', () => {
  it('holds the ship steady, then fades four separate fragments even with reduced flash', () => {
    const simulation = createRun();
    simulation.state = 'OUTRO';
    simulation.cleared = false;
    simulation.outroTicks = 8;
    simulation.runTicks = 3;
    simulation.player.invulnerabilityMs = 1000;
    simulation.dashReadyFlashMs = 280;
    const fake = createFakeContext();

    renderFrame(fake.context, simulation, 1, { dpr: 1 });
    const heldShip = fake.strokes.filter(
      stroke => stroke.closed && ['#060B19', '#00AEEF'].includes(stroke.color),
    );
    expect(heldShip).toHaveLength(2);
    expect(heldShip.every(stroke => stroke.alpha === 1)).toBe(true);

    simulation.outroTicks = 9;
    fake.strokes.length = 0;
    renderFrame(fake.context, simulation, 1, { dpr: 1, reducedFlash: true });
    const fragments = fake.strokes.filter(stroke => stroke.color === '#00AEEF' && stroke.lineWidth === 3.5);
    expect(fragments).toHaveLength(4);
    expect(fragments.every(stroke => !stroke.closed)).toBe(true);
    expect(fake.strokes.some(stroke => stroke.closed && ['#060B19', '#00AEEF'].includes(stroke.color))).toBe(false);

    simulation.outroTicks = 47;
    fake.strokes.length = 0;
    renderFrame(fake.context, simulation, 1, { dpr: 1, reducedFlash: true });
    const finalFragments = fake.strokes.filter(stroke => stroke.color === '#00AEEF' && stroke.lineWidth === 3.5);
    expect(finalFragments).toHaveLength(4);
    expect(finalFragments.every(stroke => stroke.alpha < fragments[0].alpha)).toBe(true);
  });
});

describe('screen shake rendering', () => {
  it('advances shake phase from elapsed shake time while run ticks stay fixed', () => {
    const simulation = createRun();
    simulation.runTicks = 50;
    simulation.shakeMs = 220;
    const fake = createFakeContext();

    const firstViewport = renderFrame(fake.context, simulation, 1, { dpr: 1 });
    const firstOffsetX = fake.translations[0].x - firstViewport.originX;
    const firstAmplitude = (simulation.shakeMs / 220) * 6;

    simulation.shakeMs = 200;
    fake.translations.length = 0;
    const secondViewport = renderFrame(fake.context, simulation, 1, { dpr: 1 });
    const secondOffsetX = fake.translations[0].x - secondViewport.originX;
    const secondAmplitude = (simulation.shakeMs / 220) * 6;

    expect(secondOffsetX / secondAmplitude).not.toBeCloseTo(firstOffsetX / firstAmplitude);
  });
});