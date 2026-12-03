# Conventions

The rules the code follows, and the recipes for the most common changes.
Breaking the first three silently breaks things far from the change: battle
replays, the page's view of the worker's battle, and who fights whom.

## Rules and recipes

- **Data in components, logic in systems.** New behaviour is a new component
  plus a system, registered in `game.ts` in the right order.
- **Determinism.** The sim runs at a fixed 30 Hz and only uses `Rng`
  streams forked from the map seed. Don't use `Math.random()` in `game/` or
  `world/`.
- **Coordinates.** x is the long axis, z across, y up. Heading 0 faces +x;
  models are built facing +x. Bases sit round the edge of the map in
  "seats" (`seatPoint` in `world/battlefield.ts`), starting on the west side;
  with two sides, faction 0 is on -x and faction 1 on +x.
- **Adding a unit.** Add an entry to `UNIT_DEFS` in `game/units.ts` (with a
  movement class and a role, below), register
  a model under its `model` key (see `render/models/units.ts`), and add it to
  the wave table in `game/systems/reinforcements.ts`.
- **Adding a building.** Add an entry to `BUILDING_DEFS` in
  `game/buildings.ts` (give it `production` to make units, or `weapon` to
  defend), register a model, and place it in `world/settlements.ts`.
- **Movement.** AI only sets `Mover.targetX/Z` (and `faceX/Z` for where to
  look when idle). The movement system goes straight when the line is clear,
  otherwise plans an A* route on the nav grid, steers around obstacles in
  the way, and sidesteps if it stops making progress. Routes respect the
  unit's radius: the nav grid keeps a clearance map, so a Titan only plans
  through gaps it fits. Routes are shared and kept (Commander step 5): a
  map or building change only re-plans routes whose cells it touched
  (`NavObstacles.changedSince`, which remembers the last 256 changes), and
  a unit setting off from about where another just planned from (within
  two cells), to about the same place and of about the same size, takes
  that route for 2 seconds after it was planned, so a squad or task
  force plans once. On the 8-side large battle that cut route planning
  from about 45,000 plans in 5 minutes to 12,000. Spawning (`spawnSpot` in `systems/production.ts`)
  also checks there's room, and base layouts keep an apron clear in front of
  production doors.
- **Movement classes** (`world/moveClasses.ts`). Every unit has one, and
  plans on that class's nav grid (`ctx.navs.for(move)`; all grids share the
  building obstacles, and `ctx.nav` is the tracked-vehicle grid used for
  lanes and spawn spots). A class says how deep water it can enter
  (walkers wade shallows, hovers and amphibious units cross any water,
  boats stay in it), whether it can climb steep ground, and what slopes,
  water and towns cost it. Infantry find towns and outposts cheap, tanks
  and mechs find them dear, and walkers take slopes easily. Wheeled
  vehicles (trucks, buggies, carts) are tanks' quicker, fussier cousins:
  faster on roads, but slower up steep ground and through rough ground,
  and routes take them further round both. A straight line
  to the goal is only taken if it keeps to plain ground, and route
  smoothing never shortcuts across ground the route went round, so the
  costs show up as routes. A goal a class can't get to at all (a boat
  sent inland, or across a lake with no way round) becomes the nearest spot it can
  reach (`NavGrid.nearestInRegion`). The **ground layer** (`world/ground.ts`)
  adds a cost and a speed per class on top: roads are a little quicker for
  tracks and a good deal quicker for wheels, scrap is a slog for tanks and hovers but easy for long
  legs, dense forest slows vehicles. Bridge decks count as dry, level ground
  for every class but boats, which see the water underneath. Aircraft fly straight at `altitude`, only bump
  into other aircraft, and can only be shot by weapons whose `targets` is
  `air` or `both`.
- **Line of fire** (`game/lineOfFire.ts`). Direct-fire shots (bullets and
  shells, `arc: false`) are traced when fired and stop at the first
  building, rise in the ground or enemy unit in their way; a miss carries on
  past the target until it hits something or comes down. Allied units are
  see-through; allied buildings stop shots but take no damage. Targeting
  prefers enemies it has a clear shot at, a weapon holds fire while a
  building or the ground is in the way (`Armed.blocked`), and the AI moves
  the unit to a nearby spot with a clear shot (`Armed.spotX/Z`, from
  `firingSpot` in `systems/targeting.ts`). Lobbed weapons fly over
  everything, and flame licks round whatever's in the way. Buildings have a `height` for this, units use
  `unitHeight`. Infantry keep a little extra space between each other so
  splash catches fewer of them.
