# VECTOR STORM V2 — THE SPATIAL INSTRUMENT

**Built for the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 — Category 3 (Event Mini Game)**

VECTOR STORM V2 is a 60-second **procedural 3D survival arcade experience** designed for Cloud9 event booths and instant browser play. Players inhabit **THE SPATIAL INSTRUMENT** — an original kinetic sculpture of counter-rotating dark-metal gimbal rings with inlaid light channels, a central Gyroscopic Storm Core, perimeter monolith piers, and tensioned Mineral-Violet energy filaments above a storm backdrop — while facing an **Adaptive Rule-Based AI Director** that reacts live to movement habits, **shows its read of you on the arena floor**, and generates a motivating post-run **Scout Report**.

## Features

- **Playable 3D Spectacle + Exact `y = 0` Fairness:**
  - Powered by procedural **Three.js** geometry, six-colour **translucent mineral glass** perimeter rails (`#FF3B30`, `#A855F7`, `#20D6C7`, `#315BFF`) & locked outer Ring 2 segments (`#20E878`, `#FF8A24`) with reactive graze/Overdrive crystal bevel pulses, custom GLSL Fresnel & `fwidth`-antialiased SDF shaders, procedural `PMREMGenerator` studio lighting, and zero external models/HDRIs/textures.
  - **Six Playable Geometric Chambers (`?arena=square|circle|hexagon|triangle|ellipsoid|cone`):** Selectable live on the Title Screen (`01 Square Loom`, `02 Orbital Ring`, `03 Hex Prism`, `04 Delta Apex`, `05 Ellipsoid Vault`, `06 Vortex Cone`) with shared pure boundary & fairness solver math (`src/engine/ArenaShape.ts`) across both 3D and 2D renderers.
  - Runs on the same deterministic 60 Hz simulation (`src/engine/*`), `16×16` escape-path fairness solver, and grounded `y = 0` collision footprints as the Canvas 2D renderer (`?renderer=2d` or automatic WebGL fallback). Beams and Pulse Rings are drawn at their true lethal width.
  - Supports **FULL** (`PCFShadowMap`, instanced vernier tick ladders, translucent Fresnel membrane sails, 12-slot ink dash streaks) and **PERF** (`?quality=perf` or live HUD toggle — shadowless, simplified shaders/meshes while keeping every collision footprint unchanged).
  - **60+ FPS** average at `1920×1080` on an Intel UHD laptop (headless Microsoft Edge, whole page): `64–96 FPS` in `FULL` mode and `84–120 FPS` in `PERF` mode across test sessions, Overdrive included for `FULL`.
- **Booth Visitor Funnel (`10m → 3m → 3s → 10s → 60s`):**
  - **10 m Attraction & 3 s Curb Onboarding:** Counter-rotating gimbals & gyro core pulse continuously while an illuminated 3-segment curb engraving (`01 // MOVE · 02 // PHASE DASH · 03 // SURVIVE 60 SECONDS`) fades out automatically on the player's first input.
  - **Non-Blocking `1.1 s` Run-Start & `<200 ms` `R` Instant Restart:** Title Play runs a choreographed gimbal snap and `y = 0` spawn ripple; pressing `R` skips all tweens in 1 frame.
  - **60-Second Match Arc:** `0:00–0:15` Warmup, `0:15–0:40` Patterns, `0:40–0:60` Overdrive + `50s–60s` gimbal alignment & plumb-weight convergence climax, followed by distinct `STORM CLEARED` (concentric gimbal solve) and `SHIELDS DOWN` (impact freeze, then the ship breaks into 3D shards with a shockwave) outros.
