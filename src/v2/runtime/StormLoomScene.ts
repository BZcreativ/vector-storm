import * as THREE from 'three';
import type {ArenaShapeId} from '../../engine/ArenaShape';
import type {Simulation} from '../../engine/Simulation';
import {createArenaChambers} from '../explorations/arenaChambers';
import {createStormMaterials, createStudioEnvironment} from '../explorations/materials';
import {
  logicalToWorldX,
  logicalToWorldZ,
  PALETTE,
  type PerfMode,
  WORLD_UNITS_PER_LOGICAL,
} from '../explorations/palette';
import {createPlayerEntity} from '../explorations/playerEntity';
import {createSharedArenaAndLighting, GAMEPLAY_CAMERA} from '../explorations/sharedArena';
import {buildSpatialInstrument, type InstrumentCueState} from '../explorations/worlds';
import {
  createChoreographyState,
  markPlayerActed as markChoreographyActed,
  resolveSingleClassifier,
  sampleChoreography,
  snapIntro as snapChoreographyIntro,
  startIntro as startChoreographyIntro,
  startOutro as startChoreographyOutro,
  stepChoreography,
  triggerGrazePulse,
} from './Choreography';
import {createArenaEffects3D} from './ArenaEffects3D';
import {createLiveHazards3D} from './LiveHazards3D';
import {
  computeRenderPixelRatio,
  computeStormEscalation,
  type QualityMode,
  worldToLogicalClamped,
} from './v2Flags';

const VICTORY_MS = 3600;

export interface SceneRenderStats {
  drawCalls: number;
  triangles: number;
}

export interface StormLoomController {
  renderFrame: (
    simulation: Readonly<Simulation>,
    alpha: number,
    dtSec: number,
    reducedFlash: boolean,
  ) => void;
  resize: (width: number, height: number) => void;
  setQualityMode: (mode: QualityMode) => void;
  setArenaShape: (shape: ArenaShapeId) => void;
  triggerIntro: (instant: boolean) => void;
  markPlayerActed: () => void;
  triggerGraze: () => void;
  screenToLogical: (clientX: number, clientY: number) => { x: number; y: number } | null;
  getRenderStats: () => SceneRenderStats;
  dispose: () => void;
}

export interface StormV2DebugPerfSnapshot {
  fps: number;
  avgMs: number;
  p99Ms: number;
  drawCalls: number;
  triangles: number;
  qualityMode: QualityMode;
  pixelRatio: number;
}

export interface StormV2DebugHandle {
  setCameraOverride: (pos: [number, number, number], target: [number, number, number]) => void;
  clearCameraOverride: () => void;
  setQuality: (mode: QualityMode) => void;
  setArenaShape: (shape: ArenaShapeId) => void;
  getStats: () => SceneRenderStats & { qualityMode: QualityMode; pixelRatio: number };
  measurePerf: (sampleFrames?: number) => StormV2DebugPerfSnapshot;
}

declare global {
  interface Window {
    __stormV2Debug?: StormV2DebugHandle;
  }
}

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function drawCurbPromptCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stage: 0 | 1 | 2 | 3,
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textBaseline = 'middle';

  const segments: { label: string; xFrac: number; active: boolean }[] = [
    { label: '01 // MOVE  [WASD / MOUSE]', xFrac: 0.17, active: stage >= 1 },
    { label: '02 // PHASE DASH  [SPACE / CLICK]', xFrac: 0.5, active: stage >= 2 },
    { label: '03 // SURVIVE 60 SECONDS', xFrac: 0.83, active: stage >= 3 },
  ];

  ctx.shadowColor = 'rgba(11, 14, 19, 0.92)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;

  for (const seg of segments) {
    const cx = w * seg.xFrac;
    const cy = h * 0.5;
    ctx.textAlign = 'center';
    ctx.fillStyle = seg.active ? '#F2EDE3' : 'rgba(232, 227, 216, 0.45)';
    ctx.fillText(seg.label, cx, cy);

    if (seg.active) {
      ctx.fillStyle = '#D4F36A';
      ctx.fillRect(cx - 115, h - 6, 230, 4);
    }
  }
}

