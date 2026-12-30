import authoredProfilesJson from '../data/waveProfiles.json';
import {loadAvailableWaveProfiles} from '../data/waveProfileLoader';
import {
    type AdaptiveDirectorState,
    createDirectorState,
    recordDirectorDashTick,
    resetDirectorState,
    updateDirector,
} from './AdaptiveDirector';
import {type ArenaShapeId, clampPointToArena} from './ArenaShape';
import {distanceToRing, distanceToSegment, ringGraze, ringHit, segmentGraze, segmentHit} from './Collision';
import {advanceHazard, createHazard, type Hazard} from './Hazards';
import {ObjectPool} from './ObjectPool';
import {createRandom} from './Random';
import type {Vector2} from './Vector';
import {validateWaveProfiles, type WavePhase, type WaveProfile} from './WaveSchema';
import {buildProfileBeat, type HazardBeat, spawnFairBeat} from './WaveSpawner';

export type GameState = 'ATTRACT' | 'TITLE' | 'PLAYING' | 'PAUSED' | 'OUTRO' | 'RESULTS';
export type RunPhase = 'WARMUP' | 'PATTERNS' | 'OVERDRIVE';

export interface InputFrame {
  movement?: Vector2;
  dashPressed?: boolean;
  activity?: boolean;
  pointerPosition?: Vector2;
  mouseFollow?: boolean;
}

export interface PlayerState {
  position: Vector2;
  prevPosition: Vector2;
  lastDirection: Vector2;
  dashDirection: Vector2;
  shields: number;
  invulnerabilityMs: number;
  dashCooldownMs: number;
  dashBufferMs: number;
  dashRemainingMs: number;
  isDashing: boolean;
}

export interface ParticleItem {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeMs: number;
  maxLifeMs: number;
  color: string;
  size: number;
}

export interface CalloutItem {
  active: boolean;
  x: number;
  y: number;
  text: string;
  color: string;
  lifeMs: number;
  maxLifeMs: number;
}

export interface TickCues {
  graze: boolean;
  grazeMultiplier: number;
  phase: boolean;
  dash: boolean;
  dashReady: boolean;
  hit: boolean;
  clear: boolean;
  adaptation: boolean;
  death: boolean;
  telegraph: boolean;
  beamFire: boolean;
  ringFire: boolean;
}

export interface ResetRunOptions {
  spawnWaves?: boolean;
  profileId?: string;
  arenaShape?: ArenaShapeId;
  enableShouldClassifiers?: boolean;
}

export interface DelayedBeatEntry {
  remainingMs: number;
  adaptationId: number;
  beat: HazardBeat;
}

export interface Simulation {
  state: GameState;
  phase: RunPhase;
  arenaShape: ArenaShapeId;
  runTicks: number;
  readonly runTimeMs: number;
  outroTicks: number;
  score: number;
  multiplier: number;
  peakMultiplier: number;
  grazes: number;
  phaseThroughs: number;
  closestCallU: number;
  dodgeLeadSumMs: number;
  dodgeLeadCount: number;
  cleared: boolean;
  hitStopTicks: number;
  dashPressedDuringHitStop: boolean;
  deferredBeatMs: number;
  waveSpawningEnabled: boolean;
  activeProfile: WaveProfile;
  nextBeatTimerMs: number;
  directorAccumMs: number;
  dashReadyFlashMs: number;
  shieldFlashMs: number;
  adaptationFlashMs: number;
  screenFlashMs: number;
  shakeMs: number;
  fairnessViolations: number;
  random: () => number;
  nextActivationId: number;
  player: PlayerState;
  director: AdaptiveDirectorState;
  hazardPool: ObjectPool<Hazard>;
  particlePool: ObjectPool<ParticleItem>;
  calloutPool: ObjectPool<CalloutItem>;
  adaptationHitFlags: Uint8Array;
  adaptationActiveCounts: Uint8Array;
  delayedBeats: DelayedBeatEntry[];
  cues: TickCues;
}

const VALIDATED_PROFILES: WaveProfile[] = validateWaveProfiles(authoredProfilesJson);
const AVAILABLE_PROFILES = loadAvailableWaveProfiles(VALIDATED_PROFILES);

