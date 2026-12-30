import * as THREE from 'three';

export const FRAME_CURB_WIDTH = 0.62;
export const FRAME_CURB_HEIGHT = 0.26;
export const FRAME_OFFSET = 10.39;
export const CORNER_CAP_INNER_FACE = 9.91;
export const CORNER_CAP_OUTER_FACE = 10.87;
export const FRAME_BAR_SPAN = 19.88;

export const RING2_RADIUS = 18.9;
export const RING2_TILT_X = 0.18;
export const RING2_TILT_Z = -0.14;
export const RING2_ARC_OSC_AMP = 0.08;
export const RING2_ARC_OSC_FREQ = 0.55;

export const TOP_RED_SPILL_WEIGHT = 0.13;
export const SIDE_SPILL_WEIGHT = 0.26;

export interface RingArcSpec {
  readonly startTheta: number;
  readonly arcLength: number;
}

/**
 * Maps an analog clock hour (12 at top -Z, 3 at right +X, 6 at bottom +Z, 9 at left -X)
 * to TorusGeometry angle theta such that rotation.set(-Math.PI / 2, 0, startTheta) places
 * angle theta at world (R * cos(theta), 0, -R * sin(theta)).
 */
export function clockToTheta(hour: number): number {
  const raw = Math.PI * 0.5 - (Math.PI / 6) * hour;
  const twoPi = Math.PI * 2;
  return ((((raw + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
}

export const RING2_ARCS: {
  readonly outerLeftGreen: RingArcSpec;
  readonly outerRightAmber: RingArcSpec;
} = {
  // 9:45 -> 7:15 o'clock (left flank framed cleanly inside 1920x1080)
  outerLeftGreen: {
    startTheta: clockToTheta(9.75),
    arcLength: (75 * Math.PI) / 180,
  },
  // 4:05 -> 1:35 o'clock (right flank framed cleanly inside 1920x1080)
  outerRightAmber: {
    startTheta: clockToTheta(4.08),
    arcLength: (75 * Math.PI) / 180,
  },
} as const;

const _tmpVec = new THREE.Vector3();
const _tmpQuatOsc = new THREE.Quaternion();
const _tmpQuatPlane = new THREE.Quaternion();
const _tmpEulerPlane = new THREE.Euler(0, 0, 0, 'XYZ');
const _yAxis = new THREE.Vector3(0, 1, 0);

/**
 * Computes the world-space centroid of a Ring 2 arc nested under
 * ring2PlaneGroup (XYZ Euler tiltX, 0, tiltZ) -> ring2ColoredArcsGroup (Ry oscY).
 */
export function computeRingArcWorldCentroid(
  radius: number,
  startTheta: number,
  arcLength: number,
  oscY = 0,
  tiltX = RING2_TILT_X,
  tiltZ = RING2_TILT_Z,
): { x: number; y: number; z: number } {
  const halfArc = arcLength * 0.5;
  const midTheta = startTheta + halfArc;
  const centroidRadius = halfArc > 1e-5 ? radius * (Math.sin(halfArc) / halfArc) : radius;

  _tmpVec.set(
    Math.cos(midTheta) * centroidRadius,
    0,
    -Math.sin(midTheta) * centroidRadius,
  );
  _tmpQuatOsc.setFromAxisAngle(_yAxis, oscY);
  _tmpEulerPlane.set(tiltX, 0, tiltZ, 'XYZ');
  _tmpQuatPlane.setFromEuler(_tmpEulerPlane);

  _tmpVec.applyQuaternion(_tmpQuatOsc).applyQuaternion(_tmpQuatPlane);
  return { x: _tmpVec.x, y: _tmpVec.y, z: _tmpVec.z };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pure reference function matching the GLSL floor spill falloff shader.
 */
export function computeFloorSpillFalloff(
  distFromEdge: number,
  alongCoord: number,
  halfSpan = 10,
  weight = SIDE_SPILL_WEIGHT,
): number {
  const d = Math.max(0, distFromEdge);
  const distToCorner = Math.max(0, halfSpan - Math.abs(alongCoord));
  const cornerTaper = smoothstep(0, 1.35, distToCorner);
  return Math.exp(-d / 1.05) * cornerTaper * weight;
}

/**
 * Builds a non-indexed chamfered octagonal-cross-section bar aligned along X
 * with flat normals and an `aEdge` attribute (1.0 on 45-degree bevels, 0.0 on broad flats).
 */
export function createChamferedBarGeometry(
  length: number,
  width: number,
  height: number,
  chamfer: number,
): THREE.BufferGeometry {
  const hx = length * 0.5;
  const hy = height * 0.5;
  const hz = width * 0.5;
  const c = Math.min(chamfer, hy * 0.85, hz * 0.85);

  // Ordered along YZ perimeter so winding (A, D, C) / (A, C, B) yields outward normals
  const profile: readonly [number, number][] = [
    [hy, -hz + c],
    [hy, hz - c],
    [hy - c, hz],
    [-hy + c, hz],
    [-hy, hz - c],
    [-hy, -hz + c],
    [-hy + c, -hz],
    [hy - c, -hz],
  ];

  // Edge weight per face: chamfers (1,3,5,7) carry full luminous rim; flats carry mineral interior
  const faceEdgeWeight = [0.0, 1.0, 0.28, 1.0, 0.0, 1.0, 0.28, 1.0];

  const positions: number[] = [];
  const uvs: number[] = [];
  const edges: number[] = [];

  const pushVert = (x: number, y: number, z: number, u: number, v: number, edge: number) => {
    positions.push(x, y, z);
    uvs.push(u, v);
    edges.push(edge);
  };

  for (let i = 0; i < 8; i += 1) {
    const [y0, z0] = profile[i];
    const [y1, z1] = profile[(i + 1) % 8];
    const edgeW = faceEdgeWeight[i];
    const v0 = i / 8;
    const v1 = (i + 1) / 8;

    // Tri 1: (-hx,0), (-hx,1), (+hx,1)
    pushVert(-hx, y0, z0, 0, v0, edgeW);
    pushVert(-hx, y1, z1, 0, v1, edgeW);
    pushVert(hx, y1, z1, 1, v1, edgeW);

    // Tri 2: (-hx,0), (+hx,1), (+hx,0)
    pushVert(-hx, y0, z0, 0, v0, edgeW);
    pushVert(hx, y1, z1, 1, v1, edgeW);
    pushVert(hx, y0, z0, 1, v0, edgeW);
  }

  // End caps (+X and -X)
  for (let i = 0; i < 8; i += 1) {
    const [y0, z0] = profile[i];
    const [y1, z1] = profile[(i + 1) % 8];

    // +X cap (+X normal)
    pushVert(hx, 0, 0, 0.5, 0.5, 0.35);
    pushVert(hx, y0, z0, 1, 0, 0.35);
    pushVert(hx, y1, z1, 1, 1, 0.35);

    // -X cap (-X normal)
    pushVert(-hx, 0, 0, 0.5, 0.5, 0.35);
    pushVert(-hx, y1, z1, 0, 1, 0.35);
    pushVert(-hx, y0, z0, 0, 0, 0.35);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Wraps TorusGeometry with an `aEdge` attribute accentuating inner/outer horizontal
 * curvature rims and end-collar transitions while leaving the top belly translucent.
 */
export function createMineralTorusArcGeometry(
  radius: number,
  tube: number,
  radialSegments: number,
  tubularSegments: number,
  arc: number,
): THREE.BufferGeometry {
  const geo = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc);
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const edgeAttr = new Float32Array(normAttr.count);

  for (let i = 0; i < normAttr.count; i += 1) {
    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const radialHoriz = Math.min(1, Math.hypot(nx, ny));
    const rimFactor = Math.pow(radialHoriz, 1.65);

    const u = uvAttr.getX(i);
    const distFromEnd = Math.min(u, 1 - u);
    const endCapFactor = Math.pow(Math.max(0, 1 - distFromEnd * 14), 1.4) * 0.72;

    edgeAttr[i] = Math.min(1, Math.max(rimFactor, endCapFactor));
  }

  geo.setAttribute('aEdge', new THREE.BufferAttribute(edgeAttr, 1));
  return geo;
}

/**
 * Machined band ring in the XZ plane: rounded-rectangle cross-section swept around +Y.
 * Support points beside each rounded corner keep the broad faces flat under smooth normals.
 */
export function createBandRingGeometry(
  radius: number,
  width: number,
  height: number,
  bevel: number,
  segments = 128,
  thetaLength = Math.PI * 2,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const points: THREE.Vector2[] = [];
  const corners: readonly [number, number, number][] = [
    [hw - bevel, hh - bevel, 0],
    [-hw + bevel, hh - bevel, Math.PI * 0.5],
    [-hw + bevel, -hh + bevel, Math.PI],
    [hw - bevel, -hh + bevel, Math.PI * 1.5],
  ];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= 3; i += 1) {
      const a = start + (i / 3) * Math.PI * 0.5;
      points.push(new THREE.Vector2(radius + cx + Math.cos(a) * bevel, cy + Math.sin(a) * bevel));
    }
  }
  points.push(points[0].clone());
  return new THREE.LatheGeometry(points, segments, 0, thetaLength);
}
