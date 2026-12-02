# VECTOR STORM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the offline VECTOR STORM booth game with a deterministic 60-second Solo Storm loop, adaptive rule-based AI, Scout Report, safe local leaderboard, and tested Must-tier behavior.

**Architecture:** Keep `src/engine/` pure TypeScript and DOM-free, with a seeded 60 Hz simulation and pre-allocated pools. A Canvas 2D renderer and browser adapters handle timing, controls, audio, and visibility; React/Tailwind handles screens and booth HUD outside the simulation loop.

**Tech Stack:** TypeScript 5.x, Vite, React, Tailwind CSS, HTML Canvas 2D, Web Audio API, Vitest; Python is excluded until the optional local-only GRID extractor is separately authorized and supplied with a valid dataset.

**Spec:** `vector_storm_prd_technical_specification.md`; design: `docs/superpowers/specs/2026-12-02-vector-storm-design.md`.

## Global Constraints

- The logical arena is `800 × 800`; player visual radius `14 u`, hurtbox radius `8 u`, graze radius `26 u`, movement cap `340 u/s`, dash distance `150 u` over `180 ms`, i-frames `180 ms`, dash cooldown `1.4 s`, dash buffer `100 ms`, and post-hit invulnerability `1.0 s`.
- The run lasts `60.0 s`: warmup `0:00–0:15`, patterns `0:15–0:40`, overdrive `0:40–1:00`; outro is `0.8 s`.
- Sweep Beam: `0.65 s` telegraph, `0.35 s` lethal, `22 u` full width, `0.15 s` fade; Pulse Ring: `0.60 s` telegraph, `240–320 u/s`, max radius `200–320 u`, `14 u` band, `0.15 s` fade. Every lethal hazard telegraphs at least `0.55 s`.
- Simulation runs at fixed `60 Hz`; Director at `10 Hz`; all randomness uses one seeded PRNG owned by `resetRun(seed)`; engine imports no DOM, Canvas, `window`, or React.
- Pool capacities: `64` hazards, `256` particles, `32` floating callouts, `12` active audio voices; reset must not reload the page and must complete in `<200 ms`.
- Must Director: 5×5 heatmap, `3.0 s` half-life, silent first `15 s`, per-classifier `4.0 s` cooldown, `10%` hysteresis, Corner Camper `45%`/`35%`, Center Hugger `55%`/`45%`; adaptations replace or modulate a scheduled beat and preserve the fairness invariant.
- Fairness check: 16×16 grid, `50 u` pitch, `50 ms` sampling, at least `15%` safe cells at every step, a safe path from the spawn-time player cell at no more than `340 u/s`, and one dash only if cooldown permits.
- The title/results/leaderboard store uses `localStorage` key `vectorstorm.scores.v1`; second-window channel is `BroadcastChannel('vectorstorm-booth')`, telemetry at `10 Hz`.
- All runtime assets are local; no CDN, remote API, analytics, or Riot/Cloud9/JetBrains/GRID logos or wordmarks. Do not use per-entity `shadowBlur` in the frame loop.
- Keep GRID files and derived data out of the repository and public bundle. Do not claim a GitHub deployment, external submission, soak result, or JetBrains workflow evidence unless actually performed and verified.
- The supplied folder is not a Git repository; do not create commits. Implement in the supplied project root, which currently contains only the product specification and this design/plan.

## Review Focus

- Malformed or out-of-range wave profile data must be rejected before spawning; test invalid phases, non-finite numbers, and unsupported hazard weights in Task 1.
- Degenerate collision geometry and arena-edge movement must not create NaN results or false hits; test zero-length beams and ring-center contact in Task 2, and clamped movement in Task 3.
- Same-tick hit, graze, and Phase-Through overlap must award only the correct result; test Phase-Through precedence, one graze per activation, hit lockout, and shield/multiplier reset in Task 3.
- Input/state edge cases must not strand a booth player or steal initials; test buffered dash, stationary dash direction, `R`/`M` while initials are open, focus pause, and idle return in Tasks 3 and 7.
- Browser persistence and messaging may be absent or malformed; test corrupt score data, initials filtering/`???`, and safe channel/storage handling in Task 6 and Task 8.

---

### Task 1: Bootstrap and wave contract

