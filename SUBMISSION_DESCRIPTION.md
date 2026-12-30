# Devpost Submission Draft: VECTOR STORM

**Category:** Category 3, Event Mini Game

## Text Description

**Survive 60 seconds against an AI Director that learns your moves.**

VECTOR STORM is a 3D arcade game made for a Cloud9 event booth. A visitor walks up, presses Enter and is playing at once. One minute later they have a score, a grade and a reason to try again.

### How it plays

- **Two controls.** Move with WASD or the arrow keys. Dash with Space or a click.
- **Risk pays.** Pass close to a beam, or dash straight through it, and your score multiplier climbs.
- **The Director answers you.** It maps where you spend your time and spots four habits: camping in corners, hugging the center, skirting the edge and overusing dash. The map lights up on the arena floor, the Director names your habit, then sends a pattern made to break it.
- **It stays fair.** Each pattern is checked for an escape route before it can appear.
- **It trains a real skill.** Players practise reading a threat early and moving before it lands. The results screen gives one Storm grade from S to D, shows how many milliseconds early you left the beams, and offers one tip for the next run.

### Made for a booth

- **Works without Wi-Fi.** The game makes no network calls to other services while it runs.
- **Live second screen.** Open the leaderboard on another monitor to show today's top ten, the current player's score and what the Director sees. A new high score takes over the whole screen.
- **Runs itself.** Kiosk mode (`?kiosk=1`) plays a demo when nobody is there and resets cleanly for the next visitor.
- **Comfort options.** Reduced flash, mute, mouse steering and a lighter 3D mode are one click away.
- **Six arenas** give returning players something new.

About 108 FPS on an RTX 4070 laptop. On integrated Intel graphics, about 55 FPS at full quality and 64 in performance mode.

The Director is adaptive rule-based AI. It is not machine learning, and nothing about the player leaves the machine.

### JetBrains tools used

- **WebStorm:** main editor for the TypeScript, React and Three.js code, with its built-in MCP server used for call analysis, code checks and running the test suite.
- **Rider:** used for the replay features (personal best and coaching) and for running the 500-game balance simulation from a shared run configuration.
- **Junie:** implemented and committed changes under the project rules in `.junie/guidelines.md`. `AI_SHOWCASE.md` tells the full workflow story, including how Claude Code reviewed and prototyped work that Junie then applied.

## Methodology Summary

The game rules live in a small TypeScript engine that runs at a fixed 60 steps per second and always gives the same result from the same seed. Drawing and sound sit outside it and cannot change the outcome. That split let us simulate 500 full games as an automated test: it found no unfair patterns, and the test bot clears about 42% of runs.

An escape-route check examines each wave and each Director response before it appears. The wave patterns that ship with the game are written by hand. An optional local tool can study match recordings, but no match data is included in the repository or the game.
