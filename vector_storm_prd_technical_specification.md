# VECTOR STORM: Product Requirements Document and Technical Specification

**Event:** Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 (https://cloud9.devpost.com)  
**Category:** Category 3, Event Mini Game  
**Developer:** Solo developer  
**Platform:** Browser (desktop Chrome or Edge on a booth laptop or kiosk)  
**Submission deadline:** January 12, 2027, 11:00 am PST / 2:00 pm EST. Internal target: January 10.  
**Hackathon schedule:** Judging runs January 27 to February 3, 2027. Winners are announced on or around February 8, 2027. Keep the demo live and unrestricted until at least February 8, 2027.  
**Spec revision:** 4 (December 2, 2026). Section 13 lists the changes from revisions 2 and 3.

---

## 1. Summary

VECTOR STORM is a 60-second neon-vector survival arcade game for Cloud9 event booths. The player moves, dashes through beams, and survives while an **Adaptive AI Director** learns the player's movement habits and counters them on screen.

The game uses only original names, artwork, and sounds. It contains no Riot Games content.

### What the Category 3 brief asks for, and how this spec answers

| Brief requirement (Submission Specifics) | Answer in this spec |
| :--- | :--- |
| Session under 3 minutes, high replayability | One run is 60 seconds. Title to title is under 100 seconds (section 3). |
| Simple controls, no tutorial | Move plus one dash button. The first 15 seconds teach both (section 4). |
| Complete loop: start → play → clear ending or score screen | Explicit state machine: Title → Run → Outro → Scout Report results screen with score, skill telemetry, and rank (section 3). |
| Resets cleanly between players | Single `resetRun()` in under 200 ms. Idle timeout returns to the title (section 6). |
| Responsive during sustained use | Fixed object pools, additive Canvas 2D glow (no per-entity `shadowBlur`), voice-capped Web Audio, 30-minute soak test (sections 6, 8, 9). |
| Next level: showcase a useful gamer skill | Results screen generates a **Scout Report** measuring dodge lead time, closest call, arena coverage, and AI habit profile (section 3). |
| Next level: local live leaderboard on a second monitor, no Wi-Fi | `#/leaderboard` window synced via `BroadcastChannel` for live telemetry and `localStorage` for score persistence. Runs 100% offline (section 6). |
| Original names, artwork, assets | Procedural vector graphics and synthesized audio only (sections 5 and 8). |

### Design pillars

1. **Three-second onboarding.** Open the URL, press **PLAY**, and understand "move, dash through beams, survive 60 seconds".
2. **Flow feel.** A 60 Hz fixed-timestep simulation, forgiving danmaku hurtbox, and near-miss ("graze") feedback reward risky movement.
3. **Spectator drama.** High-contrast visuals and a visible AI heatmap make the game readable from the booth line. Every audio cue has a visual counterpart so the game reads clearly in loud LAN halls.
4. **Booth reliability.** The game is 100% client-side, works with no network, enforces public-safe initials, and never needs a page reload between players.

---

## 2. Scope tiers

One developer has six weeks. Build the tiers in order. Do not start a tier until the previous tier is playable and tested.

| Tier | Contents |
| :--- | :--- |
| **Must (submission is invalid or weak without it)** | Solo Storm mode. Sweep Beam and Pulse Ring. Phase Dash with input buffer. Graze scoring with per-hazard lock. Three shield pips. Explicit state machine (Title, Playing, Paused, Outro, Results). Instant restart (`R`). Idle reset. Local leaderboard with keyboard initials entry and profanity filter. Adaptive AI Director (`Corner Camper`, `Center Hugger`) and AI Brain HUD. Zero-audio visual readability. Offline operation. Procedural audio with mute (`M`). All submission deliverables (section 10). |
| **Should** | Crossfire Vector hazard. `Dash Spammer` and `Edge Skirter` classifiers. `#/leaderboard` second-monitor view with `BroadcastChannel` live telemetry and CSV export (`Ctrl+Shift+E`). Attract mode. 500-run balance simulation. Reduced-flash setting with `prefers-reduced-motion` auto-detection. GRID-derived local wave profiles (section 7A). |
| **Stretch (cut first)** | Static Fog Zone. Endless Flow mode. 2P Booth Clash. Touch input. |

Static Fog Zone stays in Stretch because it reduces readability for spectators, which works against pillar 3.

**Cut order inside Should:** If week 5 runs short, cut in this order: GRID extractor, `Edge Skirter`, `Dash Spammer`, Crossfire Vector, CSV export. Keep `Bot.ts`, the balance simulation, attract mode, and `#/leaderboard`. The soak test, the demo video, and the pre-submission gate depend on them.

---

## 3. Modes, state machine, and the play loop

| Mode | Tier | Purpose |
| :--- | :--- | :--- |
| **Solo Storm** | Must | One-click 60-second run against the AI Director. The default and the only mode in kiosk mode. |
| **Endless Flow** | Stretch | Escalates until the player loses all shields. Hidden in kiosk mode because it slows the booth line. |
| **2P Booth Clash** | Stretch | Same-keyboard versus (`WASD` + `Space` against arrow keys + `Enter`). |

### State machine

```text
ATTRACT ──(any key / click)──► TITLE ──(PLAY / Enter)──► PLAYING ◄──► PAUSED (window blur / focus)
  ▲                              ▲                          │
  │ (30s idle on title)          │ (20s idle on results)    │ (60.0s clear OR 0 shields)
  └──────────────────────────────┼─────── RESULTS ◄── OUTRO (0.8s slow-mo burst)
                                              │
                                 (R / RETRY) ─┴──► PLAYING (via resetRun())
```

- **Abandoned run timeout (kiosk mode):** If `PLAYING` receives zero movement or dash input for 10.0 s, the run terminates cleanly back to `TITLE`.
- **Instant restart:** Pressing `R` during `PLAYING`, `PAUSED`, or `RESULTS` calls `resetRun()` and enters `PLAYING` in under 200 ms.
- **Key conflict during initials entry:** While the initials entry is open, letter keys type initials. `R` and `M` do not restart or mute until the player confirms the entry with `Enter` or skips it with `Esc`.
- **Paused timeout (kiosk mode):** `PAUSED` returns to `TITLE` after 10.0 s without focus.

### Loop and time budget

1. **Title** (0 to 10 s). Shows **PLAY**, the controls in one line, and today's top five scores.
2. **Run** (up to 60 s). See section 4.
3. **Outro** (0.8 s). Slow-motion celebration on `STORM CLEARED` or shatter pulse on `SHIELDS DOWN`.
4. **Results — Scout Report** (10 to 20 s). Displays the player's telemetry readout, then keyboard-only 3-letter initials entry if the score reaches today's top ten.

### Results screen: Scout Report (the "clear ending" that judges look for)

- **Headline:** **STORM CLEARED** or **SHIELDS DOWN at 0:42**.
- **Final score & rank:** Total points and rank on today's local leaderboard.
- **Skill readout:**
  - Grazes count and peak Clutch Multiplier (`1.0x`–`5.0x`).
  - Phase-Throughs count (`PHASE!`).
  - Closest Call: the smallest gap in world units between the hurtbox edge and a lethal hazard edge that did not hit. Shown only when the gap is under `40 u`.
  - Average Dodge Lead Time: for each Sweep Beam or Crossfire beam whose telegraph covered the player, the time in `ms` left on the telegraph when the player left the lethal corridor. A larger value means an earlier dodge. Beams the player dashed through are excluded.
  - Arena Coverage (`%` of 5×5 cells visited during the run).
- **AI Scout Read:** The classifier that was active for the longest time after warmup (`CORNER CAMPER`, `CENTER HUGGER`, `EDGE SKIRTER`, `DASH SPAMMER`). The read is `UNPREDICTABLE GHOST` if no classifier was active for more than 30% of the time after warmup. `Adaptations Survived` (e.g., `4 / 5`) counts the adaptations whose hazards did not hit the player.
- **Initials entry:** Three-letter arcade entry, keyboard only (`A`–`Z`, `0`–`9`, arrows/enter/backspace), filtered against a built-in profanity blocklist before saving. If the idle reset fires before the player confirms, the score saves with the initials `???`.

---

## 4. Gameplay mechanics & tuning contract

All numbers in this section are starting values locked for deterministic tests. Tune them with the balance simulation (section 7C) and playtests.

### Arena & physics constants

| Constant | Value | Notes |
| :--- | :--- | :--- |
| Logical arena | `800 × 800` world units (`u`) | Centered and letterboxed with DPR scaling on 16:9 (1080p/4K) displays so aspect ratio never alters difficulty. |
| Player visual radius | `14 u` | Crisp cyan vector chevron/core + outer dash ring. |
| Player lethal hurtbox radius | `8 u` | Forgiving inner core (danmaku style). Clamped inside `[8, 792]` on X and Y. |
| Graze outer ring radius | `26 u` | `18 u` band outside the `8 u` hurtbox. |
| Movement speed (keyboard & mouse) | `340 u/s` | 8-directional normalized vector. Mouse Follow uses a `6 u` deadzone and caps at `340 u/s` (no teleporting). |
| Phase Dash burst | `150 u` over `180 ms` | Grants `180 ms` invulnerability (i-frames). Direction: the current movement direction on keyboard, or toward the cursor in Mouse Follow. A stationary player dashes in the last movement direction. |
| Phase Dash cooldown & buffer | `1.4 s` cooldown, `100 ms` buffer | Shown as an arc ring around the player; pressing dash within `100 ms` of ready fires immediately on ready. |
| Post-hit invulnerability | `1.0 s` | Visual flicker + brief shield-break ring. |

### Controls

- **Move:** `WASD` or arrow keys (8 directions). **Mouse Follow** is a toggle on the title screen.
- **Phase Dash:** `Space`, `Shift`, or left click.
- **Restart:** `R`. **Mute:** `M`.

### The 60-second run

- **0:00 to 0:15, Warmup.** Single Sweep Beams and slow Pulse Rings. The first beam is aimed along the player's starting line so dashing through it is immediately obvious. The AI Director observes silently and records the baseline heatmap without adapting.
- **0:15 to 0:40, Patterns.** Wave profiles drive overlapping hazards. The AI Director activates and adapts to dominant movement habits.
- **0:40 to 0:60, Overdrive.** Tempo and density peak. The AI Director herds the player out of comfort zones within its threat budget. At `60.0 s` the game enters `OUTRO` (`STORM CLEARED`).

### Scoring & anti-exploit rules

- **Survival:** `100` points per second, multiplied by the current Clutch Multiplier.
- **Graze:** A Graze happens when the edge of an active lethal hazard comes within `26 u` of the player center without touching the `8 u` hurtbox. It adds `+0.25` to the Clutch Multiplier (range `1.0x` to `5.0x`). Feedback: harmonic chime, cyan spark burst, and a 2-tick (`33 ms`) hit-stop.
  - **Hit-stop and determinism:** Hit-stop freezes the simulation and the run timer for whole ticks, so replays and the balance simulation include it.
  - **Per-hazard graze lock:** Each hazard activation can award Graze at most once (prevents 60 Hz graze farming by hovering near a static edge).
  - **Multiplier persistence:** Clutch Multiplier does not decay passively during a run; it resets to `1.0x` only on a shield hit.
- **Phase-Through:** Dashing through a lethal hazard during i-frames awards `250 × Clutch Multiplier` (`PHASE!`) once per hazard activation. Phase-Through takes precedence over Graze on the same hazard so a single dash never double-dips both bonuses.
- **Hit:** Removes one of three shield pips, resets Clutch Multiplier to `1.0x`, and grants `1.0 s` invulnerability. The hazard activation that hit can no longer award Graze or Phase-Through.
- **Clear bonus:** `1,000` points per remaining shield pip at `60.0 s`.

---

## 5. Hazards, geometry, and fairness invariant

All visuals are procedural vector geometry. The repository contains no sprite sheets and no third-party art.

| Hazard | Tier | Geometry & timing | Collision rule |
| :--- | :--- | :--- | :--- |
| **Sweep Beam** (amber `#FFB800`) | Must | Fixed-angle arena chord. Dotted telegraph line (`0.65 s`), lethal beam (`0.35 s`, `22 u` full width / `11 u` half-width), fade (`0.15 s`). | Hit: point-to-segment distance `<= 11 + 8`. Graze: `<= 11 + 26`. |
| **Pulse Ring** (magenta `#FF2A85`) | Must | Pulsing origin node telegraph (`0.60 s`), expands at `240–320 u/s` to a maximum radius of `200–320 u`, then fades (`0.15 s`). `14 u` lethal band (`7 u` half-width). | Hit: `abs(dist(player, center) - radius) <= 7 + 8`. Graze: `<= 7 + 26`. |
| **Crossfire Vector** (cyan `#00E5FF` / red `#FF3355`) | Should | Paired `±45°` beams firing in 2–3 beat bursts spaced `280 ms` (`0.60 s` telegraph per beat). | Point-to-segment distance per beam. |
| **Static Fog Zone** (purple `#7B2CBF`) | Stretch | Translucent circle (`140 u` radius) dimming visibility inside for `3.0 s`. | Non-lethal visual modifier. |

**Readability rule:** Every lethal hazard telegraphs for at least `0.55 s` with distinct shape, motion pattern, and color so the game stays readable for colorblind players and without audio.

**Pulse Ring escape:** A Pulse Ring is a closed ring, so the player cannot weave around it. The player either outruns it (the `340 u/s` move speed beats the fastest ring, and the ring stops at its maximum radius) or dashes through the band.

**Computable fairness invariant:** Before `WaveSpawner` commits a new hazard beat, it evaluates a `16 × 16` grid (`50 u` cell pitch) at `50 ms` steps from the hazard's telegraph start to its end, against already-scheduled hazards. A cell is safe at a step only if the whole cell is at least `8 u` away from lethal geometry at that step.
1. At every step, at least `15%` of arena cells are safe.
2. A search over (cell, step) finds a path from the player's current cell that stays in safe cells at every step until the hazard ends. The path moves at no more than `340 u/s`.
3. The path in check 2 may use one Phase Dash only if the dash cooldown ends before the path needs it.

If a candidate spawn violates the invariant, the spawner shifts the angle/origin or defers the beat by `200 ms`. `tests/balanceSim.test.ts` asserts zero invariant violations across 500 runs. The check uses the player's position at spawn time, so it guarantees that an escape existed, not that every later position has one.

---

## 6. Booth readiness

"What Judges Look For" in Category 3 names clean resets, sustained use, and an offline second-monitor leaderboard explicitly.

### Kiosk mode (`?kiosk=1`)

- Hides Endless Flow, settings other than mute and reduced-flash, and all external links.
- Requests browser fullscreen on the first key press or click.
- **Idle reset:** `RESULTS` returns to `TITLE` after `20 s` without input. `PLAYING` with no input for `10 s` returns to `TITLE`.
- **Attract mode (Should):** After `30 s` idle on `TITLE`, the built-in heuristic bot plays a live demo run (`ATTRACT`). Any key or click exits immediately to `TITLE`.

### Clean reset

- One `resetRun(seed)` function rebuilds all run state (entities, Director heatmap, cooldowns, score, RNG). Nothing outside `Simulation` holds run state.
- Reset completes in under `200 ms` and never reloads the page.
- Hazards, particles, floating callouts, and audio voices come from pre-allocated fixed-size pools. A run allocates zero new objects after startup.

### Sustained use & zero-audio readability

- **Soak test:** Attract mode runs continuously for 30 minutes in Chrome. Pass criteria: 99th-percentile frame time stays under `16.7 ms` and JS heap size does not grow by more than `10%` after the first 5 minutes.
- The game pauses cleanly (`PAUSED`) on window blur / `visibilitychange`, suspends the `AudioContext`, and resumes on focus. Clicking the `#/leaderboard` window blurs the game window, so use the operator shortcuts between runs.
- **Zero-audio visual cues:** Loud event halls often drown out laptop speakers. Dash-ready shows a crisp cyan ring flash around the player; Graze emits directional cyan sparks + floating `+0.25x` text; shield hit flashes the remaining pips; the final `5.0 s` shows an expanding arena perimeter pulse; AI adaptations flash on both the arena border and the AI Brain HUD.

### Offline operation

- The production build is pure static files with zero runtime network requests. No CDN fonts, no analytics, no remote APIs.
- Booth setup: run `npm ci` and `npm run build` on the booth laptop before the event, because `npm ci` needs a network connection. At the booth, run only `npm run preview`. The hosted GitHub Pages URL is for judges.
- Set Vite `base: './'` so one build works under the GitHub Pages sub-path and under `vite preview`.
- An optional service worker for offline reload of the hosted URL is deferred to week 5 only if core milestones are ahead of schedule.

### Local live leaderboard & dual-monitor sync

- **Persistence:** `localStorage` key `vectorstorm.scores.v1` stores `{ initials, score, cleared, survivalMs, grazes, peakMult, scoutRead, timestamp }`.
- **Today filter:** Title and results screens rank today's local-calendar-date runs by default (with an all-time toggle outside kiosk mode).
- **Second monitor (`#/leaderboard`, Should):** Opening `#/leaderboard` in a second browser window on an extended booth monitor gives spectators a dedicated view:
  - Uses `BroadcastChannel('vectorstorm-booth')` for live telemetry during an active run (current run timer, live score, Clutch Multiplier, and AI Director callouts), sent at `10 Hz`.
  - Both windows must use the same origin. `localStorage` and `BroadcastChannel` do not cross origins, and `localhost` and `127.0.0.1` are different origins.
  - Listens to both `BroadcastChannel` and the `storage` event to update the daily top-10 table and trigger a `NEW HIGH SCORE` banner within 1 second of a run finishing—no server and no Wi-Fi required.
- **Operator controls (on `#/leaderboard`):**
  - `Ctrl+Shift+L`: clears today's scores after a confirmation prompt.
  - `Ctrl+Shift+E`: downloads today's leaderboard as a local `.csv` file for booth giveaways or raffles.
  - Confirm in the booth browser that the browser does not reserve either shortcut. Change the key if it does.
- **Empty initial state:** The board ships empty (no invented "pro" scores, avoiding misleading names and trademark/license issues).

### Safety at a public event

- **Initials profanity filter (Must):** A lightweight local blocklist rejects offensive 3-letter combinations on initials entry (`A`–`Z` / `0`–`9`). The entry clears and asks for a re-pick. If the player walks away, the score saves as `???` under the idle-reset rule (section 3).
- **Reduced flash (Should):** Automatically defaults to ON if `window.matchMedia('(prefers-reduced-motion: reduce)').matches` is true, and stays toggleable on the title screen (including in kiosk mode). Disables screen shake and full-screen white flashes while keeping hazard telegraphs sharp.

---

## 7. AI and data architecture

### A. Wave profiles and the GRID data license

The GRID starter repository (`cloud9esports/stl-hackathon-2026-grid-starter`) is governed by a proprietary hackathon license (`LICENSE.md` and `AGENTS.md`):
- Never commit any `.zst`, `.jsonl`, `meta/*.csv`, `series.csv`, or extracted/derived dataset to Git (even in a private repo).
- The starter `README.md` says: "Your code, charts, screenshots and aggregate results are fine to commit." Six aggregate tempo curves with no IDs or coordinates fit that sentence. `LICENSE.md` section 3(a) still forbids sharing "any part or derivative" of the data, so the two texts leave some doubt.
- The license ends when the hackathon ends, so a live booth build kept running post-hackathon cannot ship raw or derivative GRID datasets.
- Under Hackathon Official Rules, GRID data is **optional** for Category 3.

To guarantee 100% license safety while still leveraging real Cloud9 match cadences locally and in the demo:

1. **Unified schema (`src/engine/WaveSchema.ts`, Must):** Both hand-authored and GRID-derived wave profiles conform to one strict TypeScript/JSON contract: `{ id, name, source: "authored" | "grid-aggregate", phases: [{ startSec, endSec, burstIntervalMs, angularSpreadDeg, density, hazardWeights }] }`.
2. **Committed default (`src/data/waveProfiles.json`, Must):** Six hand-authored wave profiles (e.g., *Opening Tempo*, *Flank Cadence*, *Overdrive Surge*). The public build and GitHub Pages deploy are complete and playable with this file alone.
3. **Local GRID profiles (`tools/extract_wave_profiles.py`, Should):** Reads from `STL_DATA_DIR` (default `../stl-hackathon-2026-grid-starter`) outside the project repository and writes `src/data/waveProfiles.local.json`, which is listed in `.gitignore`. The client loads it via `import.meta.glob('./waveProfiles.local.json', { eager: true })` only when present locally.
4. **Decision gate (by December 16):** Ask organizers in the Cloud9 Discord two questions. First, do the 6 aggregate tempo curves (`<15 KB`, zero IDs/coordinates) count as "aggregate results" that may be committed? Second, may a public build keep using them after the hackathon ends? If approved in writing, document the approval in `METHODOLOGY.md`; otherwise, keep `waveProfiles.local.json` local-only, ship the hand-authored profiles on GitHub Pages, and showcase the GRID extraction workflow locally in the demo video.
5. **Deployment guard:** Deploy to GitHub Pages exclusively via GitHub Actions CI from the clean public repository so ignored local files can never leak into production.

#### Exact GRID extractor contract (`tools/extract_wave_profiles.py`)

Verified against `stl-hackathon-2026-grid-starter/README.md`, `AGENTS.md`, and `val-ability-supplements/README.md`:
- **Match selection:** Read `meta/teams.csv` to get the `team_id` of **Cloud9** (VCT Americas) and **Cloud9 GC** (VALORANT Game Changers). Filter `meta/games.csv` for `title == "val"`, a true `session_valid`, and `team1_id` or `team2_id` equal to one of those IDs. Check how `session_valid` is spelled in the CSV before comparing. Use the `ability_supplement` column of `val/series.csv` to skip series with no supplement.
- **Cloud9 casts only:** The supplement has `player_id` and `game_id` but no team. Join `meta/rosters.csv` on `(series_id, game_id, player_id)` and keep the casts whose `team_id` is a Cloud9 ID.
- **Stream safely:** Use Python 3.14+ `compression.zstd.open(path, "rt", encoding="utf-8")` (falling back to `zstandard` on Python ≤3.13). Never decompress files to disk.
- **Feed caveats:** The extractor reads only `meta/` and the supplement, so it does not replay event feeds. If a later version reads the feeds (for example for round start times), it must undo `series-!started-game` rollbacks and handle the three files with two feed sessions.
- **Supplement filtering:** Keep `val-ability-supplements/{seriesId}.jsonl.zst` records where `in_grid` is true and `quality == "ok"`. This drops `gap_exceeded`, `missing_after`, `missing_before`, and `missing_both`. Detect 1 Hz low-rate VCT Americas 2025 series (`frame_after.offset_ms - frame_before.offset_ms >= 800`) and downweight them (`0.5×`) relative to 5 Hz series for angular precision.
- **Aggregate output only:** Compute inter-cast burst intervals (`ms`), relative angular spread (`deg`) from `interpolated.view` / relative `interpolated.position`, and early/mid/late density curves. The supplement has no round boundaries, so define a burst as a run of same-team casts separated by gaps under a fixed threshold, and measure density over time since the burst started. Strip all `series_id`, `game_id`, `player_id`, `team_id`, map names, agent names, and raw coordinates.
- **AI tool compliance:** Keep "exclude from training / no retention" enabled in every AI coding tool that inspects the starter repo (GRID License §4(c)).

### B. Adaptive AI Director (client-side TypeScript)

The Director runs deterministically at `10 Hz` inside `Simulation.ts`, sharing the single seeded PRNG so `seed + inputLog` replays identically.

1. **Spatial Heatmap:** A `5 × 5` arena grid (`160 × 160 u` cells) sampled at `10 Hz`. Each cell updates via exponential decay (`halfLife = 3.0 s`) and normalizes so all 25 cells sum to `1.0`.
2. **Warmup gating & hysteresis:** Observes silently during `0:00–0:15`. From `0:15` onward, classifiers evaluate with a `4.0 s` per-classifier cooldown and `10%` hysteresis release margin (preventing rapid oscillation on cell boundaries).
3. **Classifiers:**
   - **Corner Camper (Must):** Triggers when the 4 corner cells exceed `45%` occupancy (releases below `35%`). Response: diagonal Sweep Beams cutting across the occupied corner.
   - **Center Hugger (Must):** Triggers when the center `3 × 3` cells exceed `55%` occupancy (releases below `45%`). Response: converging Pulse Rings centered on the player's cluster.
   - **Edge Skirter (Should):** Triggers when the 12 non-corner perimeter cells exceed `70%` occupancy (releases below `60%`). The 12 cells cover 48% of the arena, so a `55%` threshold would fire on almost any player. Response: inward perimeter Sweep Beam + off-center Pulse Ring.
   - **Dash Spammer (Should):** Triggers when `3` consecutive dashes occur within `150 ms` of cooldown completion. Response: staggered double Sweep Beams spaced `0.40 s` apart to reward timed dashing.
4. **Threat Budget & Transparency:** Adaptations **modulate or replace** the next scheduled wave beat rather than blindly stacking extra hazards (preserving the Section 5 Fairness Invariant). Every adaptation highlights the targeted cells on the **AI Brain HUD** and flashes a `1.5 s` tactical callout (e.g., `CORNER CAMP DETECTED → FLANK BEAM`).

Describe the Director accurately as **adaptive rule-based AI** in all documentation and video narration—never call it machine learning.

### C. Balance simulation & automated verification (Should)

`tests/balanceSim.test.ts` runs `Bot.ts` (a deterministic heuristic player with configurable reaction delay) against the Adaptive AI Director across **500 seeded 60-second runs** in headless Node/Vitest:

| Check | Pass criteria | Purpose |
| :--- | :--- | :--- |
| **Fairness invariant** | `0` impossible frames across all 500 runs | Guarantees every wave + AI adaptation leaves a valid escape path. |
| **Skill target** | `25%–45%` clear rate for a `250 ms` reaction-delay bot | Keeps 60s clears exciting and earned. |
| **Booth pacing** | `>= 90%` of runs survive at least `20.0 s` | Ensures first-time booth visitors always get a fun turn. |
| **Director engagement** | `>= 1` AI adaptation triggers in `>= 80%` of runs | Proves the Adaptive AI Director visibly shapes gameplay. |

---

## 8. Visual and audio specification

### Visuals & booth-laptop Canvas 2D performance

- **Palette:** Background `#060B19`, tactical grid `#0E1A36`, player cyan `#00AEEF`, Sweep Beam amber `#FFB800`, Pulse Ring magenta `#FF2A85`, Crossfire cyan/red `#00E5FF` / `#FF3355`.
- **No per-entity `shadowBlur` in the 60fps loop:** Setting `ctx.shadowBlur` on moving lasers and particles degrades frame times on integrated booth laptop GPUs. Render neon glow using **2–3 concentric additive strokes** (`globalCompositeOperation = 'lighter'`, wide low-alpha outer stroke + crisp bright core) and **pre-rendered offscreen canvas glow sprites** for particles.
- **Trademarks:** Do not use Cloud9, JetBrains, GRID, or Riot Games logos or wordmarks in the game UI or assets. Use a plain text credit such as `"Built for the Sky's The Limit Hackathon 2026"`.
- **Fonts:** System geometric/monospace stack (`ui-sans-serif`, `ui-monospace`), or at most one locally bundled open-license font (SIL OFL) so offline operation never touches a CDN.

### Audio (Web Audio API, fully synthesized)

- **Dynamic synth pulse:** A subtle bass/arp pulse driven by a `100 ms` Web Audio lookahead scheduler (`AudioContext.currentTime`) smoothly ramping from `110 BPM` (0:00) to `132 BPM` (0:60) without timer drift.
- **Voice cap & zero leaks:** Cap concurrent SFX voices at `12` with oldest-voice stealing, disconnecting finished `AudioNode`s immediately so the 30-minute soak test shows zero audio memory growth.
- **Tactile SFX:** Rising-pitch harmonic chime for Graze streaks, filtered noise whoosh for Phase Dash, low-pass thump on shield hit, and euphoric chord swell on `STORM CLEARED`.
- **Autoplay & Mute:** Lazily create/resume `AudioContext` on the first user key press or pointer click. `M` key and top-right toggle persist mute state in `localStorage`. Synthesized audio also keeps the demo video free of copyrighted music per Official Rules §4.

---

## 9. Technical stack, pooling, and repository

### JetBrains tools (Mandatory & Judging Tie-Breaker)

The first judging criterion—and the **official tie-breaker** under Rules §6—asks: *"How thoroughly and skillfully does the project use JetBrains tools?"* Capture evidence continuously from Week 1 rather than reconstructing it in Week 6.

| Tool | Use in this project | Evidence to keep in Git / submission |
| :--- | :--- | :--- |
| **WebStorm** | Primary IDE for TypeScript, Canvas profiling, Vitest runner, and debugging. | Commit `.idea/runConfigurations/` (`Dev Server`, `Vitest Suite`, `Balance Sim 500x`), `.idea/inspectionProfiles/`, and `.idea/codeStyles/`. `.gitignore` `.idea/workspace.xml`, `.idea/usage.statistics.xml`, and `.idea/shelf/`. |
| **JetBrains Air** | Orchestrates parallel agent tasks (e.g., collision geometry, soak-test pooling refactor) and reviews diffs side-by-side inside the IDE. | Commit `.air/` config/workflow artifacts; capture screenshots and short screen recordings of real diff reviews for `AI_SHOWCASE.md`. |
| **Junie** | Scoped implementation & test-generation tasks (unit tests, heuristic bot, GRID extractor). | Commit `.junie/` guidelines (`guidelines.md`); log actual prompts, outputs, and human fixes in `AI_SHOWCASE.md`. |

**Rider or WebStorm:** The Category 3 text in the Official Rules says "Rider recommended". The requirement is "at least one JetBrains tool", and WebStorm fits a TypeScript browser game. State this choice in the Devpost text description.

### Application stack

| Layer | Technology | Reason |
| :--- | :--- | :--- |
| Language | TypeScript 5.x | Strict typed simulation, vector math, and Director state. |
| Build | Vite | Sub-second HMR and clean static output (`vite preview` for booth, GitHub Pages for judges). |
| Renderer | HTML5 Canvas 2D | Zero-bloat rendering with full control over additive glow, hit-stop, and object pooling. |
| UI shell | React + Tailwind CSS | Crisp Title, Scout Report results, AI Brain HUD, and `#/leaderboard`. React never ticks inside the 60 Hz game loop. |
| Audio | Web Audio API | Zero audio file loading, zero music copyright issues. |
| Tests | Vitest | Geometry tests, pool/reset tests, Director tests, and 500-run balance simulation. |
| Data tool | Python 3.14+ (`compression.zstd`) | Local-only GRID `.zst` streaming extractor. Not required to build or run the game. |
| Hosting | GitHub Pages (GitHub Actions) | Free, static, built strictly from the clean public repository. |

### Architecture rules & pool budgets

- **Fixed timestep:** Simulation steps deterministically at `60 Hz` (`dt = 1/60`). Rendering interpolates visual positions and handles DPR resizing independently.
- **Pure simulation core:** `src/engine/` imports nothing from the DOM, Canvas, `window`, or React. Both the browser canvas and Vitest headless tests execute the exact same `Simulation.ts`.
- **Determinism:** All randomness flows through a single seeded Mulberry32/xorshift PRNG owned by `resetRun(seed)`.
- **Pre-allocated pool budgets:**
  - Hazards pool: `64` slots
  - Particles pool: `256` slots
  - Floating callouts pool: `32` slots
  - Active SFX audio voices: `12` slots

### Repository layout

```text
vector-storm/
├── .idea/
│   ├── runConfigurations/        # Dev Server, Vitest Suite, Balance Sim 500x (committed)
│   ├── inspectionProfiles/       # (committed; workspace.xml gitignored)
│   └── codeStyles/
├── .air/ and .junie/             # Agent config & guidelines (committed evidence)
├── .github/workflows/deploy.yml  # Build & deploy static bundle to GitHub Pages
├── LICENSE                       # Unmodified MIT license at root (GitHub-detectable)
├── README.md                     # Features, controls, booth setup, JetBrains tools used
├── METHODOLOGY.md                # Design approach, AI Director, fairness math, GRID pipeline
├── AI_SHOWCASE.md                # Bonus prize case study (prompts, diffs, measured metrics)
├── .gitignore                    # Blocks *.zst, *.jsonl, *.local.json, grid-starter/, .idea/workspace.xml
├── tools/
│   └── extract_wave_profiles.py  # Local-only GRID preprocessor
├── src/
│   ├── data/
│   │   └── waveProfiles.json     # Committed hand-authored profiles (WaveSchema validated)
│   ├── engine/
│   │   ├── Simulation.ts         # State machine, 60Hz loop, resetRun(), seeded PRNG
│   │   ├── WaveSchema.ts         # Shared profile types & runtime validator
│   │   ├── Collision.ts          # Segment, annulus, graze-lock, and fairness-grid math
│   │   ├── Hazards.ts            # SweepBeam, PulseRing, Crossfire, StaticFog pools
│   │   ├── WaveSpawner.ts        # Fairness-checked spawner + Director modulation
│   │   ├── AdaptiveDirector.ts   # 5x5 exponential heatmap + 4 classifiers
│   │   └── Bot.ts                # Heuristic player for Attract mode & 500-run sim
│   ├── render/
│   │   ├── Renderer.ts           # Additive Canvas 2D glow + offscreen particle sprites
│   │   └── AudioSynth.ts         # Lookahead Web Audio scheduler + 12-voice pool
│   ├── utils/
│   │   ├── leaderboardStore.ts   # localStorage + BroadcastChannel('vectorstorm-booth')
│   │   └── profanityFilter.ts    # Compact local blocklist for 3-letter booth initials
│   ├── components/
│   │   ├── ArenaCanvas.tsx       # DPR-scaled canvas host + input buffer + blur pause
│   │   ├── AiBrainHud.tsx        # Live 5x5 threat heatmap & adaptation log
│   │   ├── ResultsScreen.tsx     # Scout Report + keyboard initials entry
│   │   └── Leaderboard.tsx       # In-game top 5 + #/leaderboard second-monitor view
│   └── App.tsx
└── tests/
    ├── collision.test.ts         # Geometry, graze-lock, phase-through precedence
    ├── resetAndPool.test.ts      # 10x resetRun() determinism + zero pool leaks
    ├── director.test.ts          # Heatmap decay, hysteresis, warmup gating
    └── balanceSim.test.ts        # 500-run headless fairness, difficulty, pacing suite
```

---

## 10. Submission deliverables, judging process, and compliance

### Judging mechanics (Official Rules §6)

- **Stage One (Pass/Fail):** Verifies basic theme alignment and genuine use of required JetBrains tools.
- **Stage Two (5 Equally Weighted Criteria):** Technological Implementation, Design, Potential Impact, Quality of the Idea, Presentation. **Technological Implementation is the primary tie-breaker.**
- **Video & doc-first evaluation:** Official Rules state that judging may use expert panels and/or AI-driven analysis, and judges are *not required* to run the live app. Your `<3:00` YouTube video, `README.md`, `METHODOLOGY.md`, and `AI_SHOWCASE.md` must visually prove every booth, AI, and JetBrains workflow claim on their own.

### Devpost submission form

| Item | Requirement from Official Rules | Plan |
| :--- | :--- | :--- |
| Working project | Functional access link or judge-accessible build, free and unrestricted until judging ends. | GitHub Pages URL. Keep live until February 8, 2027. |
| Code repository | Public on GitHub, GitLab, or Bitbucket with source, assets, and run instructions. | Public GitHub repository. |
| License | Open-source license file at repo root, visible in repository About section. | Unmodified MIT `LICENSE`. Verify GitHub displays `MIT license`. |
| Text description | Features plus which JetBrains tools were used and what each one did. | Summary of Section 9 table + booth workflow. |
| Methodology write-up | Approach and how the project solves the category's problem. | `METHODOLOGY.md`, mapping features directly to Category 3 booth needs. |
| Demo video | Under `3:00`, public on YouTube, shows project working end-to-end, no third-party trademarks or copyrighted music. | Storyboard below (target `2:45`). |
| Category | Exactly one. | Category 3 (Event Mini Game). |
| Bonus entry (optional) | Direct URL to a case study, blog/social post, or short video detailing JetBrains IDE / Junie / Air workflow. | Direct link to `AI_SHOWCASE.md` (with screenshots/clips of Air diff reviews and Junie runs). |

All submission materials must be in English and newly created (or significantly updated) after November 17, 2026.

### Demo video storyboard (target 2:45)

1. **0:00 – 0:15 (The Problem):** Cloud9 event booths need a game fans grasp in 3 seconds, finish in ~60 seconds, and run reliably offline.
2. **0:15 – 1:15 (End-to-End Run & AI Read):** One uncut 60s Solo Storm run into the **Scout Report**, calling out Graze sparks, Phase-Throughs, and the **AI Brain HUD** visibly adapting to corner camping.
3. **1:15 – 1:45 (Booth Readiness Proof):** Instant `R` restart, `?kiosk=1` attract mode, and a split-screen capture showing `#/leaderboard` updating live via `BroadcastChannel` / `localStorage` with Wi-Fi disabled.
4. **1:45 – 2:25 (JetBrains Workflow):** WebStorm run configurations, JetBrains Air reviewing agent diffs alongside your code, Junie running `balanceSim.test.ts` (500 simulated games), and measured soak-test results.
5. **2:25 – 2:45 (GRID Cadence & Close):** Brief look at `extract_wave_profiles.py` generating anonymized timing curves locally (respecting license rules), closing on the live URL.

### Bonus prize: Best AI-Powered Workflow Story

Write `AI_SHOWCASE.md` incrementally as you build—never fabricate metrics afterward. Log 3–4 concrete engineering stories with exact prompts, agent diffs, human review corrections, and measured outcomes:
1. Collision geometry + `WaveSpawner` fairness invariant (`collision.test.ts`).
2. Tuning difficulty constants via the 500-run headless Vitest simulation (`balanceSim.test.ts`).
3. Eliminating `shadowBlur` bottlenecks and implementing object pools to pass the 30-minute Chrome soak test.

### Pre-submission compliance gate

- [ ] `git ls-files | Select-String -Pattern '\.(zst|jsonl|parquet|sqlite|duckdb)$|\.local\.json$|stl-hackathon-2026-grid-starter|workspace\.xml'` prints **nothing**.
- [ ] UI, canvas, audio, and demo video contain zero Riot Games names, logos, maps, or artwork, zero copyrighted music, and no Cloud9, JetBrains, or GRID logos.
- [ ] GitHub repository About panel detects `MIT license`.
- [ ] Fresh clone builds and runs (`npm ci`, then `npm run dev` and `npm test`) using only `README.md` instructions.
- [ ] Live GitHub Pages URL loads in an Incognito window with zero console errors and is playable within 3 seconds.
- [ ] Game + `#/leaderboard` dual-window sync (`BroadcastChannel` + `localStorage`) work with DevTools set to **Offline**.
- [ ] Profanity filter blocks banned 3-letter tags on initials entry; reduced-flash toggle and `prefers-reduced-motion` work cleanly.
- [ ] Ten consecutive `R` restarts leave zero stale hazards, audio voices, or score state (`resetAndPool.test.ts` passes).
- [ ] 30-minute Attract Mode soak test passes in Chrome (`<16.7 ms` p99 frame time, `<10%` heap growth after minute 5).
- [ ] YouTube demo video is public, under `3:00`, plays logged-out, and shows the app working end-to-end.
- [ ] Devpost submission completed by January 10, 2027 (leaving 48 hours of buffer before January 12, 11:00 am PST).

---

## 11. Roadmap (December 2, 2026 to January 12, 2027)

| Week | Dates | Goal | Exit check |
| :--- | :--- | :--- | :--- |
| 1 | Dec 2 – Dec 8 | Repo setup, `.idea/` run configs, MIT `LICENSE`, CI GitHub Pages deploy, `WaveSchema.ts`, pure 60 Hz core, movement, Phase Dash + buffer, Sweep Beam, Pulse Ring. | Grey-box run playable at live URL; `collision.test.ts` passes. |
| 2 | Dec 9 – Dec 15 | Full state machine (`Title → Playing → Outro → Results`), scoring, graze-lock, `resetRun()`, hand-authored `waveProfiles.json`. Ask GRID aggregate-commit question in Cloud9 Discord. | `resetAndPool.test.ts` passes; 10x `R` restarts leave zero stale state. |
| 3 | Dec 16 – Dec 22 | Adaptive AI Director (heatmap, `Corner Camper`, `Center Hugger`, hysteresis, threat budget), AI Brain HUD, Scout Report results, profanity-filtered initials, `?kiosk=1`, idle reset. | Must tier playable except audio and zero-audio cues; a first-time tester understands controls in <3 seconds. |
| 4 | Dec 23 – Dec 29 | Additive glow renderer, zero-audio visual cues, lookahead Web Audio synth + 12-voice pool, `Bot.ts`, 500-run `balanceSim.test.ts`, tuning. | Must tier complete. Balance simulation passes all 4 criteria. |
| 5 | Dec 30 – Jan 5 | Attract mode, `#/leaderboard` (`BroadcastChannel` + CSV export), Crossfire Vector, `Edge Skirter`, `Dash Spammer`, reduced-flash/`prefers-reduced-motion`, local GRID extractor, 30-min soak test, 5 playtesters. Apply the cut order in section 2 if the week runs short. | 30-min soak test passes. **Feature freeze on January 5.** |
| 6 | Jan 6 – Jan 12 | `README.md`, `METHODOLOGY.md`, `AI_SHOWCASE.md` (with Air/Junie screenshots), `<3:00` YouTube video, full Pre-Submission Gate. Bug fixes only. | Submitted on Devpost by **January 10**. |

Office hours and data Q&A are announced in the Cloud9 Discord—check schedules there during Week 1–2.

---

## 12. Judging criteria alignment

The five criteria carry equal weight, with **Technological Implementation** serving as the tie-breaker.

| Criterion | Question the judges ask | Where VECTOR STORM answers |
| :--- | :--- | :--- |
| **Technological Implementation** *(Tie-Breaker)* | "How thoroughly and skillfully does the project use JetBrains tools?" Is the implementation working and non-trivial? | Committed `.idea/`, `.air/`, and `.junie/` workflow evidence; pure 60 Hz deterministic simulation; computable fairness invariant; 4-classifier AI Director; 500-run Vitest balance simulation. |
| **Design** | Is it "a complete, coherent product experience, not just a technical proof of concept"? | Explicit state machine, unified neon-vector aesthetic, additive glow, zero-audio visual readability, reduced-flash accessibility, Scout Report results, and kiosk attract mode. |
| **Potential Impact** | Does it solve "a real problem for a real audience"? | Purpose-built for Cloud9 booth staff and waiting fans: <100s turnaround, 100% offline, auto-resetting `?kiosk=1`, profanity-safe initials, and a second-monitor `#/leaderboard` live ticker. |
| **Quality of the Idea** | How creative and novel is the concept? | An adaptive AI opponent that profiles the player's movement in real time, displays its reasoning live on screen, and hands back a tactical Scout Report—distinct from generic aim trainers. |
| **Presentation** | Does the video show the project "working end-to-end", and state the problem, audience, and why it matters? | Tight `2:45` storyboard proving live gameplay, offline dual-monitor sync, and real JetBrains Air/Junie sessions. |

---

## 13. Change log

### Revision 4 (changes from revision 3)

- **Pulse Ring (section 5):** Added a maximum radius and an escape rule. Revision 3 let a closed ring sweep the whole arena, which left the dash as the only escape.
- **Fairness invariant (section 5):** The check now runs per `50 ms` step with a path search. The revision 3 version asked for a `56 u` corridor on a `50 u` grid and for cells that stay safe through a whole expanding ring, and neither can be computed.
- **Key conflict (section 3):** `R` and `M` are letters during initials entry. Added the rule for unconfirmed initials (`???`).
- **Scout Report (section 3):** Defined Closest Call, Dodge Lead Time, the `UNPREDICTABLE GHOST` rule, and `Adaptations Survived`.
- **Scoring (section 4):** Defined the graze test against the hurtbox, the dash direction, and hit-stop in whole ticks.
- **Edge Skirter (section 7B):** Raised the threshold from `55%` to `70%`, because the 12 perimeter cells already cover 48% of the arena.
- **GRID extractor (section 7A):** Corrected against the starter `README.md`: `games.csv` has `team1_id` and `team2_id`, the supplement needs `rosters.csv` to separate Cloud9 casts, and the supplement has no round boundaries.
- **GRID license (section 7A):** Added the README sentence that allows committing aggregate results, and widened the Discord question.
- **Booth setup (section 6):** `npm ci` before the event, relative Vite `base`, same-origin rule for the two windows, pause behavior when the leaderboard window takes focus, and `10 Hz` telemetry in place of the unmeasured `<50 ms` figure.
- **Roadmap and scope (sections 2 and 11):** Week 3 now holds only the two Must classifiers, the Must tier completes in week 4, and Should has a cut order.
- **Rider (section 9):** Noted that the rules recommend Rider for Category 3 and why the spec keeps WebStorm.

### Revision 3 (changes from revision 2)

- **Hackathon & Judging Accuracy (Rules §6, Schedule):** Added explicit PST/EST deadline, Jan 27–Feb 3 judging window, Stage One/Stage Two rules, video-first evaluation emphasis, and **Technological Implementation** as the official tie-breaker.
- **Locked Physics & Collision Contract (Sections 4–5):** Added `800 × 800` world units, `8 u` hurtbox / `26 u` graze ring, `340 u/s` keyboard/mouse cap, `100 ms` dash buffer, per-hazard graze lock, Phase-Through precedence, and exact Sweep Beam / Pulse Ring dimensions.
- **Computable Fairness Invariant (Section 5):** Replaced the prose fairness rule with a `16 × 16` grid corridor (`>= 56 u`), `>= 15%` safe-area, and dashless-reachability check enforced by `WaveSpawner` and `balanceSim.test.ts`.
- **State Machine & Scout Report (Section 3):** Formalized `ATTRACT / TITLE / PLAYING / PAUSED / OUTRO / RESULTS` transitions and expanded the results screen into a **Scout Report** (dodge lead time, arena coverage, closest call, AI Scout Read, adaptations survived).
- **Booth Safeguards & Dual-Monitor Sync (Section 6):** Added `BroadcastChannel('vectorstorm-booth')` live telemetry on `#/leaderboard`, `Ctrl+Shift+E` CSV export, 3-letter initials profanity filter, `prefers-reduced-motion` auto-detection, and explicit zero-audio visual cues for loud LAN halls.
- **Exact GRID Extractor Contract (Section 7A):** Verified against `stl-hackathon-2026-grid-starter`—filters `session_valid == "True"` for both `Cloud9` and `Cloud9 GC`, drops rolled-back `series-!started-game` IDs, requires `in_grid == True` and `quality == "ok"`, downweights 1 Hz VCT Americas 2025 series, and enforces `WaveSchema.ts`.
- **Director Polish & 4th Balance Check (Sections 7B–7C):** Added `3.0 s` heatmap half-life, warmup gating (`0:00–0:15`), `4.0 s` cooldown + `10%` hysteresis, `Edge Skirter` classifier, threat-budget modulation, and the `>= 80%` Director engagement assertion.
- **Booth-Laptop Performance & `.idea/` Hygiene (Sections 8–9):** Replaced per-entity `shadowBlur` with concentric additive Canvas 2D strokes + offscreen particle sprites; added `100 ms` Web Audio lookahead + 12-voice pool; specified exact pool sizes (`64 / 256 / 32 / 12`) and `.idea/` commit vs. ignore rules.