const TICK_SECONDS = 1 / 60;
const TICK_MS = 1000 / 60;
const MOVE_SPEED = 340;
const DASH_DISTANCE = 150;
const DASH_DURATION_MS = 180;
const DASH_COOLDOWN_MS = 1400;
const DASH_BUFFER_MS = 100;
const MAX_MULTIPLIER = 5;
const HURTBOX_RADIUS = 8;
const GRAZE_RADIUS = 26;
const CLEAR_TICKS = 60 * 60;
export const OUTRO_TICKS = 48;
export const OUTRO_HOLD_TICKS = 8;
const ADAPTATION_SLOTS = 256;

export function getAuthoredWaveProfiles(): readonly WaveProfile[] {
  return VALIDATED_PROFILES;
}

export function getAvailableWaveProfiles(): readonly WaveProfile[] {
  return AVAILABLE_PROFILES;
}

function createParticle(): ParticleItem {
  return {
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lifeMs: 0,
    maxLifeMs: 0,
    color: '#00AEEF',
    size: 4,
  };
}

function createCallout(): CalloutItem {
  return {
    active: false,
    x: 0,
    y: 0,
    text: '',
    color: '#00AEEF',
    lifeMs: 0,
    maxLifeMs: 0,
  };
}

function setVector(target: Vector2, x: number, y: number): void {
  target.x = x;
  target.y = y;
}

function clearCues(cues: TickCues): void {
  cues.graze = false;
  cues.grazeMultiplier = 1;
  cues.phase = false;
  cues.dash = false;
  cues.dashReady = false;
  cues.hit = false;
  cues.clear = false;
  cues.adaptation = false;
  cues.death = false;
  cues.telegraph = false;
  cues.beamFire = false;
  cues.ringFire = false;
}

function emitParticleBurst(
  simulation: Simulation,
  x: number,
  y: number,
  count: number,
  color: string,
  speed = 180,
): void {
  for (let i = 0; i < count; i += 1) {
    const item = simulation.particlePool.acquire();
    if (!item) {
      return;
    }
    const angle = (Math.PI * 2 * i) / count + simulation.random() * 0.4;
    const spd = speed * (0.6 + simulation.random() * 0.7);
    item.active = true;
    item.x = x;
    item.y = y;
    item.vx = Math.cos(angle) * spd;
    item.vy = Math.sin(angle) * spd;
    item.lifeMs = 0;
    item.maxLifeMs = 360;
    item.color = color;
    item.size = 4;
  }
}

function emitCallout(simulation: Simulation, x: number, y: number, text: string, color: string): void {
  const item = simulation.calloutPool.acquire();
  if (!item) {
    return;
  }
  item.active = true;
  item.x = x;
  item.y = y;
  item.text = text;
  item.color = color;
  item.lifeMs = 0;
  item.maxLifeMs = 650;
}

function updateParticle(item: ParticleItem, simulation: Simulation): void {
  item.lifeMs += TICK_MS;
  if (item.lifeMs >= item.maxLifeMs) {
    item.active = false;
    simulation.particlePool.release(item);
    return;
  }
  item.x += item.vx * TICK_SECONDS;
  item.y += item.vy * TICK_SECONDS;
  item.vx *= 0.94;
  item.vy *= 0.94;
}

function updateCallout(item: CalloutItem, simulation: Simulation): void {
  item.lifeMs += TICK_MS;
  if (item.lifeMs >= item.maxLifeMs) {
    item.active = false;
    simulation.calloutPool.release(item);
    return;
  }
  item.y -= 28 * TICK_SECONDS;
}

function updatePhase(simulation: Simulation): void {
  if (simulation.runTicks < 15 * 60) {
    simulation.phase = 'WARMUP';
  } else if (simulation.runTicks < 40 * 60) {
    simulation.phase = 'PATTERNS';
  } else {
    simulation.phase = 'OVERDRIVE';
  }
}

function currentWavePhase(profile: WaveProfile, runTimeMs: number): WavePhase {
  const sec = runTimeMs / 1000;
  for (const phase of profile.phases) {
    if (sec >= phase.startSec && sec < phase.endSec) {
      return phase;
    }
  }
  return profile.phases[profile.phases.length - 1];
}

