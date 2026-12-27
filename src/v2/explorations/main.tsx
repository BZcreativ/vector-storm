import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import '../../styles.css';
import { createHazards3D } from './hazards3d';
import { InstrumentHud, type PerfSnapshot } from './InstrumentHud';
import { createStormMaterials, createStudioEnvironment } from './materials';
import {
  CONCEPT_LABELS,
  logicalToWorldX,
  logicalToWorldZ,
  PALETTE,
  type ConceptId,
  type PerfMode,
  type ViewId,
} from './palette';
import { createPlayerEntity } from './playerEntity';
import { createSharedArenaAndLighting, GAMEPLAY_CAMERA } from './sharedArena';
import { buildAllWorlds } from './worlds';

interface ExploreControlState {
  concept: ConceptId;
  view: ViewId;
  timeSec: number;
  escalation: number;
  perfMode: PerfMode;
  capture: boolean;
  orbit: boolean;
}

declare global {
  interface Window {
    __stormExplore?: {
      setState: (partial: Partial<ExploreControlState>) => void;
      measurePerf: (sampleFrames?: number) => Promise<PerfSnapshot>;
      getState: () => ExploreControlState;
    };
  }
}

function parseQuery(): ExploreControlState {
  const params = new URLSearchParams(window.location.search);
  const c = params.get('concept');
  const v = params.get('view');
  const p = params.get('perf');
  const concept: ConceptId = c === 'field' || c === 'membrane' || c === 'instrument' ? c : 'instrument';
  const view: ViewId =
    v === 'empty' || v === 'player' || v === 'sweep' || v === 'pulse' || v === 'crossfire' || v === 'escalation'
      ? v
      : 'player';
  const perfMode: PerfMode = p === '1' || p === 'perf' ? 'perf' : 'full';
  const escParam = Number(params.get('esc'));
  const escalation = Number.isFinite(escParam) ? Math.min(1, Math.max(0, escParam)) : view === 'escalation' ? 0.65 : 0.15;
  const capture = params.get('capture') === '1';
  return {
    concept,
    view,
    timeSec: 1.8,
    escalation,
    perfMode,
    capture,
    orbit: false,
  };
}

function ExplorationsApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const initial = parseQuery();

  const [uiState, setUiState] = useState<ExploreControlState>(initial);
  const [playing, setPlaying] = useState<boolean>(!initial.capture);
  const [perf, setPerf] = useState<PerfSnapshot>({
    fps: 60,
    avgMs: 16.6,
    p99Ms: 16.6,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    perfMode: initial.perfMode,
  });

  const engineRef = useRef<{
    state: ExploreControlState;
    playing: boolean;
    renderImmediate: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth || 1440, window.innerHeight || 900);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PALETTE.OBSIDIAN);
    scene.fog = new THREE.FogExp2(PALETTE.OBSIDIAN, 0.0095);

    const studioEnv = createStudioEnvironment(renderer);
    scene.environment = studioEnv;

    const camera = new THREE.PerspectiveCamera(
      GAMEPLAY_CAMERA.fov,
      (window.innerWidth || 1440) / (window.innerHeight || 900),
      0.5,
      180,
    );
    camera.position.copy(GAMEPLAY_CAMERA.position);
    camera.lookAt(GAMEPLAY_CAMERA.target);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(GAMEPLAY_CAMERA.target);
    controls.enabled = false;
    controls.enableDamping = true;
    controls.update();

    const materials = createStormMaterials();
    const sharedArena = createSharedArenaAndLighting(materials);
    scene.add(sharedArena.arenaGroup);
    scene.add(sharedArena.lightingGroup);

    const player = createPlayerEntity(materials);
    player.group.position.set(logicalToWorldX(332), 0, logicalToWorldZ(460));
    scene.add(player.group);

    const hazards = createHazards3D(materials);
    scene.add(hazards.group);

    const worlds = buildAllWorlds(materials);
    for (const key of Object.keys(worlds) as ConceptId[]) {
      scene.add(worlds[key].group);
    }

    const state: ExploreControlState = { ...initial };

    const syncSceneToState = () => {
      materials.sharedUniforms.uTime.value = state.timeSec;
      materials.sharedUniforms.uEscalation.value = state.escalation;

      materials.applyPerfMode(state.perfMode);
      sharedArena.applyPerfMode(state.perfMode);
      renderer.shadowMap.enabled = state.perfMode === 'full';

      for (const key of Object.keys(worlds) as ConceptId[]) {
        const w = worlds[key];
        w.group.visible = key === state.concept;
        if (w.group.visible) {
          w.update(state.timeSec, state.escalation, state.perfMode);
        }
      }

      player.group.visible = state.view !== 'empty';
      if (player.group.visible) {
        player.update(state.timeSec, state.perfMode);
      }

      hazards.group.visible =
        state.view === 'sweep' ||
        state.view === 'pulse' ||
        state.view === 'crossfire' ||
        state.view === 'escalation';
      if (hazards.group.visible) {
        hazards.setMode(state.view, state.timeSec, state.escalation, state.perfMode);
      }

      if (!state.orbit) {
        camera.position.copy(GAMEPLAY_CAMERA.position);
        camera.lookAt(GAMEPLAY_CAMERA.target);
      } else {
        controls.update();
      }
      controls.enabled = state.orbit;
    };

    const renderImmediate = () => {
      syncSceneToState();
      renderer.render(scene, camera);
    };

    // Opus 5.5 refinement #3: pre-compile shaders & objects upfront across all 3 worlds
    for (const key of Object.keys(worlds) as ConceptId[]) {
      worlds[key].group.visible = true;
    }
    player.group.visible = true;
    hazards.setMode('escalation', 1.2, 0.5, 'full');
    renderer.compile(scene, camera);
    renderImmediate();

    // Rolling FPS tracking
    const frameTimes: number[] = [];
    let lastTs = performance.now();
    let lastHudUpdateTs = lastTs;
    let rafId = 0;

    const pushSample = (dtMs: number) => {
      frameTimes.push(dtMs);
      if (frameTimes.length > 60) frameTimes.shift();
    };

    const readStats = (): PerfSnapshot => {
      const sorted = [...frameTimes].sort((a, b) => a - b);
      const avg =
        sorted.length > 0 ? sorted.reduce((acc, v) => acc + v, 0) / sorted.length : 16.6;
      const p99 = sorted.length > 0 ? sorted[Math.floor((sorted.length - 1) * 0.99)] : 16.6;
      return {
        fps: avg > 0.01 ? 1000 / avg : 60,
        avgMs: avg,
        p99Ms: p99,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        perfMode: state.perfMode,
      };
    };

    const refHandle = {
      state,
      playing: !state.capture,
      renderImmediate,
    };
    engineRef.current = refHandle;

    window.__stormExplore = {
      setState: partial => {
        Object.assign(state, partial);
        if (partial.capture !== undefined) {
          refHandle.playing = !partial.capture;
          setPlaying(refHandle.playing);
        }
        renderImmediate();
        setUiState({ ...state });
        setPerf(readStats());
      },
      getState: () => ({ ...state }),
      measurePerf: (sampleFrames = 60) => {
        // Run tight WebGL GPU/CPU render benchmark (avoids Chromium background-tab rAF throttling)
        return new Promise<PerfSnapshot>(resolve => {
          const gl = renderer.getContext();
          const samples: number[] = [];
          for (let i = 0; i < sampleFrames; i++) {
            state.timeSec += 1 / 60;
            const t0 = performance.now();
            renderImmediate();
            gl.finish();
            const t1 = performance.now();
            samples.push(t1 - t0);
          }
          const sorted = [...samples].sort((a, b) => a - b);
          const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
          const p99 = sorted[Math.floor((sorted.length - 1) * 0.99)];
          const snap: PerfSnapshot = {
            fps: avg > 0.01 ? Math.min(240, 1000 / avg) : 240,
            avgMs: avg,
            p99Ms: p99,
            drawCalls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            geometries: renderer.info.memory.geometries,
            perfMode: state.perfMode,
          };
          setPerf(snap);
          resolve(snap);
        });
      },
    };

    const tick = (now: number) => {
      const dt = Math.min(now - lastTs, 100);
      lastTs = now;
      pushSample(dt);

      if (refHandle.playing) {
        state.timeSec += dt * 0.001;
        if (state.view === 'escalation') {
          state.escalation = (Math.sin(state.timeSec * 0.55 - Math.PI * 0.5) + 1) * 0.5;
        }
        renderImmediate();
      } else if (state.orbit) {
        renderImmediate();
      }

      if (now - lastHudUpdateTs > 200) {
        lastHudUpdateTs = now;
        setUiState({ ...state });
        setPerf(readStats());
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const onResize = () => {
      const w = window.innerWidth || container.clientWidth || 1440;
      const h = window.innerHeight || container.clientHeight || 900;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderImmediate();
    };
    window.addEventListener('resize', onResize);
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      window.removeEventListener('resize', onResize);
      controls.dispose();
      for (const key of Object.keys(worlds) as ConceptId[]) {
        worlds[key].dispose();
      }
      hazards.dispose();
      player.dispose();
      sharedArena.dispose();
      materials.dispose();
      studioEnv.dispose();
      renderer.dispose();
      delete window.__stormExplore;
    };
  }, []);

  const updateControl = (partial: Partial<ExploreControlState>) => {
    window.__stormExplore?.setState(partial);
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#11151B]">
      <div ref={mountRef} className="h-full w-full" />

      <InstrumentHud
        concept={uiState.concept}
        view={uiState.view}
        escalation={uiState.escalation}
        perfMode={uiState.perfMode}
        perf={perf}
      />

      {!uiState.capture && (
        <div className="fixed bottom-6 left-1/2 z-20 -translate-x-1/2 flex flex-wrap items-center gap-2 border border-[#E8E3D8]/25 bg-[#11151B]/90 px-3 py-2 font-mono text-[11px] text-[#E8E3D8] backdrop-blur-md">
          <div className="flex items-center gap-1 border-r border-[#E8E3D8]/20 pr-2">
            {(['field', 'membrane', 'instrument'] as ConceptId[]).map(c => (
              <button
                key={c}
                type="button"
                onClick={() => updateControl({ concept: c })}
                className={`px-2 py-1 tracking-wider transition-colors ${
                  uiState.concept === c
                    ? 'bg-[#E8E3D8] text-[#11151B] font-bold'
                    : 'text-[#E8E3D8]/75 hover:text-[#E8E3D8]'
                }`}
              >
                {CONCEPT_LABELS[c].code}: {c.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 border-r border-[#E8E3D8]/20 pr-2">
            {(['empty', 'player', 'sweep', 'pulse', 'crossfire', 'escalation'] as ViewId[]).map(v => (
              <button
                key={v}
                type="button"
                onClick={() =>
                  updateControl({
                    view: v,
                    escalation: v === 'escalation' ? 0.65 : 0.15,
                  })
                }
                className={`px-2 py-1 uppercase transition-colors ${
                  uiState.view === v
                    ? 'bg-[#D4F36A] text-[#11151B] font-bold'
                    : 'text-[#E8E3D8]/70 hover:text-[#E8E3D8]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              updateControl({ perfMode: uiState.perfMode === 'full' ? 'perf' : 'full' })
            }
            className="border border-[#A99BCB]/50 px-2 py-1 text-[#A99BCB] hover:bg-[#A99BCB]/15"
          >
            {uiState.perfMode === 'full' ? 'FULL' : 'PERF'}
          </button>

          <button
            type="button"
            onClick={() => updateControl({ orbit: !uiState.orbit })}
            className={`border px-2 py-1 ${
              uiState.orbit
                ? 'border-[#E9B85C] text-[#E9B85C]'
                : 'border-[#E8E3D8]/30 text-[#E8E3D8]/70'
            }`}
          >
            {uiState.orbit ? 'ORBIT ON' : 'CAM LOCKED'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (engineRef.current) {
                engineRef.current.playing = !playing;
                setPlaying(!playing);
              }
            }}
            className="border border-[#E8E3D8]/30 px-2 py-1 text-[#E8E3D8]/80 hover:text-[#E8E3D8]"
          >
            {playing ? 'PAUSE' : 'PLAY'}
          </button>
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<ExplorationsApp />);