- **Roles** (`Role` in `game/units.ts`). *Frontline* units lead and close
  in. *Artillery* fires from near its longest range and backs away
  from enemies inside its minimum range. *Support* (no units yet) follows a little behind the
  nearest frontline ally and doesn't chase. Weapons reach up to 15%
  further from high ground (`effectiveRange` in `systems/targeting.ts`).
- **Armour** is a flat amount taken off every hit, down to a tenth of
  the hit (`damageThrough` in `systems/projectiles.ts`). Rifles barely
  scratch tanks and buildings; AT rockets get through a tank's armour but
  not much of a Titan's. Targeting counts a target the weapon is wasted on
  as further away (`hitWorth` in `systems/targeting.ts`), so rifles shoot
  infantry and rockets go for vehicles.
- **Territory** (`game/territory.ts`): a side's base and the ground round
  each outpost it or an ally holds. A unit that hasn't fired or been hit
  for 10 seconds heals there, and infantry squads (recorded by
  `recordSquad` when raised) get missing soldiers back one at a time,
  appearing beside the squad.
- **Unit caps** (`game/caps.ts`). Every unit has a `category` (infantry,
  vehicle, super) and counts `capCost(def)` (default 1) against that cap; ask `canBuild` before
  producing one, which also checks the super unit's outpost gate (if on). Caps are
  scaled by side strength like production. Outpost guards don't count.
- **Settings.** Tuning the player can change lives in `BattleSettings`
  (`game/settings.ts`). Systems read it from `ctx.settings` every tick, and
  use `ctx.units` / `ctx.buildings` (the definitions with multipliers
  applied) rather than `UNIT_DEFS` / `BUILDING_DEFS` directly. To add a
  setting: add it to the type and `defaultSettings()`, give it a range in
  `LIMITS`, a URL key in `ui/settingsUrl.ts` and a control in
  `ui/setupScreen.ts`.
- **Sides.** Any number of factions, each on a team. Never compare faction
  ids to decide who fights: ask `ctx.sides` (`game/sides.ts`), which owns
  `hostile` / `allied`, which enemy a team attacks, tide phases and who has
  been knocked out. Per-side arrays are sized by `ctx.sides.count`, and
  `field.baseSites[f]` is side f's base. `NEUTRAL` (-1) is the civilian
  town: nobody targets it, but splash damage hurts it.
- **Adding a model.** Call `registerModel('key', faction => object3d)` and
  give entities `Renderable { model: 'key' }`. Use `setRig` to expose a
  `turret` (aimed automatically from the `Armed` component) or an `animate`
  hook (walk cycles etc.).
  `test/models.test.ts` builds every model and fails if two parts have
  faces in the same plane (z-fighting); make trim a touch larger or smaller
  than the part it sits on rather than flush.
- **Effects** listen to game events (`fired`, `impact`, `unitDestroyed`) and
  never touch the simulation.
- **Transforms** keep previous-tick values (`px`, `py`, ...) so rendering can
  interpolate between sim steps. The snapshot system must stay first.
- **Deterministic maths** (`core/dmath.ts`). `Math.sin`, `cos`, `atan2`,
  `exp`, `log`, `pow`, `hypot` and `**` can differ in the last bit between
  JS engines, which over a battle makes a different battle. Sim code
  (`src/game`, `src/world`, `src/core`, `src/sim`) uses the `dmath`
  versions instead (`import * as DM from '../core/dmath'`); `+ - * / %`,
  `Math.sqrt`, `Math.floor` and the like are fine. `test/dmath.test.ts`
  fails if sim code calls the Math versions. Rendering and UI code can use
  `Math` freely.
- **A new map feature gets its own random stream.** Map generation
  (`generateBattlefield` in `world/battlefield.ts`) forks a separate `Rng`
  stream for each optional step (styles, outlines, high ground, water,
  traits, cities, extra towns, outposts, scars, dense forest), so a map
  without the feature comes out exactly as it did before the feature
  existed. Follow the same pattern; never draw from a shared stream for
  something optional.
- **The page's view of a battle** (`sim/mirror.ts`). In the browser the
  battle runs in a worker and the page reads a copy. Anything new the
  renderer or UI reads from the battle has to be added to what `mirror.ts`
  copies, or it will work with `?worker=0` and in tests but not in the real
  page. See [architecture.md](architecture.md).
- **Campaign code is pure and seeded.** `src/campaign/` changes state only
  through orders, draws every random number from a stream named by the
  campaign seed and what it's for (`stream` in `campaign/state.ts`), and
  never reaches into an AI. Same state and orders give the same next turn.
  See [systems/campaign.md](systems/campaign.md).