**Files:**
- Create: `package.json`, `package-lock.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `postcss.config.js`, `tailwind.config.js`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`
- Create: `src/engine/WaveSchema.ts`, `src/data/waveProfiles.json`, `tests/waveSchema.test.ts`, `vitest.config.ts`

**Interfaces:**
- Produces `WaveProfile` with `id`, `name`, `source: "authored" | "grid-aggregate"`, and `phases: { startSec, endSec, burstIntervalMs, angularSpreadDeg, density, hazardWeights }[]`.
- Exports `validateWaveProfiles(value: unknown): WaveProfile[]` and throws a descriptive `Error` for invalid input.

- [ ] **Step 1: Scaffold only the Vite + React + TypeScript + Tailwind + Vitest package/configuration** and install the pinned lockfile; create no game behavior yet.
- [ ] **Step 2: Write tests** `accepts six valid authored profiles` and `rejects invalid phase ranges, non-finite values, and unsupported hazard weights`; assert valid count six and invalid input throws.
- [ ] **Step 3: Run `npm test -- --run tests/waveSchema.test.ts`**; expected: FAIL on missing validator behavior, not a missing package/test runner.
- [ ] **Step 4: Implement schema validation, six hand-authored profiles, and the minimal React entry.** Use only values authored in this project; do not add GRID-derived values.
- [ ] **Step 5: Run `npm test -- --run tests/waveSchema.test.ts`**; expected: PASS, both schema cases.
- [ ] **Step 6: Run `npm run build`**; expected: successful static production build.

### Task 2: Deterministic primitives, pools, and collision geometry

**Files:**
- Create: `src/engine/Vector.ts`, `src/engine/Random.ts`, `src/engine/ObjectPool.ts`, `src/engine/Collision.ts`
- Create: `tests/vector.test.ts`, `tests/collision.test.ts`, `tests/randomAndPool.test.ts`

**Interfaces:**
- `Vector2 = { x: number; y: number }`; vector helpers are pure functions.
- `createRandom(seed: number): () => number` is deterministic and is the only simulation random source.
- `ObjectPool<T>` receives a capacity and entity factory, pre-allocates a fixed capacity, and exposes allocation-free `acquire(): T | undefined`, `release(item)`, `reset()`, `forEachActive(callback)`, and `activeCount`.
- `distanceToSegment(point, start, end): number`, `distanceToRing(point, center, radius): number`, `segmentHit`, `segmentGraze`, `ringHit`, and `ringGraze` implement the spec geometry using half-width plus hurtbox/graze radius.

- [ ] **Step 1: Write collision tests** for point-to-segment distance (including a zero-length segment), Pulse Ring band contact, hit/graze thresholds, and stable equality-boundary behavior; write pool reset/capacity and seeded RNG repeatability tests.
- [ ] **Step 2: Run `npm test -- --run tests/collision.test.ts tests/randomAndPool.test.ts`**; expected: FAIL because the primitives are absent.
- [ ] **Step 3: Implement the pure helpers, deterministic PRNG, and fixed-capacity pool.** No DOM imports; pool exhaustion returns no slot and does not allocate another entity.
- [ ] **Step 4: Run the same focused tests**; expected: PASS, including zero-length geometry and full pool reset.

### Task 3: Simulation, movement, hazards, scoring, and run reset

**Files:**
- Create: `src/engine/Simulation.ts`, `src/engine/Hazards.ts`
- Modify: `src/engine/ObjectPool.ts`
- Create: `tests/simulation.test.ts`, `tests/resetAndPool.test.ts`

**Interfaces:**
- `GameState = "TITLE" | "PLAYING" | "PAUSED" | "OUTRO" | "RESULTS"`; `Simulation` owns all run state.
- `createSimulation(): Simulation`; `resetRun(simulation: Simulation, seed: number): void`; `stepSimulation(simulation: Simulation, input: InputFrame, dt: 1 / 60): void`.
- `InputFrame` carries normalized movement, dash edge, activity, and optional pointer coordinates for Mouse Follow; player position is clamped to `[8, 792]`.
- Hazard activations track graze/phase/hit award locks; `resetRun` resets timers, RNG, entities, heatmap, score, and cooldowns without replacing fixed pools.