function startDash(simulation: Simulation, directionX: number, directionY: number): void {
  const player = simulation.player;
  const magnitude = Math.hypot(directionX, directionY);
  if (magnitude > 0) {
    setVector(player.dashDirection, directionX / magnitude, directionY / magnitude);
  } else {
    setVector(player.dashDirection, player.lastDirection.x, player.lastDirection.y);
  }
  player.dashRemainingMs = DASH_DURATION_MS;
  player.invulnerabilityMs = Math.max(player.invulnerabilityMs, DASH_DURATION_MS);
  player.dashCooldownMs = DASH_COOLDOWN_MS;
  player.dashBufferMs = 0;
  player.isDashing = true;
  simulation.cues.dash = true;
  emitParticleBurst(simulation, player.position.x, player.position.y, 6, '#00AEEF', 130);
}

function enterOutro(simulation: Simulation, cleared: boolean): void {
  simulation.state = 'OUTRO';
  simulation.cleared = cleared;
  simulation.outroTicks = 0;
  setVector(simulation.player.prevPosition, simulation.player.position.x, simulation.player.position.y);
  if (cleared) {
    simulation.hazardPool.reset();
    simulation.cues.clear = true;
    emitCallout(simulation, 400, 360, 'STORM CLEARED', '#00AEEF');
    emitParticleBurst(simulation, simulation.player.position.x, simulation.player.position.y, 18, '#00AEEF', 260);
  }
}

function trackDodgeLead(hazard: Hazard, simulation: Simulation): void {
  if (hazard.kind !== 'SWEEP_BEAM' && hazard.kind !== 'CROSSFIRE_VECTOR') {
    return;
  }
  const inCorridor = segmentHit(simulation.player.position, hazard.start, hazard.end, 11, HURTBOX_RADIUS);
  if (hazard.phase === 'TELEGRAPH') {
    if (inCorridor) {
      hazard.telegraphCoveredPlayer = true;
    } else if (hazard.telegraphCoveredPlayer && !hazard.dodgeLeadRecorded && !simulation.player.isDashing) {
      hazard.dodgeLeadRecorded = true;
      const leadMs = Math.max(0, hazard.telegraphMs - hazard.elapsedMs);
      simulation.dodgeLeadSumMs += leadMs;
      simulation.dodgeLeadCount += 1;
    }
  }
}

function applyHazardContact(hazard: Hazard, simulation: Simulation): void {
  const player = simulation.player;
  const playerPosition = player.position;
  let hit: boolean;
  let graze: boolean;
  let clearance: number;
  if (hazard.kind === 'SWEEP_BEAM' || hazard.kind === 'CROSSFIRE_VECTOR') {
    const d = distanceToSegment(playerPosition, hazard.start, hazard.end);
    clearance = d - 11 - HURTBOX_RADIUS;
    hit = segmentHit(playerPosition, hazard.start, hazard.end, 11, HURTBOX_RADIUS);
    graze = !hit && segmentGraze(playerPosition, hazard.start, hazard.end, 11, GRAZE_RADIUS);
  } else {
    const d = distanceToRing(playerPosition, hazard.center, hazard.radius);
    clearance = d - 7 - HURTBOX_RADIUS;
    hit = ringHit(playerPosition, hazard.center, hazard.radius, 7, HURTBOX_RADIUS);
    graze = !hit && ringGraze(playerPosition, hazard.center, hazard.radius, 7, GRAZE_RADIUS);
  }

  if (clearance > 0 && clearance < 40 && !hit) {
    simulation.closestCallU = Math.min(simulation.closestCallU, clearance);
  }

  if (hit && player.isDashing && !hazard.phaseAwarded && !hazard.hitAwarded) {
    hazard.phaseAwarded = true;
    hazard.grazeAwarded = true;
    simulation.phaseThroughs += 1;
    simulation.score += 250 * simulation.multiplier;
    simulation.cues.phase = true;
    emitCallout(simulation, playerPosition.x, playerPosition.y - 18, 'PHASE!', '#00E5FF');
    emitParticleBurst(simulation, playerPosition.x, playerPosition.y, 10, '#00E5FF', 220);
    return;
  }

  if (hit && !player.isDashing && player.invulnerabilityMs <= 0 && !hazard.hitAwarded) {
    hazard.hitAwarded = true;
    hazard.grazeAwarded = true;
    hazard.phaseAwarded = true;
    if (hazard.adaptationId > 0 && hazard.adaptationId < ADAPTATION_SLOTS) {
      simulation.adaptationHitFlags[hazard.adaptationId] = 1;
    }
    player.shields -= 1;
    simulation.multiplier = 1;
    player.invulnerabilityMs = 1000;
    simulation.shieldFlashMs = 350;
    simulation.screenFlashMs = 180;
    simulation.shakeMs = 220;
    simulation.cues.hit = true;
    emitParticleBurst(simulation, playerPosition.x, playerPosition.y, 14, '#FF2A85', 240);
    if (player.shields > 0) {
      simulation.hitStopTicks = Math.max(simulation.hitStopTicks, 4);
    }
    if (player.shields === 0) {
      enterOutro(simulation, false);
    }
    return;
  }

  if (graze && !hazard.grazeAwarded && !hazard.hitAwarded && !hazard.phaseAwarded) {
    hazard.grazeAwarded = true;
    simulation.grazes += 1;
    const multiplierAtCap = simulation.multiplier >= MAX_MULTIPLIER;
    simulation.multiplier = Math.min(MAX_MULTIPLIER, simulation.multiplier + 0.25);
    simulation.peakMultiplier = Math.max(simulation.peakMultiplier, simulation.multiplier);
    simulation.hitStopTicks = Math.max(simulation.hitStopTicks, 2);
    simulation.cues.graze = true;
    simulation.cues.grazeMultiplier = simulation.multiplier;
    emitCallout(simulation, playerPosition.x, playerPosition.y - 14, multiplierAtCap ? 'MAX 5x' : '+0.25x', '#00AEEF');
    emitParticleBurst(simulation, playerPosition.x, playerPosition.y, 8, '#00AEEF', 180);
  }
}

