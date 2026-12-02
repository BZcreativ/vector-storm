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

## 3. Multi-CLI Worktree Orchestration via JetBrains Central (`central run`)

- **Isolated parallel tracks:**
  - Track B (`?perf=1` Soak HUD & `16:9` desktop booth layout) was implemented in an isolated git worktree via Claude (`claude-sonnet-5-5`).
  - Track C (`tools/extract_wave_profiles.py` local-only `.jsonl.zst` streaming extractor, `src/data/waveProfileLoader.ts`, and synthetic unit fixtures) was implemented in a parallel git worktree via Codex (`gpt-5.6-sol`), then verified against a local sparse clone of `stl-hackathon-2026-grid-starter` outside the repo (`3,411` bytes across `6` `grid-aggregate` profiles, `0` leaked identifiers, gitignored by `src/data/*.local.json`).
  - **Zero-config-clobbering routing & `$0.00` commits:** `central run <agent> -- ...` routes agents through JetBrains Central (`127.0.0.1:19516`) per launch without mutating `~/.claude/settings.json` or `~/.codex/config.toml`, while `central run junie -- --model=junie-lite` executes scoped GitHub commit/push tasks at `$0.00` credit cost.
- **Public deployment:** Published on GitHub Pages via `.github/workflows/deploy.yml` (clean CI build with authored profiles only; no proprietary GRID artifacts in git or `dist/`).

## 4. Remaining Manual Booth Checks

The following operational items remain manual booth steps prior to final Devpost submission:
- Recording JetBrains Air agent diff-review screenshots/video clips inside WebStorm/Rider.
- Running the 30-minute continuous Attract Mode soak test in desktop Chrome with `?perf=1` enabled and recording final endurance metrics.