- [ ] **Step 1: Write simulation tests** for normalized 8-way movement at `340 u/s`, arena clamping, mouse-follow `6 u` deadzone and `340 u/s` cap, `150 u`/`180 ms` dash with `100 ms` input buffer and stationary last direction, exact Sweep Beam/Pulse Ring telegraph/lethal/fade phases, warmup/pattern/overdrive timing, 60-second clear, and shield-loss outro.
- [ ] **Step 2: Write scoring tests** for `100 points/s × multiplier`, multiplier cap `5.0x` with no passive decay, graze `+0.25` once per activation and only outside the `8 u` hurtbox, `250 × multiplier` Phase-Through once with precedence over Graze, shield-hit lockout for that activation, `1.0 s` hit invulnerability, two-tick (`33 ms`) hit-stop that freezes run time, and `1,000` clear bonus per remaining shield.
- [ ] **Step 3: Run `npm test -- --run tests/simulation.test.ts tests/resetAndPool.test.ts`**; expected: FAIL on missing simulation behavior assertions, not a module-resolution error.
- [ ] **Step 4: Implement simulation and hazard lifecycle** using fixed `1/60 s` ticks, three shields, exact scoring, fixed pools (`64/256/32`), and reusable state in `resetRun`; dynamic entities must use pools and simulation steps must not allocate replacement entity collections.
- [ ] **Step 5: Run the focused simulation/reset tests**; expected: PASS, including 10 consecutive resets with no stale hazards or score state and every reset completing in `<200 ms`.

### Task 4: Fairness-checked wave spawning

**Files:**
- Create: `src/engine/WaveSpawner.ts`
- Modify: `src/engine/Simulation.ts`
- Create: `tests/fairness.test.ts`

**Interfaces:**
- `HazardBeat = { hazards: HazardCandidate[] }`; `SafeGrid = { steps: number; cells: Uint8Array }`, with `16×16` cells at each `50 ms` sample.
- `buildSafeGrid(candidate: HazardBeat, state: Simulation): SafeGrid` evaluates candidate and already-scheduled lethal geometry; a cell is safe only when its whole rectangle stays at least `8 u` clear of lethal geometry.
- `isCandidateFair(candidate: HazardBeat, state: Simulation): boolean` requires at least `15%` safe cells at every sample and an escape path from the player's current cell through safe cells at every sample.
- `findSafePath(startCell: GridCell, safeGrid: SafeGrid, movementSpeed: 340, dashReadyInMs: number): boolean` searches time-expanded cell centers, sampling traversed cells every `50 ms`; it permits one `150 u` dash over `180 ms` only after the cooldown is ready.
- `spawnFairBeat(state: Simulation, candidate: HazardBeat): Hazard[] | undefined` tries shifted candidates and otherwise sets a `200 ms` defer.

- [ ] **Step 1: Write fairness tests** for at least 15% safe cells at each sample, reachable and unreachable routes, dash allowed only when ready in time, and deferral when no candidate passes.
- [ ] **Step 2: Run `npm test -- --run tests/fairness.test.ts`**; expected: FAIL because the fairness evaluator is absent.
- [ ] **Step 3: Implement candidate evaluation and safe-path search** using the spec's grid, time step, player speed, and hazard geometry; a cell counts safe only when the whole cell stays at least `8 u` away from lethal geometry, and the path may use one dash only if its cooldown ends in time; include already-scheduled hazards.
- [ ] **Step 4: Run the focused fairness tests**; expected: PASS, all constructed unsafe candidates rejected and safe paths accepted.

### Task 5: Adaptive Director and deterministic bot

**Files:**
- Create: `src/engine/AdaptiveDirector.ts`, `src/engine/Bot.ts`
- Modify: `src/engine/Simulation.ts`, `src/engine/WaveSpawner.ts`
- Create: `tests/director.test.ts`

**Interfaces:**
- `updateDirector(director: AdaptiveDirectorState, player: PlayerState, runTimeMs: number, dt: number): DirectorUpdate` runs at 10 Hz.
- Classifier ids include `CORNER_CAMPER` and `CENTER_HUGGER`; adaptive wave modifications replace/modulate a scheduled beat and retain fairness validation.
- `stepBot(bot: BotState, simulation: Readonly<Simulation>, reactionDelayMs: number): InputFrame` is deterministic and usable headlessly.

