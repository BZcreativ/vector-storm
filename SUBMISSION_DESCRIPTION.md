# Devpost Submission Draft — VECTOR STORM

**Category:** Category 3 — Event Mini Game

## Text Description

**VECTOR STORM** is a 60-second neon-vector survival arcade game built for Cloud9 event booths and zero-friction browser play. Players weave with `WASD`/Arrows (or Mouse Follow) and press `Space`/Click to Phase Dash (`180 ms` i-frames) through telegraphed Sweep Beams, Pulse Rings, and Crossfire Vectors while an **Adaptive Rule-Based AI Director** tracks a 5×5 movement heatmap at `10 Hz` and actively counters `Corner Camper`, `Center Hugger`, `Edge Skirter`, and `Dash Spammer` habits. Each run ends with a **Scout Report** measuring closest call, average dodge lead time, arena coverage, and AI Scout Read, plus a booth-ready `?kiosk=1` mode and an offline second-monitor `#/leaderboard` synced via `BroadcastChannel` and `localStorage`.

### JetBrains Tools Used
- **WebStorm:** Primary TypeScript, React, Vite, and Vitest IDE (run configurations in `.idea/runConfigurations/` for `Dev Server`, `Vitest Suite`, and `Balance Sim 500x`, plus project code style and inspection profiles).
- **Junie Guidelines:** Scoped pure-engine architecture, fairness-invariant, pooling, and data-compliance rules documented in `.junie/guidelines.md`.

## Methodology Summary

VECTOR STORM separates a pure, deterministic `60 Hz` TypeScript simulation core (`src/engine/`) from Canvas 2D rendering (`src/render/Renderer.ts`, zero per-entity `shadowBlur`) and Web Audio procedural synthesis (`src/render/AudioSynth.ts`, 12-voice cap). Every wave beat and AI Director counter-beat is checked by a `16×16` time-expanded escape-path solver (`WaveSpawner.ts`) before spawning, and validated headlessly across 500 simulated 60-second runs (`tests/balanceSim.test.ts`). The public build ships zero remote dependencies and uses only hand-authored wave profiles (`src/data/waveProfiles.json`) to stay 100% compliant with the GRID starter data license.
