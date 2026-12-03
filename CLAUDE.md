# CLAUDE.md

A browser strategy game (TypeScript, three.js, Vite; Tauri for desktop)
where AI-run armies of mechs fight procedurally generated battles that play
themselves, and a campaign layer on top decides which battles get fought.
The player never commands units: they pick battles, upgrades and garage
designs, and steer battles with a few interventions (rally, attack/hold,
airstrikes and other god powers).

**Current goal: a full, replayable campaign mode.** Read
[docs/vision.md](docs/vision.md) for what that means and the principles
that decide between options.

## Getting oriented

Read in this order, and stop when you have what you need:

1. This file.
2. [docs/architecture.md](docs/architecture.md): the layers, how a battle
   ticks, how the campaign uses battles, where things are.
3. The doc for the area you're changing:
   [systems/campaign.md](docs/systems/campaign.md),
   [systems/battle-ai.md](docs/systems/battle-ai.md),
   [systems/audio.md](docs/systems/audio.md), or
   [conventions.md](docs/conventions.md) for units, buildings, settings,
   movement, weapons and map changes.
4. The header comment of each file you'll touch. Every file has one, and
   it's usually the fastest way to understand the module.
5. For intent and the owner's decisions: [docs/design/](docs/design/README.md).
   Code comments like "campaign plan, PR 3", "the campaign doc's C38" or
   "battle generator, step 4" point into those docs.

Cheap ways to find things: `grep` for the identifier; read header comments
(`head -40 file.ts`). Several files are 1,500 to 3,000 lines
(`game/units.ts`, `render/models/units.ts`, `game/commander/engineers.ts`,
`world/battlefield.ts`, `world/traits.ts`, `sim/simulate.ts`): search them
rather than reading them whole. [docs/player-guide.md](docs/player-guide.md)
(the long reference of every setting) is only worth reading when working on
the setup screen or a setting's behaviour.

## Commands

```sh
npm test            # all tests, headless, ~30 s: run before you finish, every time
npm run build       # typecheck + build, a few seconds
npx vitest run test/turn.test.ts   # one test file
npm run sims -- --duel "tank*4 vs trooper*12"   # ~1 s: does A beat B?
npm run sims -- --battle 1v1-7     # ~10 s: one battle's timeline
npm run sims -- --trace "<battle link>"   # what each Commander was doing, and why
npm run campaign    # ~3 s: 200 all-AI Strait campaigns on quick-resolve
```

[docs/tooling.md](docs/tooling.md) has every tool, the question each
answers and what it costs. Long balance runs (hundreds of battles, hours)
belong on the owner's PC, not in a cloud session: in the cloud, use probes
(duels, single battles, `--quick`, a few dozen battles) and say in the PR
which bigger run should confirm a result. Tools marked "needs Playwright"
want `npm i --no-save playwright && npx playwright install chromium`.

## Rules that break things far away

Details and the rest are in [docs/conventions.md](docs/conventions.md).

- **Determinism.** Battles and campaigns replay exactly from their seed.
  In `src/game`, `src/world`, `src/core`, `src/sim` and `src/campaign`:
  no `Math.random()` (use the `Rng` streams), and no `Math.sin/cos/atan2/
  exp/log/pow/hypot` or `**` (use `core/dmath.ts`; a test enforces it).
  A new optional map feature draws from its own forked `Rng` stream so maps
  without it don't change.
- **Headless core.** `core`, `world`, `game`, `campaign` never import
  `render`, `ui` or `audio`. Rendering and effects only read the battle;
  the UI changes it only through `Game.command`.
- **The worker.** In the browser the battle runs in a Web Worker and the
  page reads a copy (`sim/mirror.ts`). Anything new the renderer or UI
  reads from the battle must be added to what `mirror.ts` copies, or it
  works in tests and with `?worker=0` but not in the real page.
- **Who fights whom** is decided only by `ctx.sides` (`game/sides.ts`).
  Never compare faction ids.
- **Stats are data.** Systems read `ctx.units` / `ctx.buildings` (with
  multipliers and per-side overrides applied), not `UNIT_DEFS` directly.
  A new setting goes in four places: the type and `defaultSettings()`,
  `LIMITS`, a URL key in `ui/settingsUrl.ts`, a control in
  `ui/setupScreen.ts`.
- **System order matters.** Systems run in the order `game/game.ts`
  registers them; snapshot first, Commander last.
- **New battle features arrive as settings, off by default,** so battles
  without them stay identical to main. CI's "Same battles as main" check
  plays the bench battles on the PR and on main: a balance change is
  expected to change them, a refactor or speed-up must not.
- **Campaign code is pure.** The campaign changes only through orders,
  draws randomness from named streams, and never reaches into an AI.
  Quick-resolve and real battles return the same `BattleReport`.
- **Balance changes make quick-resolve stale.** A change that moves how
  battles go needs a quick-resolve refit (`npm run calibrate`) or a note in
  the PR that one is due.

## Keeping the docs true

**Every change updates the documentation it affects, in the same commit.**
Docs that drift are worse than none: the next session trusts them. Before
you finish, go through this table for your change:

| If you... | Update |
| --- | --- |
| Add, remove, rename or move a module, or change what one is for | Its header comment; the map in [docs/architecture.md](docs/architecture.md) |
| Change system order, the tick, the worker/mirror split or the campaign ↔ battle flow | [docs/architecture.md](docs/architecture.md) |
| Change or add a rule the code relies on, or a recipe (adding a unit, setting, building...) | [docs/conventions.md](docs/conventions.md), and this file if breaking it breaks things far away |
| Change Commander or battle AI behaviour | [docs/systems/battle-ai.md](docs/systems/battle-ai.md) |
| Change the campaign (turns, orders, AI, generator, quick-resolve, maps) | [docs/systems/campaign.md](docs/systems/campaign.md), including its "What's built" table |
| Build, change or drop part of a design doc | That doc's status line in [docs/design/](docs/design/README.md) (not its body) |
| Add or change a setting, control, panel or anything the player sees | [docs/player-guide.md](docs/player-guide.md) |
| Add or change an `npm run` tool or its options | [docs/tooling.md](docs/tooling.md); the README's command list if it's a main tool |
| Change sound | [docs/systems/audio.md](docs/systems/audio.md) |
| Learn something the owner decided (a direction, a rule, something ruled out) | [docs/vision.md](docs/vision.md) or the relevant design doc |
| Finish a step toward the current goal | "Current goal" in [docs/vision.md](docs/vision.md) |

Write docs the way the code's comments are written: plain words, what
it's for and why, specifics over adjectives. Describe how things work, not
the history of the change (that's for commits). Keep each doc to what a
reader needs; link to file headers rather than repeating them. If you find
a doc that's wrong, fix it even if your change didn't cause it.

## Finishing a change

- `npm test` and `npm run build` pass.
- The docs table above is done.
- Commit messages are a plain sentence saying what changed, optionally
  led by the area (e.g. "Watch: intercept only on a base's own approaches,
  with a short cooldown").
- The PR says whether battles should change (for the CI bench check), and
  for balance work, what was measured, on how many battles, and what bigger
  run should confirm it.