function processHazard(hazard: Hazard, simulation: Simulation): void {
  if (isFatalOutro(simulation)) {
    return;
  }
  const wasTelegraph = hazard.phase === 'TELEGRAPH';
  if (!advanceHazard(hazard, TICK_MS)) {
    if (hazard.adaptationId > 0 && hazard.adaptationId < ADAPTATION_SLOTS) {
      const id = hazard.adaptationId;
      if (simulation.adaptationActiveCounts[id] > 0) {
        simulation.adaptationActiveCounts[id] -= 1;
        if (simulation.adaptationActiveCounts[id] === 0 && simulation.adaptationHitFlags[id] === 0) {
          simulation.director.adaptationsSurvived += 1;
        }
      }
    }
    simulation.hazardPool.release(hazard);
    return;
  }
  if (wasTelegraph && hazard.phase === 'LETHAL') {
    if (hazard.kind === 'PULSE_RING') simulation.cues.ringFire = true;
    else simulation.cues.beamFire = true;
  }
  if (hazard.phase === 'TELEGRAPH') {
    trackDodgeLead(hazard, simulation);
  } else if (hazard.phase === 'LETHAL' && !hazard.hitAwarded) {
    applyHazardContact(hazard, simulation);
  }
}

function isFatalOutro(simulation: Simulation): boolean {
  return simulation.state === 'OUTRO' && !simulation.cleared;
}

function movePlayer(simulation: Simulation, input: InputFrame, dtSeconds: number): boolean {
  const player = simulation.player;
  setVector(player.prevPosition, player.position.x, player.position.y);
  let moveX = input.movement?.x ?? 0;
  let moveY = input.movement?.y ?? 0;

  if (input.mouseFollow && input.pointerPosition) {
    moveX = input.pointerPosition.x - player.position.x;
    moveY = input.pointerPosition.y - player.position.y;
    const pointerDistance = Math.hypot(moveX, moveY);
    if (pointerDistance <= 6) {
      moveX = 0;
      moveY = 0;
    } else {
      moveX /= pointerDistance;
      moveY /= pointerDistance;
    }
  } else {
    const movementMagnitude = Math.hypot(moveX, moveY);
    if (movementMagnitude > 1) {
      moveX /= movementMagnitude;
      moveY /= movementMagnitude;
    }
  }

  if (moveX !== 0 || moveY !== 0) {
    const directionMagnitude = Math.hypot(moveX, moveY);
    setVector(player.lastDirection, moveX / directionMagnitude, moveY / directionMagnitude);
  }

  let dashStarted = false;
  if (input.dashPressed) {
    let dashX = moveX;
    let dashY = moveY;
    if (input.mouseFollow && input.pointerPosition) {
      dashX = input.pointerPosition.x - player.position.x;
      dashY = input.pointerPosition.y - player.position.y;
    }
    if (player.dashCooldownMs <= 0) {
      startDash(simulation, dashX, dashY);
      dashStarted = true;
    } else if (player.dashCooldownMs <= DASH_BUFFER_MS) {
      player.dashBufferMs = DASH_BUFFER_MS;
    }
  }

  if (player.dashBufferMs > 0 && player.dashCooldownMs <= 0 && !player.isDashing) {
    startDash(simulation, player.lastDirection.x, player.lastDirection.y);
    dashStarted = true;
  }

  if (player.isDashing) {
    const dashStepMs = Math.min(TICK_MS, player.dashRemainingMs);
    const dashDistance = (DASH_DISTANCE * dashStepMs) / DASH_DURATION_MS;
    player.position.x += player.dashDirection.x * dashDistance;
    player.position.y += player.dashDirection.y * dashDistance;
  } else {
    player.position.x += moveX * MOVE_SPEED * dtSeconds;
    player.position.y += moveY * MOVE_SPEED * dtSeconds;
  }

  const clamped = clampPointToArena(
    simulation.arenaShape,
    player.position.x,
    player.position.y,
    HURTBOX_RADIUS,
  );
  player.position.x = clamped.x;
  player.position.y = clamped.y;
  return dashStarted;
}

