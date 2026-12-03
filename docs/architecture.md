# Architecture

A TypeScript + three.js browser game (Vite; a Tauri desktop build in
`src-tauri/`), about 66k lines in `src/` and 13k in `test/`. Two layers:
**battles**, a deterministic real-time simulation that plays itself, and
the **campaign**, a turn-based layer above it that generates battles and
reads their results. Every file opens with a header comment saying what
it's for; read that before the code.

## Layers and what may import what

```
core/      ECS, fixed-step loop, seeded Rng, deterministic maths, events, spatial grid
  ▲
world/     the battlefield as data: terrain, water, towns, roads, nav grids (no rendering)
  ▲
game/      the battle simulation: components, unit/building/doctrine data, systems, Commander AI
  ▲
campaign/  provinces, turns, orders, strategic AI, battle generator, quick-resolve
sim/       headless tools (sims, bench, duel, trace, leaks) and the Web Worker that runs a battle
  ▲
render/    three.js view of a battle: reads game state, never changes it
audio/     synthesized sound, driven by game events
ui/        setup screen, campaign screen, panels, overlays; changes a battle only via Game.command
app.ts     session flow: one renderer and loop, a battle at a time, setup in between
main.ts    entry point (?models opens the model viewer instead)
```

`core`, `world`, `game` and `campaign` never import `render`, `ui` or
`audio`: they have to run headless in Node for the tests and every tool.
Keep it that way.

## How a battle runs

The simulation and the renderer are separate. The game can run headless
(the tests do this), and the renderer only reads game state.

In the browser the battle plays in a Web Worker (`src/sim/simWorker.ts`),
so the sim and the drawing use separate CPU cores. The page builds its own
copy of the battle from the same seed and settings, a view `Game` with no
systems, and after each batch of ticks the worker sends what changed:
positions, the components the page reads, events, map changes, fallen
trees and the side, outpost and order state (`src/sim/mirror.ts`). The
renderer and UI read the view exactly as they'd read the real game, and
player commands (rally, stance, dropping units, live settings) go to the
worker through `Game.command`. A page feature that reads something new
from the battle adds it to what mirror.ts copies. `?worker=0` plays the
battle on the page instead, as before.

