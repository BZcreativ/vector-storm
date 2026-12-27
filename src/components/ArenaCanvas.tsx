import { useEffect, useRef } from 'react';
import { createBotState, resetBotState, stepBot } from '../engine/Bot';
import { stepSimulation, type InputFrame, type Simulation } from '../engine/Simulation';
import { computeArenaViewport, screenToWorld, type ArenaViewport } from '../render/Coordinates';
import { renderFrame } from '../render/Renderer';
import type { PerfMonitor } from '../utils/perfMonitor';
import type { HudSnapshot } from './AiBrainHud';

interface ArenaCanvasProps {
  simulationRef: React.MutableRefObject<Simulation>;
  mouseFollow: boolean;
  reducedFlash: boolean;
  pausedByOverlay?: boolean;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onStateChange: (state: Simulation['state']) => void;
  onAudioCues?: (simulation: Simulation) => void;
  onUserActivity?: () => void;
  onPlayerInputInRun?: () => void;
  onBlurPause?: () => void;
  onFocusResume?: () => void;
  onTelemetry?: (snapshot: HudSnapshot) => void;
  perfMonitor?: PerfMonitor;
}

const FIXED_DT = 1 / 60;

export function buildHudSnapshot(simulation: Readonly<Simulation>): HudSnapshot {
  return {
    runTimeMs: simulation.runTimeMs,
    score: simulation.score,
    multiplier: simulation.multiplier,
    shields: simulation.player.shields,
    phase: simulation.phase,
    dashCooldownMs: simulation.player.dashCooldownMs,
    heatmap: Array.from(simulation.director.heatmap),
    callout: simulation.director.activeCallout
      ? {
          ...simulation.director.activeCallout,
          targetCells: [...simulation.director.activeCallout.targetCells],
        }
      : null,
    adaptationsTriggered: simulation.director.adaptationsTriggered,
    shieldFlash: simulation.shieldFlashMs > 0,
    isAttract: simulation.state === 'ATTRACT',
  };
}

export function ArenaCanvas({
  simulationRef,
  mouseFollow,
  reducedFlash,
  pausedByOverlay = false,
  onHudUpdate,
  onStateChange,
  onAudioCues,
  onUserActivity,
  onPlayerInputInRun,
  onBlurPause,
  onFocusResume,
  onTelemetry,
  perfMonitor,
}: ArenaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<ArenaViewport>(computeArenaViewport(800, 800, 1));
  const keysRef = useRef<Set<string>>(new Set());
  const dashQueuedRef = useRef(false);
  const pointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const botRef = useRef(createBotState());
  const lastStateRef = useRef<Simulation['state']>(simulationRef.current.state);

  const propsRef = useRef({
    mouseFollow,
    reducedFlash,
    pausedByOverlay,
    onHudUpdate,
    onStateChange,
    onAudioCues,
    onUserActivity,
    onPlayerInputInRun,
    onBlurPause,
    onFocusResume,
    onTelemetry,
    perfMonitor,
  });
  propsRef.current = {
    mouseFollow,
    reducedFlash,
    pausedByOverlay,
    onHudUpdate,
    onStateChange,
    onAudioCues,
    onUserActivity,
    onPlayerInputInRun,
    onBlurPause,
    onFocusResume,
    onTelemetry,
    perfMonitor,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const vp = computeArenaViewport(rect.width || 800, rect.height || 800, dpr);
      canvas.width = vp.canvasWidth;
      canvas.height = vp.canvasHeight;
      viewportRef.current = vp;
    };

    resize();
    window.addEventListener('resize', resize);

    const onKeyDown = (event: KeyboardEvent) => {
      const code = event.code;
      keysRef.current.add(code);
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        dashQueuedRef.current = simulationRef.current.state !== 'PAUSED';
      }
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code.startsWith('Arrow') ||
        code === 'Space' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight'
      ) {
        propsRef.current.onUserActivity?.();
        if (simulationRef.current.state === 'PLAYING') {
          propsRef.current.onPlayerInputInRun?.();
        }
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.code);
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      pointerWorldRef.current = screenToWorld(screen, viewportRef.current);
      if (propsRef.current.mouseFollow && simulationRef.current.state === 'PLAYING') {
        propsRef.current.onPlayerInputInRun?.();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 0) {
        dashQueuedRef.current = true;
        propsRef.current.onUserActivity?.();
        if (simulationRef.current.state === 'PLAYING') {
          propsRef.current.onPlayerInputInRun?.();
        }
      }
    };

    const handleBlur = () => {
      keysRef.current.clear();
      propsRef.current.onBlurPause?.();
    };

    const handleVisibility = () => {
      if (document.hidden) {
        keysRef.current.clear();
        propsRef.current.onBlurPause?.();
      } else {
        propsRef.current.onFocusResume?.();
      }
    };

    const handleFocus = () => {
      propsRef.current.onFocusResume?.();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);

    let animId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimerMs = 0;
    let prevSimState = simulationRef.current.state;

    let lastPerfNow = -1;

    const frame = (now: number) => {
      const sim = simulationRef.current;
      const perf = propsRef.current.perfMonitor;
      if (perf && lastPerfNow >= 0) perf.recordFrame(now - lastPerfNow, now);
      lastPerfNow = now;
      const elapsedSec = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (sim.state === 'ATTRACT' && prevSimState !== 'ATTRACT') {
        resetBotState(botRef.current);
      }
      prevSimState = sim.state;
      if (sim.state === 'PAUSED') {
        dashQueuedRef.current = false;
      }

      if (!propsRef.current.pausedByOverlay && (sim.state === 'PLAYING' || sim.state === 'OUTRO' || sim.state === 'ATTRACT')) {
        accumulator += elapsedSec;
        while (accumulator >= FIXED_DT) {
          let input: InputFrame;
          if (sim.state === 'ATTRACT') {
            input = stepBot(botRef.current, sim, 250);
          } else {
            const keys = keysRef.current;
            const mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
              (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
            const my = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) -
              (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
            input = {
              movement: { x: mx, y: my },
              dashPressed: dashQueuedRef.current,
              activity: mx !== 0 || my !== 0 || dashQueuedRef.current,
              mouseFollow: propsRef.current.mouseFollow,
              pointerPosition: pointerWorldRef.current ?? undefined,
            };
          }
          dashQueuedRef.current = false;
          stepSimulation(sim, input, FIXED_DT);
          propsRef.current.onAudioCues?.(sim);
          accumulator -= FIXED_DT;
        }
      } else {
        accumulator = 0;
      }

      if (sim.state !== lastStateRef.current) {
        lastStateRef.current = sim.state;
        propsRef.current.onStateChange(sim.state);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        viewportRef.current = renderFrame(ctx, sim, accumulator / FIXED_DT, {
          reducedFlash: propsRef.current.reducedFlash,
          dpr: window.devicePixelRatio || 1,
        });
      }

      hudTimerMs += elapsedSec * 1000;
      if (hudTimerMs >= 100) {
        hudTimerMs = 0;
        const snap = buildHudSnapshot(sim);
        propsRef.current.onHudUpdate(snap);
        propsRef.current.onTelemetry?.(snap);
      }

      animId = window.requestAnimationFrame(frame);
    };

    animId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
    };
  }, [simulationRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Vector Storm Arena"
      className="h-full w-full block touch-none rounded-xl border border-slate-800 bg-[#060B19]"
    />
  );
}
