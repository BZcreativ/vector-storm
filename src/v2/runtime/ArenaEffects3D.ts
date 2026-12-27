import * as THREE from 'three';
import type { ArenaShapeId } from '../../engine/ArenaShape';
import { isPointInsideArena } from '../../engine/ArenaShape';
import type { ParticleItem, Simulation } from '../../engine/Simulation';
import { OUTRO_HOLD_TICKS, OUTRO_TICKS } from '../../engine/Simulation';
import { ARENA_SIZE_WORLD, logicalToWorldX, logicalToWorldZ, PALETTE } from '../explorations/palette';

const CELLS = 25;
const MASK_SIZE = 128;
const MAX_SPARKS = 256;
const SHARDS = 18;
const CALLOUT_MS = 1500;
const HIT_SPARK = '#FF2A85';

/** 0 before the ship breaks (impact hold, or a cleared run), then 0..1 until the outro ends. */
export function deathBurstProgress(
  state: Simulation['state'],
  cleared: boolean,
  outroTicks: number,
  alpha: number,
): number {
  if (state !== 'OUTRO' || cleared || outroTicks < OUTRO_HOLD_TICKS) return 0;
  return Math.min(1, (outroTicks - OUTRO_HOLD_TICKS + alpha) / (OUTRO_TICKS - OUTRO_HOLD_TICKS));
}

/** "CORNER CAMP DETECTED → FLANK BEAM" -> what the Director saw, and how it answers. */
export function splitCallout(label: string): [string, string] {
  const [seen, answer = ''] = label.split(' → ');
  return [seen, answer];
}