A battle starts from `BattleSettings` (`game/settings.ts`: everything the
setup screen or the campaign's battle generator sets) and a seed.
`new Game(seed, { settings })` (`game/game.ts`; the seed is hashed from
the settings' seed string, and tests turn off `populate` and `autoSpawn`
for controlled scenarios) generates the battlefield
(`generateBattlefield` in `world/battlefield.ts`), builds the shared
context (`SimContext`, `game/context.ts`) and registers the systems.

**The tick** runs at 30 Hz. Systems run in the order `game.ts` registers
them, and the order matters:

1. **Snapshot** (previous-tick positions for render interpolation; must
   stay first), escalation, spatial index, defence, offensive, nav
   obstacles.
2. **Production and spawning** (only in battles that auto-spawn):
   production, drop pods, engineers, reinforcements, garrisons, outpost
   works, territory, carriers and the doctrine-specific systems (Hive,
   Nomad, Mirage, Lodestar, Leviathan).
3. **Decide and move**: targeting, retreat, AI, wind-up, traffic, dash,
   movement, separation, lane keeping, ground following, tilt, topple.
4. **Fight**: shields, weapons, god powers, projectiles, then the map's
   live features (traits, rail, drawbridges, tides, floods, ice, sinking,
   wildfire) and lingering effects (fire, frost, smoke, hacking).
5. **Clean up and score**: death, wrecks, scrap, towns, outposts,
   construction, strength, conquest, the hill.
6. **Commander** last: it only reads the battle, so its decisions act next
   tick. See [systems/battle-ai.md](systems/battle-ai.md).

Optional systems (traits, rail, floods...) are only registered when the
map has the feature, which keeps battles without them both faster and
identical to before the feature existed.

## How the campaign uses battles

The campaign never runs a battle itself. It builds a `BattleRequest` (a
province, its armies and nations), `generateBattle` turns that into
ordinary `BattleSettings`, and the battle runs like any other. What comes
back is a `BattleReport`, which `aftermath` applies to the campaign.
Quick-resolve produces the same report without playing the battle. See
[systems/campaign.md](systems/campaign.md).

## Where things are

Not every file is listed; the header comments fill in the rest.

```
src/
  core/      ecs.ts (World, entities, components, systems) · loop.ts (fixed-step loop, render
             interpolation) · rng.ts (seeded, forkable streams) · dmath.ts (deterministic maths)
             · events.ts · spatialGrid.ts
  world/     battlefield data, no rendering
    battlefield.ts   heightmap, generateBattlefield, base sites; the ground layer, bridges, roads and
                     changing the map mid-battle (paint, setGround, reshape, onChange)
    terrainStyles.ts generation styles (river valley, ridge line, mesas...) · outlines.ts map shapes
    highground.ts    mountains and mesas · waterways.ts channels and bridges · traits.ts map traits
    city.ts, settlements.ts, roads.ts   towns, cities, base layouts and roads between towns
    woods.ts, props.ts, biomes.ts       dense forest, scenery, biomes
    ground.ts, moveClasses.ts, navGrid.ts   ground kinds, movement classes, route grids and A*
    scars.ts         campaign province memory laid on the map · mapPicture.ts  top-down pictures
  game/      the battle simulation
    game.ts          wires world + battlefield + systems together (system order lives here)
    context.ts       SimContext: shared services and the game event types
    components.ts    component definitions (Transform, Mover, Armed, ...)
    settings.ts      BattleSettings: everything a battle can be set up with, and what it derives
    units.ts, buildings.ts, doctrines.ts   unit, weapon, building and doctrine data (stats are data)
    spawn.ts, mounts.ts, arsenal.ts        assembling entities; turret/muzzle points; all of a unit's weapons
    sides.ts         who fights whom (teams, hostility, knock-outs): always ask here
    tide.ts, offensive.ts, lanes.ts        when and where teams attack
    outposts.ts, hill.ts, territory.ts, caps.ts, towns.ts, traffic.ts, lineOfFire.ts, retreat.ts
    scrap.ts, wreckage.ts, craters.ts, bridges.ts   things that change the map in battle
    fire.ts, frost.ts, smoke.ts, shields.ts, hacking.ts, windup.ts, alternate.ts   doctrine mechanics
    hive.ts, nomad.ts, zenith.ts, mirage.ts, lodestar.ts, leviathan.ts, verdant.ts  one doctrine each
    tides.ts, flood.ts, ice.ts, rail.ts, wildfire.ts, traits.ts   map traits in battle
    baseTiers.ts, pools.ts, overrides.ts, techs.ts, scars.ts   campaign levers (see systems/campaign.md)
    god.ts           god powers (airstrikes, quakes, land brush, drops, blessings)
    tournament.ts, variety.ts, rollables.ts, identity.ts, factions.ts   between-battle variety
    stats.ts         battle stats, from events only
    systems/         one file per core system (ai, movement, targeting, weapons, projectiles, ...)
    commander/       each side's AI above the squads (see systems/battle-ai.md)
  campaign/  the strategic layer (see systems/campaign.md)
    state.ts, province.ts, orders.ts, turn.ts, ai.ts, generator.ts, borders.ts, report.ts,
    quick.ts, matchups.ts, aftermath.ts, calibrate.ts, sims.ts, session.ts, roll.ts
    maps/            the Strait, the Marches, the Long Coast, and the map generator
  sim/
    simWorker.ts, remoteSim.ts, mirror.ts   the battle in a worker, and the page's copy of it
    simulate.ts      balance scenarios and stats (npm run sims) · duel.ts · trace.ts
    bench.ts · leaks.ts · mapTool.ts   tools behind npm run bench / leaks / map
  render/    three.js view
    stage.ts         renderer, scene, lights, post-processing; load(game) swaps battles
    entityView.ts, batcher.ts, models.ts, models/   ECS entities into posed, instanced models
    terrainMesh.ts, woodsMesh.ts, propsMesh.ts, plantLod.ts, roadTops.ts   the ground and scenery
    effects.ts, wrecks.ts, wreckageGround.ts, and one file per ground effect (fire, frost, smoke, ice...)
    cameraRig.ts, fightWatch.ts, director.ts, tiltShift.ts   cameras and the tilt-shift look
    commanderOverlay.ts, frontLines.ts, debugOverlay.ts, markers.ts, outpostRings.ts   overlays
    renderProfile.ts, upload.ts, dispose.ts   frame timing, GPU uploads, freeing a battle
  audio/     synth.ts (every sound, made in code) · audioWorker.ts · mixer.ts (testable mixing
             logic) · battleAudio.ts (events to sounds) · prefs.ts
  ui/        setupScreen.ts, campaignScreen.ts, controls.ts, godPanel.ts, ticker.ts, voices.ts,
             perfOverlay.ts, photoMode.ts, modelViewer.ts, settingsUrl.ts (settings <-> link), ...
  app.ts     session flow · main.ts  entry point
scripts/     the npm run tools (thin wrappers over src/sim and src/campaign)
test/        vitest, one file per feature; all headless
calibration/ committed real-battle data for fitting quick-resolve
```
