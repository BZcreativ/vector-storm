import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createBandRingGeometry,
  createMineralTorusArcGeometry,
  RING2_ARC_OSC_AMP,
  RING2_ARC_OSC_FREQ,
  RING2_ARCS,
  RING2_RADIUS,
  RING2_TILT_X,
  RING2_TILT_Z,
} from './frameGeometryMath';
import type { StormMaterials, TranslucentSegmentMaterialSet } from './materials';
import { type ArenaSegmentId, type ConceptId, PALETTE, type PerfMode } from './palette';
import type {ActiveClassifierId, OutroMode} from '../runtime/Choreography';

export interface InstrumentCueState {
  introSnap?: number;
  gimbalSnap?: number;
  convergence?: number;
  outroMode?: OutroMode;
  outroProgress?: number;
  activeClassifier?: ActiveClassifierId | null;
  targetQuadrantX?: number;
  targetQuadrantZ?: number;
  grazePulse?: number;
  clutchLevel?: number; // 1..5
}

export interface WorldEnvironment {
  id: ConceptId;
  group: THREE.Group;
  update: (timeSec: number, escalation: number, perfMode: PerfMode, cues?: InstrumentCueState) => void;
  dispose: () => void;
}

function makeCatenaryCurve(
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag: number,
): THREE.CatmullRomCurve3 {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  mid.y -= sag;
  const q1 = new THREE.Vector3().lerpVectors(a, mid, 0.5);
  q1.y -= sag * 0.25;
  const q3 = new THREE.Vector3().lerpVectors(mid, b, 0.5);
  q3.y -= sag * 0.25;
  return new THREE.CatmullRomCurve3([a, q1, mid, q3, b]);
}

/**
 * A — THE FRAGMENTED FIELD
 * Monumental stepped Porcelain slabs sharing an ~8 deg fracture shear angle,
 * tall backlit far-horizon monolith, broken concentric architectural arcs, and negative space.
 */
