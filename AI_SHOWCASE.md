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
- **Observed 500-run result (`reactionDelayMs = 250`, seed `2026`):**
  - `fairnessViolations`: `0`
  - `clearRate`: `0.416` (within target `0.25–0.45`)
  - `survival20sRate`: `0.998` (`>= 0.90`)
  - `directorEngagementRate`: `1.00` (`>= 0.80`)

## 3. Pending Manual / External Verification

The following items are **not** automated in this local folder and remain to be completed manually prior to final Devpost submission:
- Recording JetBrains Air agent diff-review screenshots/video clips inside WebStorm.
- Running the 30-minute continuous Attract Mode soak test in desktop Chrome and recording actual p99 frame-time / JS heap numbers.
- Pushing to a public GitHub repository and enabling GitHub Pages deployment (`.github/workflows/deploy.yml`).