- **New features arrive as settings, off by default.** A battle feature
  that changes how battles play is built as a setting (with a URL key) so
  it can be sim-tested and watched on its own, and with it off, battles
  stay identical to main (the "Same battles as main" CI check). Several
  outpost kinds, map traits and the battle generator's levers work this
  way. Turning one on by default is a balance change: say so in the PR.
- **Comments explain why.** Files open with a header comment saying what
  the module is for and how it fits; keep it true when you change the
  module. Design references in comments use the names in
  [design/README.md](design/README.md) ("campaign plan, PR 3", "the
  campaign doc's C38", "battle generator, step 4").

## Mechanics that cut across systems

### Guns, muzzles and slopes

Every armed model with guns has a **mount** in `game/mounts.ts`: where its
turret turns, where its barrels pitch, and where each muzzle is. Shots,
muzzle flashes and smoke leave from the muzzle, and the models in
`render/models` are built round the same points (`test/mounts.test.ts`
poses every model and checks its muzzles are where the sim fires from, at
the end of a barrel). With several barrels, a burst takes turns along them
(a tower's twin guns go left, right, left) or, with `salvo: 'together'`,
fires them all at once (the Fortress Walker's siege guns, the
Dreadnought's broadside, flame lances).

Tanks, trucks and hovers **lie along the ground** (`systems/tilt.ts`): a
plane through the ground on a ring round the hull gives its pitch and
roll, so it noses up a hill and leans along the side of one without
rocking over every bump or teetering on a peak narrower than itself, and
it rides on the rims of a dip rather than sinking into them. Walkers keep
their bodies level. Turrets turn on the tilted deck and barrels pitch
toward their target within the mount's limits: a tank perched above a
soldier at the foot of a slope can't dip its gun that far, so it holds
fire and moves to where it can (`elevationFor`, and the firing spots in
`systems/targeting.ts`). Lobbed weapons raise their barrels and racks
further the further they're shooting.

### More than one weapon, and melee

A unit (or building) has one **main weapon** (`UnitDef.weapon`, the `Armed`
component) and can carry more on **mounts of their own**
(`UnitDef.mounts`, the `Arsenal` component): a tank's roof machine gun, a
walker's flak pod, a mech's claw. Each picks its own target, turns its own
turret (its own entry in `game/mounts.ts`, which the model builds as
`rig.mounts`), pitches its own barrels and keeps its own cooldown, so a
tank can shell a tank with its cannon while its machine gun works on the
infantry round it. Only the main weapon steers the unit: what it chases,
where it stands and which way a turret-less hull turns. A fixed weapon on
a mount of its own fires when the hull happens to face its target.
`game/arsenal.ts` goes over all of a unit's weapons for everything that
asks "is it fighting", "how strong is it" or "can it shoot aircraft"
(strength, the Commander's threat map and production advice, alertness,
healing, stats).

A weapon with `melee` (`MeleeDef`) is a **melee weapon**
(`systems/melee.ts`): it fires no projectile but lands a blow on what it's
touching. Its reach runs from the striker's own edge, so melee units close
to contact and keep pressing in, and go straight at enemies rather than
steering round them. All of it is physical: a `lunge` bounds the last
stretch in, a `knock` shoves the struck back (small things further than
big ones), a `sweep` catches enemies either side of the target too, and a
`charge` runs at a target it can see but not yet reach. The Commander
calls **charges** (`commander/charges.ts`): a melee squad with an enemy
group just past its sight, and the strength to take it, goes for it as a
squad, at a run, rather than waiting for it to walk into reach. The
`struck` event draws the blow: the body jabs forward, the model swings
(`rig.strike`), sparks fly the way it swung and a stomp kicks up dust.
Sabre's mechs use both.

### Changing the map mid-battle

The map isn't fixed once generated. `Battlefield.paint(x, z, radius,
ground)` and `setGround(cells, ground)` lay a kind of ground (scrap, a
road), `addRoad` paves a line, `reshape(x, z, radius, fn)` changes heights
(a canal, a wall's footing) and `addBridge` adds a bridge. Each tells
everything listening through `onChange` which cells changed: the route
grids recompute those cells and their connected regions and bump their
version (so routes through those cells re-plan, as they do when buildings go up or down), and
the terrain mesh redraws them (and any road over them). Scrap from wrecks
(`game/scrap.ts`), dense forest being cleared (`world/woods.ts`) and the
god powers (`game/god.ts`: craters, quakes, the land brush, planted forest,
bridges) use it now; walls, canals and towns that engineers grow can use it later. Lanes,
outposts and the light scenery are still placed once, at the start.

