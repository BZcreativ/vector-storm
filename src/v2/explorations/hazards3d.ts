import * as THREE from 'three';
import type { StormMaterials } from './materials';
import { PALETTE, type PerfMode, type ViewId } from './palette';

export interface Hazards3DRig {
  group: THREE.Group;
  setMode: (view: ViewId, timeSec: number, escalation: number, perfMode: PerfMode) => void;
  dispose: () => void;
}

function makeFloorSdfMaterial(
  colorHex: number,
  coreHex: number,
  sharedTime: { value: number },
  scrollChevrons = false,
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

      void main() {
        // vUv.y goes 0..1 across beam half-width
        float d = abs(vUv.y - 0.5) * 2.0;
        float aa = max(fwidth(d), 0.02);

        if (uScroll > 0.5) {
          // Discrete Amber warning chevron lane scrolling cleanly along vUv.x
          float chev = fract(vUv.x * 16.0 - uTime * 2.6 + d * 0.45);
          float bar = smoothstep(0.55, 0.72, chev) * (1.0 - smoothstep(0.85, 0.98, chev));
          float edge = 1.0 - smoothstep(0.88 - aa, 1.0, d);
          float border = smoothstep(0.76 - aa, 0.86, d) * edge;
          vec3 col = mix(uColor, uCore, border * 0.65);
          float alpha = clamp(border * 0.92 + bar * edge * 0.55 + 0.14 * edge, 0.0, 0.95);
          gl_FragColor = vec4(col, alpha);
        } else {
          // Collision-true active Vermilion + Porcelain hot core band
          float outerMask = 1.0 - smoothstep(0.92 - aa, 1.0, d);
          float innerCore = 1.0 - smoothstep(0.28 - aa, 0.42, d);
          vec3 col = mix(uColor * 1.18, uCore * 1.15, innerCore);
          gl_FragColor = vec4(col, outerMask * 0.96);
        }
      }
    `,
  });
}

function makeSweepBundle(
  start: THREE.Vector3,
  end: THREE.Vector3,
  widthWorld: number,
  isTelegraph: boolean,
  materials: StormMaterials,
  geometries: THREE.BufferGeometry[],
  localMaterials: THREE.Material[],
): THREE.Group {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const yaw = Math.atan2(dir.x, dir.z);

  // 1. Exact y = 0 SDF contact footprint (never z-fights thanks to polygonOffset)
  const floorGeo = new THREE.PlaneGeometry(len, widthWorld, 1, 1);
  geometries.push(floorGeo);
  const floorMat = makeFloorSdfMaterial(
    isTelegraph ? PALETTE.AMBER : PALETTE.VERMILION,
    PALETTE.PORCELAIN,
    materials.sharedUniforms.uTime,
    isTelegraph,
  );
  localMaterials.push(floorMat);
  const floorStrip = new THREE.Mesh(floorGeo, floorMat);
  floorStrip.rotation.x = -Math.PI * 0.5;
  floorStrip.rotation.z = yaw - Math.PI * 0.5;
  floorStrip.position.set(mid.x, isTelegraph ? 0.014 : 0.02, mid.z);
  g.add(floorStrip);

  // 2. Twin anchor pylons sitting on the arena boundary endpoints
  const pylonGeo = new THREE.CylinderGeometry(0.14, 0.24, isTelegraph ? 0.85 : 1.35, 6);
  const capGeo = new THREE.OctahedronGeometry(isTelegraph ? 0.14 : 0.2, 0);
  geometries.push(pylonGeo, capGeo);
  for (const pt of [start, end]) {
    const pylon = new THREE.Mesh(pylonGeo, materials.obsidianStructure);
    pylon.position.set(pt.x, (isTelegraph ? 0.85 : 1.35) * 0.5, pt.z);
    g.add(pylon);
    const cap = new THREE.Mesh(capGeo, isTelegraph ? materials.amberEmissive : materials.vermilionCoreMat);
    cap.position.set(pt.x, (isTelegraph ? 0.95 : 1.5), pt.z);
    g.add(cap);
  }

  // 3. Elevated tensioned beam blade & filament (vertical extension above footprint)
  if (isTelegraph) {
    const wireGeo = new THREE.CylinderGeometry(0.025, 0.025, len, 6);
    geometries.push(wireGeo);
    const wire = new THREE.Mesh(wireGeo, materials.amberEmissive);
    wire.position.set(mid.x, 0.52, mid.z);
    wire.rotation.order = 'YXZ';
    wire.rotation.y = yaw;
    wire.rotation.x = Math.PI * 0.5;
    g.add(wire);
  } else {
    // Extruded sculptural tension blade + inner hot Porcelain spine
    const bladeGeo = new THREE.BoxGeometry(0.11, 0.72, len);
    const spineGeo = new THREE.BoxGeometry(0.045, 0.16, len);
    geometries.push(bladeGeo, spineGeo);

    const bladeMat = materials.createFresnelMaterial({
      baseColor: PALETTE.VERMILION,
      rimColor: PALETTE.PORCELAIN,
      opacity: 0.78,
      fresnelPower: 2.2,
    });
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(mid.x, 0.42, mid.z);
    blade.rotation.y = yaw;
    g.add(blade);

    const spine = new THREE.Mesh(spineGeo, materials.vermilionCoreMat);
    spine.position.set(mid.x, 0.74, mid.z);
    spine.rotation.y = yaw;
    g.add(spine);
  }

  return g;
}

export function createHazards3D(materials: StormMaterials): Hazards3DRig {
  const group = new THREE.Group();
  group.name = 'Hazards3D';

  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  // ------------------------------------------------------------------
  // 1. SWEEP BEAM group (Active Vermilion filament + Amber Telegraph)
  // ------------------------------------------------------------------
  const sweepGroup = new THREE.Group();
  const activeSweep = makeSweepBundle(
    new THREE.Vector3(-9.8, 0, -4.4),
    new THREE.Vector3(9.8, 0, 2.8),
    0.7,
    false,
    materials,
    geometries,
    localMaterials,
  );
  const telegraphSweep = makeSweepBundle(
    new THREE.Vector3(-5.6, 0, -9.8),
    new THREE.Vector3(7.4, 0, 9.8),
    0.66,
    true,
    materials,
    geometries,
    localMaterials,
  );
  sweepGroup.add(activeSweep, telegraphSweep);
  group.add(sweepGroup);

  // ------------------------------------------------------------------
  // 2. PULSE RING group (Uniform-driven RingGeometry + Fresnel pressure dome)
  // ------------------------------------------------------------------
  const pulseGroup = new THREE.Group();
  const pulseCenter = new THREE.Vector3(2.2, 0, -1.6);

  // Unit RingGeometry (0.86..1.0) scaled uniformly by pulseRadiusUniform
  const ringGeo = new THREE.RingGeometry(0.88, 1.0, 72);
  const wakeRingGeo = new THREE.RingGeometry(1.03, 1.06, 72);
  geometries.push(ringGeo, wakeRingGeo);

  const ringFloorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(PALETTE.VERMILION).multiplyScalar(1.2) },
      uCore: { value: new THREE.Color(PALETTE.PORCELAIN).multiplyScalar(1.1) },
    },
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vPos;
      uniform vec3 uColor;
      uniform vec3 uCore;
      void main() {
        float r = length(vPos);
        float innerEdge = smoothstep(0.955, 0.995, r);
        vec3 col = mix(uColor, uCore, innerEdge * 0.72);
        gl_FragColor = vec4(col, 0.95);
      }
    `,
  });
  localMaterials.push(ringFloorMat);

  const pulseFootprint = new THREE.Mesh(ringGeo, ringFloorMat);
  pulseFootprint.rotation.x = -Math.PI * 0.5;
  pulseFootprint.position.set(pulseCenter.x, 0.022, pulseCenter.z);
  pulseGroup.add(pulseFootprint);

  const pulseWake = new THREE.Mesh(
    wakeRingGeo,
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  localMaterials.push(pulseWake.material as THREE.Material);
  pulseWake.rotation.x = -Math.PI * 0.5;
  pulseWake.position.set(pulseCenter.x, 0.018, pulseCenter.z);
  pulseGroup.add(pulseWake);

  // Translucent sculpted pressure membrane dome rising cleanly above the ring band
  const domeGeo = new THREE.CylinderGeometry(0.93, 0.99, 1.0, 64, 1, true);
  domeGeo.translate(0, 0.5, 0);
  geometries.push(domeGeo);
  const domeMat = materials.createFresnelMaterial({
    baseColor: PALETTE.VERMILION,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.48,
    fresnelPower: 2.6,
  });
  const pulseCurtain = new THREE.Mesh(domeGeo, domeMat);
  pulseCurtain.position.set(pulseCenter.x, 0.02, pulseCenter.z);
  pulseGroup.add(pulseCurtain);

  // Center pulse origin emitter node
  const originNode = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    materials.amberEmissive,
  );
  geometries.push(originNode.geometry);
  originNode.position.set(pulseCenter.x, 0.28, pulseCenter.z);
  pulseGroup.add(originNode);

  group.add(pulseGroup);

  // ------------------------------------------------------------------
  // 3. CROSSFIRE group (Intersecting vertical planes + intersection seam)
  // ------------------------------------------------------------------
  const crossfireGroup = new THREE.Group();
  const cfCenter = new THREE.Vector3(-1.4, 0, -1.2);
  const cfSpecs = [
    { angle: Math.PI * 0.18, color: PALETTE.VERMILION, span: 18.8 },
    { angle: -Math.PI * 0.34, color: PALETTE.MINERAL_VIOLET, span: 18.8 },
  ];

  const planeMat1 = materials.createFresnelMaterial({
    baseColor: PALETTE.VERMILION,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.42,
    fresnelPower: 2.2,
  });
  const planeMat2 = materials.createFresnelMaterial({
    baseColor: PALETTE.MINERAL_VIOLET,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.42,
    fresnelPower: 2.2,
  });
  const railGeo = new THREE.BoxGeometry(18.8, 0.07, 0.09);
  const laneFloorGeo = new THREE.PlaneGeometry(18.8, 0.54);
  const wallGeo = new THREE.PlaneGeometry(18.8, 2.75);
  geometries.push(railGeo, laneFloorGeo, wallGeo);

  cfSpecs.forEach((spec, idx) => {
    const lane = new THREE.Group();
    lane.position.set(cfCenter.x, 0, cfCenter.z);
    lane.rotation.y = spec.angle;

    // Grounded collision-true lane on y = 0
    const sdfMat = makeFloorSdfMaterial(
      idx === 0 ? PALETTE.VERMILION : PALETTE.MINERAL_VIOLET,
      PALETTE.PORCELAIN,
      materials.sharedUniforms.uTime,
      false,
    );
    localMaterials.push(sdfMat);
    const floorLane = new THREE.Mesh(laneFloorGeo, sdfMat);
    floorLane.rotation.x = -Math.PI * 0.5;
    floorLane.position.y = 0.017 + idx * 0.002;
    lane.add(floorLane);

    // Upright translucent geometric sheet
    const sheet = new THREE.Mesh(wallGeo, idx === 0 ? planeMat1 : planeMat2);
    sheet.position.y = 1.38;
    lane.add(sheet);

    // Brushed-metal & Porcelain top/bottom framing rails
    const topRail = new THREE.Mesh(railGeo, materials.porcelainMatte);
    topRail.position.y = 2.76;
    lane.add(topRail);

    const botRail = new THREE.Mesh(railGeo, materials.brushedMetal);
    botRail.position.y = 0.04;
    lane.add(botRail);

    crossfireGroup.add(lane);
  });

  // Bright Porcelain/Amber intersection column right at the exact spatial crossing
  const seamColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 3.05, 8),
    materials.amberEmissive,
  );
  geometries.push(seamColumn.geometry);
  seamColumn.position.set(cfCenter.x, 1.52, cfCenter.z);
  crossfireGroup.add(seamColumn);

  const seamRing = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.44, 32),
    materials.vermilionCoreMat,
  );
  geometries.push(seamRing.geometry);
  seamRing.rotation.x = -Math.PI * 0.5;
  seamRing.position.set(cfCenter.x, 0.028, cfCenter.z);
  crossfireGroup.add(seamRing);

  group.add(crossfireGroup);

  const setMode = (view: ViewId, timeSec: number, escalation: number, perfMode: PerfMode) => {
    sweepGroup.visible = view === 'sweep' || view === 'escalation';
    pulseGroup.visible = view === 'pulse' || view === 'escalation';
    crossfireGroup.visible = view === 'crossfire' || view === 'escalation';

    // Uniform-driven expanding Pulse Ring (0 rebuilding allocations)
    const r =
      view === 'pulse'
        ? 4.6 + Math.sin(timeSec * 0.9) * 0.45
        : 3.4 + ((timeSec * 1.15) % 4.6);
    pulseFootprint.scale.setScalar(r);
    pulseWake.scale.setScalar(r);
    pulseCurtain.scale.set(r, 1.15 + escalation * 0.55, r);
    pulseCurtain.visible = perfMode === 'full' || true; // keep ring curtain even in perf? Wait: in perf reduce height/opacity via uPerfFlat cleanly!

    originNode.rotation.y = timeSec * 2.2;
    seamColumn.scale.set(1 + escalation * 0.25, 1, 1 + escalation * 0.25);
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of localMaterials) m.dispose();
  };

  return { group, setMode, dispose };
}
