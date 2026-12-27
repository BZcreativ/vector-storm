# VECTOR STORM V2 — Spatial Instrument Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform VECTOR STORM into a monumental, 60 FPS procedural Three.js 3D booth experience built on **Concept C — THE SPATIAL INSTRUMENT** (with `<= 20%` **A** Porcelain perimeter monoliths and **B** tensioned energy filaments/membrane sails) + the **PLAYABLE SPECTACLE** booth experience pillar, while preserving `100%` of the deterministic 60 Hz `src/engine/*` simulation and keeping v1 intact on `main` (`v1.0.0`).

**Architecture:** Strict one-way presentation boundary. `Simulation.ts`, `Hazards.ts`, `WaveSpawner.ts`, `AdaptiveDirector.ts`, `ScoutReport.ts`, `Bot.ts`, and `SessionController.ts` remain untouched pure TypeScript. The Three.js scene layer (`StormLoomScene.ts` + pooled 64-slot `LiveHazards3D.ts`) reads `Simulation` state read-only each `requestAnimationFrame` tick, renders grounded `fwidth`-antialiased `y = 0` SDF collision footprints beneath 3D phenomena, converts cursor rays onto `y = 0` via `THREE.Raycaster`, and falls back cleanly to v1's 2D Canvas via `?renderer=2d` or when WebGL2 is unavailable.

**Tech Stack:** React 19, TypeScript 5.8, Vite 6.3, Tailwind CSS 3.4, Three.js (`PCFShadowMap`, procedural `PMREMGenerator`, custom GLSL Fresnel & SDF shaders, zero external assets/HDRIs), Web Audio API (`AudioSynth.ts`), Vitest 3.2.

**Spec & Approved Creative Decisions:**
- Exploration approval artifact: `storm_loom_visual_explorations.md` (Concept C approved + Opus 5.5 Playable Spectacle review).
- Locked Palette: Obsidian `#11151B`, Porcelain `#E8E3D8`, Volt Lime `#D4F36A` (Player only), Vermilion `#FF654E` (Active lethal hazards only), Mineral Violet `#A99BCB` (Gyro Core & AI Director reactions only), Amber `#E9B85C` (Telegraphs, Clutch notches, & calibration steps).

## Global Constraints

- **v1 Isolation:** `E:\Hackathon\Cloud9 hackathon` (`main`, tag `v1.0.0`) and `src/engine/*` must NOT break or alter deterministic collision, escape-path fairness solver, AI Director hysteresis/cooldowns, or score calculation.
- **Exact `y = 0` Collision Plane:** Every hazard (`SWEEP_BEAM`, `PULSE_RING`, `CROSSFIRE_VECTOR`) anchors an unmistakable, opaque/SDF `fwidth`-antialiased footprint flush on `y = 0` (`polygonOffset`); 3D beams/domes/planes are vertical extensions only.
- **100% Procedural & Offline:** Zero downloaded models/textures/HDRIs/CDNs/external URLs; zero expensive `MeshPhysicalMaterial.transmission` second passes; zero per-tick geometry/material heap allocations in `PLAYING` / `ATTRACT`.
- **Two Rendering Tiers:** `FULL` (shadows + instanced ticks + Fresnel sails + full particles) and `PERF` (shadowless + simplified shader flatness + reduced secondary meshes, preserving every `y = 0` footprint intact), selectable live in-app or via `?quality=perf`.
- **Booth Readiness:** `< 200 ms` `R` instant restart (never blocked by intro/outro tweens), `?kiosk=1` idle resets, `?perf=1` live soak HUD, `#/leaderboard` dual-monitor `BroadcastChannel` sync, and zero Cloud9/JetBrains/Riot/GRID trademarks in shipped UI/assets.

## Review Focus

1. **Presentation determinism leak:** Any code path where Three.js scene state mutates `Simulation` fields breaks deterministic seeding and tests; pinned by a headless vs. 3D-state snapshot hash test (`tests/v2Core.test.ts`).
2. **Instant `R` restart blocked by Start/Outro choreography:** Pressing `R` mid-intro or mid-outro must snap all presentation tweens to steady-state in one frame and reset `Simulation` immediately (`< 200 ms`).
3. **Mouse Follow coordinate mismatch in 3D perspective:** Perspective camera (`fov = 38`, `(0, 31.2, 23.4)`) makes screen-Y non-linear; must intersect the camera ray with mathematical plane `y = 0` and clamp to `[0, 800]` logical units.
4. **Integrated GPU frame drops at Overdrive peak:** All 64 pooled hazard meshes, geometries, and shaders must be allocated upfront and warmed via `renderer.compile(scene, camera)` before frame 1.
5. **Unhelpful or fluctuating AI Director / Coaching spam:** Environmental reactions must obey `AdaptiveDirector` hysteresis (one reaction visible cleanly), and coaching lines must follow deterministic priority rules without dividing by zero or breaking when `localStorage` is disabled.

