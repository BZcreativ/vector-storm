# AI-Powered Workflow Case Study — VECTOR STORM

This document records observed engineering tasks, defects caught during verification, and measured test outcomes from building VECTOR STORM.

## 1. Fixing Time-Expanded Dash Physics in `WaveSpawner.ts`

- **Goal:** Enforce the computable `16×16` escape-path invariant (`50 ms` time steps, `150 u` Phase Dash over `180 ms`) before spawning any hazard beat.
- **Defect caught by TDD (`tests/fairness.test.ts`):**
  1. `dashSpeed` was defined as `DASH_DISTANCE / DASH_DURATION_MS` (`u/ms`), but `findSafePath` divided by `1000` a second time (`(dashSpeed * SAMPLE_MS / 1000)`), inflating dash duration steps by `1000×`.
  2. `pathIsClear` checked intermediate cells during the `180 ms` i-frame dash window instead of allowing traversal across lethal beams onto a safe landing cell.
  3. Already-scheduled `PULSE_RING` hazards in `TELEGRAPH` phase evaluated radius using raw `timeMs` instead of `timeMs - remainingTelegraph`.
- **Verification:** Fixed all three defects and added explicit dash-cooldown and beam-wall phase-through assertions (`tests/fairness.test.ts`: 8/8 passing).

## 2. Scaling the 500-Run Headless Balance Simulation (`BalanceSim.ts`)

- **Initial benchmark:** Running 500 full 60-second games against `buildSafeGrid` + `findSafePath` initially timed out Vitest workers (`>79 s`, triggering `ERR_IPC_CHANNEL_CLOSED` on synchronous worker heartbeat), and the initial `Bot.ts` cleared `0%` because its evaluation only checked instantaneous lethal beams rather than `TELEGRAPH` trajectories.
- **Measured engineering fixes:**
  1. Inverted `buildSafeGrid` from per-cell hazard iteration to hazard-AABB masking + reusable `REUSABLE_BEAM_MASK` (`fairness.test.ts` dropped from `80 ms` to `7 ms`).
  2. Switched `findSafePath` to a stay-put fast path plus DFS (`WALK_OFFSETS` / `DASH_OFFSETS`, checking `visited[nextState]` before `pathIsClear`).
  3. Replaced per-tick `PerceivedHazard` object allocations in `Bot.ts` with 64 pre-allocated snapshot slots per ring-buffer entry and 3-horizon (`60/160/280 ms`) trajectory scoring.
  4. Tuned `src/data/waveProfiles.json` Overdrive cadence (`410–470 ms` burst intervals) and added `runBalanceSimulationAsync` yielding between 25-run batches.
- **Observed 500-run result (`reactionDelayMs = 250`, seed `2026`, re-measured on the current V2 build):**
  - `fairnessViolations`: `0`
  - `clearRate`: `0.422` (within target `0.25–0.45`)
  - `survival20sRate`: `1.00` (`>= 0.90`)
  - `directorEngagementRate`: `1.00` (`>= 0.80`)

## 3. V2 3D Spatial Instrument & Multi-IDE JetBrains Workflow (WebStorm MCP + Rider)

- **Controlled Visual Exploration First (`explorations.html`):** Built three fair-comparison procedural Three.js worlds under locked camera, `y = 0` deck, player, hazards, and HUD — **A (Fragmented Field)**, **B (Living Membrane)**, and **C (Spatial Instrument)** — guided by two **Claude Opus 5.5** (`central run claude`) art-direction critiques. All three measured `< 2.7 ms` per frame (`FULL`) and `< 0.55 ms` per frame (`PERF`) at `1440×900` during `100%` escalation.
- **Disjoint Parallel IDE Execution (`E:\Hackathon\wt-v2-storm-loom`):**
  - **JetBrains Rider:** Implemented Milestone 3 (`src/utils/personalBestStore.ts`, `src/engine/Coaching.ts`, `TitleScreen.tsx` / `ResultsScreen.tsx` / `Leaderboard.tsx` Spatial Instrument refresh, plus `27` unit tests across `tests/personalBestStore.test.ts` and `tests/coaching.test.ts`) with zero `App.tsx` merge conflicts, executed `Balance Sim 500x` (`exit 0`, `29.18 s`), maintained documentation, and organized changes into 4 semantic JetBrains changelists (`V2-3D-Spatial-Instrument`, `V2-Offline-ElevenLabs-Audio`, `V2-Replay-Coaching-UI`, `V2-Docs-And-IDE-Workflow`).
  - **JetBrains WebStorm MCP:** Used `webstorm` MCP directly for `analyze_calls` call-hierarchy inspection, `optimize_imports`, `Vitest Suite` runs, and `lint_files` (`0` errors / `0` warnings / `0` weak warnings after extracting `drawDeckGrid`) — catching deprecated `React.MutableRefObject` usage, unused locals, and duplicated deck/vernier/JSX logic across the TypeScript/React/Three.js modules. *(Observation: Rider targets `.sln`/`.csproj` inspections cleanly while WebStorm natively inspects standalone TypeScript/React/Three.js modules.)*
