# Mech Battle Toy

A browser game where factions of little low-poly mechs fight procedurally
generated battles on a tilt-shifted isometric diorama, by themselves: every
army is run by its own AI. It started as a toy to watch, either forever or
until one side (or team) is wiped out, and is growing into a strategy game:
a **campaign** across a continent of provinces, where you choose which
battles get fought and with what, and the battles still play themselves.

There are 22 doctrines (kinds of army), any number of sides on teams, maps
built from biomes, terrain styles and map traits, outposts, towns that grow,
engineers who reshape the map, god powers, cameras that find the fighting,
procedural sound, and a desktop build.

## Running

```sh
npm install
npm run dev      # local dev server with hot reload
npm test         # unit tests (headless, no browser needed; ~30 s)
npm run build    # typecheck + production build into dist/
npm run sims     # balance runs: play many battles headlessly, print stats
npm run campaign # play whole all-AI campaigns with quick-resolve, print stats
npm run bench    # sim speed on fixed battles, with a fingerprint of the result
npm run fps      # drawing speed on fixed scenes: page and GPU time per part of each frame
npm run map -- "seed=abc&biome=desert"   # the map a battle would get, as a PNG
npm run shot -- 1v1-7 --at 12m           # a screenshot from the real renderer
npm run sounds   # every sound as a WAV plus a spectrogram PNG, with a loudness/frequency report
npm run desktop  # the Tauri desktop app in dev mode
```

Every battle's settings live in the page URL, so a link reproduces a battle
exactly; add `&at=25m` to open it fast-forwarded to that point.

## Documentation

| Doc | For |
| --- | --- |
| [docs/vision.md](docs/vision.md) | What the game is becoming, the player's role, current goal, principles |
| [docs/player-guide.md](docs/player-guide.md) | The setup screen, every battle setting, controls, panels, sound |
| [docs/architecture.md](docs/architecture.md) | How the code is laid out and how a battle and a campaign run |
| [docs/conventions.md](docs/conventions.md) | Rules the code keeps, and recipes for adding units, buildings, settings |
| [docs/tooling.md](docs/tooling.md) | Every `npm run` tool: what question it answers and what it costs |
| [docs/systems/battle-ai.md](docs/systems/battle-ai.md) | Bases, attacks and the Commander AI |
| [docs/systems/campaign.md](docs/systems/campaign.md) | The campaign: turn loop, battle generator, quick-resolve, what's built |
| [docs/systems/audio.md](docs/systems/audio.md) | How the synthesized sound was designed and checked |
| [docs/design/](docs/design/README.md) | Design docs and plans, each with a status line |

Working on this with Claude Code? [CLAUDE.md](CLAUDE.md) is the starting
point.