export function buildFragmentedField(materials: StormMaterials): WorldEnvironment {
  const group = new THREE.Group();
  group.name = 'World_FragmentedField';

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

  // Subtle recessed chasm glow plane far beneath negative space (never exceeds 15% backdrop luminance)
  const abyssDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(28, 48)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x131724,
        transparent: true,
        opacity: 0.75,
      }),
    ),
  );
  abyssDisc.rotation.x = -Math.PI * 0.5;
  abyssDisc.position.y = -7.5;
  group.add(abyssDisc);

  // Discrete Amber seam material stepped cleanly by escalation state
  const seamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.35,
    }),
  );

  // 6 Monumental stepped Porcelain architectural slabs outside the clear 12% perimeter zone
  interface SlabNode {
    pivot: THREE.Group;
    basePos: THREE.Vector3;
    outwardDir: THREE.Vector3;
    baseTiltX: number;
    baseTiltZ: number;
    phase: number;
  }
  const slabs: SlabNode[] = [];

  const slabSpecs = [
    // Far-center towering backlit Porcelain monolith (Opus 5.5 signature silhouette)
    { pos: new THREE.Vector3(0.8, 1.4, -18.5), size: [9.5, 11.5, 2.4], rotY: -0.06, tiltX: -0.14, tiltZ: 0.14 },
    // Far-left stepped wide cantilever
    { pos: new THREE.Vector3(-17.8, -0.6, -11.2), size: [8.4, 5.2, 6.2], rotY: 0.48, tiltX: 0.08, tiltZ: 0.14 },
    // Far-right cantilevered slab shelf
    { pos: new THREE.Vector3(18.2, -0.2, -9.8), size: [7.6, 6.6, 5.4], rotY: -0.52, tiltX: -0.06, tiltZ: 0.15 },
    // Left flank stepped wing
    { pos: new THREE.Vector3(-18.6, -1.8, 4.4), size: [5.4, 3.6, 11.4], rotY: 0.14, tiltX: 0.06, tiltZ: 0.14 },
    // Right flank stepped wing
    { pos: new THREE.Vector3(18.4, -1.6, 5.2), size: [5.2, 3.8, 10.6], rotY: -0.18, tiltX: -0.05, tiltZ: 0.14 },
    // Near-foreground low fractured threshold slab
    { pos: new THREE.Vector3(-4.5, -3.4, 16.4), size: [12.5, 2.0, 2.6], rotY: 0.08, tiltX: 0.1, tiltZ: 0.12 },
  ];

  slabSpecs.forEach((spec, idx) => {
    const pivot = new THREE.Group();
    pivot.position.copy(spec.pos);
    pivot.rotation.set(spec.tiltX, spec.rotY, spec.tiltZ);

    const [w, h, d] = spec.size;
    // Main Porcelain face mass
    const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), materials.porcelainMatte);
    slab.castShadow = true;
    slab.receiveShadow = true;
    pivot.add(slab);

    // Offset Obsidian core reveal (creates bold stepped shadow reveal)
    const coreStep = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w * 0.86, h * 0.82, d * 1.18)),
      materials.obsidianStructure,
    );
    coreStep.position.set(w * 0.08, -h * 0.12, 0);
    pivot.add(coreStep);

    // Fine Amber fracture seam tucked inside step
    const seam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.92, 0.12, 0.14)), seamMat);
    seam.position.set(0, h * 0.34, d * 0.51);
    pivot.add(seam);

    group.add(pivot);
    const out = new THREE.Vector3(spec.pos.x, 0, spec.pos.z).normalize();
    slabs.push({
      pivot,
      basePos: spec.pos.clone(),
      outwardDir: out,
      baseTiltX: spec.tiltX,
      baseTiltZ: spec.tiltZ,
      phase: idx * 1.15,
    });
  });

  // Broken concentric Porcelain & Brushed-Metal architectural arcs spanning the outer void
  const brokenArcGroup = new THREE.Group();
  const arcConfigs = [
    { r: 14.4, tube: 0.42, span: Math.PI * 0.44, rotY: 0.35, y: -1.65, mat: materials.porcelainFrame },
    { r: 14.4, tube: 0.42, span: Math.PI * 0.38, rotY: Math.PI * 1.12, y: -1.35, mat: materials.brushedMetal },
    { r: 17.6, tube: 0.34, span: Math.PI * 0.48, rotY: -0.78, y: -2.4, mat: materials.porcelainMatte },
    { r: 17.6, tube: 0.34, span: Math.PI * 0.32, rotY: 1.95, y: -2.1, mat: materials.obsidianStructure },
  ];
  arcConfigs.forEach(cfg => {
    const arc = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(cfg.r, cfg.tube, 6, 42, cfg.span)),
      cfg.mat,
    );
    arc.rotation.x = Math.PI * 0.5;
    arc.rotation.z = cfg.rotY;
    arc.position.y = cfg.y;
    brokenArcGroup.add(arc);
  });
  brokenArcGroup.rotation.z = 0.12; // shared 7-8 deg fracture plane tilt
  group.add(brokenArcGroup);

  // Sparse architectural debris fragments (InstancedMesh, hidden in PERF mode)
  const shardCount = 18;
  const shardGeo = trackGeo(new THREE.BoxGeometry(0.9, 2.4, 0.5));
  const shardInst = new THREE.InstancedMesh(shardGeo, materials.porcelainMatte, shardCount);
  const shardDummy = new THREE.Object3D();
  const shardAngles: { angle: number; r: number; y: number; sx: number; sy: number }[] = [];
  for (let i = 0; i < shardCount; i++) {
    const angle = (i / shardCount) * Math.PI * 2 + 0.18;
    const r = 13.8 + (i % 3) * 2.8;
    const y = -3.8 + ((i * 1.7) % 5.8);
    shardAngles.push({ angle, r, y, sx: 0.6 + (i % 3) * 0.35, sy: 0.5 + (i % 4) * 0.4 });
  }
  group.add(shardInst);

  const update = (timeSec: number, escalation: number, perfMode: PerfMode) => {
    const esq = escalation * escalation;
    seamMat.opacity = escalation > 0.65 ? 0.9 : escalation > 0.25 ? 0.58 : 0.25;

    for (const s of slabs) {
      const drift = Math.sin(timeSec * (0.7 + escalation * 1.6) + s.phase) * (0.2 + esq * 0.45);
      const radialPush = escalation * 1.55;
      s.pivot.position
        .copy(s.basePos)
        .addScaledVector(s.outwardDir, radialPush);
      s.pivot.position.y += drift;
      s.pivot.rotation.z = s.baseTiltZ + esq * 0.12 * Math.sin(s.phase + timeSec * 1.2);
      s.pivot.rotation.x = s.baseTiltX + esq * 0.09 * Math.cos(s.phase + timeSec);
    }

    brokenArcGroup.rotation.y = timeSec * (0.04 + escalation * 0.22);
    brokenArcGroup.rotation.z = 0.12 + esq * 0.11;

    shardInst.visible = perfMode === 'full';
    if (shardInst.visible) {
      for (let i = 0; i < shardCount; i++) {
        const sd = shardAngles[i];
        const ang = sd.angle + timeSec * (0.06 + escalation * 0.2);
        shardDummy.position.set(
          Math.cos(ang) * (sd.r + escalation * 1.1),
          sd.y + Math.sin(timeSec * 1.4 + i) * (0.25 + escalation * 0.55),
          Math.sin(ang) * (sd.r + escalation * 1.1),
        );
        shardDummy.rotation.set(0.14 + escalation * 0.25, ang, 0.12);
        shardDummy.scale.set(sd.sx, sd.sy, sd.sx);
        shardDummy.updateMatrix();
        shardInst.setMatrixAt(i, shardDummy.matrix);
      }
      shardInst.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of localMaterials) m.dispose();
  };

  return { id: 'field', group, update, dispose };
}

