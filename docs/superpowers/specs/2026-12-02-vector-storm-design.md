# VECTOR STORM Design

## Intent

Build the offline, browser-based 60-second VECTOR STORM arcade game described in `vector_storm_prd_technical_specification.md`, for event-booth players and spectators. Success means a complete, replayable Solo Storm loop with deterministic simulation, readable hazards, adaptive rule-based AI, Scout Report results, and booth-safe local persistence.

## Goals

- Deliver the Must scope in the specification, then implement Should items that fit the same self-contained build: second-monitor leaderboard, attract mode, balance simulation, reduced-flash support, and Crossfire/extra classifiers if the Must tier remains stable.
- Keep gameplay deterministic and DOM-independent in `src/engine/`; render on Canvas 2D and keep React outside the 60 Hz simulation.
- Build as static files with no runtime network dependency; use hand-authored profiles as the public-safe default.
- Validate mechanics through Vitest, including geometry, reset/pool behavior, Director behavior, and the specified 500-run criteria.

## Non-goals and boundaries

- No GRID dataset, extracted data, or GRID-derived public profile is included. The optional extractor remains deferred until the license/privacy conditions and source data are available and verified.
- No GitHub publication, Pages deployment, Devpost submission, video, screenshots, Air review evidence, or fabricated JetBrains usage metrics will be produced from this local workspace. Deployment workflow/configuration may be prepared, but publishing requires a configured repository and human authorization.
- Stretch modes (Endless Flow, 2P Booth Clash, Static Fog Zone) are excluded.
- The plan does not promise a 30-minute Chrome soak result unless that test is actually run in Chrome with measurable frame-time and heap data.

## Constraints

- Follow the spec's stack: TypeScript 5.x, Vite, React, Tailwind CSS, Canvas 2D, Web Audio API, Vitest, and Python only for a future local-only data tool.
- Use the exact gameplay constants, color palette, state/timeout rules, pool capacities, localStorage key, BroadcastChannel name/rate, and fairness thresholds from the product specification.
- No CDN assets, remote APIs, third-party game content, GRID data, or per-entity `shadowBlur` in the frame loop.
- Work in the supplied directory, which currently has the specification only and is not a Git repository; do not create commits or claim a clean-clone/deployment result.

## Approaches

1. **Spec architecture (chosen):** A pure deterministic TypeScript simulation drives a Canvas 2D renderer, with React/Tailwind for menus, HUD, results, and leaderboard. This matches the explicit stack and keeps headless testing and 60 Hz rendering practical.
2. **All-React rendering:** Render gameplay entities as DOM components. This conflicts with the specified Canvas renderer, pooling/performance constraints, and separation of the simulation loop.
3. **Game framework (for example Phaser):** It could accelerate rendering and input, but adds an unrequested runtime abstraction and does not match the specified Canvas 2D controls or repository architecture.

The requested spec already chooses the implementation approach; this design follows it rather than reopening that choice. Decisions left to implementation are limited to details not fixed by the specification, using the simplest deterministic behavior consistent with its tests.

## Architecture

Use a strict, pure engine layer for seeded simulation, collision/fairness math, wave spawning, scoring, and AI. A browser adapter owns input, fixed-step timing, Canvas rendering, audio, browser visibility, and persistent/UI state. React components provide title/results/leaderboard views without ticking in the simulation. Hand-authored wave profiles are always available; any optional local data stays excluded from production output.

## Verification

Write behavior tests before implementation for each engine behavior. Run focused Vitest tests through red/green cycles, then the full suite and build. Browser-only claims (offline two-window sync, kiosk behavior, and soak metrics) will be reported as unverified unless exercised in a real browser session.