function queueFollowUpBeat(simulation: Simulation, beat: HazardBeat, adaptationId: number): void {
  if (beat.followUpBeat && beat.followUpDelayMs && simulation.delayedBeats.length < 8) {
    simulation.delayedBeats.push({
      remainingMs: beat.followUpDelayMs,
      adaptationId,
      beat: beat.followUpBeat,
    });
  }
}

function stepDelayedBeats(simulation: Simulation): void {
  for (let i = simulation.delayedBeats.length - 1; i >= 0; i -= 1) {
    const entry = simulation.delayedBeats[i];
    entry.remainingMs -= TICK_MS;
    if (entry.remainingMs <= 0) {
      simulation.delayedBeats.splice(i, 1);
      const spawned = spawnFairBeat(simulation, entry.beat, entry.adaptationId);
      if (spawned && entry.adaptationId > 0 && entry.adaptationId < ADAPTATION_SLOTS) {
        simulation.adaptationActiveCounts[entry.adaptationId] += spawned.length;
      }
      if (spawned) {
        queueFollowUpBeat(simulation, entry.beat, entry.adaptationId);
      }
    }
  }
}

function stepWaveScheduling(simulation: Simulation): void {
  if (!simulation.waveSpawningEnabled) {
    return;
  }
  stepDelayedBeats(simulation);
  simulation.nextBeatTimerMs -= TICK_MS;
  if (simulation.nextBeatTimerMs > 0) {
    return;
  }

  const phaseConfig = currentWavePhase(simulation.activeProfile, simulation.runTimeMs);
  let candidate;
  let adaptationId = 0;

  if (simulation.director.pendingAdaptationBeat) {
    candidate = simulation.director.pendingAdaptationBeat;
    adaptationId = simulation.director.pendingAdaptationId;
    simulation.director.pendingAdaptationBeat = null;
    simulation.director.pendingAdaptationId = 0;
  } else {
    candidate = buildProfileBeat(
      phaseConfig,
      simulation.runTimeMs,
      simulation.player.position,
      simulation.random,
    );
  }

  const spawned = spawnFairBeat(simulation, candidate, adaptationId);
  if (spawned && adaptationId > 0 && adaptationId < ADAPTATION_SLOTS) {
    simulation.adaptationActiveCounts[adaptationId] += spawned.length;
  }
  if (!spawned) {
    simulation.nextBeatTimerMs = simulation.deferredBeatMs > 0 ? simulation.deferredBeatMs : 200;
    return;
  }
  queueFollowUpBeat(simulation, candidate, adaptationId);
  simulation.nextBeatTimerMs = phaseConfig.burstIntervalMs;
}

function decayEffectTimers(simulation: Simulation): void {
  simulation.dashReadyFlashMs = Math.max(0, simulation.dashReadyFlashMs - TICK_MS);
  simulation.shieldFlashMs = Math.max(0, simulation.shieldFlashMs - TICK_MS);
  simulation.adaptationFlashMs = Math.max(0, simulation.adaptationFlashMs - TICK_MS);
  simulation.screenFlashMs = Math.max(0, simulation.screenFlashMs - TICK_MS);
  simulation.shakeMs = Math.max(0, simulation.shakeMs - TICK_MS);
}