- [ ] **Step 1: Write Director tests** for 5×5 heatmap normalization/3-second half-life, no adaptation before 15 seconds, Corner Camper `45%`/`35%`, Center Hugger `55%`/`45%`, 4-second cooldown, 10% hysteresis, deterministic same-seed output, and a transparent adaptation that passes the fairness check rather than stacking unbounded hazards.
- [ ] **Step 2: Run `npm test -- --run tests/director.test.ts`**; expected: FAIL because the Director is absent.
- [ ] **Step 3: Implement the Must classifiers, heatmap, tactical callout event, and bot.** The HUD event identifies targeted cells; Director changes must pass `isCandidateFair`.
- [ ] **Step 4: Run the focused Director tests**; expected: PASS, classifier thresholds and cooldown behavior match the spec.

### Task 6: Canvas renderer and fixed-step browser loop

**Files:**
- Create: `src/render/Renderer.ts`, `src/components/ArenaCanvas.tsx`, `src/components/AiBrainHud.tsx`
- Create: `src/render/Coordinates.ts`
- Modify: `src/App.tsx`, `src/styles.css`
- Create: `tests/renderMath.test.ts` only for pure coordinate/letterbox helpers

**Interfaces:**
- `renderFrame(context: CanvasRenderingContext2D, simulation: Readonly<Simulation>, alpha: number, dpr: number): void` draws visuals without mutating simulation state.
- `ArenaCanvas` owns browser input, accumulator loop, DPR scaling, and visibility pause; it calls `stepSimulation` at `1/60 s` and renders interpolated state.
- `AiBrainHud` renders normalized 5×5 occupancy and the Director’s current callout from React state snapshots, not from the 60 Hz tick.

- [ ] **Step 1: Write tests** for world-to-screen letterboxing and DPR-independent logical geometry.
- [ ] **Step 2: Run `npm test -- --run tests/renderMath.test.ts`**; expected: FAIL because the coordinate helpers are absent.
- [ ] **Step 3: Implement the additive Canvas renderer and fixed-step browser host.** Use `#060B19`, `#0E1A36`, `#00AEEF`, `#FFB800`, and `#FF2A85`; use 2–3 additive strokes and offscreen particle sprites, never per-entity `shadowBlur`. Render dash-ready ring, graze sparks/callout, shield-hit pips, final-five-second perimeter pulse, and AI adaptation border/HUD flashes without audio.
- [ ] **Step 4: Run the focused tests and `npm run build`**; expected: PASS and a successful production bundle.

### Task 7: Game screens, Scout Report, initials, and local scores

**Files:**
- Create: `src/utils/leaderboardStore.ts`, `src/utils/profanityFilter.ts`
- Create: `src/engine/ScoutReport.ts`, `src/components/ResultsScreen.tsx`, `src/components/Leaderboard.tsx`
- Modify: `src/App.tsx`, `src/styles.css`
- Create: `tests/leaderboardStore.test.ts`, `tests/profanityFilter.test.ts`, `tests/scoutReport.test.ts`

**Interfaces:**
- `saveScore(score: ScoreRecord): void`, `loadScores(): ScoreRecord[]`, `getDailyScores(now: Date): ScoreRecord[]`; store `{ initials, score, cleared, survivalMs, grazes, peakMult, scoutRead, timestamp }` under `vectorstorm.scores.v1`.
- `isAllowedInitials(value: string): boolean` checks exactly three uppercase alphanumeric characters against a compact local blocklist.
- `buildScoutReport(simulation: Readonly<Simulation>): ScoutReport` returns closest call, dodge lead time, 5×5 arena coverage, AI Scout Read/unpredictable fallback, and adaptations survived.

- [ ] **Step 1: Write tests** for corrupt localStorage values, daily local-calendar filtering and all-time ranking, top-ten order, blocked initials, `???` fallback, Scout Report boundaries (`<40 u`, `>30%` classifier time), keyboard-only `A`–`Z`/`0`–`9` entry with arrows/Enter/Backspace, and key handling so `R`/`M` remain initials until confirm/skip.
- [ ] **Step 2: Run `npm test -- --run tests/leaderboardStore.test.ts tests/profanityFilter.test.ts tests/scoutReport.test.ts`**; expected: FAIL because the store and report are absent.
- [ ] **Step 3: Implement storage, profanity filter, keyboard-only initials flow, and Scout Report UI.** Keep all DOM/localStorage access outside the pure engine; isolate browser storage access behind a small adapter.
- [ ] **Step 4: Run the focused tests**; expected: PASS, including safe fallback for malformed persisted data.

