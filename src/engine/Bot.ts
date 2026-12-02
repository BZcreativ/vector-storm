import { distanceToRing, distanceToSegment } from './Collision';
import type { Hazard } from './Hazards';
import type { InputFrame, Simulation } from './Simulation';
import type { Vector2 } from './Vector';

export interface PerceivedHazard {
  kind: 'SWEEP_BEAM' | 'PULSE_RING' | 'CROSSFIRE_VECTOR';
  phase: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  centerX: number;
  centerY: number;
  radius: number;
  speed: number;
  maxRadius: number;
  remainingTelegraphMs: number;
}

export interface BotSnapshot {
  tick: number;
  playerX: number;
  playerY: number;
  dashCooldownMs: number;
  hazardCount: number;
  hazards: PerceivedHazard[];
}

export interface BotState {
  buffer: BotSnapshot[];
  head: number;
  count: number;
  biasAngle: number;
  biasTimerTicks: number;
  anchorPoint: Vector2;
  anchorInitialized: boolean;
}

const MAX_DELAY_TICKS = 32;
const CANDIDATES: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.70710678, 0.70710678],
  [-0.70710678, 0.70710678],
  [0.70710678, -0.70710678],
  [-0.70710678, -0.70710678],
];

function createEmptySnapshot(): BotSnapshot {
  const hazards: PerceivedHazard[] = [];
  for (let i = 0; i < 64; i += 1) {
    hazards.push({
      kind: 'SWEEP_BEAM',
      phase: 'INACTIVE',
      startX: 0,
      startY: 0,
      endX: 0,
      endY: 0,
      centerX: 0,
      centerY: 0,
      radius: 0,
      speed: 0,
      maxRadius: 0,
      remainingTelegraphMs: 0,
    });
  }
  return {
    tick: 0,
    playerX: 400,
    playerY: 400,
    dashCooldownMs: 0,
    hazardCount: 0,
    hazards,
  };
}

export function createBotState(): BotState {
  const buffer: BotSnapshot[] = [];
  for (let i = 0; i < MAX_DELAY_TICKS; i += 1) {
    buffer.push(createEmptySnapshot());
  }
  return {
    buffer,
    head: 0,
    count: 0,
    biasAngle: 0,
    biasTimerTicks: 0,
    anchorPoint: { x: 400, y: 400 },
    anchorInitialized: false,
  };
}

export function resetBotState(bot: BotState): void {
  bot.head = 0;
  bot.count = 0;
  bot.biasAngle = 0;
  bot.biasTimerTicks = 0;
  bot.anchorPoint.x = 400;
  bot.anchorPoint.y = 400;
  bot.anchorInitialized = false;
  for (const snap of bot.buffer) {
    snap.hazardCount = 0;
  }
}

function pushHazardSnapshot(hazard: Hazard, snap: BotSnapshot): void {
  if (hazard.kind === 'NONE' || hazard.phase === 'INACTIVE' || hazard.phase === 'FADE') {
    return;
  }
  const idx = snap.hazardCount;
  if (idx >= snap.hazards.length) {
    return;
  }
  const target = snap.hazards[idx];
  target.kind = hazard.kind;
  target.phase = hazard.phase;
  target.startX = hazard.start.x;
  target.startY = hazard.start.y;
  target.endX = hazard.end.x;
  target.endY = hazard.end.y;
  target.centerX = hazard.center.x;
  target.centerY = hazard.center.y;
  target.radius = hazard.radius;
  target.speed = hazard.speed;
  target.maxRadius = hazard.maxRadius;
  target.remainingTelegraphMs = hazard.phase === 'TELEGRAPH' ? Math.max(0, hazard.telegraphMs - hazard.elapsedMs) : 0;
  snap.hazardCount = idx + 1;
}