/**
 * B — THE LIVING MEMBRANE
 * One sweeping continuous translucent surface arching cleanly over the far horizon +
 * 4 sculptural Porcelain tension horns & catenary filaments weaving below the rim.
 */
export function buildLivingMembrane(materials: StormMaterials): WorldEnvironment {
  const group = new THREE.Group();
  group.name = 'World_LivingMembrane';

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

  // Opus 5.5 refinement: ONE massive continuous sweeping PlaneGeometry rolling across far field (~1.5x height)
  const sweepW = 54;
  const sweepD = 32;
  const canopyGeo = trackGeo(new THREE.PlaneGeometry(sweepW, sweepD, 64, 36));
  const posAttr = canopyGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i); // maps to Z in world after -PI/2 rotation, or let's sculpt standing S-curve backdrop
    // Sweeping vertical/tilted architectural sail rising behind the far edge (-Z)
    const arch = Math.cos((x / sweepW) * Math.PI * 1.15) * 4.2;
    const sweepZ = -Math.sin((y / sweepD) * Math.PI * 0.85) * 6.5;
    posAttr.setZ(i, arch + sweepZ * 0.65);
  }
  canopyGeo.computeVertexNormals();

  const canopyMat = materials.createFresnelMaterial({
    baseColor: PALETTE.MINERAL_VIOLET,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.44,
    fresnelPower: 2.7,
    rippleStrength: 0.55,
  });
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 1.5, -18.5);
  canopy.rotation.x = -0.58; // leans forward above far horizon as ONE unmistakable continuous crest
  group.add(canopy);

  // Under-deck continuous hyperbolic tension sheet spanning outside perimeter
  const underSheetGeo = trackGeo(new THREE.PlaneGeometry(46, 46, 40, 40));
  const uPos = underSheetGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uPos.count; i++) {
    const x = uPos.getX(i);
    const y = uPos.getY(i);
    const saddle = (x * x - y * y) * 0.008;
    uPos.setZ(i, saddle - 2.6);
  }
  underSheetGeo.computeVertexNormals();
  const underMat = materials.createFresnelMaterial({
    baseColor: 0x4b4566,
    rimColor: PALETTE.MINERAL_VIOLET,
    opacity: 0.36,
    fresnelPower: 2.5,
    rippleStrength: 0.35,
  });
  const underSheet = new THREE.Mesh(underSheetGeo, underMat);
  underSheet.rotation.x = -Math.PI * 0.5;
  underSheet.position.y = -0.35;
  group.add(underSheet);

  // 4 Sculptural Porcelain/Obsidian Tension Horns anchoring the membrane corners
  const hornAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75, -Math.PI * 0.25];
  const hornTips: THREE.Vector3[] = [];
  const hornBaseGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.72, 7.6, 8));
  const hornBraceGeo = trackGeo(new THREE.BoxGeometry(0.45, 5.2, 0.9));

  hornAngles.forEach((ang, idx) => {
    const r = 16.4;
    const bx = Math.cos(ang) * r;
    const bz = Math.sin(ang) * r;
    const hornGroup = new THREE.Group();
    hornGroup.position.set(bx, -0.4, bz);
    hornGroup.rotation.y = -ang + Math.PI * 0.5;
    hornGroup.rotation.x = -0.32;

    const pillar = new THREE.Mesh(hornBaseGeo, materials.porcelainMatte);
    pillar.position.y = 2.6;
    pillar.castShadow = true;
    hornGroup.add(pillar);

    const brace = new THREE.Mesh(hornBraceGeo, materials.obsidianStructure);
    brace.position.set(0, 1.5, -0.36);
    hornGroup.add(brace);

    group.add(hornGroup);
    hornTips.push(new THREE.Vector3(bx * 0.92, 4.6 + (idx % 2) * 0.8, bz * 0.92));
  });

  // Radial catenary tension filaments connecting horns & framing the continuous wave silhouette
  const filamentMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.MINERAL_VIOLET,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const filamentAmberMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.28,
    }),
  );

  const filamentGroup = new THREE.Group();
  for (let i = 0; i < hornTips.length; i++) {
    const a = hornTips[i];
    const b = hornTips[(i + 1) % hornTips.length];
    const curve = makeCatenaryCurve(a, b, 2.2);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 24, 0.045, 5, false));
    filamentGroup.add(new THREE.Mesh(tubeGeo, filamentMat));

    // Inner diagonal anchor filament diving outside arena curb perimeter
    const deckAnchor = new THREE.Vector3(a.x * 0.78, -1.65, a.z * 0.78);
    const innerCurve = makeCatenaryCurve(a, deckAnchor, 0.8);
    const innerGeo = trackGeo(new THREE.TubeGeometry(innerCurve, 16, 0.035, 5, false));
    filamentGroup.add(new THREE.Mesh(innerGeo, filamentAmberMat));
  }
  group.add(filamentGroup);

  // Sculptural floating folded mineral knot ribbon behind the far horizon
  const knotGeo = trackGeo(new THREE.TorusKnotGeometry(3.2, 0.34, 96, 12, 2, 3));
  const knotMat = materials.createFresnelMaterial({
    baseColor: PALETTE.MINERAL_VIOLET,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.6,
    fresnelPower: 2.3,
  });
  const stormKnot = new THREE.Mesh(knotGeo, knotMat);
  stormKnot.position.set(0, -1.6, -15.5);
  stormKnot.scale.set(1.6, 0.72, 0.9);
  group.add(stormKnot);

  const update = (timeSec: number, escalation: number, perfMode: PerfMode) => {
    canopy.position.y = 1.5 + Math.sin(timeSec * 0.85) * (0.25 + escalation * 0.45);
    underSheet.visible = perfMode === 'full';
    stormKnot.visible = perfMode === 'full';
    stormKnot.rotation.y = timeSec * (0.14 + escalation * 0.45);
    stormKnot.rotation.z = Math.sin(timeSec * 0.6) * 0.14;
    filamentMat.opacity = 0.62 + escalation * 0.3;
    filamentAmberMat.opacity = escalation > 0.65 ? 0.88 : escalation > 0.25 ? 0.52 : 0.24;
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of localMaterials) m.dispose();
  };

  return { id: 'membrane', group, update, dispose };
}

