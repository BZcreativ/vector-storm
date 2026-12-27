import * as THREE from 'three';
import type { Hazard } from '../../engine/Hazards';
import type { Simulation } from '../../engine/Simulation';
import type { StormMaterials } from '../explorations/materials';
import {
  logicalToWorldX,
  logicalToWorldZ,
  PALETTE,
  WORLD_UNITS_PER_LOGICAL,
  type PerfMode,
} from '../explorations/palette';

const POOL_CAPACITY = 64;
const BEAM_FULL_WIDTH_WORLD = 22 * WORLD_UNITS_PER_LOGICAL; // 2 * 11u = 0.55 world units
const PULSE_HALF_WIDTH_WORLD = 7 * WORLD_UNITS_PER_LOGICAL; // 0.175 world units

export interface LiveHazards3DRig {
  group: THREE.Group;
  syncFromSimulation: (
    simulation: Readonly<Simulation>,
    timeSec: number,
    escalation: number,
    perfMode: PerfMode,
  ) => void;
  dispose: () => void;
}

function makeFloorSdfMaterial(
  colorHex: number,
  coreHex: number,
  sharedTime: { value: number },
  scrollChevrons: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uTime: sharedTime,
      uScroll: { value: scrollChevrons ? 1.0 : 0.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec3 uColor;
      uniform vec3 uCore;
      uniform float uTime;
      uniform float uScroll;
      uniform float uOpacity;

      void main() {
        float d = abs(vUv.y - 0.5) * 2.0;
        float aa = max(fwidth(d), 0.02);

        if (uScroll > 0.5) {
          float chev = fract(vUv.x * 16.0 - uTime * 2.8 + d * 0.45);
          float bar = smoothstep(0.55, 0.72, chev) * (1.0 - smoothstep(0.85, 0.98, chev));
          float edge = 1.0 - smoothstep(0.88 - aa, 1.0, d);
          float border = smoothstep(0.76 - aa, 0.86, d) * edge;
          vec3 col = mix(uColor, uCore, border * 0.6);
          float alpha = clamp(border * 0.92 + bar * edge * 0.55 + 0.16 * edge, 0.0, 0.95) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        } else {
          float outerMask = 1.0 - smoothstep(0.92 - aa, 1.0, d);
          float innerCore = 1.0 - smoothstep(0.28 - aa, 0.42, d);
          vec3 col = mix(uColor * 1.18, uCore * 1.15, innerCore);
          gl_FragColor = vec4(col, outerMask * 0.96 * uOpacity);
        }
      }
    `,
  });
}

interface HazardSlot {
  root: THREE.Group;
  beamGroup: THREE.Group;
  beamFloor: THREE.Mesh;
  beamBlade: THREE.Mesh;
  beamSpine: THREE.Mesh;
  beamWire: THREE.Mesh;
  pylonA: THREE.Group;
  pylonB: THREE.Group;
  pylonACap: THREE.Mesh;
  pylonBCap: THREE.Mesh;
  crossWall: THREE.Mesh;
  crossTopRail: THREE.Mesh;
  crossBotRail: THREE.Mesh;
  ringGroup: THREE.Group;
  ringFloor: THREE.Mesh;
  ringWake: THREE.Mesh;
  ringCurtain: THREE.Mesh;
  ringOrigin: THREE.Mesh;
}

export function createLiveHazards3D(materials: StormMaterials): LiveHazards3DRig {
  const group = new THREE.Group();
  group.name = 'LiveHazards3D';

  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMaterials.push(m);
    return m;
  };

  // Shared unit geometries (scaled cleanly per hazard, 0 rebuilds)
  const unitFloorGeo = trackGeo(new THREE.PlaneGeometry(1, BEAM_FULL_WIDTH_WORLD, 1, 1));
  const unitBladeGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.72, 1));
  const unitSpineGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.16, 1));
  const unitWireGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1, 6));
  const unitWallGeo = trackGeo(new THREE.PlaneGeometry(1, 2.5));
  const unitRailGeo = trackGeo(new THREE.BoxGeometry(1, 0.065, 0.085));
  const pylonBodyGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.21, 1.15, 6));
  const pylonCapGeo = trackGeo(new THREE.OctahedronGeometry(0.17, 0));

  // Unit Ring (scaled by outerR): inner/outer approx matches +/- 7u around nominal radius
  const ringBandGeo = trackGeo(new THREE.RingGeometry(0.88, 1.0, 64));
  const ringWakeGeo = trackGeo(new THREE.RingGeometry(1.03, 1.06, 64));
  const ringCurtainGeo = trackGeo(new THREE.CylinderGeometry(0.94, 0.99, 1.0, 56, 1, true));
  ringCurtainGeo.translate(0, 0.5, 0);
  const ringOriginGeo = trackGeo(new THREE.OctahedronGeometry(0.24, 0));

  // Shared materials by hazard phase/variant (with per-slot fade via shared phase Mats)
  const sweepTelegraphFloorMat = trackMat(
    makeFloorSdfMaterial(PALETTE.AMBER, PALETTE.PORCELAIN, materials.sharedUniforms.uTime, true),
  );
  const sweepLethalFloorMat = trackMat(
    makeFloorSdfMaterial(PALETTE.VERMILION, PALETTE.PORCELAIN, materials.sharedUniforms.uTime, false),
  );
  const crossCyanFloorMat = trackMat(
    makeFloorSdfMaterial(PALETTE.MINERAL_VIOLET, PALETTE.PORCELAIN, materials.sharedUniforms.uTime, false),
  );
  const crossRedFloorMat = sweepLethalFloorMat;

  const bladeLethalMat = materials.createFresnelMaterial({
    baseColor: PALETTE.VERMILION,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.76,
    fresnelPower: 2.2,
  });
  const wallRedMat = materials.createFresnelMaterial({
    baseColor: PALETTE.VERMILION,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.42,
    fresnelPower: 2.2,
  });
  const wallCyanMat = materials.createFresnelMaterial({
    baseColor: PALETTE.MINERAL_VIOLET,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.42,
    fresnelPower: 2.2,
  });
  const domeLethalMat = materials.createFresnelMaterial({
    baseColor: PALETTE.VERMILION,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.48,
    fresnelPower: 2.5,
  });

  const ringLethalFloorMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.VERMILION).multiplyScalar(1.18),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const ringTelegraphMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const ringWakeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const fadeFloorMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.PORCELAIN,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );

  const slots: HazardSlot[] = [];
  for (let i = 0; i < POOL_CAPACITY; i += 1) {
    const root = new THREE.Group();
    root.visible = false;

    const beamGroup = new THREE.Group();
    const beamFloor = new THREE.Mesh(unitFloorGeo, sweepLethalFloorMat);
    beamFloor.rotation.x = -Math.PI * 0.5;
    beamFloor.position.y = 0.018;

    const beamBlade = new THREE.Mesh(unitBladeGeo, bladeLethalMat);
    beamBlade.position.y = 0.4;

    const beamSpine = new THREE.Mesh(unitSpineGeo, materials.vermilionCoreMat);
    beamSpine.position.y = 0.72;

    const beamWire = new THREE.Mesh(unitWireGeo, materials.amberEmissive);
    beamWire.rotation.x = Math.PI * 0.5;
    beamWire.position.y = 0.48;

    const crossWall = new THREE.Mesh(unitWallGeo, wallRedMat);
    crossWall.position.y = 1.28;
    const crossTopRail = new THREE.Mesh(unitRailGeo, materials.porcelainMatte);
    crossTopRail.position.y = 2.52;
    const crossBotRail = new THREE.Mesh(unitRailGeo, materials.brushedMetal);
    crossBotRail.position.y = 0.04;

    const makePylon = () => {
      const p = new THREE.Group();
      const body = new THREE.Mesh(pylonBodyGeo, materials.obsidianStructure);
      body.position.y = 0.58;
      const cap = new THREE.Mesh(pylonCapGeo, materials.vermilionCoreMat);
      cap.position.y = 1.26;
      p.add(body, cap);
      return { p, cap };
    };
    const a = makePylon();
    const b = makePylon();

    beamGroup.add(
      beamFloor,
      beamBlade,
      beamSpine,
      beamWire,
      crossWall,
      crossTopRail,
      crossBotRail,
      a.p,
      b.p,
    );

    const ringGroup = new THREE.Group();
    const ringFloor = new THREE.Mesh(ringBandGeo, ringLethalFloorMat);
    ringFloor.rotation.x = -Math.PI * 0.5;
    ringFloor.position.y = 0.022;

    const ringWake = new THREE.Mesh(ringWakeGeo, ringWakeMat);
    ringWake.rotation.x = -Math.PI * 0.5;
    ringWake.position.y = 0.018;

    const ringCurtain = new THREE.Mesh(ringCurtainGeo, domeLethalMat);
    ringCurtain.position.y = 0.02;

    const ringOrigin = new THREE.Mesh(ringOriginGeo, materials.amberEmissive);
    ringOrigin.position.y = 0.28;

    ringGroup.add(ringFloor, ringWake, ringCurtain, ringOrigin);

    root.add(beamGroup, ringGroup);
    group.add(root);

    slots.push({
      root,
      beamGroup,
      beamFloor,
      beamBlade,
      beamSpine,
      beamWire,
      pylonA: a.p,
      pylonB: b.p,
      pylonACap: a.cap,
      pylonBCap: b.cap,
      crossWall,
      crossTopRail,
      crossBotRail,
      ringGroup,
      ringFloor,
      ringWake,
      ringCurtain,
      ringOrigin,
    });
  }

  const syncSlot = (
    slot: HazardSlot,
    hazard: Hazard,
    timeSec: number,
    escalation: number,
    perfMode: PerfMode,
  ) => {
    slot.root.visible = true;
    const isTelegraph = hazard.phase === 'TELEGRAPH';
    const isFade = hazard.phase === 'FADE';
    const isLethal = hazard.phase === 'LETHAL';

    if (hazard.kind === 'PULSE_RING') {
      slot.beamGroup.visible = false;
      slot.ringGroup.visible = true;

      const cx = logicalToWorldX(hazard.center.x);
      const cz = logicalToWorldZ(hazard.center.y);
      slot.ringGroup.position.set(cx, 0, cz);
      slot.ringOrigin.rotation.y = timeSec * 2.4;

      if (isTelegraph) {
        const pulse = 0.72 + Math.sin(timeSec * 12) * 0.14;
        slot.ringFloor.material = ringTelegraphMat;
        slot.ringFloor.scale.setScalar(pulse);
        slot.ringWake.visible = false;
        slot.ringCurtain.visible = false;
        slot.ringOrigin.visible = true;
      } else {
        const lethalR = Math.max(0.28, hazard.radius * WORLD_UNITS_PER_LOGICAL + PULSE_HALF_WIDTH_WORLD);
        slot.ringFloor.material = isFade ? fadeFloorMat : ringLethalFloorMat;
        slot.ringFloor.scale.setScalar(lethalR);
        slot.ringWake.visible = isLethal;
        slot.ringWake.scale.setScalar(lethalR);
        slot.ringCurtain.visible = isLethal && perfMode === 'full';
        slot.ringCurtain.scale.set(lethalR, 1.0 + escalation * 0.55, lethalR);
        slot.ringOrigin.visible = isLethal;
      }
      return;
    }

    // SWEEP_BEAM or CROSSFIRE_VECTOR
    slot.ringGroup.visible = false;
    slot.beamGroup.visible = true;

    const sx = logicalToWorldX(hazard.start.x);
    const sz = logicalToWorldZ(hazard.start.y);
    const ex = logicalToWorldX(hazard.end.x);
    const ez = logicalToWorldZ(hazard.end.y);

    const dx = ex - sx;
    const dz = ez - sz;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const mx = (sx + ex) * 0.5;
    const mz = (sz + ez) * 0.5;
    const yawZ = Math.atan2(dz, dx); // orientation in X/Z plane from X+ axis

    slot.pylonA.position.set(sx, 0, sz);
    slot.pylonB.position.set(ex, 0, ez);
    slot.pylonA.visible = true;
    slot.pylonB.visible = true;

    // Grounded contact strip (unit PlaneGeometry is length-along-X, width-along-Y -> rotated -PI/2 X)
    slot.beamFloor.position.set(mx, isTelegraph ? 0.014 : 0.019, mz);
    slot.beamFloor.rotation.set(-Math.PI * 0.5, 0, -yawZ);
    slot.beamFloor.scale.set(len, 1, 1);

    const isCrossfire = hazard.kind === 'CROSSFIRE_VECTOR';
    const isCyanVariant = isCrossfire && hazard.variant === 'CYAN';

    if (isTelegraph) {
      slot.beamFloor.material = sweepTelegraphFloorMat;
      slot.beamWire.visible = true;
      slot.beamWire.position.set(mx, 0.48, mz);
      slot.beamWire.rotation.set(0, -yawZ + Math.PI * 0.5, 0);
      slot.beamWire.rotation.order = 'YXZ';
      slot.beamWire.rotation.x = Math.PI * 0.5;
      slot.beamWire.scale.set(1, len, 1);

      slot.beamBlade.visible = false;
      slot.beamSpine.visible = false;
      slot.crossWall.visible = false;
      slot.crossTopRail.visible = false;
      slot.crossBotRail.visible = false;
      slot.pylonACap.material = materials.amberEmissive;
      slot.pylonBCap.material = materials.amberEmissive;
      slot.pylonA.scale.setScalar(0.75);
      slot.pylonB.scale.setScalar(0.75);
      return;
    }

    slot.beamWire.visible = false;
    slot.pylonACap.material = isCyanVariant ? materials.violetAccentMat : materials.vermilionCoreMat;
    slot.pylonBCap.material = isCyanVariant ? materials.violetAccentMat : materials.vermilionCoreMat;
    slot.pylonA.scale.setScalar(isFade ? 0.65 : 1.0);
    slot.pylonB.scale.setScalar(isFade ? 0.65 : 1.0);

    if (isCrossfire) {
      slot.beamFloor.material = isFade
        ? fadeFloorMat
        : isCyanVariant
          ? crossCyanFloorMat
          : crossRedFloorMat;
      slot.beamBlade.visible = false;
      slot.beamSpine.visible = false;

      const showPlanes = isLethal;
      slot.crossWall.visible = showPlanes;
      slot.crossTopRail.visible = showPlanes;
      slot.crossBotRail.visible = showPlanes;
      if (showPlanes) {
        slot.crossWall.material = isCyanVariant ? wallCyanMat : wallRedMat;
        slot.crossWall.position.set(mx, 1.28, mz);
        slot.crossWall.rotation.set(0, -yawZ, 0);
        slot.crossWall.scale.set(len, 1, 1);

        slot.crossTopRail.position.set(mx, 2.52, mz);
        slot.crossTopRail.rotation.set(0, -yawZ, 0);
        slot.crossTopRail.scale.set(len, 1, 1);

        slot.crossBotRail.position.set(mx, 0.04, mz);
        slot.crossBotRail.rotation.set(0, -yawZ, 0);
        slot.crossBotRail.scale.set(len, 1, 1);
      }
    } else {
      // SWEEP_BEAM LETHAL / FADE
      slot.beamFloor.material = isFade ? fadeFloorMat : sweepLethalFloorMat;
      slot.crossWall.visible = false;
      slot.crossTopRail.visible = false;
      slot.crossBotRail.visible = false;

      slot.beamBlade.visible = isLethal && perfMode === 'full';
      slot.beamSpine.visible = isLethal;

      const yawBox = -yawZ + Math.PI * 0.5;
      slot.beamBlade.position.set(mx, 0.4, mz);
      slot.beamBlade.rotation.set(0, yawBox, 0);
      slot.beamBlade.scale.set(1, 1, len);

      slot.beamSpine.position.set(mx, 0.72, mz);
      slot.beamSpine.rotation.set(0, yawBox, 0);
      slot.beamSpine.scale.set(1, 1, len);
    }
  };

  const syncFromSimulation: LiveHazards3DRig['syncFromSimulation'] = (
    simulation,
    timeSec,
    escalation,
    perfMode,
  ) => {
    let used = 0;
    simulation.hazardPool.forEachActive(hazard => {
      if (used < POOL_CAPACITY) {
        syncSlot(slots[used], hazard, timeSec, escalation, perfMode);
        used += 1;
      }
    });
    for (let i = used; i < POOL_CAPACITY; i += 1) {
      if (slots[i].root.visible) {
        slots[i].root.visible = false;
      }
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of localMaterials) m.dispose();
  };

  return { group, syncFromSimulation, dispose };
}
