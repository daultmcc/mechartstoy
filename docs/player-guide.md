# Player guide

How to play the battle toy as it stands: the setup screen, every battle
setting, the in-battle controls and panels. This is the reference for what
a setting does from the player's side; how the systems behind them work is
in [architecture.md](architecture.md) and [systems/](systems/).

The campaign mode has its own screen (**Campaign** beside the battle setup);
see [systems/campaign.md](systems/campaign.md) for what it does today.

## Setting up a battle

The page opens on a **setup screen** over a battle that's already running.
Pick a mode, map size, water and hills, army pacing, per-unit stat
multipliers and the sides (two to eight, each with a name, colour and team),
then start. Each side also picks a **doctrine** (see below). Setup sections fold away; the page remembers which are open. Everything you change
is written to the page URL, so a link reproduces a setup (and, during a
battle, its exact map via `seed`).

Map sizes run Small, Medium, Large, Huge and Vast. A size is the smallest
the map will be: more sides grow it until every base fits, so eight sides
on any size end up about as big as Vast. Huge and Vast give that room to any
number of sides (a 1v1 on Vast is a long march). Re-rolls and dice between
battles only pick Small to Large.

Hills go up to 3×. **Mountains** and **Cliffs** (both off by default) raise
high ground on top: mountains are tall massifs, up to about twice the usual
hills, steep going most of the way up with sheer crags near the top;
cliffs are flat-topped mesas with sheer sides and a ramp or two up (the
first facing one of the bases). A sheer face is a wall to everything on the
ground except spider walkers, which climb it; aircraft fly over. Only high
ground has sheer faces, and maps with neither setting are the same maps as
before.

Off high ground, a slope stops a unit only when it's both too steep and too
tall for it: each kind of mover gets up slopes to a steepness of its own
whatever their size, and steeper ones only while the face is short (a
crater's lip, a terrace's step, a bank). Hovercraft climb least, then tanks
and trucks, then walkers, then infantry; spiders climb anything. On rolling
hills that's only the odd hillside, but tall hills (2× and up) have whole
slopes tanks go round. Where steep slopes would cut a base, town or
outpost off from a class that could otherwise reach it, the easiest way up
counts as a track it can take. High
ground keeps clear of the base pads, and is taken back off if it would cut a
base off or leave a mesa top out of reach (counting only ways wide enough
for a super unit); towns, cities and outposts keep their own ground level.
The *Mountain passes* and *Mesa country* map styles use them.

**Terrain** sets the lie of the land, laid over the rolling hills before
anything is built on it. Features that run across the map run between the
first sides (north to south when the bases are west and east):

- *Rolling:* the usual map, unchanged.
- *River valley:* a river winding down a broad valley, bridged in two or three places.
- *Ridge line:* a tall ridge with sheer flanks, crossed only at its passes.
- *Canyon:* a deep dry gorge with sheer walls, cut through a raised tableland,
  with two or three places where the walls ease into slopes to cross by.
- *Archipelago:* islands in a shallow sea. Bridges join the bases' islands
  and any town's, hopping island to island in short spans; where open sea
  is too wide for one, a small islet is raised mid-way to carry two.
- *Coastline:* one long side of the map runs down into the sea.
- *Terraced hills:* hillsides stepped into flat terraces.
- *Salt flats:* nearly flat open ground.
- *Crater field:* an old battlefield pocked with craters, the deepest flooded.

Each has a map style of the same name, so re-rolls between battles can deal
them out.

**Outline** sets the shape of the land, with sea beyond it: *Full* (land edge
to edge, the usual), *Island*, *Isthmus* (two lands joined by a narrow neck),
*Ring* (land round a sea in the middle), *Crescent* (an island bowed round a
bay) and *Peninsula* (a long arm of land reaching out from one end). Every
base keeps land round it, and bridges join any base or town the sea cuts
off. *Island*, *Isthmus*, *Inland sea*, *Crescent bay* and *Peninsula* map
styles use them. **Shape** now runs from 2.5× deeper (a long front between
two sides) to 2.5× wider.

**Traits** lay one or more special features over the map, each a headline for
the battle, on contested ground between the sides. Traits take their ground
first, on the way between the bases, and the towns and outposts keep round
them; an attack lane runs through each (the centre lane, if it's on the
way). Nothing on the map is
anyone's, and nobody aims at it, but its old walls, hulks and columns stop
shots and block the way like any building, so they're cover for whoever gets
there first, and fire slowly knocks them down.

- *Old battlefield:* craters, junk and the burnt-out hulks of an earlier
  fight, picked clean long ago.
- *Fortified line:* a broken line of old walls and pillboxes across the
  middle, with gaps wide enough for a tank.
- *Crashed hulk:* the wreck of a giant machine at the end of the furrow it
  ploughed. Huge cover, and the scrap round it never runs out while it
  stands, so the scrap sides (Hive, Lodestar) feed on it.
