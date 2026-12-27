export type ArenaShapeId =
  | 'square'
  | 'circle'
  | 'hexagon'
  | 'triangle'
  | 'ellipsoid'
  | 'cone';

export interface ArenaShapeMeta {
  readonly id: ArenaShapeId;
  readonly code: string;
  readonly name: string;
  readonly subtitle: string;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export const ARENA_CENTER_LOGICAL = 400;
export const CIRCLE_RADIUS_LOGICAL = 390;
export const CONE_RADIUS_LOGICAL = 382;
export const ELLIPSOID_RX_LOGICAL = 392;
export const ELLIPSOID_RY_LOGICAL = 285;
export const HEXAGON_RADIUS_LOGICAL = 394;

export const ARENA_SHAPES: readonly ArenaShapeMeta[] = [
  {
    id: 'square',
    code: '01',
    name: 'SQUARE LOOM',
    subtitle: 'Classic 4-Rail Mineral Frame',
  },
  {
    id: 'circle',
    code: '02',
    name: 'ORBITAL RING',
    subtitle: 'Circular Concentric Chamber',
  },
  {
    id: 'hexagon',
    code: '03',
    name: 'HEX PRISM',
    subtitle: 'Six-Colour Hexagonal Deck',
  },
  {
    id: 'triangle',
    code: '04',
    name: 'DELTA APEX',
    subtitle: 'Tri-Edge High-Tension Spire',
  },
  {
    id: 'ellipsoid',
    code: '05',
    name: 'ELLIPSOID VAULT',
    subtitle: 'Wide Oval Meridian Dome',
  },
  {
    id: 'cone',
    code: '06',
    name: 'VORTEX CONE',
    subtitle: 'Suspended Caldera Funnel',
  },
] as const;

export function parseArenaShape(search: string): ArenaShapeId {
  const params = new URLSearchParams(search);
  const raw = params.get('arena')?.trim().toLowerCase();
  if (
    raw === 'square' ||
    raw === 'circle' ||
    raw === 'hexagon' ||
    raw === 'triangle' ||
    raw === 'ellipsoid' ||
    raw === 'cone'
  ) {
    return raw;
  }
  return 'square';
}

export function getArenaShapeMeta(shape: ArenaShapeId): ArenaShapeMeta {
  return ARENA_SHAPES.find(s => s.id === shape) ?? ARENA_SHAPES[0];
}

const HEXAGON_VERTICES: readonly Point2D[] = Array.from({ length: 6 }, (_, i) => {
  const angle = (i * Math.PI) / 3;
  return {
    x: ARENA_CENTER_LOGICAL + Math.cos(angle) * HEXAGON_RADIUS_LOGICAL,
    y: ARENA_CENTER_LOGICAL + Math.sin(angle) * HEXAGON_RADIUS_LOGICAL,
  };
});

const TRIANGLE_VERTICES: readonly Point2D[] = [
  { x: 400, y: 42 },
  { x: 744, y: 738 },
  { x: 56, y: 738 },
];

interface HalfPlaneEdge {
  readonly ax: number;
  readonly ay: number;
  readonly nx: number;
  readonly ny: number;
}

function buildHalfPlanes(verts: readonly Point2D[]): readonly HalfPlaneEdge[] {
  const edges: HalfPlaneEdge[] = [];
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    // Guarantee normal points inward toward ARENA_CENTER_LOGICAL
    if ((ARENA_CENTER_LOGICAL - a.x) * nx + (ARENA_CENTER_LOGICAL - a.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    edges.push({ ax: a.x, ay: a.y, nx, ny });
  }
  return edges;
}

const HEXAGON_PLANES = buildHalfPlanes(HEXAGON_VERTICES);
const TRIANGLE_PLANES = buildHalfPlanes(TRIANGLE_VERTICES);

export function getArenaLogicalPolygon(shape: 'hexagon' | 'triangle'): readonly Point2D[] {
  return shape === 'hexagon' ? HEXAGON_VERTICES : TRIANGLE_VERTICES;
}

export function isPointInsideArena(
  shape: ArenaShapeId,
  x: number,
  y: number,
  margin = 8,
): boolean {
  if (shape === 'square') {
    return x >= margin && x <= 800 - margin && y >= margin && y <= 800 - margin;
  }
  if (shape === 'circle' || shape === 'cone') {
    const maxR = (shape === 'circle' ? CIRCLE_RADIUS_LOGICAL : CONE_RADIUS_LOGICAL) - margin;
    return Math.hypot(x - ARENA_CENTER_LOGICAL, y - ARENA_CENTER_LOGICAL) <= maxR;
  }
  if (shape === 'ellipsoid') {
    const rx = ELLIPSOID_RX_LOGICAL - margin;
    const ry = ELLIPSOID_RY_LOGICAL - margin;
    return Math.hypot((x - ARENA_CENTER_LOGICAL) / rx, (y - ARENA_CENTER_LOGICAL) / ry) <= 1;
  }
  const planes = shape === 'hexagon' ? HEXAGON_PLANES : TRIANGLE_PLANES;
  for (const edge of planes) {
    if ((x - edge.ax) * edge.nx + (y - edge.ay) * edge.ny < margin) {
      return false;
    }
  }
  return true;
}

export function clampPointToArena(
  shape: ArenaShapeId,
  x: number,
  y: number,
  margin = 8,
): { x: number; y: number } {
  if (shape === 'square') {
    return {
      x: Math.max(margin, Math.min(800 - margin, x)),
      y: Math.max(margin, Math.min(800 - margin, y)),
    };
  }
  if (shape === 'circle' || shape === 'cone') {
    const maxR = (shape === 'circle' ? CIRCLE_RADIUS_LOGICAL : CONE_RADIUS_LOGICAL) - margin;
    const dx = x - ARENA_CENTER_LOGICAL;
    const dy = y - ARENA_CENTER_LOGICAL;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxR || dist === 0) {
      return { x, y };
    }
    const scale = maxR / dist;
    return {
      x: ARENA_CENTER_LOGICAL + dx * scale,
      y: ARENA_CENTER_LOGICAL + dy * scale,
    };
  }
  if (shape === 'ellipsoid') {
    const rx = ELLIPSOID_RX_LOGICAL - margin;
    const ry = ELLIPSOID_RY_LOGICAL - margin;
    const dx = x - ARENA_CENTER_LOGICAL;
    const dy = y - ARENA_CENTER_LOGICAL;
    const norm = Math.hypot(dx / rx, dy / ry);
    if (norm <= 1 || norm === 0) {
      return { x, y };
    }
    return {
      x: ARENA_CENTER_LOGICAL + dx / norm,
      y: ARENA_CENTER_LOGICAL + dy / norm,
    };
  }
  const planes = shape === 'hexagon' ? HEXAGON_PLANES : TRIANGLE_PLANES;
  let px = x;
  let py = y;
  for (let pass = 0; pass < 24; pass += 1) {
    let maxPush = 0;
    for (const edge of planes) {
      const dist = (px - edge.ax) * edge.nx + (py - edge.ay) * edge.ny;
      if (dist < margin) {
        const push = margin - dist;
        px += push * edge.nx;
        py += push * edge.ny;
        if (push > maxPush) {
          maxPush = push;
        }
      }
    }
    if (maxPush < 1e-6) {
      break;
    }
  }
  return { x: px, y: py };
}
