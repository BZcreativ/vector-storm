import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
    type ArenaShapeId,
    CIRCLE_RADIUS_LOGICAL,
    CONE_RADIUS_LOGICAL,
    ELLIPSOID_RX_LOGICAL,
    ELLIPSOID_RY_LOGICAL,
    getArenaLogicalPolygon,
    type Point2D,
} from '../../engine/ArenaShape';
import {createChamferedBarGeometry, createMineralTorusArcGeometry,} from './frameGeometryMath';
import type {StormMaterials, TranslucentSegmentMaterialSet} from './materials';
import {type ArenaSegmentId, logicalToWorldX, logicalToWorldZ, type PerfMode,} from './palette';

export interface ArenaChamberRig {
  group: THREE.Group;
  setShape: (shape: ArenaShapeId) => void;
  applyPerfMode: (mode: PerfMode) => void;
  update: (timeSec: number, escalation: number) => void;
  dispose: () => void;
}

interface ShellNode {
  shell: THREE.Mesh;
  aura?: THREE.Mesh;
  matSet: TranslucentSegmentMaterialSet;
}

function attachTubeEdgeAttribute(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const edges = new Float32Array(normAttr.count);
  for (let i = 0; i < normAttr.count; i += 1) {
    const ny = Math.abs(normAttr.getY(i));
    const lipFactor = Math.pow(Math.max(0, 1 - ny), 1.35);
    const u = uvAttr.getX(i);
    const endDist = Math.min(u, 1 - u);
    const endFactor = Math.pow(Math.max(0, 1 - endDist * 14), 1.4) * 0.7;
    edges[i] = Math.min(1, Math.max(lipFactor, endFactor));
  }
  geo.setAttribute('aEdge', new THREE.BufferAttribute(edges, 1));
  return geo;
}

function createPolygonDeckGeometry(verts: readonly Point2D[]): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  verts.forEach((pt, idx) => {
    const wx = logicalToWorldX(pt.x);
    const wz = logicalToWorldZ(pt.y);
    // Shape XY becomes (wx, 0, -y) after rotateX(-PI/2), so store y = -wz
    if (idx === 0) shape.moveTo(wx, -wz);
    else shape.lineTo(wx, -wz);
  });
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI * 0.5);

  // Align UVs cleanly with the calibrated [-10, 10]^2 deck shader texture
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const wx = pos.getX(i);
    const wz = pos.getZ(i);
    uvs[i * 2] = (wx + 10) / 20;
    uvs[i * 2 + 1] = 1 - (wz + 10) / 20;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createPolygonPlinthGeometry(verts: readonly Point2D[], depth: number, scaleOut = 1.015): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  verts.forEach((pt, idx) => {
    const wx = logicalToWorldX(pt.x) * scaleOut;
    const wz = logicalToWorldZ(pt.y) * scaleOut;
    if (idx === 0) shape.moveTo(wx, -wz);
    else shape.lineTo(wx, -wz);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, -depth, 0);
  geo.computeVertexNormals();
  return geo;
}

function applyPlanarDeckUvs(geo: THREE.BufferGeometry, scaleX = 1, scaleZ = 1): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const wx = pos.getX(i) * scaleX;
    const wz = pos.getZ(i) * scaleZ;
    uvs[i * 2] = (wx + 10) / 20;
    uvs[i * 2 + 1] = 1 - (wz + 10) / 20;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