function evaluateTrajectoryDanger(
  startPos: Vector2,
  dx: number,
  dy: number,
  hazards: readonly PerceivedHazard[],
  hazardCount: number,
  anchor: Vector2,
  reactionDelaySec: number,
): { danger: number; imminentThreat: boolean } {
  let danger = 0;
  let imminentThreat = false;

  // Check future points along candidate direction (t = 0.06s, 0.16s, 0.28s)
  for (const horizon of [0.06, 0.16, 0.28]) {
    const px = Math.max(8, Math.min(792, startPos.x + dx * 340 * horizon));
    const py = Math.max(8, Math.min(792, startPos.y + dy * 340 * horizon));
    const pos = { x: px, y: py };

    const wallDist = Math.min(px - 8, 792 - px, py - 8, 792 - py);
    if (wallDist < 32) {
      danger += (32 - wallDist) * 2.5;
    }

    for (let hi = 0; hi < hazardCount; hi += 1) {
      const h = hazards[hi];
      if (h.kind === 'SWEEP_BEAM' || h.kind === 'CROSSFIRE_VECTOR') {
        const dist = distanceToSegment(pos, { x: h.startX, y: h.startY }, { x: h.endX, y: h.endY });
        const timeToLethal = Math.max(0, h.remainingTelegraphMs / 1000 - reactionDelaySec);
        if (dist <= 21) {
          if (h.phase === 'LETHAL' || timeToLethal <= horizon + 0.12) {
            if (horizon === 0.06) {
              imminentThreat = true;
            }
            danger += h.phase === 'LETHAL' ? 2000 : 1200;
          } else {
            danger += 350;
          }
        } else if (dist < 62) {
          const weight = h.phase === 'LETHAL' ? 8 : 5;
          danger += (62 - dist) * weight;
        }
      } else {
        const effectiveElapsed = Math.max(0, reactionDelaySec + horizon - h.remainingTelegraphMs / 1000);
        const predictedRadius = h.phase === 'LETHAL'
          ? Math.min(h.maxRadius, h.radius + h.speed * (reactionDelaySec + horizon))
          : Math.min(h.maxRadius, h.speed * effectiveElapsed);
        if (h.phase === 'LETHAL' || effectiveElapsed > 0) {
          const dist = distanceToRing(pos, { x: h.centerX, y: h.centerY }, predictedRadius);
          if (dist <= 17) {
            if (horizon === 0.06) {
              imminentThreat = true;
            }
            danger += 1600;
          } else if (dist < 54) {
            danger += (54 - dist) * 6;
          }
        }
      }
    }
  }

  // Slight habit bias toward anchor so Director detects realistic player habits
  const endPos = {
    x: Math.max(8, Math.min(792, startPos.x + dx * 48)),
    y: Math.max(8, Math.min(792, startPos.y + dy * 48)),
  };
  danger += Math.hypot(endPos.x - anchor.x, endPos.y - anchor.y) * 0.08;

  return { danger, imminentThreat };
}

export function stepBot(
  bot: BotState,
  simulation: Readonly<Simulation>,
  reactionDelayMs = 250,
): InputFrame {
  if (!bot.anchorInitialized) {
    bot.anchorInitialized = true;
    const roll = simulation.random();
    if (roll < 0.5) {
      bot.anchorPoint = { x: 400, y: 400 };
    } else if (roll < 0.85) {
      const corners: Vector2[] = [
        { x: 90, y: 90 },
        { x: 710, y: 90 },
        { x: 90, y: 710 },
        { x: 710, y: 710 },
      ];
      bot.anchorPoint = corners[Math.floor(simulation.random() * corners.length)];
    } else {
      bot.anchorPoint = { x: 400, y: 90 };
    }
  }

  const slot = bot.buffer[bot.head];
  slot.tick = simulation.runTicks;
  slot.playerX = simulation.player.position.x;
  slot.playerY = simulation.player.position.y;
  slot.dashCooldownMs = simulation.player.dashCooldownMs;
  slot.hazardCount = 0;
  simulation.hazardPool.forEachActive(pushHazardSnapshot, slot);

  bot.head = (bot.head + 1) % MAX_DELAY_TICKS;
  bot.count = Math.min(MAX_DELAY_TICKS, bot.count + 1);

  const delayTicks = Math.max(0, Math.min(MAX_DELAY_TICKS - 1, Math.round(reactionDelayMs / (1000 / 60))));
  const readIdx = bot.count <= delayTicks
    ? (bot.head - bot.count + MAX_DELAY_TICKS) % MAX_DELAY_TICKS
    : (bot.head - 1 - delayTicks + MAX_DELAY_TICKS) % MAX_DELAY_TICKS;

  const perceived = bot.buffer[readIdx];
  const currentPos = { x: simulation.player.position.x, y: simulation.player.position.y };
  const reactionDelaySec = reactionDelayMs / 1000;

  let bestIdx = 0;
  let bestDanger = Number.POSITIVE_INFINITY;
  for (let i = 0; i < CANDIDATES.length; i += 1) {
    const [dx, dy] = CANDIDATES[i];
    const { danger } = evaluateTrajectoryDanger(
      currentPos,
      dx,
      dy,
      perceived.hazards,
      perceived.hazardCount,
      bot.anchorPoint,
      reactionDelaySec,
    );
    if (danger < bestDanger) {
      bestDanger = danger;
      bestIdx = i;
    }
  }

  const stayEval = evaluateTrajectoryDanger(
    currentPos,
    0,
    0,
    perceived.hazards,
    perceived.hazardCount,
    bot.anchorPoint,
    reactionDelaySec,
  );
  let dashPressed = false;
  if ((stayEval.imminentThreat && bestDanger > 700) && simulation.player.dashCooldownMs <= 0) {
    dashPressed = true;
  }

  const [mx, my] = CANDIDATES[bestIdx];
  return {
    movement: { x: mx, y: my },
    dashPressed,
    activity: true,
  };
}