- *Oil field:* derricks over pools of crude. A shell or flame bursting on a
  pool sets it alight, the fire running across it and burning everyone in it
  under a pall of black smoke, until it burns dry. A derrick blows up when
  it's destroyed and lights the pools round it, and while one stands the
  pools by it fill back up.
- *Geysers:* vents that blow steam every half minute or so, thick enough to
  throw everyone's shots off for a few seconds and to hide stealthy units.
- *Ancient ruins:* columns and broken temple walls on old paving. Soldiers in
  the ruins take half a burst that lands outside them, as in a trench.
- *Sacred grove:* a ring of giant trees round a clearing, with a few ways in.
  Vehicles go round it, only super units push the giants over, and the
  woodland sides' shots slip between the trunks.
- *Citadel:* an outpost near the middle walled in like a fortress, with four
  gates, a tower at each corner, two bunkers, a keep and twice the usual
  garrison. Whoever takes it gets +20% production.
- *Landing field:* an outpost on a paved apron with a flight tower. Its
  holder's aircraft, and a drop side's drops, come 35% faster. That's only
  the aircraft: a vehicle factory's scout drones come 35% faster, and its
  tanks no faster than before.
- *Rail line:* a railway across no-man's land between the sides, on a graded
  bed, through a town if one's in the way (its houses keep off the track).
  An outpost the track runs past becomes a station, and a new station goes
  a third of the way in from each end that has none, two in all. A minute
  after a side takes a station, an armoured train comes out onto the line
  for it, one train a side, and another a minute after it's lost. The train
  runs only on the track and takes no orders: it heads for the enemy nearest
  the line, stops to fight whatever's in range with its twin gun, and turns
  back at the ends and short of another train.
- *Tidal flats:* a sand bar across narrow water in no-man's land (two on a
  big map), under the sea as the map is made. Fifty seconds in, the tide
  goes out and uncovers it: a way across for foot, tracks and wheels (heavy
  going on the wet sand), and a wall to boats. A minute later the tide
  turns and comes back in over it for a minute, and so on, about every
  three minutes. Everyone's warned: a bar about to turn against a unit
  costs a lot to route over, so routes go round, and a unit on it gets off
  the shortest way. Land units still on it when the sea's over it drown,
  and boats over it when it dries run aground. Needs water: a dry map gets
  none, and a rolled map style only deals it (or a dam or a frozen lake) to a wet map.
