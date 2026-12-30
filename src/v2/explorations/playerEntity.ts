import * as THREE from 'three';
import type {StormMaterials} from './materials';
import {GRAZE_RADIUS_WORLD, HURTBOX_RADIUS_WORLD, PALETTE, type PerfMode} from './palette';

export interface PlayerSyncState {
  shields: number;
  isDashing: boolean;
  invulnFlicker: boolean;
  dashReadyRatio: number; // 0..1 (1 = ready)
  dirX: number;
  dirY: number;
  velX?: number;
  velY?: number;
  worldX?: number;
  worldZ?: number;
}

export interface PlayerEntityRig {
  group: THREE.Group;
  update: (timeSec: number, perfMode: PerfMode, sync?: PlayerSyncState) => void;
  dispose: () => void;
}

/**
 * Original asymmetrical geometric energy entity:
 * - Sculpted faceted LatheGeometry wedge shroud + offset leading Porcelain fin (not a spacecraft/humanoid)
 * - Unlit Volt Lime core + Fresnel mineral rim
 * - Exact y = 0 grounded hurtbox (0.20 = 8 u) & graze (0.65 = 26 u) telemetry footprint
 * - 3 staggered orbital shield arcs & folded spatial dash wake planes
 */
export function createPlayerEntity(materials: StormMaterials): PlayerEntityRig {
  const group = new THREE.Group();
  group.name = 'PlayerEntity';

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

  // --- Exact y = 0 Grounded Gameplay Footprint (never obscured) ---
  const contrastDisk = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(GRAZE_RADIUS_WORLD * 1.12, 48)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: PALETTE.OBSIDIAN_DEEP,
        transparent: true,
        opacity: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
  );
  contrastDisk.rotation.x = -Math.PI * 0.5;
  contrastDisk.position.y = 0.012;
  group.add(contrastDisk);

  // Outer 26 u Graze calibration ring
  const grazeRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(GRAZE_RADIUS_WORLD - 0.032, GRAZE_RADIUS_WORLD, 48)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: PALETTE.PORCELAIN,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ),
  );
  grazeRing.rotation.x = -Math.PI * 0.5;
  grazeRing.position.y = 0.018;
  group.add(grazeRing);

  // Inner exact 8 u Hurtbox core dot
  const hurtboxPip = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(HURTBOX_RADIUS_WORLD, 28)),
    materials.voltCoreMat,
  );
  hurtboxPip.rotation.x = -Math.PI * 0.5;
  hurtboxPip.position.y = 0.025;
  group.add(hurtboxPip);

  // --- Spatial Dash Wake (folded translucent planes trailing behind -Z local) ---
  const wakeGroup = new THREE.Group();
  const wakeMat = materials.createFresnelMaterial({
    baseColor: PALETTE.MINERAL_VIOLET,
    rimColor: PALETTE.VOLT_LIME,
    opacity: 0.55,
    fresnelPower: 2.0,
    additive: false,
  });
  const wakeGeo = trackGeo(new THREE.BufferGeometry());
  const wakePositions = new Float32Array([
    0, 0.35, -0.35,
    -0.55, 0.08, -2.4,
    0.1, 0.78, -1.75,
  ]);
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePositions, 3));
  wakeGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0.5, 1]), 2));
  wakeGeo.computeVertexNormals();

  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(wakeGeo, wakeMat);
    fin.rotation.z = (i - 1) * 0.42;
    fin.position.set((i - 1) * 0.14, 0.2 + i * 0.08, -i * 0.45);
    fin.scale.setScalar(1 - i * 0.16);
    wakeGroup.add(fin);
  }
  group.add(wakeGroup);

  // --- Sculpted Entity Body (moves/tilts cleanly along heading) ---
  const body = new THREE.Group();
  body.position.y = 0.66;
  group.add(body);

  // Faceted asymmetrical Obsidian base cradle + open Porcelain asymmetric collar (leaves top Volt Lime core open!)
  const lathePts = [
    new THREE.Vector2(0.12, -0.3),
    new THREE.Vector2(0.56, -0.14),
    new THREE.Vector2(0.62, 0.04),
    new THREE.Vector2(0.36, 0.12),
  ];
  const shroudGeo = trackGeo(new THREE.LatheGeometry(lathePts, 5));
  const shroudMesh = new THREE.Mesh(shroudGeo, materials.obsidianStructure);
  shroudMesh.scale.set(0.92, 1.0, 1.2);
  shroudMesh.rotation.x = 0.16;
  shroudMesh.castShadow = true;
  body.add(shroudMesh);

  // Offset Porcelain asymmetrical cowl + forward directional needle crest (wraps flanks, never covers top core)
  const cowlGeo = trackGeo(new THREE.ConeGeometry(0.34, 1.15, 4));
  const leftCowl = new THREE.Mesh(cowlGeo, materials.porcelainFrame);
  leftCowl.rotation.x = Math.PI * 0.52;
  leftCowl.rotation.z = 0.36;
  leftCowl.position.set(-0.34, 0.06, 0.24);
  leftCowl.scale.set(0.5, 1.0, 0.65);
  leftCowl.castShadow = true;
  body.add(leftCowl);

  const rightFinGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.34, 0.94));
  const rightFin = new THREE.Mesh(rightFinGeo, materials.porcelainMatte);
  rightFin.position.set(0.4, 0.04, -0.04);
  rightFin.rotation.set(-0.2, -0.18, -0.45);
  rightFin.castShadow = true;
  body.add(rightFin);

  // Luminous open Volt Lime octahedral crown rising cleanly above shroud for instant 10ft booth pop
  const coreGeo = trackGeo(new THREE.OctahedronGeometry(0.34, 0));
  const coreMesh = new THREE.Mesh(coreGeo, materials.voltCoreMat);
  coreMesh.position.set(0, 0.22, 0.08);
  coreMesh.scale.set(0.96, 1.18, 1.12);
  body.add(coreMesh);

  // Core draws over beams so the player never loses the ship
  coreMesh.renderOrder = 60;

  // Fresnel rim mantle wrapping core
  const mantleMat = materials.createFresnelMaterial({
    baseColor: PALETTE.VOLT_LIME,
    rimColor: PALETTE.PORCELAIN,
    opacity: 0.78,
    fresnelPower: 2.6,
  });
  const mantleMesh = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.48, 1)), mantleMat);
  mantleMesh.position.copy(coreMesh.position);
  body.add(mantleMesh);

  // Local subtle Volt Lime deck pool light (active in full mode)
  const coreLight = new THREE.PointLight(PALETTE.VOLT_LIME, 2.4, 6.5, 1.8);
  coreLight.position.set(0, 0.58, 0.08);
  group.add(coreLight);

  // 3 segmented Mineral Violet / Porcelain orbital shield arcs (represent 3 shields)
  const shieldGroup = new THREE.Group();
  shieldGroup.position.y = 0.65;
  group.add(shieldGroup);

  const arcGeo = trackGeo(new THREE.TorusGeometry(0.82, 0.036, 8, 24, Math.PI * 0.44));
  const shieldArcs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const arc = new THREE.Mesh(arcGeo, materials.violetAccentMat);
    arc.rotation.x = Math.PI * 0.5 + (i - 1) * 0.22;
    arc.rotation.z = (i * Math.PI * 2) / 3;
    shieldGroup.add(arc);
    shieldArcs.push(arc);
  }

  // Dash cooldown sweep ring flush on y = 0.02 (outside graze ring)
  const cooldownSegments = 24;
  const cdArcGroup = new THREE.Group();
  cdArcGroup.position.y = 0.022;
  group.add(cdArcGroup);
  const cdSegGeo = trackGeo(
    new THREE.RingGeometry(
      GRAZE_RADIUS_WORLD + 0.07,
      GRAZE_RADIUS_WORLD + 0.14,
      4,
      1,
      0,
      (Math.PI * 2) / cooldownSegments - 0.04,
    ),
  );
  const cdReadyMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.VOLT_LIME,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const cdChargingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: PALETTE.AMBER,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const cdSegs: THREE.Mesh[] = [];
  for (let i = 0; i < cooldownSegments; i += 1) {
    const seg = new THREE.Mesh(cdSegGeo, cdReadyMat);
    seg.rotation.x = -Math.PI * 0.5;
    seg.rotation.z = (i / cooldownSegments) * Math.PI * 2;
    cdArcGroup.add(seg);
    cdSegs.push(seg);
  }

  // Pre-allocated 12-slot dash ink streak ring buffer on y = 0.014 (shows steering to spectators 3m away)
  const streakCount = 12;
  const streakParent = new THREE.Group();
  streakParent.name = 'DashInkStreaks';
  const streakGeo = trackGeo(new THREE.PlaneGeometry(0.24, 0.72));
  const streakMats: THREE.MeshBasicMaterial[] = [];
  const streakMeshes: THREE.Mesh[] = [];
  const streakLives = new Float32Array(streakCount);
  let streakHead = 0;
  let lastStreakX = 0;
  let lastStreakZ = 0;
  let streakSeeded = false;

  for (let i = 0; i < streakCount; i++) {
    const sMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? PALETTE.PORCELAIN : PALETTE.VOLT_LIME,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    const sMesh = new THREE.Mesh(streakGeo, sMat);
    sMesh.rotation.x = -Math.PI * 0.5;
    sMesh.visible = false;
    streakParent.add(sMesh);
    streakMats.push(sMat);
    streakMeshes.push(sMesh);
  }

  // Oriented toward forward-right diagonal so asymmetrical form reads clearly from gameplay cam
  group.rotation.y = Math.PI * 0.22;

  const update = (timeSec: number, perfMode: PerfMode, sync?: PlayerSyncState) => {
    body.position.y = 0.66 + Math.sin(timeSec * 3.2) * 0.04;
    coreMesh.rotation.y = timeSec * 1.4;
    mantleMesh.rotation.y = -timeSec * 0.9;
    shieldGroup.rotation.y = timeSec * 1.15;
    for (let i = 0; i < shieldArcs.length; i++) {
      shieldArcs[i].rotation.x = Math.PI * 0.5 + Math.sin(timeSec * 1.6 + i * 2.1) * 0.22;
      shieldArcs[i].visible = sync ? i < sync.shields : true;
    }

    if (sync) {
      // Face logical movement direction (+Z local forward maps to (sin(yaw), cos(yaw)))
      if (Math.hypot(sync.dirX, sync.dirY) > 0.01) {
        group.rotation.y = Math.atan2(sync.dirX, sync.dirY);
      }

      // Visual-only velocity pitch & bank tilt
      const vx = sync.velX ?? 0;
      const vz = sync.velY ?? 0;
      const speed = Math.hypot(vx, vz);
      const bankPitch = Math.min(0.28, speed * 0.018);
      body.rotation.x += (bankPitch - body.rotation.x) * 0.22;
      body.rotation.z += ((sync.dirX * vz - sync.dirY * vx) * 0.025 - body.rotation.z) * 0.2;

      wakeGroup.visible = sync.isDashing;
      body.visible = !sync.invulnFlicker || Math.floor(timeSec * 20) % 2 === 0;
      const litCount = Math.round(Math.min(1, Math.max(0, sync.dashReadyRatio)) * cooldownSegments);
      const isReady = sync.dashReadyRatio >= 0.999;
      for (let i = 0; i < cooldownSegments; i += 1) {
        cdSegs[i].visible = i < litCount;
        cdSegs[i].material = isReady ? cdReadyMat : cdChargingMat;
      }
      cdArcGroup.visible = true;

      // Update pre-allocated dash ink streak ring buffer in world parent if attached
      const wx = sync.worldX ?? group.position.x;
      const wz = sync.worldZ ?? group.position.z;
      if (!streakParent.parent && group.parent) {
        group.parent.add(streakParent);
      }
      if (!streakSeeded) {
        lastStreakX = wx;
        lastStreakZ = wz;
        streakSeeded = true;
      }
      const stepDist = Math.hypot(wx - lastStreakX, wz - lastStreakZ);
      if (perfMode === 'full' && (sync.isDashing || stepDist > 0.45) && stepDist > 0.14) {
        const idx = streakHead;
        streakHead = (streakHead + 1) % streakCount;
        const m = streakMeshes[idx];
        m.position.set(wx, 0.014, wz);
        m.rotation.set(-Math.PI * 0.5, 0, -Math.atan2(wx - lastStreakX, wz - lastStreakZ));
        m.scale.set(sync.isDashing ? 1.45 : 0.9, sync.isDashing ? 1.65 : 0.85, 1);
        streakLives[idx] = sync.isDashing ? 1.0 : 0.48;
        m.visible = true;
        lastStreakX = wx;
        lastStreakZ = wz;
      }
      for (let i = 0; i < streakCount; i++) {
        if (streakLives[i] > 0) {
          streakLives[i] = Math.max(0, streakLives[i] - 0.032);
          streakMats[i].opacity = streakLives[i] * 0.52;
          streakMeshes[i].visible = perfMode === 'full' && streakLives[i] > 0.02;
        }
      }
    } else {
      wakeGroup.visible = true;
      body.visible = true;
      body.rotation.set(0, 0, 0);
      cdArcGroup.visible = false;
      streakParent.visible = false;
    }

    coreLight.intensity = perfMode === 'perf' ? 0 : sync?.isDashing ? 3.2 : 2.2;
    mantleMesh.visible = perfMode === 'full';
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of localMaterials) m.dispose();
  };

  return { group, update, dispose };
}