### Task 8: Required state transitions and kiosk safeguards

**Files:**
- Create: `src/components/TitleScreen.tsx`
- Modify: `src/App.tsx`, `src/components/ArenaCanvas.tsx`, `src/engine/Simulation.ts`, `src/styles.css`
- Create: `tests/stateTransitions.test.ts`

**Interfaces:**
- State transition inputs cover PLAY/Enter, blur/focus, `R`, idle counters, initials confirmation, and kiosk mode. `R` restarts from Playing, Paused, or Results; `Esc` only skips an open initials entry.
- `?kiosk=1` suppresses non-kiosk modes, settings other than mute, and external links; first key/click requests fullscreen.

- [ ] **Step 1: Write tests** for Title→Playing→Paused/Playing→Outro→Results, 10-second abandoned run and paused timeout, 20-second results timeout, `R` restart from Playing/Paused/Results, initials precedence, and kiosk restrictions/fullscreen request.
- [ ] **Step 2: Run `npm test -- --run tests/stateTransitions.test.ts`**; expected: FAIL because the required transitions and kiosk adapter are absent.
- [ ] **Step 3: Implement the required state transitions, kiosk idle rules, title top-five display, Mouse Follow toggle, and first-input fullscreen request.** Any blur/visibility pause suspends gameplay and resumes only on focus.
- [ ] **Step 4: Run the focused tests and `npm run build`**; expected: PASS and a successful build.

### Task 9: Procedural audio and mute lifecycle

**Files:**
- Create: `src/render/AudioSynth.ts`
- Modify: `src/components/ArenaCanvas.tsx`, `src/App.tsx`
- Create: `tests/audioSynth.test.ts`

**Interfaces:**
- `createAudioSynth(): AudioSynth` lazily initializes/resumes Web Audio after user input, persists mute state, exposes game event cues, suspends on pause, and disposes resources.
- `AudioSynth` caps active voices at 12 and disconnects completed nodes.

- [ ] **Step 1: Write tests** for the 12-voice cap/oldest voice stealing, mute persistence, and pause/resume state using an injected minimal AudioContext-compatible test boundary.
- [ ] **Step 2: Run `npm test -- --run tests/audioSynth.test.ts`**; expected: FAIL because the synth is absent.
- [ ] **Step 3: Implement synthesized pulse with 100 ms lookahead and 110→132 BPM ramp, plus graze, dash, hit, and clear cues.** Add matching visual cues regardless of mute; no audio assets.
- [ ] **Step 4: Run the focused tests**; expected: PASS, voice count never exceeds 12 and node cleanup occurs.

### Task 10: Should-tier booth features and balance simulation

**Files:**
- Create: `src/utils/boothChannel.ts`
- Modify: `src/components/Leaderboard.tsx`, `src/components/TitleScreen.tsx`, `src/App.tsx`, `src/styles.css`, `src/engine/Simulation.ts`
- Create: `tests/boothChannel.test.ts`, `tests/balanceSim.test.ts`, `tests/reducedFlash.test.ts`

**Interfaces:**
- `createBoothChannel(): BoothChannelAdapter` publishes run time, score, multiplier, and AI callouts at 10 Hz; `getBoothRoute(locationHash: string): "game" | "leaderboard"` routes `#/leaderboard`.
- Attract mode begins after 30 seconds idle on Title and exits immediately on any input. The spectator window listens to BroadcastChannel and `storage`; clear/export controls are only on `#/leaderboard`.
- `runBalanceSimulation(seed: number, runs: 500, reactionDelayMs: 250): BalanceMetrics` reports fairness violations, clear rate, 20-second survival rate, and Director engagement rate.

