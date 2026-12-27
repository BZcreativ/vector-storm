# VECTOR STORM

**Built for the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 — Category 3 (Event Mini Game)**

VECTOR STORM is a 60-second neon-vector survival arcade game designed for Cloud9 event booths and instant browser play. Players dodge telegraphed geometric hazards, earn Clutch multipliers through near-miss Grazes and i-frame Phase-Throughs, and face an **Adaptive Rule-Based AI Director** that profiles their movement live on a 5×5 threat heatmap and generates an end-of-run **Scout Report**.

## Features

- **3-Second Onboarding:** Zero tutorial walls — move with `WASD` / Arrow keys (or toggleable Mouse Follow) and press `Space` / `Shift` / Left Click to Phase Dash through beams.
- **60-Second Match Arc:**
  - `0:00–0:15` Warmup (single Sweep Beams & Pulse Rings; AI Director observes silently)
  - `0:15–0:40` Patterns (wave-profile cadence + active AI Director counters)
  - `0:40–0:60` Overdrive (peak tempo + Crossfire Vector bursts)
- **Adaptive Rule-Based AI Director (`10 Hz`):** Tracks a 5×5 exponential-decay occupancy heatmap (`3.0 s` half-life) and counters `CORNER CAMPER`, `CENTER HUGGER`, `EDGE SKIRTER`, and `DASH SPAMMER` habits with hysteresis, `4.0 s` cooldowns, and threat-budget modulation.
- **Post-Run Scout Report:** Reports score, daily rank, grazes, peak Clutch Multiplier, phase-throughs, closest call (`u`), average dodge lead time (`ms`), arena coverage (`%`), and AI Scout Read (`UNPREDICTABLE GHOST` fallback when balanced).
- **Booth-Ready Operation (`?kiosk=1` & `?perf=1`):**
  - `100%` client-side offline static bundle (no CDNs, no remote APIs, no external audio/sprite files).
  - Single `resetRun()` rebuilds run state in `<200 ms` with fixed pools (`64` hazards, `256` particles, `32` callouts, `12` audio voices).
  - Idle timeouts (`10 s` abandoned run / paused, `20 s` results, `30 s` title attract mode), `prefers-reduced-motion` reduced-flash support, and a compact 3-letter initials profanity filter.
  - **`16:9` Desktop Booth Fit + Soak-Test HUD (`?perf=1`):** Locks the desktop booth viewport (`lg:h-screen lg:overflow-hidden`) with the square Arena and AI Brain HUD side-by-side without vertical scrolling. Appending `?perf=1` renders a lightweight FPS, p99 frame-time, and Chrome JS heap overlay for endurance testing.
  - **Second-Monitor Live Leaderboard (`#/leaderboard`):** Opens in a second same-origin browser window synced offline via `BroadcastChannel('vectorstorm-booth')` (`10 Hz` live telemetry) and `localStorage` (`vectorstorm.scores.v1`), with `Ctrl+Shift+L` (clear today) and `Ctrl+Shift+E` (CSV export).
- **Original IP & Assets:** 100% procedural Canvas 2D vector geometry and procedural Web Audio API synthesis (`110–132 BPM` lookahead pulse). Contains zero Riot Games content and zero Cloud9/JetBrains/GRID trademarks.

## Controls

| Action | Input |
| :--- | :--- |
| Move | `WASD` / `Arrow Keys` (or toggle **Mouse Follow** on Title) |
| Phase Dash (`180 ms` i-frames) | `Space` / `Shift` / `Left Click` |
| Pause / Resume | `Esc` / `P` |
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
- **Junie:** Project guidelines stored in `.junie/guidelines.md`.

## License

MIT — see [LICENSE](./LICENSE).