export function createStormLoomScene(
  container: HTMLElement,
  initialQuality: QualityMode = 'full',
): StormLoomController {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  const width = container.clientWidth || window.innerWidth || 1280;
  const height = container.clientHeight || window.innerHeight || 720;
  renderer.setPixelRatio(computeRenderPixelRatio(window.devicePixelRatio || 1, width, height));
  renderer.setSize(width, height);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = initialQuality === 'full';
  renderer.shadowMap.type = THREE.PCFShadowMap;

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.OBSIDIAN);
  scene.fog = new THREE.FogExp2(PALETTE.OBSIDIAN, 0.0095);

  const studioEnv = createStudioEnvironment(renderer);
  scene.environment = studioEnv;

  const camera = new THREE.PerspectiveCamera(
    GAMEPLAY_CAMERA.fov,
    width / Math.max(1, height),
    0.5,
    180,
  );
  camera.position.copy(GAMEPLAY_CAMERA.position);
  camera.lookAt(GAMEPLAY_CAMERA.target);

  const materials = createStormMaterials();
  const sharedArena = createSharedArenaAndLighting(materials);
  scene.add(sharedArena.arenaGroup);
  scene.add(sharedArena.lightingGroup);

  const chambers = createArenaChambers(materials, sharedArena.arenaGroup);
  scene.add(chambers.group);

  const instrumentWorld = buildSpatialInstrument(materials);
  scene.add(instrumentWorld.group);

  // Deep backdrop below the arena: soft storm glow + faint concentric survey lines (one draw call)
  const backdropGeo = new THREE.PlaneGeometry(150, 150);
  const backdropMat = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uTime: materials.sharedUniforms.uTime, uEscalation: materials.sharedUniforms.uEscalation },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vPos;
      uniform float uTime;
      uniform float uEscalation;
      void main() {
        float r = length(vPos);
        float a = atan(vPos.y, vPos.x);
        vec3 calm = mix(vec3(0.016, 0.010, 0.052), vec3(0.002, 0.018, 0.030), 0.5 + 0.5 * sin(a + uTime * 0.05));
        vec3 storm = vec3(0.062, 0.008, 0.058);
        vec3 glow = mix(calm, storm, uEscalation * uEscalation * 0.8);
        float swirl = 0.5 + 0.5 * sin(a * 3.0 - r * 0.22 + uTime * (0.12 + uEscalation * 0.5));
        vec3 col = vec3(0.0025, 0.0035, 0.0070) + glow * exp(-r * 0.045) * (0.35 + swirl * 0.9);
        float d = abs(fract(r / 3.4) - 0.5) * 3.4;
        float line = 1.0 - smoothstep(0.0, fwidth(r) * 1.4 + 0.02, d);
        col += glow * line * 1.3 * exp(-r * 0.025);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const backdrop = new THREE.Mesh(backdropGeo, backdropMat);
  backdrop.rotation.x = -Math.PI * 0.5;
  backdrop.position.y = -13;
  backdrop.renderOrder = -10;
  scene.add(backdrop);

  const playerRig = createPlayerEntity(materials);
  scene.add(playerRig.group);

  const liveHazards = createLiveHazards3D(materials);
  scene.add(liveHazards.group);

  const arenaEffects = createArenaEffects3D();
  scene.add(arenaEffects.group);

  // --- Front Porcelain Curb Engraved 3-Segment Onboarding Plate ---
  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 1536;
  curbCanvas.height = 64;
  const curbCtx = curbCanvas.getContext('2d')!;
  drawCurbPromptCanvas(curbCtx, curbCanvas.width, curbCanvas.height, 3);
  const curbTex = new THREE.CanvasTexture(curbCanvas);
  curbTex.colorSpace = THREE.SRGBColorSpace;
  const curbGeo = new THREE.PlaneGeometry(19.6, 0.52);
  const curbMat = new THREE.MeshBasicMaterial({
    map: curbTex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const curbPromptMesh = new THREE.Mesh(curbGeo, curbMat);
  curbPromptMesh.rotation.x = -Math.PI * 0.5;
  curbPromptMesh.position.set(0, 0.228, 10.39);
  curbPromptMesh.renderOrder = 30;
  scene.add(curbPromptMesh);

  // --- Run-Start Spawn Ripple & Victory Curb Pulse Halo (y = 0.025) ---
  const spawnRippleGeo = new THREE.RingGeometry(0.84, 1.0, 56);
  const spawnRippleMat = new THREE.MeshBasicMaterial({
    color: PALETTE.VOLT_LIME,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const spawnRippleMesh = new THREE.Mesh(spawnRippleGeo, spawnRippleMat);
  spawnRippleMesh.rotation.x = -Math.PI * 0.5;
  spawnRippleMesh.position.y = 0.025;
  spawnRippleMesh.visible = false;
  scene.add(spawnRippleMesh);

  const raycaster = new THREE.Raycaster();
  const ndcPointer = new THREE.Vector2();
  const rayHitPoint = new THREE.Vector3();

  const choreo = createChoreographyState();
  const cueState: InstrumentCueState = {
    introSnap: 1,
    gimbalSnap: 1,
    convergence: 0,
    outroMode: 'none',
    outroProgress: 0,
    activeClassifier: null,
    grazePulse: 0,
    clutchLevel: 1,
  };

  let qualityMode: PerfMode = initialQuality;
  let activeArenaShape: ArenaShapeId = 'square';
  let visualElapsedSec = 0;
  let lastCurbStage: 0 | 1 | 2 | 3 = 3;
  let prevSimState: Simulation['state'] = 'TITLE';
  let prevPhase: Simulation['phase'] = 'WARMUP';
  let viewW = width;
  let viewH = height;
  let menuShift = 1; // 1 = arena slid right behind a menu, 0 = centred for play
  let overdriveMs = Infinity; // time since OVERDRIVE began
  let victoryMs = Infinity; // time since STORM CLEARED
  let cameraOverride: {
    pos: [number, number, number];
    target: [number, number, number];
  } | null = null;

  const applyArenaShape = (shape: ArenaShapeId) => {
    activeArenaShape = shape;
    chambers.setShape(shape);
    arenaEffects.setArenaShape(shape);
    if (shape === 'square') {
      curbPromptMesh.position.set(0, 0.228, 10.39);
      curbPromptMesh.scale.set(1, 1, 1);
    } else if (shape === 'hexagon') {
      curbPromptMesh.position.set(0, 0.228, 8.88);
      curbPromptMesh.scale.set(0.49, 1, 1);
    } else if (shape === 'triangle') {
      curbPromptMesh.position.set(0, 0.228, 8.83);
      curbPromptMesh.scale.set(0.76, 1, 1);
    }
  };

  const applyQuality = (mode: PerfMode) => {
    qualityMode = mode;
    renderer.shadowMap.enabled = mode === 'full';
    materials.applyPerfMode(mode);
    sharedArena.applyPerfMode(mode);
    chambers.applyPerfMode(mode);
  };
  applyArenaShape('square');
  applyQuality(initialQuality);

  // three.js draws see-through double-sided meshes twice and re-validates their shaders every frame.
  // Only the glass rails (physical material) need that: drawn once, their back faces show through as dashes.
  scene.traverse(object => {
    if (object instanceof THREE.Mesh) {
      for (const mat of [object.material].flat() as THREE.Material[]) {
        mat.forceSinglePass = !(mat instanceof THREE.MeshPhysicalMaterial);
      }
    }
  });

  // Pre-compile all shaders & meshes upfront to avoid Overdrive peak hitches
  renderer.compile(scene, camera);

  const renderFrame: StormLoomController['renderFrame'] = (
    simulation,
    alpha,
    dtSec,
    reducedFlash,
  ) => {
    stepChoreography(choreo, dtSec * 1000);

    if (simulation.state === 'OUTRO' && prevSimState !== 'OUTRO') {
      startChoreographyOutro(choreo, simulation.cleared ? 'cleared' : 'failed');
      if (simulation.cleared) victoryMs = 0;
    } else if (
      (simulation.state === 'TITLE' || simulation.state === 'RESULTS') &&
      prevSimState === 'OUTRO'
    ) {
      choreo.outroMode = 'none';
    }
    prevSimState = simulation.state;

    overdriveMs += dtSec * 1000;
    victoryMs += dtSec * 1000;
    if (simulation.phase === 'OVERDRIVE' && prevPhase !== 'OVERDRIVE') overdriveMs = 0;
    prevPhase = simulation.phase;
    if (simulation.state === 'PLAYING') victoryMs = Infinity;

    const sample = sampleChoreography(choreo, simulation.runTimeMs);
    const timeScale = reducedFlash ? 1 : sample.visualTimeScale;
    visualElapsedSec += dtSec * timeScale;

    const isRunning =
      simulation.state === 'PLAYING' ||
      simulation.state === 'ATTRACT' ||
      simulation.state === 'OUTRO' ||
      simulation.state === 'PAUSED';

    const escalation = isRunning
      ? computeStormEscalation(simulation.runTimeMs, simulation.phase)
      : 0.14;

    materials.sharedUniforms.uTime.value = visualElapsedSec;
    materials.sharedUniforms.uEscalation.value = escalation;
    materials.sharedUniforms.uFramePulse.value = reducedFlash
      ? 0
      : Math.min(0.24, sample.grazePulse * 0.16 + sample.convergence * 0.12);

    // Curb onboarding text progression & fade
    if (sample.curbSweepStage !== lastCurbStage) {
      lastCurbStage = sample.curbSweepStage;
      drawCurbPromptCanvas(curbCtx, curbCanvas.width, curbCanvas.height, lastCurbStage);
      curbTex.needsUpdate = true;
    }
    const showCurbText =
      simulation.state === 'TITLE' || simulation.state === 'PLAYING' || simulation.state === 'ATTRACT';
    const curbFitsShape =
      activeArenaShape === 'square' || activeArenaShape === 'hexagon' || activeArenaShape === 'triangle';
    curbPromptMesh.visible = curbFitsShape && showCurbText && sample.curbOpacity > 0.02;
    curbMat.opacity =
      (simulation.state === 'TITLE' ? 0.92 : sample.curbOpacity * 0.95) +
      sample.curbPulse * 0.05;

    const burst = arenaEffects.update(simulation, alpha, dtSec, visualElapsedSec, reducedFlash);
    arenaEffects.group.visible = isRunning;

    // Ship-break shockwave, spawn ripple & STORM CLEARED curb pulse
    if (burst > 0 && !reducedFlash) {
      spawnRippleMesh.position.x = logicalToWorldX(simulation.player.position.x);
      spawnRippleMesh.position.z = logicalToWorldZ(simulation.player.position.y);
      spawnRippleMesh.visible = true;
      spawnRippleMesh.scale.setScalar(0.6 + (1 - (1 - burst) ** 3) * 6);
      spawnRippleMat.color.setHex(PALETTE.VOLT_LIME);
      spawnRippleMat.opacity = (1 - burst) ** 2;
    } else if (sample.spawnRipple > 0 && isRunning) {
      spawnRippleMesh.position.set(0, 0.025, 0);
      spawnRippleMesh.visible = true;
      const rScale = 0.6 + sample.spawnRipple * 5.2;
      spawnRippleMesh.scale.setScalar(rScale);
      spawnRippleMat.color.setHex(PALETTE.VOLT_LIME);
      spawnRippleMat.opacity = (1 - sample.spawnRipple) * 0.72;
    } else if ((overdriveMs < 900 || victoryMs < VICTORY_MS) && !reducedFlash) {
      // One shockwave as OVERDRIVE starts, a train of them when the storm is cleared
      const victory = victoryMs < VICTORY_MS;
      const wave = victory ? (victoryMs % 900) / 900 : overdriveMs / 900;
      spawnRippleMesh.position.set(0, 0.025, 0);
      spawnRippleMesh.visible = true;
      spawnRippleMesh.scale.setScalar(1 + (1 - (1 - wave) ** 3) * 15);
      spawnRippleMat.color.setHex(victory ? PALETTE.VOLT_LIME : PALETTE.PORCELAIN);
      spawnRippleMat.opacity = (1 - wave) ** 2 * (victory ? 0.8 : 0.22); // faint in play: never read as a hazard
    } else {
      spawnRippleMesh.visible = false;
    }

    // Populate one-way instrument cues cleanly (zero heap allocation)
    cueState.introSnap = sample.introSnap;
    cueState.gimbalSnap = sample.gimbalSnap;
    cueState.convergence = sample.convergence;
    cueState.outroMode = sample.outroMode;
    cueState.outroProgress = sample.outroProgress;
    cueState.grazePulse = sample.grazePulse;
    cueState.clutchLevel = Math.min(5, Math.max(1, Math.floor(simulation.multiplier)));
    cueState.activeClassifier = resolveSingleClassifier(simulation.director.activeCallout?.classifierId);
    cueState.targetQuadrantX = logicalToWorldX(simulation.player.position.x);
    cueState.targetQuadrantZ = logicalToWorldZ(simulation.player.position.y);

    instrumentWorld.update(visualElapsedSec, escalation, qualityMode, cueState);
    chambers.update(visualElapsedSec, escalation);

    if (isRunning) {
      playerRig.group.visible = true;
      // Shrunk, not hidden: hiding the rig removes its light and forces a shader rebuild mid-run
      playerRig.group.scale.setScalar(burst > 0 ? 0.001 : 1);
      const interpX =
        simulation.player.prevPosition.x +
        (simulation.player.position.x - simulation.player.prevPosition.x) * alpha;
      const interpY =
        simulation.player.prevPosition.y +
        (simulation.player.position.y - simulation.player.prevPosition.y) * alpha;
      const wx = logicalToWorldX(interpX);
      const wz = logicalToWorldZ(interpY);
      playerRig.group.position.set(wx, 0, wz);

      const vx = (simulation.player.position.x - simulation.player.prevPosition.x) * WORLD_UNITS_PER_LOGICAL * 60;
      const vy = (simulation.player.position.y - simulation.player.prevPosition.y) * WORLD_UNITS_PER_LOGICAL * 60;
      const cooldownRatio = Math.max(0, 1 - simulation.player.dashCooldownMs / 1400);

      playerRig.update(visualElapsedSec, qualityMode, {
        shields: simulation.player.shields,
        isDashing: simulation.player.isDashing,
        invulnFlicker:
          !reducedFlash && simulation.player.invulnerabilityMs > 0 && !simulation.player.isDashing,
        dashReadyRatio: cooldownRatio,
        dirX: simulation.player.lastDirection.x,
        dirY: simulation.player.lastDirection.y,
        velX: vx,
        velY: vy,
        worldX: wx,
        worldZ: wz,
      });

      liveHazards.group.visible = true;
      liveHazards.syncFromSimulation(simulation, visualElapsedSec, escalation, qualityMode);
    } else {
      playerRig.group.visible = false;
      liveHazards.group.visible = false;
    }

    // Restrained camera tracking + shield-hit micro-impulse (honoring reducedFlash)
    if (cameraOverride) {
      camera.position.set(...cameraOverride.pos);
      camera.lookAt(...cameraOverride.target);
    } else {
      const shakeAmp =
        !reducedFlash && simulation.shakeMs > 0 ? Math.min(0.26, simulation.shakeMs * 0.0018) : 0;
      const trackX = isRunning ? logicalToWorldX(simulation.player.position.x) * 0.08 : 0;
      const trackZ = isRunning ? logicalToWorldZ(simulation.player.position.y) * 0.06 : 0;
      camera.position.set(
        GAMEPLAY_CAMERA.position.x + trackX + Math.sin(visualElapsedSec * 48) * shakeAmp,
        GAMEPLAY_CAMERA.position.y + Math.cos(visualElapsedSec * 37) * shakeAmp * 0.6,
        GAMEPLAY_CAMERA.position.z + trackZ,
      );
      camera.lookAt(
        GAMEPLAY_CAMERA.target.x + trackX * 0.35,
        GAMEPLAY_CAMERA.target.y,
        GAMEPLAY_CAMERA.target.z + trackZ * 0.35,
      );
    }

    // Slide the arena aside for menus; dip the lens when OVERDRIVE hits
    const menuTarget = simulation.state === 'TITLE' || simulation.state === 'RESULTS' ? 1 : 0;
    menuShift = reducedFlash
      ? menuTarget
      : THREE.MathUtils.damp(menuShift, menuTarget, 6, dtSec);
    if (menuShift < 0.001) menuShift = 0;
    const push = !reducedFlash && overdriveMs < 900 ? Math.sin((overdriveMs / 900) * Math.PI) : 0;
    camera.fov = GAMEPLAY_CAMERA.fov - push * 2.4;
    camera.setViewOffset(viewW, viewH, viewW >= 1024 ? -0.2 * viewW * menuShift : 0, 0, viewW, viewH);

    renderer.render(scene, camera);
  };

  const resize: StormLoomController['resize'] = (w, h) => {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    viewW = safeW;
    viewH = safeH;
    camera.aspect = safeW / safeH;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(computeRenderPixelRatio(window.devicePixelRatio || 1, safeW, safeH));
    renderer.setSize(safeW, safeH);
  };

  const screenToLogical: StormLoomController['screenToLogical'] = (clientX, clientY) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    ndcPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndcPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndcPointer, camera);
    const hit = raycaster.ray.intersectPlane(GROUND_PLANE, rayHitPoint);
    if (!hit) {
      return null;
    }
    return worldToLogicalClamped(hit.x, hit.z);
  };

  const getRenderStats = (): SceneRenderStats => ({
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  });

  const isDebugEnabled =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === '1';

  if (isDebugEnabled) {
    window.__stormV2Debug = {
      setCameraOverride: (pos, target) => {
        cameraOverride = { pos: [...pos], target: [...target] };
        camera.position.set(...pos);
        camera.lookAt(...target);
        renderer.render(scene, camera);
      },
      clearCameraOverride: () => {
        cameraOverride = null;
        camera.position.copy(GAMEPLAY_CAMERA.position);
        camera.lookAt(GAMEPLAY_CAMERA.target);
        renderer.render(scene, camera);
      },
      setQuality: mode => {
        applyQuality(mode);
        renderer.render(scene, camera);
      },
      setArenaShape: shape => {
        applyArenaShape(shape);
        renderer.render(scene, camera);
      },
      getStats: () => ({
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        qualityMode,
        pixelRatio: renderer.getPixelRatio(),
      }),
      measurePerf: (sampleFrames = 60) => {
        const gl = renderer.getContext();
        const samples: number[] = [];
        for (let i = 0; i < sampleFrames; i += 1) {
          const t0 = performance.now();
          renderer.render(scene, camera);
          gl.finish();
          samples.push(performance.now() - t0);
        }
        samples.sort((a, b) => a - b);
        const avgMs = samples.reduce((acc, v) => acc + v, 0) / Math.max(1, samples.length);
        const p99Ms = samples[Math.floor((samples.length - 1) * 0.99)] ?? avgMs;
        return {
          fps: avgMs > 0.01 ? Math.min(240, 1000 / avgMs) : 240,
          avgMs,
          p99Ms,
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          qualityMode,
          pixelRatio: renderer.getPixelRatio(),
        };
      },
    };
  }

  const dispose = () => {
    if (isDebugEnabled) {
      delete window.__stormV2Debug;
    }
    curbGeo.dispose();
    curbMat.dispose();
    curbTex.dispose();
    backdropGeo.dispose();
    backdropMat.dispose();
    spawnRippleGeo.dispose();
    spawnRippleMat.dispose();
    liveHazards.dispose();
    arenaEffects.dispose();
    playerRig.dispose();
    instrumentWorld.dispose();
    chambers.dispose();
    sharedArena.dispose();
    materials.dispose();
    studioEnv.dispose();
    renderer.dispose();
  };

  return {
    renderFrame,
    resize,
    setQualityMode: mode => applyQuality(mode),
    setArenaShape: shape => applyArenaShape(shape),
    triggerIntro: instant => {
      if (instant) snapChoreographyIntro(choreo);
      else startChoreographyIntro(choreo);
    },
    markPlayerActed: () => markChoreographyActed(choreo),
    triggerGraze: () => triggerGrazePulse(choreo),
    screenToLogical,
    getRenderStats,
    dispose,
  };
}