- *Dam:* a low valley in no-man's land running down to the water, and up at
  its head a reservoir, its water standing higher than the sea, held back by
  a concrete dam across its mouth (where there's no room for a reservoir,
  the dam stands in the water off the valley's shore instead), with a
  *dam control* outpost (a sluice house) on high ground by it. If any stretch of the dam
  is shot to pieces, or the side holding the sluice house opens the sluices
  (it does, once, when at least five of its enemies are in the valley and
  at most one of its own), the valley floods from the dam outward in
  under a minute (the reservoir draining down into it) and stays flooded: routes over it are cut, and boats can get
  in. Ground the water's about to reach costs a lot to route over, a unit in
  its way drives out of the valley over dry land, and land units the water
  catches out of their depth drown. Needs water by low ground.
- *Frozen lake:* the most contested lake that doesn't reach the map's edge
  is frozen over: a way across for everyone. Each patch of ice takes strain
  from the weight on it (a soldier's nothing, a tank parked on it goes
  through in about half a minute, a super unit in seconds) and from fire
  and shells bursting on it, and gets over strain slowly. Too much and it
  gives way, cracking the ice round it, and land units out of their depth
  go through and drown. A hole freezes over again a minute and a half
  later, once it's empty. Tanks and walkers go round the ice where they
  can. Needs a lake.

A map style re-roll gives most maps a trait or two (the link key is
`traits=oil,ruins`).

## Battle settings

- **Eternal:** ruined buildings are rebuilt and the war never ends.
- **Attacks:** *When ready* (default) has each side mass until its army can
  break the enemy base, attack, and fall back to regroup once the attack is
  spent; *On the tide* attacks on the tide's clock instead. The HUD shows
  what each side is doing (massing and how ready, attacking whom,
  regrouping, defending).
- **Tide ramp** and **siege ramp** (both modes, their own values for each):
  how fast a battle escalates. On by default in Conquest so long battles
  build to a finish, off by default in Eternal (both off gives the steadier,
  longer battles). They can also be changed mid-battle from the Battle
  controls panel.
- **Unit stats** take multipliers in steps of 0.05, and show what each stat
  works out to (HP, damage per second, speed, range, and below that armour
  and damage per hit) under its box. Units are grouped in folding sections:
  the ones every side builds, then each doctrine's own.
- **Between battles** a new battle can re-roll the map, biome, style, sides
  and doctrines. Re-rolled sides go free-for-all, two even teams, two uneven
  teams (1v3, 2v4...) or any of those. With repeats on (the default) a
  doctrine can turn up more than once. The first side of each doctrine wears
  its own faction (Cobalt Accord for Armour...); a repeat gets a made-up name
  and a colour picked to stand apart from the other sides and from the map's
  ground (Rust Cohort, Plum Levy...), drawn from the battle's seed. "Names"
  can make up an identity for every side instead. Sides you've named or
  coloured yourself keep theirs. The lock button on a side keeps it in every
  re-roll with its doctrine, name and colour (`lock3=1` in the link), so you
  can watch, say, Tidewater against a different doctrine each battle.
- **Dice and locks:** the re-roll buttons are presets over the settings
  further down, and each setting's row ends in a die (🎲) and, for settings
  a preset rolls, a lock (🔒). A preset lights up the dice of what it rolls
  (Map size: size and shape; Map style: terrain, water, hills, mountains, cliffs,
  dense forest, towns, town size and city; Biome: the biome). A lock keeps that setting as it is
  while the preset rolls the rest, so a map style, but always large and wet,
  is Map style and Map size on with Size and Water locked. A die rolls a
  setting on its own every battle, whether a preset covers it or not: a
  choice from all of them, on or off at even odds, or a slider between a
  low and a high you set under it. So the usual map, but any amount of
  water, is a die on Water with no preset. Nearly every setting has one, the
  unit caps and the tide too (`vlock=size,water` and
  `vdice=water:0.2-0.8,biome` in the link; see `game/rollables.ts`).
  "Clear dice and locks" takes them all off.
- **Explanations** of the settings sit behind a ? after each setting's name
  (or a section's), shown on hover or tap, so the setup screen is mostly the
  settings themselves.
- **Tournament** (Between battles, `tourney=1` in the link): pressing Start
  draws a knockout bracket of doctrines from the pool: Entrants of them
  (2 to 16, eight by default, `entrants=` in the link), each doctrine once
  while the pool lasts, then some again if the pool is smaller (the second
  as a made-up side of the same doctrine). A field that isn't 2, 4, 8 or 16
  gives some entrants a bye through the first round. They meet 1v1,
  knockout, each under its doctrine's own name and colour. The victory banner
  shows the bracket, with the winner put through and the next match marked,
  and the HUD names the match. After the final a new bracket is drawn. Map
  style, biome and size re-rolls still apply. A match that runs past Move on
  (15 minutes in Eternal, if Move on is off) goes to the side with the
  stronger army.
- **Sides and teams:** every side picks a team. All on different teams is a
  free-for-all; any split works (2v2, 1v3, 3v3v2...). Allies don't shoot
  each other, attack the same enemy together, start next to each other (unless
  the base layout spreads them out) and
  come to help when a teammate's base is attacked. "Team boost" evens out
  uneven teams: sides on smaller teams get more production and a bigger
  unit cap, (largest team ÷ their team) to the power of the setting. The
  default, 0.85, gives one side against three about 2.5 times as much,
  which came out roughly even in 1v3; uneven battles are never quite fair,
  so it's a slider. More sides
  make a bigger map.
- **Map:** size and **shape** (wider or deeper, keeping the area), a
  **biome** (temperate, desert, snow, forest, jungle, steppe, tundra, ash
  wastes, scrapland or crystal fields: the ground's colours, the trees,
  rocks, junk or crystals, the water and sky, and the style towns are built
  in; looks only, nothing moves differently), a **town style** (the biome's
  own, or any of brick, adobe, alpine, timber, concrete, thatched stilt
  houses, shanty, yurts or domes, so a desert can have concrete towns),
  where the **bases** go (round the
  edge with allies side by side, round the edge with allies spread out, or
  teams in two lines facing each other), water and hills, and how many
  **towns** (none to four) and how big. Towns have districts: a harbour of
  warehouses on the waterfront, an industrial quarter, taller blocks in the
  centre, houses round them, and a paved main street; **roads** join the
  towns, along the easiest ground. **Townsfolk** (on by default, `folk=0`
  turns them off): a few people walk each town's streets, scattering from
  soldiers and vehicles that come near, and the town's own engineer puts
  up a new building every four minutes on the nearest open spot of its
  street grid, so a town grows outward over a long battle (to 1.6 times
  its radius). Nobody aims at a town, but stray fire wrecks it: once one
  side has razed three of a town's buildings, its people take up hunting
  rifles against that side as a **militia** (a faction of their own, see
  `militiaOf`), standing guard round the edge of town facing that side's
  base and shooting its units that come within nine units, and that side
  shoots back. They never go out to attack and leave other sides alone.
  Lost townsfolk come back one a minute from the town's buildings.
  Townsfolk count toward nothing: no caps, kills or strength. The end
  screen says how many town buildings and townsfolk were caught in the
  crossfire, and which sides the towns took up arms against.
  **City** (off by default; `city=1` for one town, `city=2` for the whole
  map): with **One town**, the first town is a city instead,
  as big as fits between the bases (about 35 by 50 units on a medium map,
  75 square on a large one; small maps have no room and keep a town),
  laid out square to the map's route grid (`world/city.ts`). Its blocks
  are rows of lots, one building filling each 3-unit lot (townhouses,
  apartment blocks, houses on the outskirts), with 1.5-unit alleys
  between them: infantry and the smallest vehicles slip down the alleys,
  everything else keeps to the 4.5-unit avenues, single file (the nav
  grid caps an alley cell's clearance at half a cell; a razed building
  opens its alleys up). The first outpost takes the city's paved square,
  and the city's engineer fills empty lots, the middle first. Some blocks
  are **parks** (clumps of dense forest) or **ponds**, and the odd lot a
  pocket park; a lot's `use` is where more kinds (a city's vehicle depot,
  say) would go. With **Whole map**, one city covers the map instead of
  any towns: blocks wherever the ground is dry and gentle enough, kept
  off the base pads and bridges, each block levelled so hills become
  terraces with the avenues ramping between them.
  The square sits on a random corner of the central crossing. A city's
  central avenues run on past its edge, narrowing to a town street's
  width where country roads join them. Re-rolled map styles include
  **Metropolis** (a city over the whole map); other styles with towns
  make the first one a city 30% of the time (`CITY_ODDS`). For sims,
  `--maps` takes `city` and `metropolis`.
  **Waterways** (on by
  default) dig channels joining the water near the bases, so boats can
  sail from one to another; from 60% water every base gets water, with an
  inlet dug to any that has none. Wherever water cuts the land, an
  indestructible **bridge**, just wide enough for the biggest walkers (who
  would rather go round by land), carries land units over while boats pass
  underneath. Bridges reach on past a corner of the shore until their whole
  width lands, ramp gently, and cut a way into a bank that rises above
  them. **Dense forest** (a slider) grows patches of big trees, distinct
  from the light woods: they stop shots, so infantry find cover in them,
  and slow vehicles, which flatten the trees they drive into; shots and
  blasts knock them down too, and a cleared patch is open ground again.
  **Wildfire** (a slider, off by default): fire that gets going in dense
  forest (a flamer's, a burning wreck's, a burning oil pool's) catches the
  trees. A stand burns for about half a minute under a pall of smoke that
  throws shots off, creeping slowly on to the stands beside it (faster the
  higher the slider, and in dry country: desert, steppe and ash burn
  readily, jungle, snow and tundra barely), then the trees lie charred on
  burnt ground, a little rough going. It's nobody's fire, so it burns
  everyone in it. Ground burning with nobody's fire (a wildfire, a burning
  oil field) costs a lot to route through, so units go round it, and one
  caught in it gets out the shortest way.
  **Bridges fall** (off by default): a map bridge takes a lot of punishment
  but wears down under every shot that bursts on it or by it, whoever fired
  it, and under heavy fire it comes down for good, taking whatever's on it
  into the water. The crossing is cut, so routes go round, and the sides'
  engineers bridge it again if the way round is long.
  **Scrap** (on by default): where enough vehicles are wrecked, the ground
  turns to scrap, a slog for tracks and hovers and easy for long legs,
  until it's cleared away four minutes later. **Wreckage:** a destroyed
  vehicle's hulk stays on the field two and a half times as long as it
  used to (a tank's about a minute), then falls apart over 20 seconds: its parts drop off
  onto the ground, lie there a while and sink away one at a time, small
  ones first and the bare hull last, while the junk heap grows up round
  it. Some junk is thrown about as it's destroyed, too. The junk is drawn
  as heaps of plates, sloped wedges, track lengths, road wheels, girders,
  gun barrels, drums and mangled lumps, charred and grey, with about half
  the pieces keeping the darkened colours of the sides whose vehicles died
  there. A heap is a clump for one wreck and a mound where many fell
  (neighbouring spots blend into one heap), spilling outward once a spot
  is full, so the places fought over most turn into scrapyards. It rusts
  away over minutes, a lone wreck's scattering much sooner than a heap
  (a lone tank's in about four, a big heap a quarter of an hour or more),
  so what lasts is the piles from the big fights rather than an even
  coating; its top pieces sink into the ground as it goes, each at its
  own pace. **Wreckage** and **Wreckage lasts** (100% and 1×) scale how
  much junk a wreck leaves (None for none) and how long it lasts; the
  hulks fall apart the same either way. It's kept in the sim
  (`game/wreckage.ts`) for doctrines that will feed on it, and the heaps
  shrink a piece at a time as it's taken. It gets in nobody's way: the
  scrap ground does that. **Craters** (on by default):
  a super unit blowing up leaves a small crater with a rim of churned
  earth (a shot-down airship, where it hits the ground), so a front that's
  been fought over for an hour is worn down and pocked. On low ground a
  crater goes below the water and floods, so long battles by a lake or
  river slowly turn the ground there to ponds; engineers fill them in
  where they cut the way across (see Engineers).
- **Placement:** a map of the battle the settings make, on the setup
  screen, where the bases, towns and outposts can be dragged to new spots.
  Dropping one fixes where every one of its kind goes (kept in the link as
  `bpos`, `tpos` and `opos`); the map is generated round them. Changing the
  number of sides, towns or outposts, or the base layout, goes back to
  automatic placement for that kind.
- **Doctrines:** what kind of army a side fields, picked freely per side
  (each faction slot has a default: Cobalt Armour, Crimson Raiders, Ashen
  Legion, Gilded Bastion, Violet Talon, Ivory Skyline, Teal Tidewater,
  Ember Firestorm; Aegis, Rime, Sabre, Cipher and Veil have no slot of their own, and wear
  Verdant Protectorate, Celeste Dominion, Onyx Order, Magenta Directive and Obsidian Choir colours). Every doctrine fields rifle squads with AT troopers,
  the Scout Copter and a heavy unit.
  - *Armour:* tanks, striders and flak tanks from the factory, the Lancer
    heavy tank from its **tank depot**, fewer infantry (0.8× cap) and more
    vehicles (1.4×). The flak tank's scattered bursts catch a soldier or
    two rather than a whole squad, and bring down aircraft. Super unit:
    the Titan.
  - *Raiders:* machine-gun trucks and scout buggies in numbers from the
    factory and a **motor pool**, rocket trucks (light artillery that also
    shells buildings) for the heavy work; 1.8× vehicle cap, 0.8× infantry.
    Super unit: the Land-train, an armoured rocket battery on tracks.
  - *Legion:* big squads with two AT troopers each and mortar teams from
    the barracks and a **barracks block**, light tanks and squad carriers
    from the factory; 1.7× infantry cap, 0.8× vehicles. Its engineers dig
    trenches with an earth berm in front, which its massing squads man,
    and put up a pair of walls out in front of each (a gap between for the
    trench's fire) to draw the enemy's.
    Super unit: the
    Siege Crawler, slow heavy mortars that drops off a squad every 40
    seconds.
  - *Skyline:* gunships, bombers, strike jets and scout copters from its
    **airpad**, battle tanks and flak walkers from the factory; 2.5× air
    cap, 0.8× infantry and vehicles. Bombers and jets are planes: they
    never stop, circling where they were sent when there's nothing to do
    and attacking in runs straight over the target. Gunships, bombers and
    jets carry so many shots, then fly back to the airpad to rearm
    (gunships set down on it), or to a **forward helipad** its engineers
    put up behind an outpost it holds out toward the enemy (two at most).
    Every aircraft banks into its turns, and a
    shot-down one flies on as it falls and explodes where it hits.
    Super unit: the Airship Carrier, a slow armoured airship that launches drones.
  - *Bastion:* howitzers (its signature unit), railgun batteries (long,
    flat, armour-piercing shots), battle tanks and flak tanks, a **sensor
    mast** and two extra guard towers; 1.1× vehicles. Howitzers and
    railguns shoot further than their crews can see; inside the mast's
    30-unit radius, the Fortress Walker's 26, or 14 round any of its scout
    copters, they fire at their full range. Its engineers put up **comms
    arrays** at the front, which spot for the guns like a small mast (22
    units). Super unit: the Fortress Walker.
    *Bastion (spider test)*, under "Test" in a side's doctrine list and
    nowhere by default, swaps it for the Siege Spider: a giant
    eight-legged howitzer that spots for itself and climbs over buildings.
  - *Talon:* packs of three striders, spider walkers (which take any slope
    as easily as flat ground, climb straight over buildings and walls,
    and shoot at aircraft) and Warhound heavy walkers from the factory and a **mech
    forge**; 1.05× vehicles, 0.8× infantry. Super unit: the Juggernaut.
  - *Tidewater:* skimmer hover tanks, amphibious transports (which carry a
    squad) and battle tanks from the factory; 1.35× vehicles, 0.8×
    infantry. A **dock** on the nearest shore launches missile boats (and
    only boats), if there's open water within reach of the base (on the
    default maps there usually isn't; from 0.6 water up, waterways give
    every base some). Boats don't count against the vehicle cap: a side
    has six berths (times its team boost). Without a coast it starts with
    a **hover pad** that turns out skimmers instead. Its engineers build
    whichever of the two the base lacks (a dock on a shore a little
    further out, or on a harbour basin they dig by the base when the map
    has no boat-deep water at all), before anything else, and dig canals
    out toward the enemy so the boats can reach it. Boats can't take outposts or
    follow the land lanes: they head for the enemy base and stop at the
    nearest water to it. Super unit: the Hover Fortress.
  - *Firestorm:* flame troopers in the squads, cinder walkers, light
    tanks and scorch buggies from the factory, and more buggies from a
    **fuel depot**, which blows up when destroyed, hurting everything
    round it; 1.25× infantry, 1.2× vehicles. Flame is short-ranged and
    splashes, and isn't stopped by cover: it licks round corners, so it's
    best for clearing towns. It keeps burning where it lands
    (`game/fire.ts`): hot at first, cooling to scorched ground that
    smoulders for a while; several flamers on one spot make it white-hot,
    which burns straight through armour. Every flame unit carries fuel:
    badly hurt, it breaks off and drives at the nearest enemy, and it
    explodes when destroyed. Super unit: the Inferno Walker.
  - *Aegis:* energy domes (`game/shields.ts`). Tanks, lance walkers, dome
    trucks and flak tanks from the factory; a **shield works** turns out
    more and keeps a big dome over the base. A dome is a sphere round
    its emitter, reaching down to the ground on a slope: shots and missiles from outside burst on its skin and it
    soaks up their damage until it collapses, then comes back after a
    while at a third of its strength. Shots from inside go out freely, and
    lobbed shells and flame fall straight through, so artillery and
    flamers crack an Aegis push. Dome trucks trail the tanks they cover;
    lance walkers' beams pierce armour and drain enemy domes fast. Super
    unit: the Citadel, a walker under a dome of its own.
  - *Rime:* frost (`game/frost.ts`). Cryo troopers in the squads, shard
    tanks and freezer trucks (which lob frost canisters) from the factory,
    and a **cryo plant** that keeps the ground round the base frozen.
    Frost turns the ground white and slows enemies of whoever laid it to
    as little as half speed, on water too; it thaws on its own and fire
    melts it at once. Shard guns frost a little of what they hit, and do
    1.8× to anything standing on frost, so follow-up shots shatter it.
    Its engineers throw ice bridges: quicker to put up, more of them, but
    they melt away sooner and flame melts them fast. Super unit: the
    Glacier, a walker that freezes the ground round it.
  - *Sabre:* melee mechs. Small squads of riflemen (0.55× infantry cap)
    and many more mechs: **duelists**, quick little blade striders that
    each take half a vehicle slot, come from the factory and from its
    **duel hall** in fours; **reavers**, heavy tanks whose turret is a
    great axe arm, take one and a
    half, smash their way into tanks. Every mech fights hand to hand with
    its main weapon but carries a gun on a mount of its own (duelists an
    arm cannon, reavers a hull machine gun), so it isn't helpless across a
    river or at a crossing it can't reach. Super unit: the Colossus, a
    giant whose hammer fists sweep everything round it and whose rocket
    rack reaches aircraft.
  - *Cipher:* hacking (`game/hacking.ts`). Hack vans lock on to an
    enemy vehicle and turn it to Cipher's side for six seconds: it stops
    dead and fights whatever is round it, its old friends included (and
    they it), then comes back to itself and can't be turned again for
    twelve. Kills it makes while turned are Cipher's; if it dies turned, it
    dies as its own side's. Infantry, super units, carriers and engineers
    can't be hacked. Pairs of **drone operators** come out of its
    barracks: each sends up a drone when it meets the enemy (a carrier of
    one, `UnitDef.carries`) and readies another a minute later, and the drones
    hunt the infantry, the AT troopers that crowd a hacked vehicle
    included. Jammer walkers send out a pulse every few seconds out to
    fourteen units: enemy guns it reaches reload at 0.6× until the next,
    shown as a faint hexagon on the ground under each jammed unit. Its
    **uplink mast** turns out more and jams what comes at the base. Super
    unit: the Overmind, a walker with a hack array and a rack of three
    drones on its back.
  - *Veil:* haze and stealth (`game/smoke.ts`). Smoke trucks lob
    canisters that leave a thin, low haze, and its **smoke stacks** keep
    one over the base. The haze hides nothing, but a shot whose line runs
    through another side's haze picks up extra spread (up to 0.35, at three
    units of haze), so shots into it and out of it scatter round their
    targets and miss a lot; Veil shoots through its own as if it were
    clear. Its only infantry are shades, AT troopers that vanish while they
    hold their fire in a forest, by a building or in Veil's haze, moving or
    not; ghost tanks fade a few
    seconds after each shot. Firing gives a shade away for two seconds,
    a ghost tank for three.
    Spotters (guard towers, Bastion's scout copters, comms arrays) see
    stealthed units in their radius. Stealthed units are drawn faint and
    see-through. Its factory turns out ghost tanks in place of plain ones,
    and strike jets in place of scout copters. Super unit: the Eclipse, a
    walker breathing out haze over the army that walks with it.
  - Walkers (on any side) step over walls, and don't waste shots on them.
  **Carriers** (`systems/carriers.ts`) bring a squad with them and drop it
  off when an enemy they're after is close or they reach their objective;
  the squad then fights (and is refilled in territory) like any other, and
  the carrier loads up again a minute later (the Airship Carrier works the
  same way with drones). Each doctrine's
  units, caps, buildings and Eternal fallback waves are data in
  `game/doctrines.ts`.
- **Aircraft** fly over terrain, buildings and ground units, and circle
  whatever they're fighting rather than parking over it. Only weapons
  made for it reach them: AT troopers' missiles, MG trucks, flak, towers,
  striders, Titans and other aircraft. Explosions reach as far up as they
  do sideways, so a shell bursting on the ground doesn't touch an aircraft
  overhead. Shot-down aircraft fall out of the sky.
- **Unit caps:** each side has a cap per category: infantry, vehicles,
  aircraft and super units (the Titan and the other doctrines' super units), leaned by
  the side's doctrine. Most units take one slot; a unit can take less or
  more (`UnitDef.capCost`: a duelist takes half, a reaver one and a half),
  still out of the one shared vehicle pool, so the survivors of a long
  battle still drift towards its stronger units. A full category stops its own production but not
  the others. Super units are rare: a small cap (1 by default) and a slow
  mech bay, and losing one is a real setback: the bay starts the next from
  scratch, a full build time away, whatever it had done while capped. The super cap can grow during a battle, with the tide ramp (up
  to 3× when the ramp tops out; the default) or by one for each outpost
  held past the first, or stay fixed. An option (off by default) only lets
  a side build them while it holds an outpost; it's off because the first
  side to attack tends to take the outposts and with them every Titan.
- **Outposts:** small capturable forts in no-man's land (see Outposts in [systems/battle-ai.md](systems/battle-ai.md)). Pick
  how many (Auto is one per side), how strong their bonuses are, and how many
  squads hold them between attacks (off by default).
- **Conquest:** no rebuilding. A side is knocked out when its HQ and every
  production building are destroyed, and the battle ends when only one team
  is left standing; after a victory banner with a summary of the
  battle (units fielded and lost, kills, buildings razed, each side's top
  unit) a fresh map starts with the same settings. "Set up after this battle" goes to the setup
  screen instead, and "End battle and set up" goes there right away.
- **King of the hill:** Conquest's rules plus one more outpost, the hill,
  on the fairest ground near the middle (about as far from every base; towns
  keep off it). It's bare ground round a tall beacon in its middle (the
  hill's post) flying its holder's banner, with no towers or guards, so whoever takes it has to hold it with
  their army. Attacks go for the hill instead of the enemy base, and a team
  that holds it keeps its army there between attacks. The holder's clock
  runs while no enemy is within a few units of the ring; the first team to
  hold it for **Hold to win** (5 minutes by default) in all wins. A bar at
  the top shows each team's time left, and the ticker calls the last minute
  and the last 30 seconds. The nearer the holder is to winning, the smaller
  the edge (and the army) the others wait for before going in. Near the
  end, once the holder is about as close to winning as the others' army is
  from the hill (plus 25 seconds), they go **all in**: everything they have
  sets out at once, nobody stays to hold other outposts or goes home to
  regroup, and they keep at it until the clock is stopped, so a match ends
  in one big last fight rather than a standoff. The ticker calls it. (The
  holder walking round the hill isn't an attack on anyone's base, so
  nobody stays home for it.)

## In battle

**Controls:** WASD / arrows or right-drag to pan, wheel to zoom, Q / E to
rotate, F follows the fighting, V the director camera, U the unit camera, T toggles tilt-shift, G opens the god powers,
H opens photo mode, space pauses, 1-4 set speed, Esc cancels.

The **Battle controls** panel (top right) sets speed and camera effects.
The **camera** buttons pick who moves the camera. **Free** is you.
**Follow** (F) glides to wherever the biggest fight is. **Director** (V)
works like a sports broadcast: every second it scores each fight by its
hits, kills, buildings under fire and super units, and by how even it is
(an even fight beats a rout). It holds a shot at least 14 seconds and cuts
only to a fight nearly twice as good, or early for a super unit dying or
an HQ falling. Each shot centres on the gap between the two sides' fronts
and looks across it, so one army is on the left and the other on the
right, zoomed in as close as fits them. On a cut it keeps the angle it had
if that's near enough, rather than swinging round for every new fight. It
turns a little either way to put a hill's crest up the screen, so you see
units climbing it on the left and right, rather than across the screen,
where it hides what's behind; it comes down low to show the slopes in
profile, and goes higher where hills, dense forest or buildings would hide
the fight from low down. Then it stays put: it doesn't turn while a shot
lasts (unless one army comes right round in front of the other), moves
only if the fight drifts well off centre, and zooms only if it outgrows
the picture or shrinks well inside it. It glides between shots, rising
for far jumps; it never cuts or fades. **Unit** (U) rides with one unit:
the one you clicked, or a strong one in the director's fight. It looks
from behind the unit, a little to one side (further round if a hill, trees
or a building would block the view), toward what it's doing: its target,
or where it's headed, or just ahead of it. The unit sits in the bottom
quarter or so of the picture, with what it's doing up the screen ahead.
When it dies the camera stays on the wreck for 3 seconds, then picks another
unit nearby; click a unit to ride
with it instead, Esc to stop. Panning by hand gives the camera back to
you. **Shadows**
High / Low / Off trades looks for speed in huge battles; shadows are only
drawn around the part of the map in view either way. **Resolution**
Full / ¾ / ½ draws the battle with fewer pixels and scales it up, for big
or high-DPI screens and slower GPUs. These are remembered
in this browser rather than in the battle link. Click any unit or building
to inspect it.

### God powers

The **God powers** tab (the button beside the panel, or G; × hides it again)
is everything you can do to the battle. There are no cooldowns: it's a toy.
Pick the side you're acting for, then:

- **Orders**: Attack / Hold / Auto for that side (Auto follows the ebb and
  flow of the battle), a rally flag, or the same for every side at once.
- **Bless or curse** a side for 30 s, a minute or two: faster production,
  healing wherever its units are (gold motes rise off them), or a curse
  that withers them (dark wisps). Lift ends them early.
- **Airstrike**: drag a line and bombers fly it. Light (many small bombs,
  for infantry), Heavy (fewer big ones that crater the ground), Carpet
  (three bombers abreast) or the Big one (one huge bomb on a point, a deep
  crater and a long shake). Bombs hurt every side.
- **Earthquake**: Tremor, Quake or Cataclysm. The ground heaves into ridges
  and hollows (routes and line of fire follow), buildings crack, trees
  fall and the camera shakes.
- **Shape the land**: hold and drag to raise, lower (down into a lake) or
  flatten ground, plant dense forest or fell it, with a small, medium or
  large brush; drag a bridge across water, or a wall (nobody's, so it
  blocks everyone until it's shot down).
- **Drop units**: any unit, 1 to 25 at a time in a ring, for the side
  you're acting for. Caps don't apply, so a dozen Titans is fine.

### Ticker, voices and photo mode

The **battle ticker** (top left, on by default) is a quiet feed of what's
happening: outposts changing hands, super units falling and where ("at the
fuel depot in the north", "on a bridge", "outside Crimson Brigade's base"),
production buildings razed, attacks setting out, sides knocked out.
**Commander voices** (chips under the ticker checkbox, off by default) let
the Commanders of the sides you pick speak in the ticker as their plans
change, each in its doctrine's manner: setting out ("Floor it, lads,
Cobalt Accord won't know what hit them!"), pulling back, defending the base,
taking an outpost, sending a gun hunt, losing the super unit. A voice line
takes the place of the plain line for that side, and a Commander keeps
quiet for 15 seconds after speaking (except when its base is attacked or
its super unit falls). Picks are kept by side name, so they carry over
between battles. **Show front lines** shades the ground in the colour of whoever holds it, from
where each side's strength is (buildings hold the ground they stand on),
greyer where it's contested; the front is where the colours meet. Both are
remembered in this browser.

**Photo mode** (H, or the button in the panel) hides the interface and puts
a small bar at the bottom: tilt the camera from nearly flat to straight
down, zoom in much closer, set the time of day (dawn to dusk: the sun
moves and the light warms as it gets low), adjust the tilt-shift, pause,
and save the picture as a PNG. H or Esc leaves it, putting the camera
and light back.

### After the battle

When a battle ends, the banner shows a **chart** of each side's army
strength through the battle, the **turning point** (when the winners took
the lead in strength for good, or that they led throughout, or won on the
buildings without the bigger army) and the **unit of the battle**, the type
with the most kills on any side, with the army strength of what it killed
(so a tank counts for more than a rifleman). Side names and chart lines in
dark colours are lifted toward white so they read on the dark panels.

## Sound

All sound is synthesized in code (`src/audio/synth.ts`): no sample files.
The recipes are rendered once into clips in a worker when sound starts
(on the first click or key press), and the battle's events play them,
placed by where the camera looks. The panel's Sound section has mute (M),
volume, a Focus slider for how closely the sound follows the camera, and
a mix per category (gunfire, cannons, artillery, buildings, chimes,
ambience); settings are kept in this browser. [systems/audio.md](systems/audio.md) explains
how the sounds were designed and checked.