- [ ] **Step 1: Write tests** for deterministic 500-run metrics, `#/leaderboard` route, telemetry shape and 10 Hz interval, attract timeout/exit, reduced-flash auto-detection/toggle, and score/high-score updates reaching the second window within 1 second.
- [ ] **Step 2: Run the focused tests**; expected: FAIL because the Should-tier behaviors are absent.
- [ ] **Step 3: Implement attract mode, dedicated second-monitor view, BroadcastChannel/storage updates, `Ctrl+Shift+L` confirmation, CSV export via `Ctrl+Shift+E`, and reduced-flash mode.** Add matching game events to the 500-run headless harness and use the exact four balance criteria in the spec.
- [ ] **Step 4: Run `npm test -- --run tests/boothChannel.test.ts tests/reducedFlash.test.ts tests/balanceSim.test.ts`**; expected: PASS, including zero fairness violations, 25–45% clear rate, ≥90% 20-second survival, and ≥80% with an adaptation.

### Task 11: Remaining Should-tier hazard variety

**Files:**
- Modify: `src/engine/AdaptiveDirector.ts`, `src/engine/Hazards.ts`, `src/engine/WaveSpawner.ts`, `src/engine/Bot.ts`
- Modify: `tests/director.test.ts`, `tests/balanceSim.test.ts`

**Interfaces:**
- Add `EDGE_SKIRTER` (`70%` trigger / `60%` release), `DASH_SPAMMER` (3 consecutive dashes within `150 ms` of cooldown completion), and Crossfire Vector paired beams.

- [ ] **Step 1: Write tests** for each new classifier threshold/response and paired-beam collision/telegraph timing.
- [ ] **Step 2: Run the focused tests**; expected: FAIL because the optional classifiers and Crossfire are absent.
- [ ] **Step 3: Implement the optional classifiers and Crossfire Vector; route every adaptation through fairness validation.** Keep authored profile data usable without GRID-derived input.
- [ ] **Step 4: Re-run the 500-run balance test and full suite**; expected: PASS without violating any of the four balance thresholds.

### Task 12: Documentation, local IDE configuration, and static deployment workflow

**Files:**
- Create: `README.md`, `METHODOLOGY.md`, `AI_SHOWCASE.md`, `SUBMISSION_DESCRIPTION.md`, `LICENSE`, `.gitignore`, `.github/workflows/deploy.yml`
- Create: `.idea/runConfigurations/Dev_Server.xml`, `.idea/runConfigurations/Vitest_Suite.xml`, `.idea/runConfigurations/Balance_Sim_500x.xml`, `.idea/inspectionProfiles/Project_Default.xml`, `.idea/codeStyles/Project.xml`, `.junie/guidelines.md`
- Modify: `vite.config.ts`, package scripts as required

- [ ] **Step 1: Document the actual build, controls, booth setup, architecture, fairness math, and rule-based AI.** `AI_SHOWCASE.md` may include only prompts, diffs, human corrections, and measurements actually observed during this implementation; leave unavailable Air/IDE/browser evidence explicitly unclaimed.
- [ ] **Step 2: Add MIT license, ignore rules** for `*.zst`, `*.jsonl`, `*.local.json`, `grid-starter/`, `.idea/workspace.xml`, `.idea/usage.statistics.xml`, `.idea/shelf/`, and local secrets; add Vite `base: './'` and GitHub Actions Pages build/deploy configuration.
- [ ] **Step 3: Add run configurations and project-specific `.junie/guidelines.md`** consistent with the implemented scripts and this specification; do not invent `.air/` schema or Air activity evidence.
- [ ] **Step 4: Run `npm test -- --run`, `npm run build`, and verify generated static output has no runtime network dependency or GRID/local profile files.** Expected: tests pass, build succeeds, and only authored profiles enter `dist/`; document a 30-minute Chrome attract-mode soak procedure and report it unverified unless actually run.

## Final Acceptance

- [ ] `npm ci`, `npm run dev`, `npm test -- --run`, and `npm run build` work from this project root.
- [ ] Must-tier mechanics, state transitions, AI adaptation, local score flow, and zero-audio readability are tested; the full engine suite is deterministic for fixed seeds.
- [ ] Production build is static, relative-path compatible, and contains only hand-authored data; no GRID input, local derived files, remote assets, or trademarked marks are included.
- [ ] Report browser-only requirements (offline two-window sync, kiosk fullscreen, actual Chrome 30-minute soak, performance/heap numbers), hosting, and submission as unverified until separately run/authorized.