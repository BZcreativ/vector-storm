# VECTOR STORM — Methodology & Technical Architecture

## 1. Solving the Category 3 (Event Mini Game) Problem

Live esports booth games fail when onboarding takes more than a few seconds, rounds drag past 3 minutes, network outages stall leaderboards, or repeated sessions leak memory. VECTOR STORM is engineered specifically for sustained booth throughput:

- **Under-100s Turnaround:** Every Solo Storm run is capped at `60.0 s` (`3,600` fixed ticks at `60 Hz`), plus a `0.8 s` outro (`48` ticks) and a concise **Scout Report** results flow.
- **Instant Clarity Without Audio:** Loud LAN halls make sound unreliable. Every mechanic has an explicit visual cue: cyan dash-cooldown ring + ready pulse, directional graze sparks + floating `+0.25x` text, shield-pip flashes, a final `5.0 s` perimeter countdown pulse, and amber AI border flashes.
- **Offline Dual-Monitor Sync:** Opening `#/leaderboard` on a second booth display connects over `BroadcastChannel('vectorstorm-booth')` (`10 Hz` telemetry) and `localStorage` (`vectorstorm.scores.v1`) with zero Wi-Fi or backend servers.

## 2. Pure 60 Hz Deterministic Simulation Core

`src/engine/` imports nothing from the DOM, Canvas, `window`, or React:
- `Simulation.ts` steps deterministically at `dt = 1/60 s` using a single Mulberry32 PRNG (`Random.ts`) reset by `resetRun(seed)`.
- Dynamic entities (`64` hazards, `256` particles, `32` floating callouts) are pre-allocated inside `ObjectPool.ts` so runs reuse slots cleanly across instant `R` restarts.
- React UI (`TitleScreen`, `AiBrainHud`, `ResultsScreen`, `Leaderboard`) updates at `10 Hz` snapshots outside the 60 Hz loop.

## 3. Computable 16×16 Fairness Invariant (`WaveSpawner.ts`)

Every wave beat and every AI Director counter-beat passes `spawnFairBeat` before entering the arena:
1. `buildSafeGrid` samples a `16 × 16` (`50 u` cell pitch) arena grid every `50 ms` across the candidate beat's full duration against already-scheduled hazards. A cell is marked safe only if the entire `50 × 50 u` square stays at least `8 u` clear of lethal hazard geometry.
2. `isCandidateFair` requires `>= 15%` safe cells (`>= 39 / 256`) at every sample step.
3. `findSafePath` executes a time-expanded reachability search from the player's spawn-time cell at `340 u/s`, permitting a single `150 u / 180 ms` Phase Dash (with i-frames during traversal) only if the dash cooldown expires in time.
4. Candidates that fail shift across offset candidates or defer by `200 ms`, guaranteeing zero mathematically inescapable spawns.

## 4. Adaptive Rule-Based AI Director (`AdaptiveDirector.ts`)

The Director is **adaptive rule-based AI** (no machine learning):
- Updates a `5 × 5` spatial occupancy grid (`160 × 160 u` cells) at `10 Hz` using exponential decay (`halfLife = 3.0 s`), normalized to sum `1.0`.
- Observes silently during `0:00–0:15` warmup, then evaluates four classifiers with `4.0 s` per-classifier cooldowns and `10%` hysteresis margins:
  - `CORNER_CAMPER` (`>45%` trigger / `<35%` release) → diagonal Sweep Beam + corner Pulse Ring
  - `CENTER_HUGGER` (`>55%` / `<45%`) → converging Pulse Ring + center Sweep Beam
  - `EDGE_SKIRTER` (`>70%` / `<60%`) → inward perimeter Sweep Beam + Pulse Ring
  - `DASH_SPAMMER` (`3` consecutive dashes within `150 ms` of cooldown end) → staggered double Sweep Beams (`400 ms` apart)
- Adaptations **replace or modulate** the next scheduled wave beat through `spawnFairBeat` rather than stacking unbounded hazards.

## 5. Wave Profiles & GRID Data License Compliance

Per the `stl-hackathon-2026-grid-starter` proprietary license, **no GRID `.zst`, `.jsonl`, `meta/*.csv`, or derived datasets are committed or shipped**. The production build runs strictly on the six `WaveSchema`-validated hand-authored profiles in `src/data/waveProfiles.json`.

## 6. Headless 500-Run Balance Verification (`BalanceSim.ts`)

`tests/balanceSim.test.ts` pits a deterministic heuristic `Bot.ts` (`250 ms` reaction-delay perception buffer) against the simulation and AI Director across **500 seeded 60-second runs**, verifying:
- `0` fairness violations
- `25%–45%` clear rate
- `>= 90%` runs surviving at least `20.0 s`
- `>= 80%` runs triggering at least one AI Director adaptation