- **Six-Colour Translucent Mineral Frame, 6 Playable Geometric Chambers & 23-File Offline Soundscape:** Added a 6-segment translucent crystal shader layer (`MeshPhysicalMaterial` with `transmission: 0`, Beer-Lambert interior absorption, baked `aEdge` bevels, opaque recessed spines, reactive graze/Overdrive bevel pulses, and a 1-draw-call floor spill shader), **6 Playable Geometric Chambers** (`Square`, `Circle`, `Hexagon`, `Triangle`, `Ellipsoid`, `Cone`) sharing `src/engine/ArenaShape.ts` pure clamping + `WaveSpawner.ts` shape-masked `16×16` fairness solver + `src/v2/explorations/arenaChambers.ts` translucent 6-colour 3D geometry (`tests/arenaShapes.test.ts`), and a **23-File Offline ElevenLabs Soundscape + AI Director Voice Pack** (`public/audio/*.mp3`: 3 state-driven music tracks, 13 SFX including separate warning, beam and ring cues, 7 AI Director TTS callouts with 4.5s classifier cooldown and music ducking, a master limiter, and procedural Web Audio fallback).
- **Clean Integration:** Integrated Milestone 2 (`Choreography.ts`, elevated Mineral Violet AI Director reactions, `y = 0` ink streaks, extended `AudioSynth` cues, procedural front-curb onboarding) alongside Milestone 3 into `App.tsx`, while preserving the `v1.0.0` tag and the `?renderer=2d` runtime fallback.

## 4. Claude Code + Junie: Review, Prototype, Commit

- **Split of work:** Claude Code (Claude Opus 5.6) reviewed the game, wrote short briefs, and tested results in a real browser. **Junie** made every project edit and commit. For the new 3D look and the Director floor, Claude Code wrote and measured the code in a throwaway copy; Junie then reviewed, applied, tested, and committed it.
- **Defects caught by checking, not assuming:**
  1. **Unfair-looking Pulse Rings:** the 3D ring was drawn wider than its lethal band as it grew. A signed-distance shader now draws it at the true `±7 u` width.
  2. **A frame rate that was not one:** an earlier `177.4 FPS` figure came from a debug timer that measured only the WebGL draw call and capped at `240`. Whole-page tests in Edge showed about `40 FPS` in play. Removing CSS backdrop blur and capping render resolution fixed most of it. Latest figures: about `108 FPS` on an RTX 4070 laptop; on integrated Intel graphics, about `55 FPS` at full quality and `64 FPS` in performance mode.
  3. **Lost dash input:** a dash pressed during the hit-stop freeze is now buffered; wave spacing was then tightened `15%` and the 500-run balance re-verified.
  4. **A demo that ignored players:** a 30-minute automated kiosk soak showed that a key press during the attract demo did not start a run. Any key or click now starts one directly.
- **Making the AI visible:** the Director's `5×5` heatmap moved from a small HUD box onto the arena floor, with target brackets and a callout naming the habit and the counter. The first version washed out amber telegraphs, so it was toned down until hazards stayed the brightest thing on the deck.
- **Verification:** `138/138` tests, including the 500-run balance simulation, plus a production build. Callout layout was checked in all six arenas, and the ship break with reduced motion on.
- **30-minute kiosk soak:** headless Edge on integrated Intel graphics, with an automated player. `0` errors, and the JavaScript heap went from `10.5 MB` to `11.0 MB`.

## 5. Remaining Manual Booth Checks

The following operational items remain manual booth steps prior to final Devpost submission:
- Recording gameplay, WebStorm and Rider footage for the demo video (under 3 minutes).
- Checking the game in a normal full-screen window on the actual booth computer and second monitor.