---

## Milestone 1: Core Playable 3D Spatial Instrument (M1)

### Task 1: V2 Runtime Flags, Coordinate/Escalation Helpers & Determinism Test

**Files:**
- Create: `src/v2/runtime/v2Flags.ts`
- Test: `tests/v2Core.test.ts`

**Interfaces:**
- Consumes: `src/v2/explorations/palette.ts` (`logicalToWorldX`, `logicalToWorldZ`, `WORLD_UNITS_PER_LOGICAL`, `ARENA_LOGICAL_SIZE`), `src/engine/Simulation.ts` (`createSimulation`, `resetRun`, `stepSimulation`, `RunPhase`).
- Produces: `parseRendererMode(search)`, `parseQualityMode(search)`, `computeStormEscalation(runTimeMs, phase)`, `worldToLogicalClamped(worldX, worldZ)`.

- [x] **Step 1:** Write failing Vitest unit tests in `tests/v2Core.test.ts` covering query flag parsing (`?renderer=2d`, `?quality=perf`), `logicalToWorld` ↔ `worldToLogicalClamped` round-trip/clamping, `computeStormEscalation` bounds/monotonicity, and 300-tick `Simulation` deterministic snapshot equality.
- [x] **Step 2:** Implement `src/v2/runtime/v2Flags.ts`.
- [x] **Step 3:** Run `npm test -- --run tests/v2Core.test.ts` and verify 100% pass.

### Task 2: Pooled 64-Slot Live 3D Hazards (`LiveHazards3D.ts`)

**Files:**
- Create: `src/v2/runtime/LiveHazards3D.ts`

**Interfaces:**
- Consumes: `Simulation`, `Hazard` (`src/engine/Hazards.ts`), `StormMaterials` (`src/v2/explorations/materials.ts`), `logicalToWorldX`, `logicalToWorldZ`, `WORLD_UNITS_PER_LOGICAL`.
- Produces: `createLiveHazards3D(materials): LiveHazards3DRig` with `syncFromSimulation(sim, timeSec, escalation, perfMode)`.

- [x] **Step 1:** Pre-allocate `64` reusable hazard visual slots sharing static unit geometries across `SWEEP_BEAM`, `PULSE_RING`, and `CROSSFIRE_VECTOR`.
- [x] **Step 2:** Map `TELEGRAPH` → Amber UV-scrolling chevron `y = 0` footprint + thin suspended trajectory wire, `LETHAL` → crisp Vermilion/Porcelain core SDF strip (or Mineral Violet for `CYAN` crossfire) + 3D vertical blade / pressure curtain / vertical rail plane, `FADE` → smooth fade-out.
- [x] **Step 3:** Ensure zero allocations inside `syncFromSimulation` and enforce `polygonOffset` on all floor SDF meshes.

### Task 3: Production Spatial Instrument Scene & 3D Raycast (`StormLoomScene.ts`)

**Files:**
- Modify: `src/v2/explorations/worlds.ts` (lower `gyroGroup.position.y` slightly from `4.2` to `3.1` so full circular core stays inside top frame)
- Create: `src/v2/runtime/StormLoomScene.ts`

**Interfaces:**
- Consumes: `createStudioEnvironment`, `createStormMaterials`, `createSharedArenaAndLighting`, `GAMEPLAY_CAMERA`, `createPlayerEntity`, `buildSpatialInstrument`, `createLiveHazards3D`.
- Produces: `createStormLoomScene(container): StormLoomController` (`renderFrame`, `resize`, `setPerfMode`, `screenToLogical`, `getRenderStats`, `dispose`).

- [x] **Step 1:** Initialize WebGL2 renderer with `THREE.PCFShadowMap`, `ACESFilmicToneMapping`, upfront `renderer.compile()`, and resize handling.
- [x] **Step 2:** Interpolate player position (`prevPosition → position` by `alpha`), orient asymmetrical entity along `player.lastDirection`, reflect `shields` (`0..3`), `invulnerabilityMs` flicker (honoring `reducedFlash`), `isDashing` wake visibility, and dash cooldown progress ring on `y = 0.02`.
- [x] **Step 3:** Implement `screenToLogical(clientX, clientY)` via `THREE.Raycaster` onto `y = 0` clamped via `worldToLogicalClamped`.

### Task 4: Live `Arena3DCanvas.tsx`, `PrecisionHud.tsx` & `App.tsx` Bridge

