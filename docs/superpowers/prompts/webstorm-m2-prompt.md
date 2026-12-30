# WebStorm Task — VECTOR STORM V2 (Milestone 2 + Task 7: 3D Choreography, Game Feel, Living AI Director & Audio)

You are working in `E:\Hackathon\wt-v2-storm-loom` on branch `feat/v2-storm-loom` for VECTOR STORM V2 ("THE SPATIAL INSTRUMENT").

Read `docs/superpowers/plans/2026-12-02-vector-storm-v2-spatial-instrument.md` (Milestone 2 & Task 7) plus `src/v2/runtime/StormLoomScene.ts`, `src/v2/explorations/worlds.ts`, `src/v2/explorations/playerEntity.ts`, `src/v2/components/Arena3DCanvas.tsx`, and `src/render/AudioSynth.ts` before making edits.

## Strict File Ownership & Non-Collision Rules
- You ONLY create or modify these files:
  - Create: `src/v2/runtime/Choreography.ts`
  - Modify: `src/v2/explorations/worlds.ts`
  - Modify: `src/v2/explorations/playerEntity.ts`
  - Modify: `src/v2/runtime/StormLoomScene.ts`
  - Modify: `src/v2/components/Arena3DCanvas.tsx`
  - Modify: `src/render/AudioSynth.ts`
  - Create: `tests/v2Choreography.test.ts`
- DO NOT modify `src/App.tsx`, `src/engine/*`, `src/utils/*`, `src/components/TitleScreen.tsx`, `src/components/ResultsScreen.tsx`, or `src/components/Leaderboard.tsx` (Rider owns those files in parallel).
- DO NOT run `git commit` or `git push`.
- Zero external assets, HDRIs, CDNs, `MeshPhysicalMaterial.transmission`, or `ctx.shadowBlur`. Keep zero per-tick heap allocations in the 60 Hz render loop.

## Locked Palette & Visual Rules
- Obsidian `#11151B`, Porcelain `#E8E3D8`, Volt Lime `#D4F36A` (PLAYER ONLY), Vermilion `#FF654E` (ACTIVE LETHAL HAZARDS ONLY), Mineral Violet `#A99BCB` (GYRO CORE & AI DIRECTOR REACTIONS ONLY), Amber `#E9B85C` (TELEGRAPHS, CLUTCH NOTCHES, CALIBRATION).
- Never obscure or alter the `y = 0` SDF collision footprints. All AI Director environmental reactions MUST stay elevated (`y > 1.5`) in Mineral Violet and limited to 1 active classifier at a time.

## Deliverables (TDD)
1. **`src/v2/runtime/Choreography.ts`** (pure presentation-only state machine; never delays `Simulation`):
   - **1.1 s Non-Blocking Run-Start (`startIntro()`, `snapIntro()`):**
     - `0–300 ms`: gimbal snap from idle to zero-datum (`easeOutBack`).
     - `300–700 ms`: plumb-reticle drop to center + `y = 0` Porcelain/Volt spawn ripple.
     - `700–1100 ms`: sequential 3-segment curb cue highlight (`MOVE. DASH. SURVIVE 60 SECONDS.`).
     - `snapIntro()` (called on `R` instant restart): snaps all intro/outro tweens to steady-state in 1 frame (`0 ms` lag).
   - **3s Curb Onboarding Dismissal:** Tracks whether the player has moved or dashed in the current run (`markPlayerActed()`) and fades out the 3-segment curb instruction cleanly on first input.
   - **50s–60s Final Climax & Outros:** Computes `convergence` (`0 -> 1` across `50,000–60,000 ms`) for gimbal alignment + plumb descent, plus presentation-only `STORM CLEARED` (gimbal lock solve + 400 ms Porcelain curb pulse) and `SHIELDS DOWN` (300 ms visual slow-factor `0.25x` + outer ring unbalanced wobble + brief Vermilion core fault).
2. **`src/v2/explorations/worlds.ts` (`buildSpatialInstrument`):**
   - Accept optional `InstrumentCueState` in `update(timeSec, escalation, perfMode, cues?)` supporting `introSnap`, `convergence` (`50–60s`), `outroMode` (`'none' | 'cleared' | 'failed'`, `outroProgress`), `activeClassifier` (`'CORNER_CAMPER' | 'CENTER_HUGGER' | 'EDGE_SKIRTER' | 'DASH_SPAMMER' | null`), `grazePulse`, and `clutchLevel` (`1..5` discrete Amber notches on inner ring):
     - `CORNER_CAMPER`: nearest A Porcelain monolith leans inward + B filament highlights Mineral Violet.
     - `CENTER_HUGGER`: Gyro Core descends slightly + inner gimbal tightens radially.
     - `EDGE_SKIRTER`: B translucent membrane sails billow inward cleanly.
     - `DASH_SPAMMER`: Ring 1 instanced vernier tick ladders desync/stutter briefly.
   - Keep `explorations.html` working unchanged when `cues` is omitted.
3. **`src/v2/explorations/playerEntity.ts`:**
   - Add visual-only velocity roll/pitch banking tilt + a pre-allocated ring buffer of fading Porcelain/Volt Lime dash ink streaks flush on `y = 0.014` (`polygonOffset`).
4. **`src/v2/runtime/StormLoomScene.ts` & `src/v2/components/Arena3DCanvas.tsx`:**
   - Wire `Choreography`, illuminated front-curb 3-segment procedural canvas engraving (`MOVE. DASH. SURVIVE 60 SECONDS.`), `sim.cues.graze` / `sim.cues.phase` / `sim.cues.dash` / `sim.director.activeCallout` into `buildSpatialInstrument` and `playerEntity`.
   - Accept optional `restartNonce?: number` prop on `Arena3DCanvas` (for instant `R` tween snap) without changing required prop signatures.
5. **`src/render/AudioSynth.ts`:**
   - Add optional methods under the existing 12-voice cap & mute flag: `playIntroThump()`, `playDirectorCue()`, `playVictoryChord()`, `playShieldsDown()`. Keep all existing methods and `tests/audioSynth.test.ts` passing.
6. **`tests/v2Choreography.test.ts`:**
   - Unit tests verifying 1.1 s intro phases, `snapIntro()` immediate 1-frame reset, first-input curb dismissal, 50s–60s convergence ramp, and single-active classifier clamping.

## Verification
Run inside `E:\Hackathon\wt-v2-storm-loom`:
- `npx tsc --noEmit`
- `npm test -- --run tests/v2Choreography.test.ts tests/v2Core.test.ts tests/audioSynth.test.ts tests/fairness.test.ts`
Report exact modified/created files and test results.
