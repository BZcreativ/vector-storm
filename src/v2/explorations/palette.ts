export const PALETTE = {
  OBSIDIAN: 0x11151b,
  OBSIDIAN_DECK: 0x171d26,
  OBSIDIAN_DEEP: 0x0b0e13,
  PORCELAIN: 0xe8e3d8,
  PORCELAIN_BRIGHT: 0xf2ede3,
  BRUSHED_METAL: 0x2a3342,
  VOLT_LIME: 0xd4f36a,
  VERMILION: 0xff654e,
  MINERAL_VIOLET: 0xa99bcb,
  AMBER: 0xe9b85c,
} as const;

export const PALETTE_HEX = {
  OBSIDIAN: '#11151B',
  PORCELAIN: '#E8E3D8',
  VOLT_LIME: '#D4F36A',
  VERMILION: '#FF654E',
  MINERAL_VIOLET: '#A99BCB',
  AMBER: '#E9B85C',
} as const;

export type ArenaSegmentId =
  | 'topRed'
  | 'leftViolet'
  | 'rightTeal'
  | 'bottomBlue'
  | 'outerLeftGreen'
  | 'outerRightAmber';

export const ARENA_FRAME_PALETTE: Record<ArenaSegmentId, number> = {
  topRed: 0xff3b30,
  leftViolet: 0xa855f7,
  rightTeal: 0x20d6c7,
  bottomBlue: 0x315bff,
  outerLeftGreen: 0x20e878,
  outerRightAmber: 0xff8a24,
} as const;

export const ARENA_FRAME_PALETTE_HEX: Record<ArenaSegmentId, string> = {
  topRed: '#FF3B30',
  leftViolet: '#A855F7',
  rightTeal: '#20D6C7',
  bottomBlue: '#315BFF',
  outerLeftGreen: '#20E878',
  outerRightAmber: '#FF8A24',
} as const;

export type ConceptId = 'field' | 'membrane' | 'instrument';
export type ViewId = 'empty' | 'player' | 'sweep' | 'pulse' | 'crossfire' | 'escalation';
export type PerfMode = 'full' | 'perf';

/** Logical v1 arena is 800x800 units; 3D deck spans [-10, +10] on X and Z at y = 0. */
export const ARENA_LOGICAL_SIZE = 800;
export const ARENA_HALF_WORLD = 10;
export const ARENA_SIZE_WORLD = 20;
export const WORLD_UNITS_PER_LOGICAL = ARENA_SIZE_WORLD / ARENA_LOGICAL_SIZE; // 0.025

/** 8 u player hurtbox -> 0.20 world units; 26 u graze outer ring -> 0.65 world units. */
export const HURTBOX_RADIUS_WORLD = 8 * WORLD_UNITS_PER_LOGICAL;
export const GRAZE_RADIUS_WORLD = 26 * WORLD_UNITS_PER_LOGICAL;

export function logicalToWorldX(logicalX: number): number {
  return (logicalX - ARENA_LOGICAL_SIZE * 0.5) * WORLD_UNITS_PER_LOGICAL;
}

export function logicalToWorldZ(logicalY: number): number {
  return (logicalY - ARENA_LOGICAL_SIZE * 0.5) * WORLD_UNITS_PER_LOGICAL;
}

export const CONCEPT_LABELS: Record<ConceptId, { code: string; title: string; subtitle: string }> = {
  field: {
    code: 'A',
    title: 'THE FRAGMENTED FIELD',
    subtitle: 'Monumental Porcelain Slabs & Fractured Concentric Arches',
  },
  membrane: {
    code: 'B',
    title: 'THE LIVING MEMBRANE',
    subtitle: 'Translucent Hyperbolic Surfaces & Tensioned Filaments',
  },
  instrument: {
    code: 'C',
    title: 'THE SPATIAL INSTRUMENT',
    subtitle: 'Counter-Rotating Gimbal Rings, Gyroscopic Core & A/B Accents',
  },
};