/**
 * C — THE SPATIAL INSTRUMENT (Preferred Direction + Selected A Slabs & B Filaments/Membranes)
 * Monumental counter-rotating Porcelain & Brushed-Metal gimbal rings,
 * precision tick ladders, suspended plumb-weights, gyroscopic storm core,
 * plus <=20% accent porcelain slabs (A) and tension filaments / membrane sails (B).
 */
const CHANNEL_CALM = new THREE.Color(0x7d6bff);
const CHANNEL_STORM = new THREE.Color(0xff4fe0);

/** Additive ring glow that falls off either side of `radius` (stands in for a bloom pass). */
function createSoftBandMaterial(color: THREE.Color, radius: number, reach: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: color }, uRadius: { value: radius }, uReach: { value: reach } },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vPos;
      uniform vec3 uColor;
      uniform float uRadius;
      uniform float uReach;
      void main() {
        float t = clamp(1.0 - abs(length(vPos) - uRadius) / uReach, 0.0, 1.0);
        gl_FragColor = vec4(uColor * t * t * t * 0.55, 1.0);
      }
    `,
  });
}

export function buildSpatialInstrument(materials: StormMaterials): WorldEnvironment {
  const group = new THREE.Group();
  group.name = 'World_SpatialInstrument';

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

  const vernierMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.48,
    }),
  );
  const filamentMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.MINERAL_VIOLET,
      transparent: true,
      opacity: 0.68,
    }),
  );

  // --- 1. Primary C: Three Monumental Counter-Rotating Gimbal Rings ---
  // Arena corner diagonal with curb/skirt is ~15.55, so Ring 1 starts at r = 16.6 (clean 12% clear band!)
  const ring1Group = new THREE.Group(); // Outer Porcelain & Metal Equatorial Gimbal
  const ring2PlaneGroup = new THREE.Group(); // Holds Ring 2 gimbal plane tilt
  const r2MetalSpinGroup = new THREE.Group(); // Continuously rotating brushed-metal race
  const ring2ColoredArcsGroup = new THREE.Group(); // Locked left/right coloured mineral arcs
  const ring3Group = new THREE.Group(); // Inner Precision Sighting Gimbal

  // Ring 1 (r = 16.6) — Bright Porcelain outer caliper ring + inner dark brushed-metal race
  const r1Porcelain = new THREE.Mesh(
    trackGeo(createBandRingGeometry(16.6, 0.95, 0.42, 0.09, 144)),
    materials.obsidianStructure,
  );
  r1Porcelain.castShadow = true;
  ring1Group.add(r1Porcelain);

  const r1Metal = new THREE.Mesh(
    trackGeo(createBandRingGeometry(15.98, 0.12, 0.5, 0.05, 144)),
    materials.porcelainFrame,
  );
  ring1Group.add(r1Metal);

  // Inlaid light channel (violet -> magenta as the storm builds; vermilion stays reserved for lethal)
  const channelMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const r1Channel = new THREE.Mesh(trackGeo(createBandRingGeometry(16.72, 0.09, 0.06, 0.02, 144)), channelMat);
  r1Channel.position.y = 0.21;
  ring1Group.add(r1Channel);
  const channelHalo = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(15.5, 17.94, 144, 1)),
    trackMat(createSoftBandMaterial(channelMat.color, 16.72, 1.2)),
  );
  channelHalo.rotation.x = -Math.PI * 0.5;
  channelHalo.position.y = 0.26;
  ring1Group.add(channelHalo);

  // Precision evenly spaced vernier tick ladders on Ring 1 (InstancedMesh; Opus 5.5 repetition cue)
  const tickCount = 40;
  const tickGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.05, 0.34));
  const tickInst = new THREE.InstancedMesh(tickGeo, materials.porcelainFrame, tickCount);
  const dummy = new THREE.Object3D();
  const updateVernierTicks = (desyncTimeSec: number | null) => {
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      const jitter = desyncTimeSec !== null ? Math.sin(desyncTimeSec * 18 + i * 1.7) * 0.22 : 0;
      dummy.position.set(Math.cos(a) * 16.36, 0.23 + jitter, Math.sin(a) * 16.36);
      dummy.rotation.set(jitter * 0.6, -a + Math.PI * 0.5, 0);
      dummy.scale.set(1, i % 4 === 0 ? 1.7 : 1.0, i % 4 === 0 ? 1.5 : 1.0);
      dummy.updateMatrix();
      tickInst.setMatrixAt(i, dummy.matrix);
    }
    tickInst.instanceMatrix.needsUpdate = true;
  };
  updateVernierTicks(null);
  ring1Group.add(tickInst);

  // 4 Orthogonal Trunnion Bearing Houses + Amber index bars on Ring 1
  const trunnionGeo = trackGeo(new RoundedBoxGeometry(1.35, 0.62, 1.7, 3, 0.14));
  const indexGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.76, 0.48));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const housing = new THREE.Mesh(trunnionGeo, materials.obsidianStructure);
    housing.position.set(Math.cos(a) * 16.6, 0.05, Math.sin(a) * 16.6);
    housing.rotation.y = -a;
    ring1Group.add(housing);

    const idxBar = new THREE.Mesh(indexGeo, vernierMat);
    idxBar.position.set(Math.cos(a) * 16.6, 0.14, Math.sin(a) * 16.6);
    idxBar.rotation.y = -a;
    ring1Group.add(idxBar);
  }
  group.add(ring1Group);

  // Ring 2 (r = 18.9) — Sweeping elevated dark-metal & porcelain arc gimbal
  const r2Metal = new THREE.Mesh(
    trackGeo(createBandRingGeometry(RING2_RADIUS, 0.42, 0.42, 0.12, 144)),
    materials.obsidianStructure,
  );
  r2MetalSpinGroup.add(r2Metal);

  // Two Translucent Coloured Mineral Curved Ring Segments locked to Left (Volt Green) & Right (Amber Orange)
  const collarGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.06, 12, 32));
  const arcNodes: {
    shell: THREE.Mesh;
    aura: THREE.Mesh;
    matSet: TranslucentSegmentMaterialSet;
  }[] = [];

  const addColoredRingArc = (
    name: string,
    segmentId: ArenaSegmentId,
    startTheta: number,
    arcLength: number,
    renderIdx: number,
  ) => {
    const matSet = materials.frameMaterials[segmentId];
    const arcGroup = new THREE.Group();
    arcGroup.name = name;

    const core = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(RING2_RADIUS, 0.075, 12, 96, arcLength)),
      matSet.coreMat,
    );
    core.rotation.set(-Math.PI * 0.5, 0, startTheta);
    core.castShadow = false;
    core.renderOrder = 0;

    const shell = new THREE.Mesh(
      trackGeo(createMineralTorusArcGeometry(RING2_RADIUS, 0.3, 24, 96, arcLength)),
      matSet.fullShellMat,
    );
    shell.rotation.set(-Math.PI * 0.5, 0, startTheta);
    shell.castShadow = false;
    shell.receiveShadow = false;
    shell.renderOrder = 14 + renderIdx;

    const aura = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(RING2_RADIUS, 0.75, 16, 72, arcLength)),
      matSet.auraMat,
    );
    aura.rotation.set(-Math.PI * 0.5, 0, startTheta);
    aura.castShadow = false;
    aura.receiveShadow = false;
    aura.renderOrder = 24 + renderIdx;

    arcGroup.add(core, shell, aura);

    for (const theta of [startTheta, startTheta + arcLength]) {
      const collar = new THREE.Mesh(collarGeo, matSet.collarMat);
      const cx = Math.cos(theta) * RING2_RADIUS;
      const cz = -Math.sin(theta) * RING2_RADIUS;
      collar.position.set(cx, 0, cz);
      collar.lookAt(cx - Math.sin(theta), 0, cz - Math.cos(theta));
      arcGroup.add(collar);
    }

    ring2ColoredArcsGroup.add(arcGroup);
    arcNodes.push({ shell, aura, matSet });
  };

  addColoredRingArc(
    'OuterRingLeftGreen',
    'outerLeftGreen',
    RING2_ARCS.outerLeftGreen.startTheta,
    RING2_ARCS.outerLeftGreen.arcLength,
    0,
  );
  addColoredRingArc(
    'OuterRingRightAmber',
    'outerRightAmber',
    RING2_ARCS.outerRightAmber.startTheta,
    RING2_ARCS.outerRightAmber.arcLength,
    1,
  );

  ring2PlaneGroup.add(r2MetalSpinGroup, ring2ColoredArcsGroup);
  ring2PlaneGroup.rotation.set(RING2_TILT_X, 0, RING2_TILT_Z);
  group.add(ring2PlaneGroup);

  // Ring 3 (r = 20.6) — Monumental far-leaning Porcelain vertical measurement hoop & sighting vane
  const r3Porcelain = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(20.6, 0.11, 16, 160, Math.PI * 1.2)),
    materials.porcelainFrame,
  );
  r3Porcelain.rotation.z = -Math.PI * 0.1;
  r3Porcelain.castShadow = true;
  ring3Group.add(r3Porcelain);

  // Orthogonal cross-rail beam across far upper arch
  const railSpan = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(28, 0.24, 0.4)),
    materials.brushedMetal,
  );
  railSpan.position.set(0, 8.6, -17.5);
  ring3Group.add(railSpan);

  // 2 Suspended Obsidian & Porcelain Plumb-Weights hanging vertically on fine taut wires
  const wireGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 8.0, 5));
  const plumbGeo = trackGeo(new THREE.ConeGeometry(0.6, 1.95, 6));
  const plumbs: { wire: THREE.Mesh; bob: THREE.Mesh }[] = [];
  for (const sx of [-12.2, 12.2]) {
    const wire = new THREE.Mesh(wireGeo, materials.porcelainMatte);
    wire.position.set(sx, 4.6, -17.2);
    ring3Group.add(wire);

    const bob = new THREE.Mesh(plumbGeo, materials.porcelainFrame);
    bob.rotation.x = Math.PI;
    bob.position.set(sx, 0.6, -17.2);
    bob.castShadow = true;
    ring3Group.add(bob);
    plumbs.push({ wire, bob });
  }
  ring3Group.position.set(0, -1.2, -2.4);
  ring3Group.rotation.x = -0.34;
  group.add(ring3Group);

  // 5 Discrete Amber Clutch Notches along Ring 1 inner horizon arc (stationary facing player/camera)
  const clutchNotchGroup = new THREE.Group();
  const clutchNotches: THREE.Mesh[] = [];
  const clutchGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.34, 0.9));
  const clutchLitMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.95,
    }),
  );
  const clutchDimMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.OBSIDIAN_DECK,
      transparent: true,
      opacity: 0.5,
    }),
  );
  for (let i = 0; i < 5; i++) {
    const ang = Math.PI * 0.5 + (i - 2) * 0.16; // front-arc calibration arc
    const notch = new THREE.Mesh(clutchGeo, clutchDimMat);
    notch.position.set(Math.cos(ang) * 15.25, 0.25, Math.sin(ang) * 15.25);
    notch.rotation.y = -ang + Math.PI * 0.5;
    clutchNotchGroup.add(notch);
    clutchNotches.push(notch);
  }
  group.add(clutchNotchGroup);

  // --- 2. Central Gyroscopic Storm Core (visible framed cleanly inside far horizon) ---
  const gyroGroup = new THREE.Group();
  gyroGroup.position.set(0, 3.05, -18.2);
  const gyroOuter = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(3.4, 0.12, 16, 96)),
    materials.porcelainFrame,
  );
  const gyroInner = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.4, 0.09, 16, 80)),
    materials.brushedMetal,
  );
  const gyroSingularity: THREE.Mesh<THREE.OctahedronGeometry, THREE.Material> = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(1.05, 0)),
    materials.violetAccentMat as THREE.Material,
  );
  const gyroAmberRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.6, 0.075, 6, 36)),
    vernierMat,
  );
  gyroGroup.add(gyroOuter, gyroInner, gyroSingularity, gyroAmberRing);
  group.add(gyroGroup);

  // --- 3. Selected A Accents (<=20%): 4 Suspended Porcelain Monolith Piers ---
  const aSlabs: THREE.Mesh[] = [];
  const aFilaments: THREE.Mesh[] = [];
  const aSlabGeo = trackGeo(new RoundedBoxGeometry(2.8, 6.6, 1.0, 3, 0.16));
  const aSeamGeo = trackGeo(new THREE.BoxGeometry(0.06, 5.6, 0.04));
  const aPositions = [
    new THREE.Vector3(-21.2, 1.2, -13.8),
    new THREE.Vector3(21.2, 1.2, -13.8),
    new THREE.Vector3(-20.4, -1.6, 12.6),
    new THREE.Vector3(20.4, -1.6, 12.6),
  ];
  aPositions.forEach((p, idx) => {
    const slab = new THREE.Mesh(aSlabGeo, materials.obsidianStructure);
    const seam = new THREE.Mesh(aSeamGeo, channelMat);
    seam.position.set(0, 0, 0.51);
    slab.add(seam);
    slab.position.copy(p);
    slab.lookAt(0, p.y, 0);
    slab.castShadow = true;
    group.add(slab);
    aSlabs.push(slab);
    if (idx < 2) {
      const curve = makeCatenaryCurve(
        p.clone().add(new THREE.Vector3(0, 2.5, 0)),
        new THREE.Vector3(p.x * 0.65, 0.35, p.z * 0.65),
        0.55,
      );
      const filGeo = trackGeo(new THREE.TubeGeometry(curve, 14, 0.032, 5, false));
      const filMesh = new THREE.Mesh(filGeo, filamentMat);
      group.add(filMesh);
      aFilaments.push(filMesh);
    }
  });

  // --- 4. Selected B Accents (<=20%): Two Subtle Translucent Fresnel Membrane Sails ---
  const sailMat = materials.createFresnelMaterial({
    baseColor: PALETTE.MINERAL_VIOLET,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.34,
    fresnelPower: 2.8,
  });
  const sailGeo = trackGeo(new THREE.BufferGeometry());
  sailGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, 0,
        7.5, 3.8, -3.2,
        1.8, -2.2, 5.4,
      ]),
      3,
    ),
  );
  sailGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0.5, 0.2, 1]), 2));
  sailGeo.computeVertexNormals();

  const leftSail = new THREE.Mesh(sailGeo, sailMat);
  leftSail.position.set(-21.0, 0.5, -12.6);
  const rightSail = new THREE.Mesh(sailGeo, sailMat);
  rightSail.scale.x = -1;
  rightSail.position.set(21.0, 0.5, -12.6);
  group.add(leftSail, rightSail);

  let wasDashSpammer = false;
  let lastPerfMode: PerfMode | null = null;

  const update = (
    timeSec: number,
    escalation: number,
    perfMode: PerfMode,
    cues?: InstrumentCueState,
  ) => {
    const convergence = cues?.convergence ?? 0;
    const outroMode = cues?.outroMode ?? 'none';
    const outroProg = cues?.outroProgress ?? 0;
    const activeCls = cues?.activeClassifier ?? null;
    const grazePulse = cues?.grazePulse ?? 0;
    const clutchLevel = cues?.clutchLevel ?? 1;
    const gimbalSnap = cues?.gimbalSnap ?? 1;

    const speedBoost = (1 + escalation * 2.4) * (1 - convergence * 0.55);
    const wobble = escalation * escalation * (1 - convergence * 0.75);
    const introKick = Math.sin(Math.min(1, Math.max(0, gimbalSnap)) * Math.PI) * 0.14;

    // 1. Precision counter-rotating gimbals + intro snap + 50-60s convergence + outro solve/fault
    if (outroMode === 'cleared') {
      const lock = 1 - outroProg;
      ring1Group.rotation.y = ring1Group.rotation.y * lock;
      ring1Group.rotation.x = 0;
      ring2PlaneGroup.rotation.x = RING2_TILT_X * lock;
      ring2PlaneGroup.rotation.z = RING2_TILT_Z * lock;
      r2MetalSpinGroup.rotation.y = r2MetalSpinGroup.rotation.y * lock;
      ring2ColoredArcsGroup.rotation.y = ring2ColoredArcsGroup.rotation.y * lock;
      ring3Group.rotation.z = 0;
    } else if (outroMode === 'failed') {
      ring1Group.rotation.y = timeSec * 0.12;
      ring1Group.rotation.x = 0.16 * Math.sin(timeSec * 3.8);
      ring2PlaneGroup.rotation.x = 0.34 + 0.14 * Math.sin(timeSec * 5.2);
      ring2PlaneGroup.rotation.z = -0.28;
      r2MetalSpinGroup.rotation.y = -timeSec * 0.08;
      ring2ColoredArcsGroup.rotation.y = Math.sin(timeSec * 1.4) * 0.04;
      ring3Group.rotation.z = 0.22 * Math.sin(timeSec * 2.5);
    } else {
      ring1Group.rotation.y = timeSec * 0.18 * speedBoost + grazePulse * 0.045;
      ring1Group.rotation.x = wobble * 0.14 * Math.sin(timeSec * 1.3) + introKick;

      r2MetalSpinGroup.rotation.y = -timeSec * 0.26 * speedBoost;
      ring2ColoredArcsGroup.rotation.y = Math.sin(timeSec * RING2_ARC_OSC_FREQ) * RING2_ARC_OSC_AMP * (1 - convergence * 0.6);
      ring2PlaneGroup.rotation.x = (RING2_TILT_X + wobble * 0.18 * Math.cos(timeSec * 1.1)) * (1 - convergence * 0.65);
      ring2PlaneGroup.rotation.z = (RING2_TILT_Z + wobble * 0.16 * Math.sin(timeSec * 0.9)) * (1 - convergence * 0.65);

      ring3Group.rotation.z = Math.sin(timeSec * (0.45 + escalation * 1.4)) * (0.04 + wobble * 0.14) * (1 - convergence * 0.5);
    }

    channelMat.color.lerpColors(CHANNEL_CALM, CHANNEL_STORM, escalation).multiplyScalar(1.15 + grazePulse * 0.6);

    // Plumb-weights descend during final 50-60s tension countdown
    for (const p of plumbs) {
      p.bob.position.y = 0.6 - convergence * 1.35;
      p.wire.scale.y = 1 + convergence * 0.18;
    }

    // Discrete Amber Clutch notches (1..5 visible lit steps on front arc)
    const litNotches = Math.max(0, Math.min(5, Math.floor(clutchLevel)));
    for (let i = 0; i < clutchNotches.length; i++) {
      clutchNotches[i].material = i < litNotches && cues ? clutchLitMat : clutchDimMat;
    }
    clutchNotchGroup.visible = Boolean(cues);

    // 2. Elevated Mineral Violet AI Director Reactions (strictly y > 1.5, 1 active at a time)
    const isCenterHugger = activeCls === 'CENTER_HUGGER';
    const isCornerCamper = activeCls === 'CORNER_CAMPER';
    const isEdgeSkirter = activeCls === 'EDGE_SKIRTER';
    const isDashSpammer = activeCls === 'DASH_SPAMMER';

    const ringRadial = isCenterHugger ? 0.94 : 1.0;
    ring1Group.scale.set(ringRadial, 1, ringRadial);

    gyroGroup.position.y = 3.05 - (isCenterHugger ? 0.85 : 0) - convergence * 0.4;
    if (outroMode === 'cleared') {
      gyroSingularity.rotation.y = 0;
      gyroSingularity.material = materials.violetAccentMat;
    } else if (outroMode === 'failed') {
      gyroSingularity.material = materials.vermilionCoreMat;
      gyroSingularity.rotation.y = timeSec * 4.5;
    } else {
      gyroSingularity.material = materials.violetAccentMat;
      gyroOuter.rotation.x = timeSec * 0.55 * speedBoost;
      gyroOuter.rotation.y = timeSec * 0.35 * speedBoost;
      gyroInner.rotation.y = -timeSec * 0.9 * speedBoost;
      gyroInner.rotation.z = timeSec * 0.65 * speedBoost;
      gyroSingularity.rotation.y = timeSec * 1.6 * speedBoost;
    }

    // Accent A monoliths (CORNER_CAMPER leans nearest slab inward)
    aSlabs.forEach((slab, idx) => {
      const base = aPositions[idx];
      const push = 1 + escalation * 0.08;
      let leanIn = 1.0;
      if (isCornerCamper) {
        const matchX = (cues?.targetQuadrantX ?? 0) * base.x >= 0;
        const matchZ = (cues?.targetQuadrantZ ?? 0) * base.z >= 0;
        if (matchX && matchZ) {
          leanIn = 0.88;
        }
      }
      slab.position.set(
        base.x * push * leanIn,
        base.y + escalation * 1.1 + Math.sin(timeSec * 1.1 + idx) * (0.12 + escalation * 0.25),
        base.z * push * leanIn,
      );
    });

    // Edge Skirter: B sails billow cleanly inward
    const sailScaleX = isEdgeSkirter ? 1.24 + Math.sin(timeSec * 4.2) * 0.08 : 1.0;
    leftSail.scale.set(sailScaleX, isEdgeSkirter ? 1.2 : 1.0, 1.0);
    rightSail.scale.set(-sailScaleX, isEdgeSkirter ? 1.2 : 1.0, 1.0);

    // Dash Spammer: Ring 1 vernier ticks desync/stutter briefly (resets cleanly on exit)
    if (isDashSpammer && perfMode === 'full') {
      wasDashSpammer = true;
      updateVernierTicks(timeSec);
    } else if (wasDashSpammer) {
      wasDashSpammer = false;
      updateVernierTicks(null);
    }

    // Discrete state changes & PERF mode
    if (lastPerfMode !== perfMode) {
      lastPerfMode = perfMode;
      for (const arc of arcNodes) {
        arc.shell.material = perfMode === 'full' ? arc.matSet.fullShellMat : arc.matSet.perfShellMat;
        arc.aura.visible = perfMode === 'full';
      }
    }

    tickInst.visible = perfMode === 'full';
    leftSail.visible = perfMode === 'full';
    rightSail.visible = perfMode === 'full';
    vernierMat.opacity = escalation > 0.65 || grazePulse > 0.2 ? 0.92 : escalation > 0.25 ? 0.68 : 0.42;
    filamentMat.opacity = isCornerCamper || isEdgeSkirter || escalation > 0.65 ? 0.95 : 0.62;
    for (const fil of aFilaments) {
      fil.visible = perfMode === 'full' || isCornerCamper;
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of localMaterials) m.dispose();
  };

  return { id: 'instrument', group, update, dispose };
}

export function buildAllWorlds(materials: StormMaterials): Record<ConceptId, WorldEnvironment> {
  return {
    field: buildFragmentedField(materials),
    membrane: buildLivingMembrane(materials),
    instrument: buildSpatialInstrument(materials),
  };
}
