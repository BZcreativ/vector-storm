import {
    CIRCLE_RADIUS_LOGICAL,
    CONE_RADIUS_LOGICAL,
    ELLIPSOID_RX_LOGICAL,
    ELLIPSOID_RY_LOGICAL,
    getArenaLogicalPolygon,
} from '../engine/ArenaShape';
import type {Hazard} from '../engine/Hazards';
import type {CalloutItem, ParticleItem, Simulation} from '../engine/Simulation';
import { OUTRO_HOLD_TICKS, OUTRO_TICKS } from '../engine/Simulation';
import {type ArenaViewport, computeArenaViewport, LOGICAL_ARENA_SIZE} from './Coordinates';

export interface RenderOptions {
  reducedFlash?: boolean;
  dpr?: number;
}

const spriteCache = new Map<string, HTMLCanvasElement>();

function getGlowSprite(color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const cached = spriteCache.get(color);
  if (cached) {
    return cached;
  }
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  const half = size * 0.5;
  const gradient = ctx.createRadialGradient(half, half, 1, half, half, half);
  gradient.addColorStop(0, '#FFFFFF');
  gradient.addColorStop(0.28, color);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  spriteCache.set(color, canvas);
  return canvas;
}

function drawAdditiveLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  outerColor: string,
  coreColor: string,
  width: number,
  alpha: number,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  ctx.strokeStyle = outerColor;
  ctx.globalAlpha = 0.24 * alpha;
  ctx.lineWidth = width * 2.2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.globalAlpha = 0.55 * alpha;
  ctx.lineWidth = width * 1.25;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.strokeStyle = coreColor;
  ctx.globalAlpha = 0.95 * alpha;
  ctx.lineWidth = Math.max(2, width * 0.45);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawAdditiveCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  outerColor: string,
  coreColor: string,
  bandWidth: number,
  alpha: number,
): void {
  if (radius <= 0) {
    return;
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  ctx.strokeStyle = outerColor;
  ctx.globalAlpha = 0.24 * alpha;
  ctx.lineWidth = bandWidth * 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.58 * alpha;
  ctx.lineWidth = bandWidth * 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = coreColor;
  ctx.globalAlpha = 0.95 * alpha;
  ctx.lineWidth = Math.max(2, bandWidth * 0.4);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawHazard(hazard: Hazard, ctx: CanvasRenderingContext2D): void {
  if (hazard.phase === 'INACTIVE' || hazard.kind === 'NONE') {
    return;
  }
  const fadeAlpha = hazard.phase === 'FADE' ? Math.max(0, 1 - hazard.elapsedMs / Math.max(1, hazard.fadeMs)) : 1;

  if (hazard.kind === 'SWEEP_BEAM' || hazard.kind === 'CROSSFIRE_VECTOR') {
    const beamColor =
      hazard.kind === 'CROSSFIRE_VECTOR'
        ? hazard.variant === 'RED'
          ? '#FF3355'
          : '#9D5CFF'
        : '#FFB800';
    const coreColor =
      hazard.kind === 'CROSSFIRE_VECTOR'
        ? hazard.variant === 'RED'
          ? '#FFE0E6'
          : '#EFE3FF'
        : '#FFF6D6';
    if (hazard.phase === 'TELEGRAPH') {
      const progress = Math.min(1, hazard.elapsedMs / Math.max(1, hazard.telegraphMs));
      ctx.save();
      ctx.strokeStyle = beamColor;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.1;
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(hazard.start.x, hazard.start.y);
      ctx.lineTo(hazard.end.x, hazard.end.y);
      ctx.stroke();
      if (progress > 0) {
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = 22 * progress;
        ctx.beginPath();
        ctx.moveTo(hazard.start.x, hazard.start.y);
        ctx.lineTo(hazard.end.x, hazard.end.y);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.globalAlpha = 0.35 + progress * 0.55;
      ctx.lineWidth = 2 + progress * 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(hazard.start.x, hazard.start.y);
      ctx.lineTo(hazard.end.x, hazard.end.y);
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.save();
    drawAdditiveLine(ctx, hazard.start.x, hazard.start.y, hazard.end.x, hazard.end.y, beamColor, coreColor, 22, fadeAlpha);
    ctx.restore();
    return;
  }

  // PULSE_RING
  if (hazard.phase === 'TELEGRAPH') {
    const progress = Math.min(1, hazard.elapsedMs / Math.max(1, hazard.telegraphMs));
    const pulseR = 8 + Math.sin(progress * Math.PI * 4) * 5 + progress * 14;
    ctx.save();
    ctx.strokeStyle = '#FF2A85';
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hazard.center.x, hazard.center.y, hazard.maxRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.55 + progress * 0.4;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(hazard.center.x, hazard.center.y, pulseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#FF2A85';
    ctx.beginPath();
    ctx.arc(hazard.center.x, hazard.center.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  drawAdditiveCircle(ctx, hazard.center.x, hazard.center.y, hazard.radius, '#FF2A85', '#FFD9EA', 14, fadeAlpha);
  ctx.restore();
}

function drawParticle(item: ParticleItem, ctx: CanvasRenderingContext2D): void {
  const alpha = Math.max(0, 1 - item.lifeMs / Math.max(1, item.maxLifeMs));
  const sprite = getGlowSprite(item.color);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  if (sprite) {
    const drawSize = item.size * 4;
    ctx.drawImage(sprite, item.x - drawSize * 0.5, item.y - drawSize * 0.5, drawSize, drawSize);
  } else {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCallout(item: CalloutItem, ctx: CanvasRenderingContext2D): void {
  const alpha = Math.max(0, 1 - item.lifeMs / Math.max(1, item.maxLifeMs));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = item.color;
  ctx.fillText(item.text, item.x, item.y);
  ctx.restore();
}

function drawPlayerShip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  strokeColor: string,
  coreColor: string,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#060B19';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-10, 10);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, -10);
  ctx.closePath();
  ctx.stroke();

  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-10, 10);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, -10);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDissolvingShip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  progress: number,
): void {
  const points = [
    { x: 14, y: 0 },
    { x: -10, y: 10 },
    { x: -5, y: 0 },
    { x: -10, y: -10 },
  ];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const drift = progress * 24;
  const alpha = 1 - progress;

  for (let index = 0; index < points.length; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % points.length];
    const midX = (start.x + end.x) * 0.5;
    const midY = (start.y + end.y) * 0.5;
    const midLength = Math.hypot(midX, midY);
    const outwardX = midX / midLength;
    const outwardY = midY / midLength;
    const fragmentX = x + midX * cos - midY * sin + (outwardX * cos - outwardY * sin) * drift;
    const fragmentY = y + midX * sin + midY * cos + (outwardX * sin + outwardY * cos) * drift;

    ctx.save();
    ctx.translate(fragmentX, fragmentY);
    ctx.rotate(angle + progress * 0.4 * (index % 2 === 0 ? 1 : -1));
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#060B19';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(start.x - midX, start.y - midY);
    ctx.lineTo(end.x - midX, end.y - midY);
    ctx.stroke();

    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#00AEEF';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(start.x - midX, start.y - midY);
    ctx.lineTo(end.x - midX, end.y - midY);
    ctx.stroke();
    ctx.restore();
  }
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  simulation: Readonly<Simulation>,
  alpha = 1,
  options: RenderOptions = {},
): ArenaViewport {
  const dpr = options.dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const cssWidth = ctx.canvas.width / dpr;
  const cssHeight = ctx.canvas.height / dpr;
  const viewport = computeArenaViewport(cssWidth, cssHeight, dpr);
  const reducedFlash = Boolean(options.reducedFlash);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#060B19';
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  // Subtle screen shake only when reducedFlash is off
  let shakeX = 0;
  let shakeY = 0;
  if (!reducedFlash && simulation.shakeMs > 0) {
    const amp = (simulation.shakeMs / 220) * 6;
    const shakePhase = (220 - simulation.shakeMs) / (1000 / 60);
    shakeX = Math.sin(shakePhase * 2.7) * amp;
    shakeY = Math.cos(shakePhase * 3.1) * amp;
  }

  ctx.translate(viewport.originX + shakeX, viewport.originY + shakeY);
  ctx.scale(viewport.scale, viewport.scale);

  // Clip arena
  ctx.beginPath();
  ctx.rect(0, 0, LOGICAL_ARENA_SIZE, LOGICAL_ARENA_SIZE);
  ctx.clip();

  // Arena grid (#0E1A36)
  ctx.strokeStyle = '#0E1A36';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < 10; i += 1) {
    const p = i * 80;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, LOGICAL_ARENA_SIZE);
    ctx.moveTo(0, p);
    ctx.lineTo(LOGICAL_ARENA_SIZE, p);
  }
  ctx.stroke();

  // Subtle 5x5 Director cell lines
  ctx.strokeStyle = '#13254C';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 1; i < 5; i += 1) {
    const p = i * 160;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, LOGICAL_ARENA_SIZE);
    ctx.moveTo(0, p);
    ctx.lineTo(LOGICAL_ARENA_SIZE, p);
  }
  ctx.stroke();

  // Non-square chamber boundary guide for v1 Canvas 2D fallback
  if (simulation.arenaShape && simulation.arenaShape !== 'square') {
    ctx.save();
    ctx.strokeStyle = '#A855F7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (simulation.arenaShape === 'circle' || simulation.arenaShape === 'cone') {
      const r = simulation.arenaShape === 'circle' ? CIRCLE_RADIUS_LOGICAL : CONE_RADIUS_LOGICAL;
      ctx.arc(400, 400, r, 0, Math.PI * 2);
    } else if (simulation.arenaShape === 'ellipsoid') {
      ctx.ellipse(400, 400, ELLIPSOID_RX_LOGICAL, ELLIPSOID_RY_LOGICAL, 0, 0, Math.PI * 2);
    } else {
      const poly = getArenaLogicalPolygon(simulation.arenaShape);
      poly.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
    }
    ctx.stroke();
    ctx.restore();
  }

  // Target cell visual highlight during AI adaptation
  if (simulation.director.activeCallout) {
    ctx.save();
    ctx.fillStyle = '#FFB800';
    ctx.globalAlpha = 0.08 + 0.05 * Math.sin(simulation.runTicks * 0.4);
    for (const cellIdx of simulation.director.activeCallout.targetCells) {
      const cx = (cellIdx % 5) * 160;
      const cy = Math.floor(cellIdx / 5) * 160;
      ctx.fillRect(cx, cy, 160, 160);
    }
    ctx.restore();
  }

  // Hazards & particles
  simulation.hazardPool.forEachActive(drawHazard, ctx);
  simulation.particlePool.forEachActive(drawParticle, ctx);

  // Interpolated player position
  const player = simulation.player;
  const px = player.prevPosition.x + (player.position.x - player.prevPosition.x) * alpha;
  const py = player.prevPosition.y + (player.position.y - player.prevPosition.y) * alpha;
  const fatalOutro = simulation.state === 'OUTRO' && !simulation.cleared;
  const fatalHold = fatalOutro && simulation.outroTicks <= OUTRO_HOLD_TICKS;
  const fatalDissolve = fatalOutro && simulation.outroTicks > OUTRO_HOLD_TICKS;

  // Dash cooldown ring + zero-audio dash-ready cyan pulse
  if (!fatalDissolve) {
    const dashReadyFrac = 1 - Math.min(1, player.dashCooldownMs / 1400);
    ctx.save();
    ctx.strokeStyle = player.dashCooldownMs <= 0 ? '#00AEEF' : '#1E3A5F';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * dashReadyFrac);
    ctx.stroke();

    if (simulation.dashReadyFlashMs > 0) {
      const frac = simulation.dashReadyFlashMs / 280;
      ctx.strokeStyle = '#00AEEF';
      ctx.globalAlpha = frac * 0.85;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 22 + (1 - frac) * 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Player body (#00AEEF) with flicker during post-hit invulnerability
  const invulnerable = !player.isDashing && player.invulnerabilityMs > 0;
  const flickerHidden =
    !fatalHold && !fatalDissolve && !reducedFlash && invulnerable && Math.floor(simulation.runTicks / 3) % 2 === 1;
  const angle = Math.atan2(player.lastDirection.y, player.lastDirection.x);
  if (fatalDissolve) {
    const progress = Math.min(1, (simulation.outroTicks - OUTRO_HOLD_TICKS) / (OUTRO_TICKS - OUTRO_HOLD_TICKS));
    drawDissolvingShip(ctx, px, py, angle, progress);
  } else if (!flickerHidden) {
    const shipAlpha = fatalHold ? 1 : reducedFlash && invulnerable ? 0.5 : 1;
    const strokeColor = player.isDashing ? '#FFFFFF' : '#00AEEF';
    const coreColor = player.isDashing ? '#E0F7FF' : '#F4FBFF';
    if (player.isDashing && player.dashRemainingMs > 0) {
      const dashProgress = 1 - Math.min(1, player.dashRemainingMs / 180);
      const trailLength = dashProgress * 36;
      for (let ghost = 3; ghost > 0; ghost -= 1) {
        const distance = (trailLength * ghost) / 3;
        const ghostAlpha = shipAlpha * (1 - ghost / 4) * 0.45;
        drawPlayerShip(
          ctx,
          px - player.dashDirection.x * distance,
          py - player.dashDirection.y * distance,
          angle,
          strokeColor,
          coreColor,
          ghostAlpha,
        );
      }
    }
    drawPlayerShip(ctx, px, py, angle, strokeColor, coreColor, shipAlpha);
  }

  // Callouts
  simulation.calloutPool.forEachActive(drawCallout, ctx);

  // Zero-audio border cues: final 5s perimeter pulse & AI adaptation border flash
  const remainingMs = 60_000 - simulation.runTimeMs;
  if (simulation.state === 'PLAYING' && remainingMs <= 5_000 && remainingMs > 0) {
    const pulse = 0.35 + 0.35 * Math.abs(Math.sin((5_000 - remainingMs) * 0.006));
    ctx.save();
    ctx.strokeStyle = '#00AEEF';
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, LOGICAL_ARENA_SIZE - 6, LOGICAL_ARENA_SIZE - 6);
    ctx.restore();
  } else if (simulation.adaptationFlashMs > 0) {
    ctx.save();
    ctx.strokeStyle = '#FFB800';
    ctx.globalAlpha = (simulation.adaptationFlashMs / 450) * 0.75;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, LOGICAL_ARENA_SIZE - 6, LOGICAL_ARENA_SIZE - 6);
    ctx.restore();
  } else {
    ctx.strokeStyle = '#1E3A6E';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, LOGICAL_ARENA_SIZE - 2, LOGICAL_ARENA_SIZE - 2);
  }

  // Optional screen flash (disabled in reducedFlash)
  if (!reducedFlash && simulation.screenFlashMs > 0) {
    ctx.save();
    ctx.fillStyle = '#FF2A85';
    ctx.globalAlpha = (simulation.screenFlashMs / 180) * 0.22;
    ctx.fillRect(0, 0, LOGICAL_ARENA_SIZE, LOGICAL_ARENA_SIZE);
    ctx.restore();
  }

  ctx.restore();
  return viewport;
}
