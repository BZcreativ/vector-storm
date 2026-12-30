import {type RefObject, useEffect, useRef} from 'react';
import {buildHudSnapshot} from '../../components/ArenaCanvas';
import type {HudSnapshot} from '../../components/AiBrainHud';
import {createBotState, resetBotState, stepBot} from '../../engine/Bot';
import type {ArenaShapeId} from '../../engine/ArenaShape';
import {type InputFrame, type Simulation, stepSimulation} from '../../engine/Simulation';
import type {PerfMonitor} from '../../utils/perfMonitor';
import {createStormLoomScene, type SceneRenderStats, type StormLoomController,} from '../runtime/StormLoomScene';
import type {QualityMode} from '../runtime/v2Flags';

interface Arena3DCanvasProps {
  simulationRef: RefObject<Simulation>;
  mouseFollow: boolean;
  reducedFlash: boolean;
  arenaShape?: ArenaShapeId;
  qualityMode: QualityMode;
  runNonce?: number;
  instantRestart?: boolean;
  pausedByOverlay?: boolean;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRenderStats?: (stats: SceneRenderStats) => void;
  onStateChange: (state: Simulation['state']) => void;
  onAudioCues?: (simulation: Simulation) => void;
  onUserActivity?: () => void;
  onPlayerInputInRun?: () => void;
  onBlurPause?: () => void;
  onFocusResume?: () => void;
  onTelemetry?: (snapshot: HudSnapshot) => void;
  onWebGLUnavailable?: () => void;
  perfMonitor?: PerfMonitor;
}

const FIXED_DT = 1 / 60;

export function Arena3DCanvas({
  simulationRef,
  mouseFollow,
  reducedFlash,
  arenaShape = 'square',
  qualityMode,
  runNonce = 0,
  instantRestart = false,
  pausedByOverlay = false,
  onHudUpdate,
  onRenderStats,
  onStateChange,
  onAudioCues,
  onUserActivity,
  onPlayerInputInRun,
  onBlurPause,
  onFocusResume,
  onTelemetry,
  onWebGLUnavailable,
  perfMonitor,
}: Arena3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneCtrlRef = useRef<StormLoomController | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const dashQueuedRef = useRef(false);
  const pointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const botRef = useRef(createBotState());
  const lastStateRef = useRef<Simulation['state']>(simulationRef.current.state);

  const propsRef = useRef({
    mouseFollow,
    reducedFlash,
    qualityMode,
    pausedByOverlay,
    onHudUpdate,
    onRenderStats,
    onStateChange,
    onAudioCues,
    onUserActivity,
    onPlayerInputInRun,
    onBlurPause,
    onFocusResume,
    onTelemetry,
    onWebGLUnavailable,
    perfMonitor,
  });
  propsRef.current = {
    mouseFollow,
    reducedFlash,
    qualityMode,
    pausedByOverlay,
    onHudUpdate,
    onRenderStats,
    onStateChange,
    onAudioCues,
    onUserActivity,
    onPlayerInputInRun,
    onBlurPause,
    onFocusResume,
    onTelemetry,
    onWebGLUnavailable,
    perfMonitor,
  };

  useEffect(() => {
    sceneCtrlRef.current?.setQualityMode(qualityMode);
  }, [qualityMode]);

  useEffect(() => {
    sceneCtrlRef.current?.setArenaShape(arenaShape);
  }, [arenaShape]);

  useEffect(() => {
    if (runNonce > 0) {
      sceneCtrlRef.current?.triggerIntro(instantRestart);
    }
  }, [runNonce, instantRestart]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let ctrl: StormLoomController;
    try {
      ctrl = createStormLoomScene(container, propsRef.current.qualityMode);
      ctrl.setArenaShape(arenaShape);
      sceneCtrlRef.current = ctrl;
    } catch {
      propsRef.current.onWebGLUnavailable?.();
      return;
    }

    const resize = () => {
      ctrl.resize(
        container.clientWidth || window.innerWidth || 1280,
        container.clientHeight || window.innerHeight || 720,
      );
    };
    resize();
    window.addEventListener('resize', resize);
    const resizeObs = new ResizeObserver(resize);
    resizeObs.observe(container);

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
      const logical = ctrl.screenToLogical(event.clientX, event.clientY);
      if (logical) {
        pointerWorldRef.current = logical;
      }
      if (propsRef.current.mouseFollow && simulationRef.current.state === 'PLAYING') {
        propsRef.current.onPlayerInputInRun?.();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 0) {
        dashQueuedRef.current = simulationRef.current.state !== 'PAUSED';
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
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerdown', onPointerDown);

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
      const elapsedFrameSec = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (sim.state === 'ATTRACT' && prevSimState !== 'ATTRACT') {
        resetBotState(botRef.current);
      }
      prevSimState = sim.state;
      if (sim.state === 'PAUSED') {
        dashQueuedRef.current = false;
      }

      if (
        !propsRef.current.pausedByOverlay &&
        (sim.state === 'PLAYING' || sim.state === 'OUTRO' || sim.state === 'ATTRACT')
      ) {
        accumulator += elapsedFrameSec;
        while (accumulator >= FIXED_DT) {
          let input: InputFrame;
          if (sim.state === 'ATTRACT') {
            input = stepBot(botRef.current, sim, 250);
          } else {
            const keys = keysRef.current;
            const mx =
              (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
              (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
            const my =
              (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) -
              (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
            input = {
              movement: { x: mx, y: my },
              dashPressed: dashQueuedRef.current,
              activity: mx !== 0 || my !== 0 || dashQueuedRef.current,
              mouseFollow: propsRef.current.mouseFollow,
              pointerPosition: pointerWorldRef.current ?? undefined,
            };
          }
          if (sim.state === 'PLAYING' && input.activity) {
            ctrl.markPlayerActed();
          }
          dashQueuedRef.current = false;
          stepSimulation(sim, input, FIXED_DT);
          if (sim.cues.graze || sim.cues.phase) {
            ctrl.triggerGraze();
          }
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

      ctrl.renderFrame(sim, accumulator / FIXED_DT, elapsedFrameSec, propsRef.current.reducedFlash);

      hudTimerMs += elapsedFrameSec * 1000;
      if (hudTimerMs >= 100) {
        hudTimerMs = 0;
        const snap = buildHudSnapshot(sim);
        propsRef.current.onHudUpdate(snap);
        propsRef.current.onRenderStats?.(ctrl.getRenderStats());
        if (sim.state === 'PLAYING' || sim.state === 'ATTRACT') {
          propsRef.current.onTelemetry?.(snap);
        }
      }

      animId = window.requestAnimationFrame(frame);
    };

    animId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(animId);
      resizeObs.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      ctrl.dispose();
      sceneCtrlRef.current = null;
    };
  }, [simulationRef]);

  return (
    <div
      ref={containerRef}
      aria-label="Vector Storm 3D Arena"
      className="h-full w-full touch-none bg-[#11151B]"
    />
  );
}