export function createArenaChambers(
  materials: StormMaterials,
  squareArenaGroup: THREE.Group,
): ArenaChamberRig {
  const group = new THREE.Group();
  group.name = 'ArenaChambersRoot';

  const geometries: THREE.BufferGeometry[] = [];
  const shellNodes: ShellNode[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const cornerCapGeo = trackGeo(new RoundedBoxGeometry(0.84, 0.34, 0.84, 3, 0.07));
  const cornerInlayGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.37, 0.34));
  const cornerNotchGeo = trackGeo(new THREE.BoxGeometry(0.13, 0.39, 0.13));

  const addCornerDatum = (parent: THREE.Group, x: number, z: number, rotY = 0) => {
    const cap = new THREE.Mesh(cornerCapGeo, materials.porcelainFrame);
    cap.position.set(x, 0.09, z);
    cap.rotation.y = rotY;
    cap.castShadow = true;
    cap.receiveShadow = true;

    const inlay = new THREE.Mesh(cornerInlayGeo, materials.brushedMetal);
    inlay.position.set(x, 0.09, z);
    inlay.rotation.y = rotY;

    const notch = new THREE.Mesh(cornerNotchGeo, materials.amberEmissive);
    notch.position.set(x, 0.09, z);
    notch.rotation.y = rotY;

    parent.add(cap, inlay, notch);
  };

  const addStraightRailBetween = (
    parent: THREE.Group,
    a: THREE.Vector2,
    b: THREE.Vector2,
    outwardPush: number,
    segmentId: ArenaSegmentId,
    renderIdx: number,
  ) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.y + b.y) * 0.5;
    let nx = -dy / len;
    let nz = dx / len;
    if (midX * nx + midZ * nz < 0) {
      nx = -nx;
      nz = -nz;
    }

    const railLen = len + 0.18;
    const yawY = -Math.atan2(dy, dx);
    const px = midX + nx * outwardPush;
    const pz = midZ + nz * outwardPush;

    const matSet = materials.frameMaterials[segmentId];
    const g = new THREE.Group();
    g.position.set(px, 0.09, pz);
    g.rotation.y = yawY;

    const core = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(Math.max(0.5, railLen - 0.14), 0.08, 0.09)),
      matSet.coreMat,
    );
    core.castShadow = true;
    core.receiveShadow = true;
    core.renderOrder = 0;

    const shell = new THREE.Mesh(
      trackGeo(createChamferedBarGeometry(railLen, 0.60, 0.26, 0.085)),
      matSet.fullShellMat,
    );
    shell.castShadow = false;
    shell.renderOrder = 10 + renderIdx;

    const aura = new THREE.Mesh(
      trackGeo(createChamferedBarGeometry(railLen, 0.86, 0.42, 0.13)),
      matSet.auraMat,
    );
    aura.castShadow = false;
    aura.renderOrder = 20 + renderIdx;

    g.add(core, shell, aura);
    parent.add(g);
    shellNodes.push({ shell, aura, matSet });
  };

  const addCurvedTubeSegment = (
    parent: THREE.Group,
    points: THREE.Vector3[],
    segmentId: ArenaSegmentId,
    coreRadius: number,
    shellRadius: number,
    auraRadius: number,
    renderIdx: number,
    tubularSegs = 28,
  ) => {
    const curve = new THREE.CatmullRomCurve3(points, false);
    const matSet = materials.frameMaterials[segmentId];

    const core = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(curve, tubularSegs, coreRadius * 0.35, 8, false)),
      matSet.coreMat,
    );
    core.renderOrder = 0;

    const shell = new THREE.Mesh(
      trackGeo(attachTubeEdgeAttribute(new THREE.TubeGeometry(curve, tubularSegs, shellRadius, 14, false))),
      matSet.fullShellMat,
    );
    shell.renderOrder = 10 + renderIdx;

    const aura = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(curve, tubularSegs, auraRadius, 12, false)),
      matSet.auraMat,
    );
    aura.renderOrder = 20 + renderIdx;

    parent.add(core, shell, aura);
    shellNodes.push({ shell, aura, matSet });
  };

  // --- 02: ORBITAL RING (circle) ---
  const circleGroup = new THREE.Group();
  circleGroup.name = 'Chamber_Circle';
  {
    const rDeck = CIRCLE_RADIUS_LOGICAL * 0.025; // 9.75
    const plinth = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rDeck + 0.08, rDeck + 0.22, 0.46, 64)),
      materials.obsidianStructure,
    );
    plinth.position.y = -0.235;
    plinth.receiveShadow = true;

    const deckGeo = trackGeo(new THREE.CircleGeometry(rDeck, 64));
    deckGeo.rotateX(-Math.PI * 0.5);
    applyPlanarDeckUvs(deckGeo);
    const deck = new THREE.Mesh(deckGeo, materials.deckMaterial);
    deck.receiveShadow = true;

    const innerTrim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(rDeck + 0.05, 0.045, 6, 64)),
      materials.obsidianTrim,
    );
    innerTrim.rotation.x = Math.PI * 0.5;
    innerTrim.position.y = 0.025;

    const outerSkirt = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(rDeck + 0.80, 0.14, 6, 64)),
      materials.brushedMetal,
    );
    outerSkirt.rotation.x = Math.PI * 0.5;
    outerSkirt.position.y = -0.09;

    circleGroup.add(plinth, deck, innerTrim, outerSkirt);

    const rRail = rDeck + 0.39; // 10.14
    const quadrantSpecs: readonly { segmentId: ArenaSegmentId; centerTheta: number }[] = [
      { segmentId: 'topRed', centerTheta: Math.PI * 0.5 },
      { segmentId: 'rightTeal', centerTheta: 0 },
      { segmentId: 'bottomBlue', centerTheta: -Math.PI * 0.5 },
      { segmentId: 'leftViolet', centerTheta: Math.PI },
    ];
    const span = Math.PI * 0.46;
    quadrantSpecs.forEach((q, idx) => {
      const start = q.centerTheta - span * 0.5;
      const matSet = materials.frameMaterials[q.segmentId];
      const core = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rRail, 0.06, 10, 64, span)),
        matSet.coreMat,
      );
      core.rotation.set(-Math.PI * 0.5, 0, start);
      core.position.y = 0.09;
      core.renderOrder = 0;

      const shell = new THREE.Mesh(
        trackGeo(createMineralTorusArcGeometry(rRail, 0.29, 20, 64, span)),
        matSet.fullShellMat,
      );
      shell.rotation.set(-Math.PI * 0.5, 0, start);
      shell.position.y = 0.09;
      shell.renderOrder = 10 + idx;

      const aura = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rRail, 0.44, 12, 28, span)),
        matSet.auraMat,
      );
      aura.rotation.set(-Math.PI * 0.5, 0, start);
      aura.position.y = 0.09;
      aura.renderOrder = 20 + idx;

      circleGroup.add(core, shell, aura);
      shellNodes.push({ shell, aura, matSet });
    });

    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI * 0.25 + (i * Math.PI) / 2;
      addCornerDatum(circleGroup, Math.cos(a) * rRail, -Math.sin(a) * rRail, a);
    }
  }
  circleGroup.visible = false;
  group.add(circleGroup);

  // --- 03: HEX PRISM (hexagon) ---
  const hexagonGroup = new THREE.Group();
  hexagonGroup.name = 'Chamber_Hexagon';
  {
    const hexPts = getArenaLogicalPolygon('hexagon');
    const plinth = new THREE.Mesh(
      trackGeo(createPolygonPlinthGeometry(hexPts, 0.46, 1.015)),
      materials.obsidianStructure,
    );
    plinth.position.y = -0.005;
    plinth.receiveShadow = true;

    const deck = new THREE.Mesh(
      trackGeo(createPolygonDeckGeometry(hexPts)),
      materials.deckMaterial,
    );
    deck.receiveShadow = true;

    const skirtRing = new THREE.Mesh(
      trackGeo(createPolygonPlinthGeometry(hexPts, 0.16, 1.09)),
      materials.brushedMetal,
    );
    skirtRing.position.y = -0.01;

    hexagonGroup.add(plinth, deck, skirtRing);

    const worldVerts = hexPts.map(p => new THREE.Vector2(logicalToWorldX(p.x), logicalToWorldZ(p.y)));
    // Edge indices around HEXAGON_VERTICES: 0-1 (LR Teal), 1-2 (Bot Blue), 2-3 (LL Green), 3-4 (UL Violet), 4-5 (Top Red), 5-0 (UR Amber)
    const hexEdgeColors: readonly ArenaSegmentId[] = [
      'rightTeal',
      'bottomBlue',
      'outerLeftGreen',
      'leftViolet',
      'topRed',
      'outerRightAmber',
    ];
    for (let i = 0; i < 6; i += 1) {
      const a = worldVerts[i];
      const b = worldVerts[(i + 1) % 6];
      addStraightRailBetween(hexagonGroup, a, b, 0.36, hexEdgeColors[i], i);
      const outScale = 1.045;
      addCornerDatum(hexagonGroup, a.x * outScale, a.y * outScale, (i * Math.PI) / 3);
    }
  }
  hexagonGroup.visible = false;
  group.add(hexagonGroup);

  // --- 04: DELTA APEX (triangle) ---
  const triangleGroup = new THREE.Group();
  triangleGroup.name = 'Chamber_Triangle';
  {
    const triPts = getArenaLogicalPolygon('triangle');
    const plinth = new THREE.Mesh(
      trackGeo(createPolygonPlinthGeometry(triPts, 0.46, 1.02)),
      materials.obsidianStructure,
    );
    plinth.position.y = -0.005;
    plinth.receiveShadow = true;

    const deck = new THREE.Mesh(
      trackGeo(createPolygonDeckGeometry(triPts)),
      materials.deckMaterial,
    );
    deck.receiveShadow = true;

    const skirtRing = new THREE.Mesh(
      trackGeo(createPolygonPlinthGeometry(triPts, 0.16, 1.11)),
      materials.brushedMetal,
    );
    skirtRing.position.y = -0.01;
    triangleGroup.add(plinth, deck, skirtRing);

    const worldVerts = triPts.map(p => new THREE.Vector2(logicalToWorldX(p.x), logicalToWorldZ(p.y)));
    // 0->1: right slope (Teal), 1->2: bottom base (Blue), 2->0: left slope (Violet)
    const triEdgeColors: readonly ArenaSegmentId[] = ['rightTeal', 'bottomBlue', 'leftViolet'];
    for (let i = 0; i < 3; i += 1) {
      const a = worldVerts[i];
      const b = worldVerts[(i + 1) % 3];
      addStraightRailBetween(triangleGroup, a, b, 0.38, triEdgeColors[i], i);
      const outDir = a.clone().normalize();
      addCornerDatum(triangleGroup, a.x + outDir.x * 0.48, a.y + outDir.y * 0.48, Math.atan2(outDir.x, outDir.y));
    }

    // Translucent Vermilion Red Apex Crystal Pylon above the north vertex
    const apexSet = materials.frameMaterials.topRed;
    const apexPos = new THREE.Vector3(worldVerts[0].x, 0.72, worldVerts[0].y - 0.52);
    const apexCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.42, 0)), apexSet.coreMat);
    apexCore.position.copy(apexPos);
    const apexShell = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.66, 0)), apexSet.fullShellMat);
    apexShell.position.copy(apexPos);
    apexShell.renderOrder = 14;
    const apexAura = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.84, 0)), apexSet.auraMat);
    apexAura.position.copy(apexPos);
    apexAura.renderOrder = 24;
    triangleGroup.add(apexCore, apexShell, apexAura);
    shellNodes.push({ shell: apexShell, aura: apexAura, matSet: apexSet });
  }
  triangleGroup.visible = false;
  group.add(triangleGroup);

  // --- 05: ELLIPSOID VAULT (ellipsoid) ---
  const ellipsoidGroup = new THREE.Group();
  ellipsoidGroup.name = 'Chamber_Ellipsoid';
  const ellipsoidRibs: THREE.Group[] = [];
  {
    const rx = ELLIPSOID_RX_LOGICAL * 0.025; // 9.80
    const rz = ELLIPSOID_RY_LOGICAL * 0.025; // 7.125

    const plinthGeo = trackGeo(new THREE.CylinderGeometry(1, 1.025, 0.46, 64));
    const plinth = new THREE.Mesh(plinthGeo, materials.obsidianStructure);
    plinth.scale.set(rx + 0.08, 1, rz + 0.08);
    plinth.position.y = -0.235;
    plinth.receiveShadow = true;

    const deckGeo = trackGeo(new THREE.CircleGeometry(1, 72));
    deckGeo.rotateX(-Math.PI * 0.5);
    applyPlanarDeckUvs(deckGeo, rx, rz);
    const deck = new THREE.Mesh(deckGeo, materials.deckMaterial);
    deck.scale.set(rx, 1, rz);
    deck.receiveShadow = true;

    const skirtGeo = trackGeo(new THREE.TorusGeometry(1, 0.015, 6, 72));
    const skirt = new THREE.Mesh(skirtGeo, materials.brushedMetal);
    skirt.rotation.x = Math.PI * 0.5;
    skirt.scale.set(rx + 0.72, rz + 0.72, 1.2);
    skirt.position.y = -0.09;

    ellipsoidGroup.add(plinth, deck, skirt);

    const railRx = rx + 0.36;
    const railRz = rz + 0.36;
    const quadSpecs: readonly { segmentId: ArenaSegmentId; startAngle: number; endAngle: number }[] = [
      { segmentId: 'rightTeal', startAngle: -Math.PI * 0.22, endAngle: Math.PI * 0.22 },
      { segmentId: 'topRed', startAngle: Math.PI * 0.28, endAngle: Math.PI * 0.72 },
      { segmentId: 'leftViolet', startAngle: Math.PI * 0.78, endAngle: Math.PI * 1.22 },
      { segmentId: 'bottomBlue', startAngle: Math.PI * 1.28, endAngle: Math.PI * 1.72 },
    ];
    quadSpecs.forEach((q, idx) => {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 12; s += 1) {
        const t = q.startAngle + (s / 12) * (q.endAngle - q.startAngle);
        pts.push(new THREE.Vector3(Math.cos(t) * railRx, 0.09, -Math.sin(t) * railRz));
      }
      addCurvedTubeSegment(ellipsoidGroup, pts, q.segmentId, 0.16, 0.29, 0.42, idx, 28);
    });

    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI * 0.25 + (i * Math.PI) / 2;
      addCornerDatum(ellipsoidGroup, Math.cos(a) * railRx, -Math.sin(a) * railRz, a);
    }

    // Sweeping elevated mineral vault meridian ribs framing far horizon above play deck
    const ribGroup = new THREE.Group();
    const ribPts1 = [
      new THREE.Vector3(-railRx - 0.6, 0.2, 0),
      new THREE.Vector3(-railRx * 0.55, 5.2, -railRz * 0.9),
      new THREE.Vector3(0, 6.8, -railRz * 1.15),
      new THREE.Vector3(railRx * 0.55, 5.2, -railRz * 0.9),
      new THREE.Vector3(railRx + 0.6, 0.2, 0),
    ];
    addCurvedTubeSegment(ribGroup, ribPts1, 'outerLeftGreen', 0.12, 0.23, 0.34, 4, 36);
    const ribPts2 = [
      new THREE.Vector3(-railRx * 0.85, -0.4, -railRz * 0.55),
      new THREE.Vector3(-railRx * 0.35, 3.8, -railRz * 1.25),
      new THREE.Vector3(0, 4.9, -railRz * 1.38),
      new THREE.Vector3(railRx * 0.35, 3.8, -railRz * 1.25),
      new THREE.Vector3(railRx * 0.85, -0.4, -railRz * 0.55),
    ];
    addCurvedTubeSegment(ribGroup, ribPts2, 'outerRightAmber', 0.11, 0.21, 0.32, 5, 36);
    ellipsoidGroup.add(ribGroup);
    ellipsoidRibs.push(ribGroup);
  }
  ellipsoidGroup.visible = false;
  group.add(ellipsoidGroup);

  // --- 06: VORTEX CONE (cone) ---
  const coneGroup = new THREE.Group();
  coneGroup.name = 'Chamber_Cone';
  let coneSpireGroup: THREE.Group | null = null;
  {
    const rDeck = CONE_RADIUS_LOGICAL * 0.025; // 9.55
    const topLip = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rDeck + 0.05, rDeck * 0.94, 0.28, 64)),
      materials.obsidianStructure,
    );
    topLip.position.y = -0.145;
    topLip.receiveShadow = true;

    const deckGeo = trackGeo(new THREE.CircleGeometry(rDeck, 64));
    deckGeo.rotateX(-Math.PI * 0.5);
    applyPlanarDeckUvs(deckGeo);
    const deck = new THREE.Mesh(deckGeo, materials.deckMaterial);
    deck.receiveShadow = true;
    coneGroup.add(topLip, deck);

    // Upper rim 4-colour translucent collar
    const rRim = rDeck + 0.34;
    const coneQuads: readonly { segmentId: ArenaSegmentId; centerTheta: number }[] = [
      { segmentId: 'topRed', centerTheta: Math.PI * 0.5 },
      { segmentId: 'rightTeal', centerTheta: 0 },
      { segmentId: 'bottomBlue', centerTheta: -Math.PI * 0.5 },
      { segmentId: 'leftViolet', centerTheta: Math.PI },
    ];
    const span = Math.PI * 0.45;
    coneQuads.forEach((q, idx) => {
      const start = q.centerTheta - span * 0.5;
      const matSet = materials.frameMaterials[q.segmentId];
      const core = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rRim, 0.06, 10, 64, span)),
        matSet.coreMat,
      );
      core.rotation.set(-Math.PI * 0.5, 0, start);
      core.position.y = 0.08;
      core.renderOrder = 0;

      const shell = new THREE.Mesh(
        trackGeo(createMineralTorusArcGeometry(rRim, 0.28, 20, 64, span)),
        matSet.fullShellMat,
      );
      shell.rotation.set(-Math.PI * 0.5, 0, start);
      shell.position.y = 0.08;
      shell.renderOrder = 10 + idx;

      const aura = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rRim, 0.42, 12, 28, span)),
        matSet.auraMat,
      );
      aura.rotation.set(-Math.PI * 0.5, 0, start);
      aura.position.y = 0.08;
      aura.renderOrder = 20 + idx;

      coneGroup.add(core, shell, aura);
      shellNodes.push({ shell, aura, matSet });
    });

    // Stepped descending concentric funnel rings plunging under the circular deck
    const tierColors: readonly ArenaSegmentId[] = [
      'leftViolet',
      'outerLeftGreen',
      'rightTeal',
      'outerRightAmber',
      'bottomBlue',
    ];
    for (let t = 0; t < 5; t += 1) {
      const frac = (t + 1) / 5;
      const tierR = rDeck * (1 - frac * 0.68);
      const tierY = -0.8 - frac * 7.8;
      const ringMatSet = materials.frameMaterials[tierColors[t]];
      const ringGeo = trackGeo(new THREE.TorusGeometry(tierR, 0.07 - t * 0.006, 10, 72));
      const tierRing = new THREE.Mesh(ringGeo, ringMatSet.coreMat);
      tierRing.rotation.x = Math.PI * 0.5;
      tierRing.position.y = tierY;

      const tierShell = new THREE.Mesh(
        trackGeo(createMineralTorusArcGeometry(tierR, 0.28 - t * 0.02, 12, 48, Math.PI * 2)),
        ringMatSet.fullShellMat,
      );
      tierShell.rotation.x = Math.PI * 0.5;
      tierShell.position.y = tierY;
      tierShell.renderOrder = 10 + t;

      shellNodes.push({ shell: tierShell, matSet: ringMatSet });
      coneGroup.add(tierRing, tierShell);
    }

    // 6 radial flare ribs projecting cleanly outward outside rim
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const rib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 0.22, 4.6)),
        materials.brushedMetal,
      );
      const dist = rRim + 2.3;
      rib.position.set(Math.cos(a) * dist, -0.18, Math.sin(a) * dist);
      rib.rotation.y = -a + Math.PI * 0.5;
      coneGroup.add(rib);

      addCornerDatum(coneGroup, Math.cos(a) * rRim, Math.sin(a) * rRim, -a);
    }

    // Rotating glowing vortex apex cone at bottom of caldera
    coneSpireGroup = new THREE.Group();
    coneSpireGroup.position.set(0, -9.2, 0);
    const spire = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.15, 2.8, 6)),
      materials.violetAccentMat,
    );
    spire.rotation.x = Math.PI;
    coneSpireGroup.add(spire);
    coneGroup.add(coneSpireGroup);
  }
  coneGroup.visible = false;
  group.add(coneGroup);

  const shapeGroups: Record<ArenaShapeId, THREE.Group> = {
    square: squareArenaGroup,
    circle: circleGroup,
    hexagon: hexagonGroup,
    triangle: triangleGroup,
    ellipsoid: ellipsoidGroup,
    cone: coneGroup,
  };

  let activeShape: ArenaShapeId = 'square';
  let activePerfMode: PerfMode = 'full';

  const setShape = (shape: ArenaShapeId) => {
    activeShape = shape;
    (Object.keys(shapeGroups) as ArenaShapeId[]).forEach(id => {
      shapeGroups[id].visible = id === shape;
    });
  };

  const applyPerfMode = (mode: PerfMode) => {
    activePerfMode = mode;
    for (const node of shellNodes) {
      node.shell.material = mode === 'full' ? node.matSet.fullShellMat : node.matSet.perfShellMat;
      if (node.aura) {
        node.aura.visible = mode === 'full';
      }
    }
  };

  const update = (timeSec: number, escalation: number) => {
    if (activeShape === 'cone' && coneSpireGroup) {
      coneSpireGroup.rotation.y = timeSec * (0.8 + escalation * 2.2);
    }
    if (activeShape === 'ellipsoid' && activePerfMode === 'full') {
      for (const rib of ellipsoidRibs) {
        rib.position.y = Math.sin(timeSec * 1.1) * (0.12 + escalation * 0.25);
      }
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
  };

  return {
    group,
    setShape,
    applyPerfMode,
    update,
    dispose,
  };
}