function finishOutro(simulation: Simulation): void {
  simulation.outroTicks += 1;
  decayEffectTimers(simulation);
  setVector(simulation.player.prevPosition, simulation.player.position.x, simulation.player.position.y);
  if (!simulation.cleared && simulation.outroTicks <= OUTRO_HOLD_TICKS) {
    if (simulation.outroTicks === OUTRO_HOLD_TICKS) {
      simulation.hazardPool.reset();
      emitParticleBurst(simulation, simulation.player.position.x, simulation.player.position.y, 24, '#FF2A85', 320);
      simulation.cues.death = true;
    }
  } else {
    simulation.particlePool.forEachActive(updateParticle, simulation);
    simulation.calloutPool.forEachActive(updateCallout, simulation);
  }
  if (simulation.outroTicks >= OUTRO_TICKS) {
    simulation.state = 'RESULTS';
  }
}

export function createSimulation(): Simulation {
  const simulation: Simulation = {
    state: 'TITLE',
    phase: 'WARMUP',
    arenaShape: 'square',
    runTicks: 0,
    get runTimeMs() {
      return (this.runTicks * 1000) / 60;
    },
    outroTicks: 0,
    score: 0,
    multiplier: 1,
    peakMultiplier: 1,
    grazes: 0,
    phaseThroughs: 0,
    closestCallU: Number.POSITIVE_INFINITY,
    dodgeLeadSumMs: 0,
    dodgeLeadCount: 0,
    cleared: false,
    hitStopTicks: 0,
    dashPressedDuringHitStop: false,
    deferredBeatMs: 0,
    waveSpawningEnabled: false,
    activeProfile: VALIDATED_PROFILES[0],
    nextBeatTimerMs: 600,
    directorAccumMs: 0,
    dashReadyFlashMs: 0,
    shieldFlashMs: 0,
    adaptationFlashMs: 0,
    screenFlashMs: 0,
    shakeMs: 0,
    fairnessViolations: 0,
    random: createRandom(0),
    nextActivationId: 1,
    player: {
      position: { x: 400, y: 400 },
      prevPosition: { x: 400, y: 400 },
      lastDirection: { x: 1, y: 0 },
      dashDirection: { x: 1, y: 0 },
      shields: 3,
      invulnerabilityMs: 0,
      dashCooldownMs: 0,
      dashBufferMs: 0,
      dashRemainingMs: 0,
      isDashing: false,
    },
    director: createDirectorState(false),
    hazardPool: new ObjectPool(64, createHazard),
    particlePool: new ObjectPool(256, createParticle),
    calloutPool: new ObjectPool(32, createCallout),
    adaptationHitFlags: new Uint8Array(ADAPTATION_SLOTS),
    adaptationActiveCounts: new Uint8Array(ADAPTATION_SLOTS),
    delayedBeats: [],
    cues: {
      graze: false,
      grazeMultiplier: 1,
      phase: false,
      dash: false,
      dashReady: false,
      hit: false,
      clear: false,
      adaptation: false,
      death: false,
      telegraph: false,
      beamFire: false,
      ringFire: false,
    },
  };
  return simulation;
}

