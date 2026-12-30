# Rider Task — VECTOR STORM V2 (Milestone 3 / Task 8: Replay Loop, Personal Bests, Coaching Engine & Spatial Instrument UI)

You are working in `E:\Hackathon\wt-v2-storm-loom` on branch `feat/v2-storm-loom` for VECTOR STORM V2 ("THE SPATIAL INSTRUMENT").

Read `docs/superpowers/plans/2026-12-02-vector-storm-v2-spatial-instrument.md` (Milestone 3 / Task 8) plus `src/engine/ScoutReport.ts` and `src/utils/leaderboardStore.ts` before making edits.

## Strict File Ownership & Non-Collision Rules
- You ONLY create or modify these files:
  - Create: `src/utils/personalBestStore.ts`
  - Create: `src/engine/Coaching.ts`
  - Modify: `src/components/TitleScreen.tsx`
  - Modify: `src/components/ResultsScreen.tsx`
  - Modify: `src/components/Leaderboard.tsx`
  - Create: `tests/personalBestStore.test.ts`
  - Create: `tests/coaching.test.ts`
- DO NOT modify `src/App.tsx`, `src/v2/*`, `src/render/*`, `src/engine/Simulation.ts`, `src/engine/Hazards.ts`, `src/engine/WaveSpawner.ts`, `src/engine/AdaptiveDirector.ts`, or `src/engine/ScoutReport.ts` (WebStorm owns the 3D/audio files in parallel, and `App.tsx` will be wired together during final review).
- Keep ALL existing required prop signatures on `TitleScreen`, `ResultsScreen`, and `Leaderboard` 100% backward-compatible (any new props MUST be optional with clean defaults so `tsc --noEmit` passes immediately before `App.tsx` wiring).
- DO NOT run `git commit` or `git push`. Zero Riot/Cloud9/JetBrains/GRID logos or external URLs/fonts.

## Locked Spatial Instrument Palette & Design Language
- Obsidian `#11151B`, Porcelain `#E8E3D8`, Volt Lime `#D4F36A` (primary CTA / PB / positive player telemetry), Vermilion `#FF654E` (danger / Shields Down), Mineral Violet `#A99BCB` (AI Director reads & subtle borders), Amber `#E9B85C` (Clutch streaks & coaching opportunity callouts).
- Interface identity: **Precision Measurement Instrument** — crisp hairline borders, tabular numerals, strong hierarchy, immediately legible at 3 metres in a bright convention hall.

## Deliverables (TDD)
1. **`src/utils/personalBestStore.ts`:**
   - Versioned `localStorage` key `'vectorstorm.pb.v1'` (accepts injectable `StorageLike | null`, safe when `localStorage` throws/is absent, matching `leaderboardStore.ts` pattern).
   - Tracks `{ bestScore, longestSurvivalMs, bestPeakMultiplier, bestGrazes, totalRuns, clearedRuns, dayKey }`.
   - Exports: `PB_STORAGE_KEY`, `loadPersonalBest(now?, storage?)`, `recordPersonalBest(report: ScoutReport, now?, storage?) => { previous: PersonalBestRecord; current: PersonalBestRecord; isNewBestScore: boolean; isNewLongestSurvival: boolean }`, `clearPersonalBest(storage?)`.
   - Automatically resets daily when `dayKey` changes (for booth kiosk days).
2. **`src/engine/Coaching.ts`** (pure, deterministic — identical inputs MUST always produce identical strings):
   - `buildCoachingLine(report: ScoutReport, priorPb: PersonalBestRecord | null, dailyTopScore?: number | null): string` checking rules in strict priority order:
     1. New PB (`score > priorPb.bestScore` or `survivalMs > priorPb.longestSurvivalMs` when `priorPb.totalRuns > 0`).
     2. Close to PB survival (`<= 5 s` below `priorPb.longestSurvivalMs`) or within `10%` of `#1` daily score.
     3. Early defeat (`!report.cleared && report.survivalMs < 12_000`).
     4. Dominant AI Director habit (`report.scoutRead !== 'UNPREDICTABLE GHOST'`) with habit-specific counter tip (`CORNER CAMPER`, `CENTER HUGGER`, `EDGE SKIRTER`, `DASH SPAMMER`).
     5. High grazes (`report.grazes >= 5`) with low Clutch (`report.peakMultiplier < 2.0`) or `report.phaseThroughs === 0`.
     6. Fallback motivating survival/score target referencing longest survival or storm clear goal.
   - `computeRunBadges(report: ScoutReport, isNewPb?: boolean): RunBadge[]` returning concise instrument tags (`NEW PERSONAL BEST`, `STORM SOLVED`, `GHOST STEP` for `closestCallU !== null && closestCallU < 12`, `BEAM PHASER` for `phaseThroughs >= 3`, `CLUTCH 3x+` for `peakMultiplier >= 3`, `UNPREDICTABLE` for `scoutRead === 'UNPREDICTABLE GHOST'`).
3. **Spatial Instrument UI Refresh (Backward-Compatible Optional Props):**
   - **`src/components/TitleScreen.tsx`:** Restyle to Obsidian/Porcelain/Volt Lime precision instrument card; make `MOVE. DASH. SURVIVE 60 SECONDS.` and `PLAY (ENTER)` bold at 3 metres; support optional `personalBest?: PersonalBestRecord` badge.
   - **`src/components/ResultsScreen.tsx`:** Restyle to Precision Instrument Scout Report; accept optional `coachingLine?: string`, `badges?: RunBadge[]`, and `personalBest?: PersonalBestRecord` (fallback via `buildCoachingLine(report, null)` when omitted). Highlight the 1-line motivating Next Run Opportunity above `RETRY (R)`, preserving keyboard-only 3-letter initials entry (`Enter`/`Esc`/`Backspace`) and `R`/`M` key-conflict guards intact.
   - **`src/components/Leaderboard.tsx`:** Restyle to match the Obsidian/Porcelain/Amber Spatial Instrument aesthetic for the `#/leaderboard` second monitor, preserving live `BroadcastChannel` telemetry, new-high-score banner, and compact Top 5 Title mode.
4. **Unit Tests:**
   - `tests/personalBestStore.test.ts`: save/load, daily rollover reset, new-PB flags, corrupted JSON & null storage resilience.
   - `tests/coaching.test.ts`: table-driven test for EVERY rule priority (1–6), every AI Director habit string, badge triggers, and strict determinism check.

## Verification
Run inside `E:\Hackathon\wt-v2-storm-loom`:
- `npx tsc --noEmit`
- `npm test -- --run tests/personalBestStore.test.ts tests/coaching.test.ts tests/scoutReport.test.ts tests/leaderboardStore.test.ts tests/stateTransitions.test.ts`
Report exact modified/created files and test results.
