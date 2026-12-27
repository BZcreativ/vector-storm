import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createChamferedBarGeometry,
  FRAME_BAR_SPAN,
  FRAME_CURB_HEIGHT,
  FRAME_CURB_WIDTH,
  FRAME_OFFSET,
} from './frameGeometryMath';
import type { StormMaterials, TranslucentSegmentMaterialSet } from './materials';
import { ARENA_HALF_WORLD, ARENA_SIZE_WORLD, type ArenaSegmentId, PALETTE, type PerfMode } from './palette';

export const GAMEPLAY_CAMERA = {
  fov: 38,
  position: new THREE.Vector3(0, 31.2, 23.4),
  target: new THREE.Vector3(0, -0.2, -1.0),
} as const;

export interface SharedArenaRig {
  arenaGroup: THREE.Group;
  lightingGroup: THREE.Group;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  ambientHemi: THREE.HemisphereLight;
  applyPerfMode: (mode: PerfMode) => void;
  dispose: () => void;
}

function createMergedFloorSpillGeometry(): THREE.BufferGeometry {
  const y = 0.005;
  const h = ARENA_HALF_WORLD;
  const d = 2.4;
  const inner = h - d;

  // Non-overlapping edge strips covering [-h, h] border without inner deck overdraw
  const rects: readonly [number, number, number, number][] = [
    [-h, h, -h, -inner], // Top (-Z)
    [-h, h, inner, h],   // Bottom (+Z)
    [-h, -inner, -inner, inner], // Left (-X)
    [inner, h, -inner, inner],   // Right (+X)
  ];

  const positions: number[] = [];
  for (const [x0, x1, z0, z1] of rects) {
    // Upward (+Y) CCW winding
    positions.push(
      x0, y, z0,
      x0, y, z1,
      x1, y, z1,
      x0, y, z0,
      x1, y, z1,
      x1, y, z0,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createSharedArenaAndLighting(materials: StormMaterials): SharedArenaRig {
  const arenaGroup = new THREE.Group();
  arenaGroup.name = 'SharedPlayableArena';

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // 1. Solid Obsidian deck base plinth (gives grounded shadow depth & blocks background bleed)
  const deckPlinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(ARENA_SIZE_WORLD + 0.16, 0.46, ARENA_SIZE_WORLD + 0.16)),
    materials.obsidianStructure,
  );
  deckPlinth.position.set(0, -0.235, 0);
  deckPlinth.receiveShadow = true;
  arenaGroup.add(deckPlinth);

  // 2. Exact y = 0 calibrated playable surface (20 x 20 -> 800 x 800 logical u)
  const playSurface = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(ARENA_SIZE_WORLD, ARENA_SIZE_WORLD)),
    materials.deckMaterial,
  );
  playSurface.rotation.x = -Math.PI * 0.5;
  playSurface.position.y = 0;
  playSurface.receiveShadow = true;
  arenaGroup.add(playSurface);

  // 3. Opus 5.5 refinement: 1px crisp Obsidian inner contrast hairline inside Porcelain curb
  const curbHalf = ARENA_HALF_WORLD;
  const trimThickness = 0.08;
  const trimHeight = 0.06;
  const innerTrimHoriz = trackGeo(new THREE.BoxGeometry(ARENA_SIZE_WORLD + trimThickness * 2, trimHeight, trimThickness));
  const innerTrimVert = trackGeo(new THREE.BoxGeometry(trimThickness, trimHeight, ARENA_SIZE_WORLD));

  const addTrim = (geo: THREE.BoxGeometry, x: number, z: number) => {
    const m = new THREE.Mesh(geo, materials.obsidianTrim);
    m.position.set(x, trimHeight * 0.5, z);
    arenaGroup.add(m);
  };
  addTrim(innerTrimHoriz, 0, -curbHalf - trimThickness * 0.5);
  addTrim(innerTrimHoriz, 0, curbHalf + trimThickness * 0.5);
  addTrim(innerTrimVert, -curbHalf - trimThickness * 0.5, 0);
  addTrim(innerTrimVert, curbHalf + trimThickness * 0.5, 0);

  // 4. Four Translucent Mineral Arena Frame Rails (exact 4-colour perimeter)
  const curbWidth = FRAME_CURB_WIDTH;
  const innerSpan = ARENA_SIZE_WORLD + trimThickness * 2;
  const outerSpan = innerSpan + curbWidth * 2;
  const offset = FRAME_OFFSET;

  const shellBarGeo = trackGeo(
    createChamferedBarGeometry(FRAME_BAR_SPAN, FRAME_CURB_WIDTH, FRAME_CURB_HEIGHT, 0.085),
  );
  const coreBarGeo = trackGeo(new THREE.BoxGeometry(FRAME_BAR_SPAN - 0.12, 0.08, 0.09));
  const auraBarGeo = trackGeo(
    createChamferedBarGeometry(FRAME_BAR_SPAN, FRAME_CURB_WIDTH + 0.28, FRAME_CURB_HEIGHT + 0.16, 0.13),
  );

  const frameNodes: {
    shell: THREE.Mesh;
    aura: THREE.Mesh;
    matSet: TranslucentSegmentMaterialSet;
  }[] = [];

  const addColoredRail = (
    name: string,
    segmentId: ArenaSegmentId,
    x: number,
    z: number,
    rotY: number,
    renderIdx: number,
  ) => {
    const matSet = materials.frameMaterials[segmentId];
    const railGroup = new THREE.Group();
    railGroup.name = name;
    railGroup.position.set(x, 0.09, z);
    railGroup.rotation.y = rotY;

    const core = new THREE.Mesh(coreBarGeo, matSet.coreMat);
    core.castShadow = true;
    core.receiveShadow = true;
    core.renderOrder = 0;

    const shell = new THREE.Mesh(shellBarGeo, matSet.fullShellMat);
    shell.castShadow = false;
    shell.receiveShadow = false;
    shell.renderOrder = 10 + renderIdx;

    const aura = new THREE.Mesh(auraBarGeo, matSet.auraMat);
    aura.castShadow = false;
    aura.receiveShadow = false;
    aura.renderOrder = 20 + renderIdx;

    railGroup.add(core, shell, aura);
    arenaGroup.add(railGroup);
    frameNodes.push({ shell, aura, matSet });
  };

  addColoredRail('FrameTopRed', 'topRed', 0, -offset, 0, 0);
  addColoredRail('FrameBottomBlue', 'bottomBlue', 0, offset, 0, 1);
  addColoredRail('FrameLeftViolet', 'leftViolet', -offset, 0, Math.PI * 0.5, 2);
  addColoredRail('FrameRightTeal', 'rightTeal', offset, 0, Math.PI * 0.5, 3);

  // Subtle inward floor light spill along deck perimeter (1 merged mesh, 8 tris)
  const floorSpillMesh = new THREE.Mesh(
    trackGeo(createMergedFloorSpillGeometry()),
    materials.floorSpillMat,
  );
  floorSpillMesh.name = 'FrameFloorSpill';
  floorSpillMesh.castShadow = false;
  floorSpillMesh.receiveShadow = false;
  floorSpillMesh.renderOrder = 1;
  arenaGroup.add(floorSpillMesh);

  // Sculptural corner chamfered Porcelain datum caps + outer Obsidian under-step
  const cornerCapGeo = trackGeo(new RoundedBoxGeometry(0.96, 0.34, 0.96, 3, 0.07));
  const cornerInlayGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.37, 0.38));
  const cornerNotchGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.39, 0.14));
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;

  for (const [cx, cz] of corners) {
    const cap = new THREE.Mesh(cornerCapGeo, materials.porcelainFrame);
    cap.position.set(cx * offset, 0.09, cz * offset);
    cap.castShadow = true;
    cap.receiveShadow = true;
    arenaGroup.add(cap);

    const inlay = new THREE.Mesh(cornerInlayGeo, materials.brushedMetal);
    inlay.position.set(cx * offset, 0.09, cz * offset);
    arenaGroup.add(inlay);

    const notch = new THREE.Mesh(cornerNotchGeo, materials.amberEmissive);
    notch.position.set(cx * offset, 0.09, cz * offset);
    arenaGroup.add(notch);
  }

  // Stepped brushed-metal outer bezel skirt under the Porcelain curb for depth separation
  const skirtOut = outerSpan + 0.44;
  const skirtH = trackGeo(new THREE.BoxGeometry(skirtOut, 0.16, 0.24));
  const skirtV = trackGeo(new THREE.BoxGeometry(0.24, 0.16, outerSpan));
  const skirtOffset = offset + curbWidth * 0.5 + 0.11;
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(skirtH, materials.brushedMetal);
    sh.position.set(0, -0.09, s * skirtOffset);
    arenaGroup.add(sh);
    const sv = new THREE.Mesh(skirtV, materials.brushedMetal);
    sv.position.set(s * skirtOffset, -0.09, 0);
    arenaGroup.add(sv);
  }

  // 5. Shared Lighting Rig (bright, crisp hall contrast; identical across A, B, C)
  const lightingGroup = new THREE.Group();
  lightingGroup.name = 'SharedLighting';

  const ambientHemi = new THREE.HemisphereLight(PALETTE.PORCELAIN, 0x1e2533, 0.85);
  lightingGroup.add(ambientHemi);

  // Key light positioned overhead + slightly rear-left matching PMREM softbox
  const keyLight = new THREE.DirectionalLight(0xf6f0e4, 2.35);
  keyLight.position.set(-10, 28, 16);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 6;
  keyLight.shadow.camera.far = 65;
  const sBound = 16;
  keyLight.shadow.camera.left = -sBound;
  keyLight.shadow.camera.right = sBound;
  keyLight.shadow.camera.top = sBound;
  keyLight.shadow.camera.bottom = -sBound;
  keyLight.shadow.bias = -0.0004;
  lightingGroup.add(keyLight);

  // Mineral Violet back-right architectural rim light to separate Porcelain & Metal silhouettes
  const rimLight = new THREE.DirectionalLight(PALETTE.MINERAL_VIOLET, 1.05);
  rimLight.position.set(16, 14, -18);
  lightingGroup.add(rimLight);

  // Warm Porcelain low bounce fill from opposite edge so deep Obsidian chamfers hold form
  const fillLight = new THREE.DirectionalLight(PALETTE.PORCELAIN, 0.55);
  fillLight.position.set(-18, 7, -10);
  lightingGroup.add(fillLight);

  const applyPerfMode = (mode: PerfMode) => {
    keyLight.castShadow = mode === 'full';
    for (const node of frameNodes) {
      node.shell.material = mode === 'full' ? node.matSet.fullShellMat : node.matSet.perfShellMat;
      node.aura.visible = mode === 'full';
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
  };

  return {
    arenaGroup,
    lightingGroup,
    keyLight,
    rimLight,
    ambientHemi,
    applyPerfMode,
    dispose,
  };
}