export function resetRun(simulation: Simulation, seed: number, options?: ResetRunOptions): void {
  simulation.state = 'PLAYING';
  simulation.phase = 'WARMUP';
  simulation.arenaShape = options?.arenaShape ?? simulation.arenaShape ?? 'square';
  simulation.runTicks = 0;
  simulation.outroTicks = 0;
  simulation.score = 0;
  simulation.multiplier = 1;
  simulation.peakMultiplier = 1;
  simulation.grazes = 0;
  simulation.phaseThroughs = 0;
  simulation.closestCallU = Number.POSITIVE_INFINITY;
  simulation.dodgeLeadSumMs = 0;
  simulation.dodgeLeadCount = 0;
  simulation.cleared = false;
  simulation.hitStopTicks = 0;
  simulation.dashPressedDuringHitStop = false;
  simulation.deferredBeatMs = 0;
  simulation.waveSpawningEnabled = options?.spawnWaves ?? false;
  simulation.activeProfile =
    AVAILABLE_PROFILES.find(profile => profile.id === options?.profileId) ?? AVAILABLE_PROFILES[0];
  simulation.nextBeatTimerMs = 600;
  simulation.directorAccumMs = 0;
  simulation.dashReadyFlashMs = 0;
  simulation.shieldFlashMs = 0;
  simulation.adaptationFlashMs = 0;
  simulation.screenFlashMs = 0;
  simulation.shakeMs = 0;
  simulation.fairnessViolations = 0;
  simulation.random = createRandom(seed);
  simulation.nextActivationId = 1;
  simulation.hazardPool.reset();
  simulation.particlePool.reset();
  simulation.calloutPool.reset();
  simulation.adaptationHitFlags.fill(0);
  simulation.adaptationActiveCounts.fill(0);
  simulation.delayedBeats.length = 0;
  clearCues(simulation.cues);
  simulation.director.enableShouldClassifiers = options?.enableShouldClassifiers ?? simulation.director.enableShouldClassifiers;
  resetDirectorState(simulation.director);
  const player = simulation.player;
  setVector(player.position, 400, 400);
  setVector(player.prevPosition, 400, 400);
  setVector(player.lastDirection, 1, 0);
  setVector(player.dashDirection, 1, 0);
  player.shields = 3;
  player.invulnerabilityMs = 0;
  player.dashCooldownMs = 0;
  player.dashBufferMs = 0;
  player.dashRemainingMs = 0;
  player.isDashing = false;
}

export function stepSimulation(simulation: Simulation, input: InputFrame, dt = TICK_SECONDS): void {
  clearCues(simulation.cues);
  if (simulation.state === 'OUTRO') {
    finishOutro(simulation);
    return;
  }
  if (simulation.state !== 'PLAYING' && simulation.state !== 'ATTRACT') {
    return;
  }

  decayEffectTimers(simulation);

  if (simulation.hitStopTicks > 0) {
    if (input.dashPressed) {
      simulation.dashPressedDuringHitStop = true;
    }
    setVector(simulation.player.prevPosition, simulation.player.position.x, simulation.player.position.y);
    simulation.hitStopTicks -= 1;
    return;
  }

  const player = simulation.player;
  const movementInput = simulation.dashPressedDuringHitStop ? { ...input, dashPressed: true } : input;
  simulation.dashPressedDuringHitStop = false;
  const dashStarted = movePlayer(simulation, movementInput, dt);
  recordDirectorDashTick(simulation.director, dashStarted, player.dashCooldownMs, TICK_MS);

  simulation.score += 100 * dt * simulation.multiplier;
  simulation.runTicks += 1;
  updatePhase(simulation);

  simulation.directorAccumMs += TICK_MS;
  if (simulation.directorAccumMs + 1e-6 >= 100) {
    simulation.directorAccumMs -= 100;
    const update = updateDirector(simulation.director, player, simulation.runTimeMs, 0.1);
    if (update.triggered) {
      simulation.adaptationFlashMs = 450;
      simulation.cues.adaptation = true;
    }
  }

  stepWaveScheduling(simulation);
  simulation.hazardPool.forEachActive(processHazard, simulation);
  if (isFatalOutro(simulation)) {
    return;
  }
  simulation.particlePool.forEachActive(updateParticle, simulation);
  simulation.calloutPool.forEachActive(updateCallout, simulation);

  if ((simulation.state === 'PLAYING' || simulation.state === 'ATTRACT') && simulation.runTicks >= CLEAR_TICKS) {
    simulation.score += 1000 * player.shields;
    enterOutro(simulation, true);
  }

  const dtMs = dt * 1000;
  const prevCooldown = player.dashCooldownMs;
  const bufferedDash = player.dashBufferMs > 0;
  player.dashCooldownMs = Math.max(0, player.dashCooldownMs - dtMs);
  if (prevCooldown > 0 && player.dashCooldownMs === 0) {
    simulation.dashReadyFlashMs = 280;
    simulation.cues.dashReady = true;
  }
  player.dashBufferMs = Math.max(0, player.dashBufferMs - dtMs);
  if (bufferedDash && player.dashCooldownMs === 0 && player.dashBufferMs === 0 && !player.isDashing) {
    startDash(simulation, player.lastDirection.x, player.lastDirection.y);
  }
  player.dashRemainingMs = Math.max(0, player.dashRemainingMs - dtMs);
  player.invulnerabilityMs = Math.max(0, player.invulnerabilityMs - dtMs);
  player.isDashing = player.dashRemainingMs > 0;
}