**Files:**
- Create: `src/v2/components/PrecisionHud.tsx`
- Create: `src/v2/components/Arena3DCanvas.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `createStormLoomScene`, `buildHudSnapshot`, `stepSimulation`, `stepBot`, `HudSnapshot`.
- Produces: Full 3D playable `VECTOR STORM V2` on default route, with live `FULL`/`PERF` switcher, translucent Title & Results overlays matching **Obsidian + Porcelain** typography, and `?renderer=2d` intact fallback to v1 `ArenaCanvas`.

- [x] **Step 1:** Implement `PrecisionHud.tsx` (countdown, storm phase, score, Clutch, shields, Dash status, compact `5×5` AI Director caliper + counter badge, quality toggle, `?perf=1` stats compatibility).
- [x] **Step 2:** Implement `Arena3DCanvas.tsx` keeping exact v1 60 Hz fixed-timestep loop, `ATTRACT` bot, keyboard/mouse input forwarding, blur/focus pause, and WebGL failure graceful fallback.
- [x] **Step 3:** Wire `'3d' | '2d'` mode into `App.tsx`, keeping `?kiosk=1`, `?perf=1`, `R`, `M`, `#/leaderboard` `BroadcastChannel` sync, and CSV/clear shortcuts intact.
- [x] **Step 4:** Verify `npm test -- --run`, `npm run build`, empty `git diff src/engine/`, and live Orca Browser 3D gameplay + `?renderer=2d` screenshots.

---

## Milestone 2: Booth Funnel & Game Feel (M2)

### Task 5: Curb-Engraved 3s Onboarding & Non-Blocking 1.1s Run-Start Choreography
- Render dynamic procedural curb engraving (`MOVE. DASH. SURVIVE 60 SECONDS.`) in 3 illuminated Porcelain/Volt-Lime curb zones that cycle smoothly on `TITLE` / first frame and fade on the player's first input.
- Add presentation-only `1.1 s` Run-Start sequence (gimbal snap `0–300 ms` + plumb reticle drop `300–700 ms` + deck Volt ripple `700–1100 ms`), with instant 1-frame snap when `R` is pressed.
- Add unit tests in `tests/v2Choreography.test.ts` verifying `R` snap duration (`0 ms` lag) and curb cue dismissal on first input.

### Task 6: Tactile Entity Banking, Ink Dash Streaks, Graze Vernier Snap & Audio Sync
- Add velocity-based roll/pitch banking on the entity shroud + ring-buffered fading **Porcelain/Volt Lime ink streaks** on `y = 0` during `player.isDashing` and high-speed turns.
- Wire `sim.cues.graze` and `sim.cues.phase` to snap nearest Ring 1 vernier notches + illuminate **Amber Clutch notches** (`1..5`) around the inner bezel ring cleanly.
- Extend `src/render/AudioSynth.ts` with subtle synced cues (`playIntroThump`, `playDirectorCue`, `playVictoryChord`, `playShieldsDown`) gated by mute & 12-voice cap.

---

## Milestone 3: Living AI Director & Replay Motivation Loop (M3)

### Task 7: Elevated Mineral Violet AI Director Environmental Reactions & 50s–60s Climax + Outros
- Map the 4 `ClassifierId` states (`CORNER_CAMPER`, `CENTER_HUGGER`, `EDGE_SKIRTER`, `DASH_SPAMMER`) strictly above `y > 1.5` in Mineral Violet (monolith lean, gyro core plunge, sail billow, vernier stutter) + clean top-rail director badge honoring `4.0 s` cooldowns.
- Implement `50s–60s` gimbal alignment countdown convergence + plumb-weight descent, plus `STORM CLEARED` gimbal lock solve & `SHIELDS DOWN` slow-mo (`0.25x` visual-only 300ms) unbalanced wobble outro.

### Task 8: Personal Best Store (`vectorstorm.pb.v1`), Coaching Line Generator & Results/Leaderboard Refresh
- Create `src/utils/personalBestStore.ts` tracking best score, longest survival ms, highest Clutch streak, and daily booth reset support.
- Create deterministic `buildCoachingLine(report, priorPb, dailyTopScore)` in `src/engine/Coaching.ts` implementing prioritized motivating next-run feedback + near-miss / clutch badges on `ResultsScreen.tsx`.
- Update `TitleScreen.tsx`, `ResultsScreen.tsx`, and `Leaderboard.tsx` styling cleanly to the **Porcelain / Obsidian / Mineral Violet / Volt Lime / Amber** Spatial Instrument typography (`#/leaderboard` synced live).
- Add table-driven Vitest coverage in `tests/coaching.test.ts` and `tests/personalBestStore.test.ts`.

---

## Milestone 4: Integrated-GPU Peak Soak Verification & Public Delivery (M4)

### Task 9: Peak-Storm `?perf=1` Benchmark, Compliance Scan, Docs & Deploy
- Verify full `?perf=1` max-escalation (`40–60s` Overdrive) frame times in both `FULL` and `PERF` modes in Orca Browser (confirming `0` errors and sustained `>= 60 FPS` headroom).
- Verify `dist/` compliance scan (zero external URLs, zero `shadowBlur`, zero proprietary trademarks/GRID files) and full Vitest + balance simulation pass.
- Update `README.md`, `AI_SHOWCASE.md`, and `SUBMISSION_DESCRIPTION.md`, merge cleanly into `main` when user-approved, and deploy via `central run junie`.
