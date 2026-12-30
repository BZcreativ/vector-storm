# VECTOR STORM

**Survive 60 seconds against an AI Director that learns your moves.**

**[Play it in your browser](https://bzcreativ.github.io/vector-storm/)** (no install, no sign-up)

VECTOR STORM is a 3D arcade game made for esports event booths. A visitor walks up, presses one key and is playing at once. One minute later they have a score, a grade and a reason to try again.

Built for the Cloud9 x JetBrains Sky's The Limit Hackathon 2026, Category 3: Event Mini Game.

## How to play

Amber shows where a beam will hit. Red means it is live. Pass close to a beam, or dash straight through it, to raise your score multiplier.

| Action | Input |
| :--- | :--- |
| Move | `WASD` or arrow keys |
| Dash (briefly invulnerable) | `Space`, `Shift` or left click |
| Pause | `Esc` or `P` |
| Restart | `R` |
| Mute | `M` |

## What makes it different

- **An AI Director that shows its work.** It spots four habits: camping in corners, hugging the center, skirting the edge and overusing dash. Your habit lights up on the arena floor, then the Director answers with a pattern made to break it.
- **Always fair.** Every pattern is checked for an escape route before it can appear.
- **Trains a real skill.** The results screen shows how many milliseconds early you dodged and gives one tip for the next run.
- **Ready for a booth.** It plays without Wi-Fi, resets itself between visitors and shows a live leaderboard on a second screen.

The Director uses adaptive rules. It is not machine learning, and no player data leaves the computer.

## Run it locally

You need Node.js 22.

```bash
npm ci
npm run dev
```

Run the tests with `npm test -- --run`.

### Booth setup

```bash
npm ci
npm run build
npm run preview
```

Do this once while online. After that, the game runs offline. Open both pages in the same browser:

- **Player screen:** `http://localhost:4173/?kiosk=1`
- **Second screen:** `http://localhost:4173/#/leaderboard`

On a slower computer, add `?quality=perf` for lighter 3D or `?renderer=2d` for the 2D version. To combine options, join them with `&`, as in `?kiosk=1&quality=perf`.

## How it works

Built with TypeScript, React, Three.js and Vite.

| Folder | What it holds |
| :--- | :--- |
| `src/engine/` | Game rules, the AI Director and the fairness check |
| `src/v2/` | 3D graphics |
| `src/render/` | 2D graphics and sound |
| `src/components/` | Menus, results and leaderboard |
| `tests/` | Automated tests |

The game rules run at a fixed 60 steps per second, separate from graphics and sound, so the same seed always gives the same storm. This lets one automated test play 500 full games. It found no unfair patterns, and the test bot cleared 42% of its runs.

**Measured speed:** about 108 FPS on an RTX 4070 laptop. On integrated Intel graphics, about 55 FPS at full quality and 64 in performance mode.

## Built with JetBrains tools

- **WebStorm:** main editor for the TypeScript, React and 3D code.
- **Rider:** used for the personal best and coaching features, and to run the 500-game test.
- **Junie:** implemented and committed changes under the project rules in [`.junie/guidelines.md`](./.junie/guidelines.md).

Read more in [the AI workflow story](./AI_SHOWCASE.md) and [the methodology](./METHODOLOGY.md).

## License

The code is under the [MIT License](./LICENSE). The audio was made with ElevenLabs and has its own terms: see the [audio notice](./public/audio/NOTICE.md).