/** Presentation only: reads the simulation, never writes it. */
export function createArenaEffects3D() {
  const group = new THREE.Group();

  // --- AI Director floor: 5x5 habit heatmap (R) and targeted cells (G), clipped to the arena shape ---
  const heat = new Uint8Array(CELLS * 4);
  const shownHeat = new Float32Array(CELLS);
  const heatTex = new THREE.DataTexture(heat, 5, 5);
  heatTex.magFilter = THREE.LinearFilter;
  const mask = new Uint8Array(MASK_SIZE * MASK_SIZE);
  const maskTex = new THREE.DataTexture(mask, MASK_SIZE, MASK_SIZE, THREE.RedFormat);
  maskTex.magFilter = THREE.LinearFilter;

  const floorGeo = new THREE.PlaneGeometry(ARENA_SIZE_WORLD, ARENA_SIZE_WORLD);
  const floorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uHeat: { value: heatTex }, uMask: { value: maskTex }, uTarget: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vCell;
      void main() {
        vCell = vec2(uv.x, 1.0 - uv.y); // row 0 is the far edge, as in the engine
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vCell;
      uniform sampler2D uHeat;
      uniform sampler2D uMask;
      uniform float uTarget;
      void main() {
        vec2 g = vCell * 5.0;
        vec2 cellUv = (floor(g) + 0.5) / 5.0;
        vec2 q = abs(fract(g) - 0.5);
        float edge = max(q.x, q.y);
        float px = fwidth(g.x) + 0.004;
        float heat = texture2D(uHeat, vCell).r;
        heat *= heat; // favour the habit over the wandering
        vec2 dotUv = fract(g * 8.0) - 0.5;
        float dots = 1.0 - smoothstep(0.16 + heat * 0.16, 0.24 + heat * 0.16, length(dotUv));
        float light = heat * (0.08 + 0.28 * dots);
        float target = texture2D(uHeat, cellUv).g * uTarget;
        float frame = (1.0 - smoothstep(px, px * 2.0, abs(edge - 0.45))) * step(0.26, min(q.x, q.y));
        light += target * (frame * 0.9 + 0.02 * step(edge, 0.45));
        vec3 violet = mix(vec3(0.30, 0.16, 0.95), vec3(0.72, 0.58, 1.0), target);
        gl_FragColor = vec4(violet * light * texture2D(uMask, vCell).r, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.y = 0.008;
  floor.renderOrder = 2;
  group.add(floor);

  // --- Director callout, written on the deck under the hazards ---
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const textTex = new THREE.CanvasTexture(canvas);
  textTex.colorSpace = THREE.SRGBColorSpace;
  textTex.anisotropy = 4;
  const textGeo = new THREE.PlaneGeometry(16, 4);
  const textMat = new THREE.MeshBasicMaterial({ map: textTex, transparent: true, depthWrite: false });
  const text = new THREE.Mesh(textGeo, textMat);
  text.rotation.x = -Math.PI * 0.5;
  text.position.y = 0.01;
  text.renderOrder = 3;
  text.visible = false;
  group.add(text);
  let shownCallout: Simulation['director']['activeCallout'] = null;
  let arenaShape: ArenaShapeId = 'square';

  const writeCallout = (label: string) => {
    const [seen, answer] = splitCallout(label);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#D9CCFF';
    ctx.font = '800 82px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(seen, 512, 92, 1000);
    ctx.fillStyle = '#A99BCB';
    ctx.font = '700 50px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`COUNTER: ${answer}`, 512, 188, 1000);
    textTex.needsUpdate = true;
  };

  // --- Sparks (engine particle pool) and ship shards: one draw call each ---
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const shardGeo = new THREE.TetrahedronGeometry(1);
  const sparkMat = new THREE.MeshBasicMaterial();
  const sparks = new THREE.InstancedMesh(boxGeo, sparkMat, MAX_SPARKS);
  const shards = new THREE.InstancedMesh(shardGeo, sparkMat, SHARDS);
  const color = new THREE.Color();
  for (let i = 0; i < MAX_SPARKS; i += 1) sparks.setColorAt(i, color.setHex(PALETTE.VOLT_LIME));
  for (let i = 0; i < SHARDS; i += 1) {
    shards.setColorAt(i, color.setHex(i % 3 === 0 ? PALETTE.PORCELAIN_BRIGHT : i % 3 === 1 ? PALETTE.VOLT_LIME : 0x6f7f96));
  }
  for (const mesh of [sparks, shards]) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 50;
    group.add(mesh);
  }
  const dummy = new THREE.Object3D();

  const placeSpark = (item: ParticleItem) => {
    const life = item.lifeMs / item.maxLifeMs;
    const heading = Math.atan2(item.vy, item.vx); // constant over a spark's life, so it seeds the lift
    const lift = 0.5 + 0.5 * Math.sin(heading * 7.3);
    dummy.position.set(
      logicalToWorldX(item.x),
      0.45 + lift * 3.6 * life * (1 - life),
      logicalToWorldZ(item.y),
    );
    dummy.rotation.set(0, -heading, 0);
    dummy.scale.set(0.42 * (1 - life) + 0.05, 0.07 * (1 - life) + 0.01, 0.07 * (1 - life) + 0.01);
    dummy.updateMatrix();
    sparks.setMatrixAt(sparks.count, dummy.matrix);
    sparks.setColorAt(
      sparks.count,
      color.setHex(item.color === HIT_SPARK ? PALETTE.PORCELAIN_BRIGHT : PALETTE.VOLT_LIME),
    );
    sparks.count += 1;
  };

  const setArenaShape = (shape: ArenaShapeId) => {
    arenaShape = shape;
    for (let i = 0; i < mask.length; i += 1) {
      const x = (((i % MASK_SIZE) + 0.5) / MASK_SIZE) * 800;
      const y = ((Math.floor(i / MASK_SIZE) + 0.5) / MASK_SIZE) * 800;
      mask[i] = isPointInsideArena(shape, x, y, 6) ? 255 : 0;
    }
    maskTex.needsUpdate = true;
    text.scale.setScalar(shape === 'square' ? 1 : 0.62);
  };
  setArenaShape('square');

  const update = (
    simulation: Readonly<Simulation>,
    alpha: number,
    dtSec: number,
    timeSec: number,
    reducedFlash: boolean,
  ): number => {
    const { director, player } = simulation;
    const callout = director.activeCallout;

    let max = 0.001;
    for (let i = 0; i < CELLS; i += 1) max = Math.max(max, director.heatmap[i]);
    const ease = Math.min(1, dtSec * 6);
    for (let i = 0; i < CELLS; i += 1) {
      shownHeat[i] += (director.heatmap[i] / max - shownHeat[i]) * ease;
      heat[i * 4] = shownHeat[i] * 255;
      heat[i * 4 + 1] = callout?.targetCells.includes(i) ? 255 : 0;
    }
    heatTex.needsUpdate = true;

    if (callout && callout !== shownCallout) {
      writeCallout(callout.label);
      // Away from the ship and clear of the centre cells; the triangle is only wide near the front
      const front = arenaShape === 'triangle' || player.position.y < 400;
      const offset = arenaShape === 'square' ? 7.9 : arenaShape === 'ellipsoid' ? 5.2 : 7;
      text.position.z = front ? offset : -offset;
    }
    shownCallout = callout;
    const age = callout ? CALLOUT_MS - callout.remainingMs : 0;
    const fade = callout ? Math.min(1, age / 140, callout.remainingMs / 350) : 0;
    text.visible = fade > 0;
    textMat.opacity = fade * 0.85;
    floorMat.uniforms.uTarget.value = fade * (reducedFlash ? 0.8 : 0.8 + 0.2 * Math.sin(timeSec * 9));

    sparks.count = 0;
    simulation.particlePool.forEachActive(placeSpark);
    sparks.instanceMatrix.needsUpdate = true;
    sparks.instanceColor!.needsUpdate = true;

    const burst = deathBurstProgress(simulation.state, simulation.cleared, simulation.outroTicks, alpha);
    shards.count = burst > 0 && burst < 1 ? SHARDS : 0;
    if (shards.count > 0) {
      const travel = 1 - (1 - burst) ** 3;
      for (let i = 0; i < SHARDS; i += 1) {
        const angle = i * 2.39996;
        const reach = (1.6 + (i % 5) * 0.7) * travel;
        dummy.position.set(
          logicalToWorldX(player.position.x) + Math.cos(angle) * reach,
          Math.max(0.1, 0.66 + (2.2 + (i % 4)) * burst - 5.2 * burst * burst),
          logicalToWorldZ(player.position.y) + Math.sin(angle) * reach,
        );
        dummy.rotation.set(angle + burst * 7, angle * 2 + burst * 5, 0);
        dummy.scale.setScalar((0.28 + (i % 3) * 0.12) * (1 - burst * burst));
        dummy.updateMatrix();
        shards.setMatrixAt(i, dummy.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
    }
    return burst;
  };

  const dispose = () => {
    for (const item of [heatTex, maskTex, floorGeo, floorMat, textTex, textGeo, textMat, boxGeo, shardGeo, sparkMat, sparks, shards]) {
      item.dispose();
    }
  };

  return { group, update, setArenaShape, dispose };
}