- **Living Adaptive AI Director (`10 Hz`):** Tracks a 5×5 exponential-decay occupancy heatmap (`3.0 s` half-life) and counters `CORNER CAMPER`, `CENTER HUGGER`, `EDGE SKIRTER`, and `DASH SPAMMER` in plain sight: a violet heatmap of your habits glows on the deck, brackets mark the targeted cells, and a floor callout names the habit and the counter (`CORNER CAMP DETECTED / COUNTER: FLANK BEAM`), alongside elevated Mineral Violet reactions.
- **Personal Bests & Deterministic Coaching Loop:** Tracks daily booth PBs (`vectorstorm.pb.v1`), awards achievement tags (`NEW PERSONAL BEST`, `STORM SOLVED`, `GHOST STEP`, `BEAM PHASER`, `CLUTCH 3x+`, `UNPREDICTABLE`), and surfaces one prioritized actionable coaching line via `Coaching.ts` on the **Results Scout Report**.
- **Booth-Ready Operation (`?kiosk=1`, `?perf=1`, `?quality=perf`, `?renderer=2d`):**
  - `100%` client-side offline static bundle (no CDNs, no remote APIs, no remote audio/sprite files).
  - Pre-allocated pools (`64` hazards, `256` particles, `32` callouts, `12` audio voices, `12` ink streaks) and upfront `renderer.compile()` for hitch-free restarts.
  - Idle timeouts (`10 s` abandoned run / paused, `20 s` results, `30 s` title attract mode), `prefers-reduced-motion` reduced-flash support, and a compact 3-letter initials profanity filter.
  - **Soak-Test HUD (`?perf=1`):** Displays live FPS, p99 frame-time, Chrome JS heap, and WebGL draw/triangle counters cleanly side-by-side without overlapping gameplay.
  - **Second-Monitor Live Leaderboard (`#/leaderboard`):** Opens in a second same-origin browser window synced offline via `BroadcastChannel('vectorstorm-booth')` (`10 Hz` live telemetry) and `localStorage` (`vectorstorm.scores.v1`), with `Ctrl+Shift+L` (clear today's scores & PB) and `Ctrl+Shift+E` (CSV export).
- **Original IP & Assets:** Locked palette (`#11151B`, `#E8E3D8`, `#D4F36A`, `#FF654E`, `#A99BCB`, `#E9B85C`) + 6-colour translucent frame glass, procedural WebGL geometry, and a **100% offline 23-file soundscape** made with ElevenLabs (`public/audio/*.mp3`: 3 music tracks that follow the menu, run and Overdrive, 13 sound effects, and 7 AI Director & match-state voice callouts that duck the music, with a `110–132 BPM` procedural Web Audio fallback). The audio files are not covered by the MIT licence: see `public/audio/NOTICE.md`. Zero Riot Games content and zero Cloud9/JetBrains/GRID trademarks.

## Controls

| Action | Input |
| :--- | :--- |
| Move | `WASD` / `Arrow Keys` (or toggle **Mouse Follow** on Title) |
| Phase Dash (`180 ms` i-frames) | `Space` / `Shift` / `Left Click` |
| Pause menu (Resume / Restart / Quit to Menu) | `Esc` / `P` or the HUD **PAUSE** button |
| Instant Restart | `R` (disabled while typing initials) |
| Mute / Unmute | `M` or top-right button |
| Initials Entry | `A–Z` / `0–9`, `Arrow Keys`, `Backspace`, `Enter` to save, `Esc` to skip |
| Leaderboard Operator Shortcuts (`#/leaderboard` only) | `Ctrl+Shift+L` (clear today), `Ctrl+Shift+E` (export CSV) |

## Quick Start & Booth Setup

```bash
npm ci
npm test -- --run
npm run build
```

For local development:
```bash
npm run dev
```

For offline booth preview (run `npm ci && npm run build` beforehand while online, then run offline at the booth):
```bash
npm run preview
```

Open `http://localhost:4173/?kiosk=1` on the player monitor (or append `?perf=1` for the live frame-time / JS heap soak overlay) and `http://localhost:4173/#/leaderboard` on the spectator monitor (use the exact same origin on both windows).

## Optional Local-Only GRID Profile Extractor

The shipped static bundle builds and runs completely standalone from authored timing profiles in `src/data/waveProfiles.json`. To enrich local runs with anonymized aggregate cadence curves extracted offline from the proprietary Sky's The Limit GRID starter archive (stored **outside** this repository):

```bash
python tools/extract_wave_profiles.py --data-dir ../stl-hackathon-2026-grid-starter
```

- Streams `.jsonl.zst` supplements in memory (zero decompressed raw files written to disk) and writes only anonymized `< 15 KB` timing/spread curves to `src/data/waveProfiles.local.json`.
- `src/data/waveProfiles.local.json` is strictly gitignored (`src/data/*.local.json`), optional at build time (`src/data/waveProfileLoader.ts`), and validated against `WaveSchema.ts` before merging. Never commit raw GRID archives or `*.local.json` files.

## JetBrains Tooling

- **WebStorm:** Primary TypeScript/Vite IDE; `.idea/runConfigurations/` (`Dev Server`, `Vitest Suite`, `Balance Sim 500x`), `.idea/inspectionProfiles/`, and `.idea/codeStyles/` are included.
- **Rider:** Cross-IDE `.idea/runConfigurations/` verification (`Balance Sim 500x`), replay UI/store implementation, and semantic VCS changelist management (`create_changelist` / `move_changes_to_changelist`).
- **Junie:** Project guidelines stored in `.junie/guidelines.md`.

## License

MIT — see [LICENSE](./LICENSE).
