# Junie Project Guidelines — VECTOR STORM

1. **Pure Simulation Core (`src/engine/`):** Never import DOM, Canvas, `window`, or React inside `src/engine/`. All simulation code must run headlessly in Node/Vitest.
2. **Determinism & Pooling:** All randomness must go through the single seeded PRNG owned by `resetRun(seed)`. Dynamic hazards, particles, and callouts must reuse fixed `ObjectPool` capacities (`64 / 256 / 32`).
3. **Fairness Invariant:** Every spawned hazard beat (including Adaptive AI Director counter-beats) must pass `spawnFairBeat` / `isCandidateFair` on the `16×16` time-expanded escape grid.
4. **Canvas 2D Booth Performance:** Never use per-entity `ctx.shadowBlur` in `Renderer.ts`. Use concentric additive strokes (`globalCompositeOperation = 'lighter'`) and pre-rendered offscreen glow sprites.
5. **Data Compliance:** Never commit `.zst`, `.jsonl`, `meta/*.csv`, or `src/data/*.local.json` files. Ship only hand-authored `src/data/waveProfiles.json` in the public repository.
6. **Verification:** Always run `npm test -- --run` and `npm run build` after changes.
