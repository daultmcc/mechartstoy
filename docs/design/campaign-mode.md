# Campaign Mode Design Doc

> **Status (2026-12-02):** The master design for campaign mode, features C1 to C38. **The "Your calls" table near the top overrides the sections below it.** Phase 1 (an all-AI campaign on a province map) is built; see [../systems/campaign.md](../systems/campaign.md) for which features exist in code. Techs beyond a stand-in ladder, veterans, diplomacy, bosses, Favour, the garage and a human seat are not built yet.
>
> Imported from the owner's design docs on 2026-12-02. "You" in this doc is the project owner; the author is a Claude session. Decisions recorded here are the owner's.

Nov 25, 2026 · @Jbt

## Summary

Campaign mode turns today's auto-battles into one long war across a single continent: you pick a nation, choose where to attack and which techs to take, and every fight is a real battle the game generates from the campaign's state and plays out while you watch. The battle engine already does most of the hard work. The new work is the layer above it: a world map with memory, armies that carry over, a tech tree, AI nations that act on their own, and a battle generator that turns all of that into a battlefield.

The design follows the continent you liked on 2026-11-24: one connected map (The Long Coast is the favourite), 42 nations in four worlds, every nation in its own territory from the start, bosses at the centre of each world, randomized battlefields per nation, randomness from tech picks, and no Eras.

**Four pillars** that every feature below is checked against:

1. **The battle is still the show.** The campaign adds reasons to watch a fight, never a spreadsheet to manage between fights. Any strategic number should show up visibly on the battlefield, so your rule of visible, behaviour-driven combat applies at both layers.
2. **What happens carries over, and you can see it.** Wrecks, craters, walls, a burned town, a veteran super unit: the next battle in that region starts with them.
3. **The world moves without you.** AI nations fight each other, research, adopt tech and ally, so the map changes between your turns.
4. **Randomness comes from choices and ground, not dice on results.** Tech picks and generated battlefields make each run different; the battle itself decides who wins.

**How to read this doc.** Each feature has an id (C1, C2, and so on) and a tag: **Core** (no campaign without it), **Needed** (the campaign feels thin or breaks without it) or **Nice** (adds depth, can come later). Each feature section is written so it can be expanded into its own deeper doc later. Ideas that are new in this doc, not raised in earlier threads or docs, are marked **New**.

## Your calls (2026-11-26)

Your readthrough decided or reshaped these. Where a section below still says otherwise, this list wins.

| Feature | Your call |
| --- | --- |
| C1 Continent | Authored Long Coast is core. Procedurally generated continents are a Nice-to-have for later |
| C2, C6 Turns and resolving | Agreed; every battle is really simulated. Tune how many battles each AI fights per turn so turns don't drag; how often an AI fights also sets how many upgrades it earns, a possible difficulty lever |
| C3, C9 Armies | Strength pool plus some tracked units beyond named ones (for example units bought from an ally), and maybe a few more stats later |
| C4 Winning | A smaller default win condition; full conquest only as a challenge |
| C5 Battle kinds | More battle modes are a Nice-to-have brainstorm for later |
| C10 Super units | **No one-at-a-time limit.** Supers are centrepiece signature units, not battle winners; super-against-no-super battles would be stomps. Normal production stays |
| C9 "Runs dry" | Interesting but opposite to today's production ramp and hard to read in passive mode; investigate further. An early retreat order (player or smart Commander) fits if strength is spent the longer a fight goes |
| C7, C17, C27 Persistence | **Don't save every battlefield exactly.** Approximate the effect instead (save size and design both argue for it). Carried-over wreckage is an unneeded buff to scrap doctrines |
| C11 Veterans | Agreed. Also: name the deadliest unit of each type every battle, which yields a long roll of fallen "veterans" (dry war-is-hell humour) beside the ones that matter, like ace super pilots |
| C12 Techs | Some techs may be invisible, to avoid over-greebling. Unsure about drafting: with too few options it becomes waiting for the one you need. **New:** a garage for custom special units from unlocked or borrowed units, traits and weapons (costs more strength, time or cap); not core |
| C13, C14 Adoption | Free adoption from allies is unbalanced; needs some give-and-take mechanic |
| C15 Bosses | Expect more bosses later. Design them by a formula: generally powerful and adaptable, not a single gimmick with a single counter |
| C16 Doctrine traits | Only for doctrines with a clear fit, so they feel special |
| C17 Provinces | Region features, rail lines and militia grudges yes; full persistence and wreckage carry-over no |
| C18 Supply | Overextending should be risky, but half-rate production is too brutal; the exact figure is future tuning |
| C19 Industry | Research scaling with territory snowballs too much. A bit more than one resource is fine, later |
| C20, C21 AI | Necessary; an all-AI campaign is just a campaign started with no player. **New:** one player could control several nations, and competitive multiplayer is mostly a netcode problem; consider later |
| C24 Intel | A spy mechanic for enemy techs is appealing; perfect information for now |
| C25 Powers | Agreed. Rally flag and Attack/Hold may also need to cost Favour if a human beats the Commander too reliably with them; untested |
| C28 Map size | Single battles should allow the largest maps without needing 8 sides |
| C31 Generation styles | Needs sheer cliffs as hard walls, and a higher maximum height so plateaus and mountains stand out |
| C35 Map changes | Yes, if Commanders learn to play around them |
| C36 Towns | More town styles, but not one per doctrine |
| Shelved | Weather: yes, in a better-looking version. Damage types: no small multipliers, but stark rules like gas that hurts infantry and not large vehicles are fine. Possession and direct army command: interesting as Favour-priced campaign options, not core. Multiplayer: worth discussing |
| New (C38) | Something like attacks of opportunity, so armies can't dodge each other across hundreds of provinces |

## Where things stand

Main (260c6bf, after #98) already has far more than the older notes say: 22 doctrines, the full Commander, engineers that reshape the map, wreckage that lasts, towns that grow, god powers, cameras, tournament and king of the hill, audio, a desktop app and a sim about 30% faster than a day ago. The plans and ideas recap (mech-battle/notes/plans-and-ideas-recap.md) stops at #41 (2026-11-05), so most of its "planned" list is now done. I checked each item below against main's code and merged PRs.

**Listed as pending in older docs, actually merged**

| Item | Older doc said | Merged in |
| --- | --- | --- |
| Planes that fly like planes (banking, strafing, crashes that carry forward) | Planned, next in line | #46 |
| Skyline rearming at airpads and helipads | Planned | #46, #50 (forward helipads) |
| Climbing spiders, spotting scout copters, Firestorm burning ground | Ideas | #46 |
| Faction engineering: Tidewater docks and hover pads, Bastion comms arrays, Legion trenches and berms, canals, choke walls, AP towers | Planned | #47, #50 |
| Armour counter-battery hunt | Unbuilt idea | #50 (gun hunts) |
| Aegis, Veil, Zenith, Nomad, Hive (from "eight more doctrines") | Ideas | #67, #70, #84, #85, #86 |
| Rime and Cipher | Unbuilt ideas | #67, #69 |
| Sabre, Antiquity, Tin Soldiers, Mirage, Verdant, Lodestar, Leviathan | Proposed | #68, #87 to #92 |
| Craters that reshape the map, engineers filling and bridging, repairs | Idea | #52 |
| Towns with a will (civilians, town engineer, militia) | Idea | #53 |
| God powers | Idea | #45 |
| Sound | Parked ("you want it silent") | #55, procedural audio with a mix panel |
| Unit cam, director camera | Ideas | #75 |
| Tournament, king of the hill, Commander voices | Ideas | #77, #78, #79 |
| Long-session leak check | Perf idea | #54 |
| Same battle on every machine (deterministic maths) | Not listed | #44 |
| Cities, single-file bridges, fallen forest | Not listed | #63, #64 |
| Wreckage that piles up and rusts, wreck-eating doctrines | Not listed | #74, #85, #91, #92 |
| Desktop app, engineer stutter fix, faster sim ticks | Not listed | #96, #97, #98 |

**Still genuinely open** (no code on main): weather (PR #43 closed, branch kept), avenue queueing (#65 closed), day and night, instant replays, battle cards and a copy-link button, a frame cap, a map editor, non-rectangular maps, rail lines and trains, a third party arriving mid-battle, custom doctrines, veterancy, morale, supply, a resource economy, Legion foxholes (you ruled them out in favour of trenches), and every wave-after-next doctrine (Armsmaster, Patchwork, Lumen, Railhead and the rest). The super-unit outpost gate (superGate) exists but is still off by default and unrevisited.

The campaign prototype ([The Continent](continent-atlas.md)) lists 42 nations; 22 are built, the rest are proposals, seeds or bosses. A campaign can start with only the built 22 and grow.

## Strategic layer

The strategic layer is a fixed continent split into provinces, played in turns, where armies move between neighbouring provinces and every contested province becomes a battle. It is the biggest new system, but it is plain data and UI, not engine work.

### C1. The continent and its provinces (Core)

- **One authored map.** Start from The Long Coast in the prototype (data.js nations and links, geo.js Voronoi cells). Keep the map fixed between runs, so you learn it; randomness comes from battlefields and techs (pillar 4).
- **Provinces, not just nations.** A nation is too big to fall in one battle. Split each nation into 3 to 6 provinces (about 150 to 200 in all), with one capital each. Conquest then has a visible rhythm: border province, heartland, capital.
- **Each province stores** its owner, terrain band (frost, forest, temperate, desert, coast, highland, scrap, city, ruins), the battle-map settings that terrain implies (biome, water, hills, forest, city or towns), its features (C17), neighbours, and its own battlefield seed.
- **Home ground.** A nation's own provinces roll maps that suit its doctrine (Tidewater gets wet ones, Bastion ridgelines, Cipher cities), as you asked. An attacker always fights on the defender's ground, which makes invading a natural tide and holding a border meaningful.

### C2. Turns and time (Core)

- **Recommended: simultaneous turns.** Every nation, you included, gives its orders, then all battles of the turn are resolved. One turn is a "season" of the war. You watch your own battles; the rest resolve in the background (C6).
- **Battles per turn.** Cap your own at one to three per turn, so a turn is roughly 15 to 45 minutes of watching. If you attack on several fronts, you pick which battle to watch and the others auto-resolve.
- **Alternative worth keeping open: a continuous campaign.** The map ticks forward while the current battle plays, like ambient mode on a bigger stage. It fits the "endless battle" roots of the toy, but makes your strategic choices harder to follow. A setting could switch between the two once the turn version works.

### C3. Armies on the map (Core)

- **Armies are tokens** that sit in a province and move one border per turn (faster along rail and roads, C17). Each army is a strength pool plus a few tracked units (C9), such as named veterans or units bought from an ally.
- **Attacking** an adjacent province with an army starts a battle there. Every battle keeps bases and production on both sides (C5, C7); the army decides how strong the attacker's forward camp is.
- **Fronts** are drawn on the map wherever two hostile nations' provinces touch, with the strength of each side shown by the thickness of the line, much like today's in-battle front lines.

### C4. Winning and losing a campaign (Core)

- **Win conditions to choose at setup:** take every capital (full conquest, as you wanted it possible), beat all four bosses, or hold a target share of the continent by a turn limit.
- **Losing:** your capital falls and you have no army left, or you are reduced to one province for a set number of turns.
- **Nations that lose their capital** become rumps: they keep fighting from their remaining provinces with a production penalty, and can be absorbed as vassals (C13) instead of wiped out.

### C5. Kinds of battle (Needed)

Every campaign battle keeps today's shape: both sides have a base with factories, production runs all battle, and a side wins by razing the other's base. That keeps the long, evolving fights where strong units outlive weak ones and the army improves as the battle goes on, and it keeps the current balance meaningful. The campaign changes how big each base is and how fast it builds, not whether it exists. (Revised 2026-11-25 after your notes; the first draft had armies arriving without bases.)

| Situation | Battle | Built today as |
| --- | --- | --- |
| Attack on a border province | Conquest: the defender's base against the attacker's forward camp at its map edge | Conquest mode, with uneven bases |
| Siege of a capital | Conquest with the defender's full base, fort and region features | Conquest plus C17 features |
| Fighting over a pass, bridge or fort | Both bases present, but the hill decides the province | King of the hill |
| Boss province | Boss battle with the boss's own rules (C15) | Leviathan shows the pattern |
| Three or more nations meet, or allies join | Free-for-all or teams, each side with its own base or camp | Any number of sides, with teams |

### C38. Zones of control and interception (New, Core)

With hundreds of provinces and simultaneous orders, armies would often slip past each other: two armies swap provinces without meeting, a raider walks round a defender, an attacker chases an army that has already moved on. Your attack-of-opportunity idea is the right instinct. Board wargames solved the same problem with zones of control, and the pieces combine well:

- **Zones of control.** Every army controls the provinces next to it. An enemy army entering one of those provinces must stop there for the turn; it can't pass through. Fronts then form by themselves as lines of armies, and a gap in the line is visible on the map.
- **Movement in steps.** All orders resolve one border at a time, every army stepping together. Two armies that try to swap provinces meet at the shared border instead of passing; an army stepping into a zone of control stops.
- **Stances,** set per army, decide how it reacts:

| Stance | What the army does when an enemy comes near |
| --- | --- |
| **Hold** | Stays put and defends its province from its base; never leaves |
| **Screen** (your idea) | Once per turn, attacks an enemy army that enters or stops in a neighbouring province |
| **Advance** | Follows its orders and ignores enemies it isn't ordered to fight |
| **Evade** | Avoids battle where it can and falls back instead (useful for a spent army, and a natural trait for Raiders and Nomad) |

- **Which battle it becomes.** A screen attack on an enemy that has just arrived catches it before it has a base, so both sides fight from forward camps: a **meeting engagement**, a new battle kind that comes for free. An attack on a held province is the usual base-against-camp battle.
- **Limits that keep it readable:** one reaction per army per turn, reactions resolved in a fixed order (holds, then screens, then advances), and every reaction battle marked in the turn report so you see why it happened.
- **For the AI (C20):** screening armies are how a nation covers a long border cheaply; a good Commander leaves a gap only on purpose, as bait.

## From campaign to battle and back

Every campaign battle is an ordinary battle, bases and all, whose starting conditions come from the campaign's state; its result is written back into that state. The engine needs three changes: bases of different sizes on each side, side-specific unit stats for techs, and a saved copy of what a battle did to the ground.

### C6. Resolving the battles you don't watch (Core)

- **Recommended: really simulate them, in the background.** On your PC, a 1v1 sim battle took about a minute per worker (504 battles in 49 minutes on 11 workers). A turn with 20 AI battles therefore finishes on four or five workers while you watch your own 15-minute battle. The desktop app (#96) makes this easy to rely on, and #97 and #98 made the big battles cheaper.
- **Why it matters:** AI battles then follow the same rules as yours. A Tidewater invasion of Rime fails for the same visible reasons it would on screen, and you can open any of them afterwards from its seed (the battle is deterministic since #44).
- **Quick-resolve fallback** for slow machines and the browser: a strength model calibrated from the sims database (doctrine-against-doctrine win rates per map type, army size, tech modifiers). Its results should be checked against real sims regularly, the same way balance passes are.
- **Watch any battle.** Every resolved battle appears in the turn report with its seed, so "watch it" replays it in full or from a minute (the existing &at= link).

### C7. The battle generator (Core)

It turns one province and the armies fighting over it into battle settings. The campaign tilts a battle through a handful of levers, each of which already exists in some form today:

| Campaign state | Lever in the battle | Exists today as |
| --- | --- | --- |
| Defender's province development | Size of its base: factories, towers, walls | Base layouts, field towers, engineer walls |
| Attacking army's strength | Size of the forward camp at the attacker's map edge, and its opening army | Opening armies, readiness |
| Industry and supply (C18, C19) | Production rate at each base | Team boost slider, supply depot bonus |
| Techs on each side | Side-specific unit and weapon changes (C12) | New: per-side overrides |
| Named super unit, veterans | Join the opening army instead of being built | Super unit caps, reinforcements |
| Province terrain, features, home ground | Map style, shape, traits and outposts (C31 to C37) | Map settings and styles |
| Earlier battles here | Wrecks, craters, trenches and walls already on the ground | Ground layer, craters, wreckage |

**What comes back out:** who holds the province, which buildings were lost (the defender rebuilds its development over turns), how much of the army's strength was spent (C9), whether the super unit and veterans survived, the ground as it was left, and the notable moments for the chronicle (C24).

**Winning on enemy ground.** The attacker always has production too, so a home base is an advantage, not a wall. The attacker's ways to win are the strategic ones: commit a stronger army (a bigger camp), bring allies as extra sides, take techs that counter the defender, and attack where the defender's doctrine is weak.

**Engine changes the generator needs:**

1. **Uneven bases.** Base size and production rate per side, set by the campaign. The team boost slider and uneven teams (#36) are the precedent, so this is an extension, not a new battle model.
2. **Per-side unit stats.** Today a unit's stats belong to its doctrine. Techs need overrides per side ("this side's tanks have composite plating"), applied as data on top of UnitDef and WeaponDef.
3. **A ground save.** The ground layer from #23 (paint and reshape), craters (#52), wreckage (#74), walls, trenches and canals saved per province as a compact list of changes, and replayed onto the next battle's fresh map.

Because the battle model stays the same, the doctrine balance carries over. Uneven bases will need their own checks (a small camp against a full base must still be winnable with a stronger army), which the sims can measure the way the team boost slider was.

### C8. Seeds and reproducibility (Needed)

A campaign is one seed plus your choices. Every battle seed is derived from the campaign seed, the province and the turn, so a whole run can be replayed or shared, and a bug in turn 31 can be reproduced. This extends the existing URL settings and --trace tooling rather than replacing them.

## Armies that last

Armies carry over between battles as strength, not as unit lists, so losses matter without changing how a battle plays. Only the units a watcher would notice, the named super unit and veterans, are tracked one by one.

### C9. Army strength (Core)

- **An army is a strength pool** plus a few named units. Its strength pays for the forward camp and opening army when it attacks (C7), and every unit its side loses in battle comes out of it.
- **The battle sets the cost.** A side that trades well spends little strength; one that loses a stream of units spends a lot. The emergent part you like, strong units outliving weak ones, stays inside the battle where it belongs.
- **Strength recovers** each turn in supplied territory (C18), and new strength comes from the nation's industry (C19). A nation that fights every turn wears down; one that waits rebuilds.
- **Open idea: a spent army runs dry.** When an attacker's strength runs out mid-battle, its camp's production drops to a trickle. The push then has a natural limit set by strategy, without ending the battle early or cutting production at the start. Worth testing in sims before committing to it.
- **Merging and splitting** armies is a simple map action. The Commander's task forces stay a battle-level idea; armies are the campaign-level unit.

### C10. Bases and production (Core)

- **Defenders fight from their province's base,** sized by its development. Losing buildings in a battle the defender still wins lowers that development until it rebuilds over a few turns, so repeated attacks wear a border down even when they fail.
- **Attackers build a forward camp** at their map edge, a real but smaller base whose size comes from the army's strength. Production at both runs all battle, at rates set by industry and supply.
- **Mobile factories become strategic.** Nomad crawlers, Zenith drops and Hive fabricators already build away from the base; on the campaign map they could let those nations attack with a smaller camp, or two provinces deep.
- **Super units** are built in battle as today, with no campaign-wide limit (your call, 2026-11-26): they are signature centrepieces, not battle winners. Within a battle, the #36 rebuild wait still applies. A surviving super unit joins its side's opening army in the next battle.

### C11. Veterans and named super units (Needed)

Veterancy was parked because single battles were too short for it, and the feature doc kept it to super units in a campaign. A campaign changes that verdict, but only for things a watcher can notice:

- **Named super units.** Each super unit gets a generated name (the identity generator from #48 can make these) and a kill tally that carries over. Its death is a campaign event in the chronicle.
- **Veteran squads, kept light.** A unit that survives several battles earns one visible mark (a stripe, a banner, a different trim) and a small, flat bonus such as faster reload. Never a stack of hidden percentages.
- **Losing veterans hurts.** An army of veterans that gets ambushed is a story; that is the point of tracking them.

## Nations, techs and alliances

The tech tree is where a run gets its character, and AI nations use it too, so the continent you face in turn 40 is not the one you started on. Every tech should change something you can see in a battle.

### C12. The tech tree (Core)

- **Two kinds of tech,** as in the prototype: each nation's signature techs (three per nation today; you noted a full-conquest campaign needs more) and six generic branches (Logistics, Hulls and armour, Weapons, Sensors, Engineering, Transformations).
- **Research** comes from provinces each turn, so expanding speeds you up and losing ground slows you down.
- **New: draft the picks.** Instead of a free choice from the whole tree, each research step offers three options drawn from what is unlocked. That gives the run-to-run variety you want from techs, and stops every run converging on the same build.
- **Techs are visible.** A tech should add a part to a model, a behaviour or a weapon, never only a percentage. "Lancer refit: the heavy tank gains a roof machine gun" is the model to follow. Many of the reusable pieces already exist: alternating weapons, escorts, retreat-to-mend, ring shots, screens, assists, mounts.
- **Transformations** as a shared branch, with Pivot as its master, as you proposed. They need one engine system (a unit with two modes and a switch rule) that every nation can draw on.

### C13. Adopting other nations' techs (Core)

- **How you get them:** conquer a province of that nation, ally with it, or make it a vassal. AI nations adopt the same way, including from each other.
- **Balance flags from the Long Coast runs** to design around from the start: AT power armour upgrades every army at once; Aegis domes plus Lumen point defence closes the artillery loop; point defence makes every artillery nation a poor target. Fix: one shield-type signature per nation, and adopted techs apply to a share of units, not all.

### C14. Diplomacy, alliances and vassals (Needed)

- **Keep it light.** No trade screens. Nations are at war, at peace or allied; vassals follow their suzerain into battle.
- **Coalitions against the leader.** When any nation, including you, gets too big, its neighbours ally against it. This is the AI "ganging up" you asked for, and it keeps a snowballing run tense.
- **Allies fight in your battles** as extra sides on your team, using the existing teams setting. A battle with your ally's Skyline wing over your Legion trenches is a sight the single-battle mode rarely gives.
- **Vassals** as you described: Antiquity under Armsmaster (Platinum Imperium), Tin Soldiers under Horologe. A vassal pays part of its production to its suzerain and can be freed by beating the suzerain.

### C15. Bosses (Needed)

- **One per world:** Ironclad Sovereign (industry), Overseer (energy), Maelstrom (elements), Leviathan (scrap). Each defends its own region and wakes up late in the campaign, moving one province a turn.
- **Boss battles have their own rules**, the way Leviathan already grows by eating wrecks. Ironclad is destroyed deck by deck; the Overseer adapts to damage types; the Maelstrom takes the element that counters the attacker's main army (the prototype flagged that taking the ground's element made it trivial).
- **Boss fights get special staging:** a named arrival in the ticker, the director camera locked on for the first minute, a distinct sound cue.

### C16. Doctrines on the strategic map (New, Needed)

Each doctrine's battle identity should also give it one trait on the campaign map, so a nation plays differently at both layers:

| Doctrine | Campaign trait |
| --- | --- |
| Nomad | No fixed capital; its crawler camp moves, and its territory follows it |
| Tidewater | Moves along sea lanes between coastal provinces, not just land borders |
| Skyline | Air raids on provinces two borders away (damage, no capture) |
| Zenith | Drops into any province within reach of an uplink |
| Hive, Lodestar, Leviathan | Grow faster in wreck-heavy provinces; Leviathan feeds on every battle in the scrap circle |
| Bastion, Bulwark, Legion | Forts and trenches they build stay on the map (C17), so their border hardens over time |
| Raiders | Can raid a province's supply without taking it |
| Cipher | Can turn one enemy army's vehicles for its first minute of battle |

## Ground, supply and industry

The campaign economy should stay small: one resource, supply as a yes-or-no link to the capital, and the land itself remembering what happened. Inside battles, outposts keep doing the job a resource economy would, which is why that was parked and should stay parked.

### C17. Provinces that remember (Core)

- **Persistent ground.** The ground save from C7 means the second battle for a pass starts among the first one's wrecks, craters and trenches. After five battles a border province looks like a battlefield, which is the kind of slow change you asked for in long battles (#52, #53), stretched across a campaign.
- **Wreckage keeps its value.** Wrecks rust away over turns, not minutes, and their mass feeds scrap nations (Hive, Lodestar, Leviathan, Patchwork).
- **Region features** from the prototype, all of which you approved: carried-over wreckage, rail lines, supply roads, forts and foundries. A fort is a province-level upgrade that gives its defender towers and walls at the start of every battle there. A foundry adds production.
- **Rail lines** (open idea since the first recap): on the campaign map they move armies two provinces per turn; in battle they appear as track across the map, and Railhead's trains can use them.
- **New: towns that remember.** A town razed in one battle is a ruin in the next and rebuilds over several turns. The militia's grudge (Sides.grudges from #53) carries over, so a nation that burns towns finds the countryside armed against it later.

### C18. Supply lines (Needed)

- **A province is supplied** if it connects to its nation's capital through its own or allied provinces. Supplied armies heal and get reinforcements; cut-off armies don't, and their factories build at half rate.
- **It shows in battle,** in line with your rule that supply convoys are a doctrine feature only: a cut-off army simply arrives with fewer units and its base builds slower. No ammo counters for everyone.
- **Quartermaster stays the doctrine** with per-unit supply inside battles, which makes it a natural expert at keeping long fronts supplied.

### C19. Industry (Needed)

- **One resource.** Each province yields industry each turn, from its terrain and features. Industry pays for new units, research and province upgrades (forts, foundries, rail).
- **Scrap as a bonus,** not a second currency: wreck mass in a province adds industry for scrap nations only.
- **Why so small:** every number added at this layer is time spent in menus instead of watching battles (pillar 1).

## Battlefield variety

A campaign of 150 or more provinces needs battlefields that feel like different places, not one generator with different sliders. This section proposes new generation styles, map shapes, map traits, outposts and biomes. It's a menu to discuss, not a plan; nearly all of it is also good for single battles and ambient mode, with or without a campaign.

**What exists today** (so nothing below repeats it): four biomes (temperate, desert, snow, forest), ten map styles (standard, plains, lakeland, highlands, wild forest, urban, wetlands, badlands, countryside, metropolis), three sizes plus aspect ratio, base layouts and drag-to-place, towns and cities, waterways and bridges, dense forest, scrap, roads, seven outpost kinds (supply depot, airstrip, hilltop gun, comms relay, fuel depot, the hill, ruined factory), craters and wreckage.

### C31. Generation styles (Needed)

Today's styles all come from one height-noise generator with different amounts of water, hills and forest. A generation style is a different recipe for the land itself:

| Style | What the land looks like | How it plays | Suits |
| --- | --- | --- | --- |
| **River valley** | One wide river between the bases, with fords and a few bridges | Every attack crosses at a few points; bridges become the battle | Tidewater, Rime (ice bridges), Lodestar (scrap walls at fords) |
| **Ridge line** | A long ridge across the middle with two or three passes | Artillery on the crest, armour fights for the passes | Bastion, Legion |
| **Mesa country** | Flat-topped plateaus with ramps up, and low ground between | Units on top hold, units below go round; climbing spiders shine | Talon, Aegis |
| **Archipelago** | Islands linked by bridges and shallows | Land armies funnel; boats roam | Tidewater, Corsair |
| **Coastline** | One map edge is open sea, with beaches | Naval flanks and landings along one side | Tidewater (Dreadnought) |
| **Terraced hills** | Stepped farmland on a large hill | Many small height steps, lots of cover for infantry | Legion, Antiquity |
| **Salt flats** | Perfectly flat, almost nothing in the way | Pure range fight, long sightlines | Bastion, Overwatch, Skyline |
| **Old crater field** | An earlier war's craters, scrap and ruins across the middle | Rough, slow middle ground, lots of wreck mass | Hive, Lodestar, Leviathan |
| **Canyon** | Deep cut channels with high walls | Chokepoints and ambushes; aircraft fly over it all | Raiders, Skyline |
| **Frozen lake** | A big lake frozen over; ice takes infantry and light vehicles, heavy ones break through | A shortcut that only some units can use | Rime, Tin Soldiers |

### C32. Map shapes (Nice, a second look at a shelved item)

Non-rectangular maps were shelved as "only worth it for looks". With provinces on coasts and islands, shape becomes a way to tell places apart. All need the same thing: a mask that turns the outside into sea or cliffs.

- **Island:** sea all round; bases on opposite shores.
- **Isthmus or hourglass:** two wide halves joined by a narrow neck, the obvious battle line.
- **Ring:** a big lake or crater in the middle, so armies go round one side or the other.
- **Crescent or bay:** bases at the two tips, the sea in the middle for boats.
- **Peninsula:** the defender's base at the tip, a single land approach plus the sea.
- **Long front:** a very wide, shallow map for several sides in a row (capital sieges with allies).

### C33. Map traits (Needed)

A trait is one special feature added on top of a style, rolled from the province's features and history. One or two per battle, named on the briefing card (C26), so each battle has a headline: "Ridge line, with a dam".

| Trait | What you see | What it does |
| --- | --- | --- |
| **Old battlefield** | Hulks, junk heaps and craters from earlier fighting | Cover and wreck mass; comes for free from the ground save (C17) on contested provinces |
| **Fortified line** | A broken line of old walls and bunkers across the middle | Ready-made cover for whoever gets there first |
| **Rail line** | Track across the map, maybe a neutral armoured train | Fast lane for whoever holds the stations; Railhead's home ground |
| **Dam** | A dam above a dry valley | Destroying it floods the valley mid-battle (the shelved flood power, as a map feature) |
| **Tidal flats** | Shallows that drain and refill over a few minutes | Land bridges open and close during the fight |
| **Crashed hulk** | A building-sized wreck of a giant machine | Huge cover and a scrap mine for scrap nations; lore for the bosses |
| **Oil field** | Derricks and fuel pools | Burns when hit; Firestorm's playground |
| **Geysers and steam vents** | Plumes that come and go | Block sight for a few seconds at a time; good for Veil and Mirage |
| **Citadel** | A neutral fortress in the middle, held by militia | A tougher king-of-the-hill point both sides must crack |
| **Ancient ruins** | Columns and broken temples | Infantry cover; Antiquity's home flavour |
| **Sacred grove** | A ring of giant trees | Dense forest that Verdant uses and others avoid |
| **Landing field** | A big paved pad | Zenith drops and aircraft arrive faster for its holder |

### C34. New outpost kinds (Nice)

| Outpost | For its holder |
| --- | --- |
| **Shipyard** | Builds a boat now and then, even for doctrines with no navy |
| **Sensor station** | Sees stealthed units (Veil, Mirage) within a wide ring |
| **Drawbridge** | Raises or lowers a bridge, cutting the river line for the other side |
| **Repair yard** | Mends vehicles parked beside it (unlike the old repair outpost, every vehicle, not just Titans) |
| **Dam control** | Holds the dam (C33); whoever loses it last may trigger the flood |
| **Signal fire** | Calls an allied army from a neighbouring province in sooner (ties into "neighbours join late") |

### C35. Changes during a battle (Nice)

Mid-battle map change was one of your earliest wishes, and much of it is built (craters, canals, fills, ice bridges, thickets, scrap walls). Traits add a few slow, readable changes on top:

- **Floods** from a broken dam, filling one valley over a minute or two.
- **Tides** on tidal flats, opening and closing land bridges on a cycle.
- **Fire spreading** through dry forest and oil fields (a second look at a shelved item, kept slow so it reads).
- **Bridges collapsing** under heavy fire, which engineers then rebuild (#52 already bridges cut crossings).
- **Ice breaking** under heavy units on frozen lakes, and melting under fire (Rime's freeze and melt, applied to the map).

### C36. More biomes and regional looks (Needed)

Four biomes are too few for a continent with frost, scrap, city and ruin bands. Candidates, each with its own ground colours, props and town buildings:

- **Ash wastes:** grey ground, dead trees, lava cracks (the Firestorm and Maelstrom east).
- **Scrapland:** rust-red ground strewn with junk, from the wreckage system (Leviathan's circle).
- **Jungle:** tall dense canopy and swamp water (Verdant, Hive).
- **Tundra:** brown-grey frozen grass between snow and temperate (the frost band's edges).
- **Steppe:** dry golden grass, between temperate and desert (Nomad, Raiders).
- **Crystal fields:** a sci-fi touch, glowing outcrops that block shots like rocks (the energy world: Aegis, Cipher, Overseer).
- **New: faction-styled towns.** Each nation's towns built in its own style (Antiquity classical, Cipher neon, Bastion concrete, Tidewater harbour), so you can tell whose land a battle is on at a glance.

### C37. From province to battlefield (Needed)

How the pieces combine for one battle, so neighbouring provinces feel related and distant ones feel different:

1. **The terrain band** (C1) picks the biome and a short list of generation styles.
2. **The province's own seed** picks one style from that list and a shape, so the same province always looks the same.
3. **Its features and history** add one or two traits: a fort becomes a fortified line, a rail province gets track, five earlier battles make an old battlefield.
4. **Home ground** nudges the style toward the defender's doctrine (a river valley for Tidewater, a ridge line for Bastion).
5. **Province size and importance** pick the map size: small border skirmishes, medium heartland, large or bigger for capitals and bosses.

This also gives single battles a new setting for free: "roll a province", which picks a random place on the continent and builds its battlefield.

## The strategic AI

Each AI nation needs a campaign-level Commander that picks attacks, research and allies. It can copy the battle Commander's shape: a picture of the map, scored goals, then orders.

### C20. A Commander for each nation (Core)

- **Picture.** Each turn it scores every border: its army strength there, the enemy's, the ground's map type, and its doctrine's win rate against that enemy on that ground (straight from the sims database).
- **Goals, scored.** Take a weak neighbour's border province; defend a threatened one; go for a capital when it is exposed; join a coalition against the leader (C14). The best few goals get armies.
- **Keep out of bad matchups (New at this scale).** This is the strategic version of threat avoidance from #38, which you called important: a Tidewater nation avoids a dry inland push against Armour; Bastion lets its neighbours come to its ridgelines. It makes the map's borders read as doctrine logic.
- **Research by personality.** Each nation leans to its signature branch, with the per-side styles from #33 (aggressive, careful, and so on) colouring the rest.
- **Cheating is a setting, not a secret.** Difficulty gives AI nations more industry or research, and says so.

### C21. A campaign that runs by itself (Nice)

The feature-ideas doc pictured a war map that plays out alone in ambient mode. With every nation run by C20, you can switch your own nation to AI control and watch the whole continent fight, with the director camera hopping to the most interesting battle each turn. It costs little once C20 exists, and it matches the toy's origin as an endless battle.

### C22. Learning the strategic AI's weights (Nice)

The reinforcement learning doc concluded RL fits only at the Commander's goal level and was "not for now". The campaign AI is a better place for it than battles: its choices are few and coarse, and quick-resolve battles (C6) make thousands of practice campaigns cheap. Treat it as an optional balance probe for finding dominant strategies, like the three Long Coast runs, rather than as the shipped AI.

## Watching a campaign

The campaign needs a map screen, a way to follow what happened while you weren't looking, and a clear answer to what you may do during a battle. The battle viewer itself barely changes.

### C23. The campaign map screen (Core)

- **Built from the prototype page:** the Voronoi provinces, nation colours from the identity system, borders and fronts, army tokens, and the side panel that shows a nation's ties, techs and neighbours.
- **Orders are drag-and-drop:** drag an army onto a neighbouring province to attack, onto your own to move. Each planned battle shows its expected map type and your doctrine's record on it.
- **Map style:** a flat, painted map reads best at this scale. A 3D tilt-shift version of the continent (the same look as the battles) is a lovely Nice-to-have for later.

### C24. Turn report and chronicle (Needed)

- **Turn report:** every battle of the turn with its result, the provinces that changed hands, techs researched, and a "watch" button on each.
- **Chronicle:** a running history of the war in the ticker's voice: "Turn 14: the Teal Concord's Dreadnought sank off the Ochre coast, ending a 9-battle career." The battle ticker, Commander voices (#79) and moments list (#73) already produce most of these lines.
- **Faction records** (an old idea): wins, losses, battles fought, best super unit, across the whole campaign. The post-battle charts (#39) become campaign charts: territory and army size per nation over turns.

### C25. God powers as a campaign-wide reserve (Needed)

God powers have no cooldowns because the toy isn't competitive; in a campaign, free airstrikes would decide every battle. Your call (2026-11-25): powers draw on one reserve that lasts the whole campaign, so overspending in one battle leaves you short later. No per-battle allowance.

- **One pool, here called Favour.** Every power has a cost by strength: a Light airstrike is cheap, the Big One or a Cataclysm costs a large share of the pool. Unit drops cost Favour by the units' worth, so a dozen Titans is possible but empties the reserve.
- **It refills slowly,** a little each turn, so the trade-off is real: save it for the capital siege, or spend it to rescue a border battle now. Ideas for faster refills: winning a battle without spending any, holding shrine-like province features, or beating a boss.
- **Shown on the campaign map and in the battle's god tab,** with the cost of each power next to its button, so you see the price before you click.
- **Blessings and curses** (production, healing) suit a reserve well: cheap, slow, and visible in the battle.
- **The AI doesn't get Favour.** Powers stay yours; difficulty is set elsewhere (C20).
- **Sandbox saves** can switch the cost off for runs where you just want to watch a story.

Your rally flag and Attack/Hold stances stay as they are; they steer without deciding.

### C26. Before and after each battle (Nice)

- **Briefing card:** who fights where, on what ground, with which techs and veterans, in the same style as tournament's bracket card (#77).
- **Outro:** a short pan over the province's new state, then back to the map with the border redrawn.
- **Battle cards** (an open idea from the recap): a shareable image of a battle's result, now with the campaign turn and stakes on it.

## Saves, scale and speed

A campaign has to be saved, and it asks more of the sim than single battles do: it runs many battles in the background and wants bigger set-piece fights. Today's numbers cover the normal case; the campaign is what could finally justify the heavier speed work.

### C27. Saving a campaign (Core)

- **What gets saved:** the campaign seed, every order you gave, and the current state (provinces, armies, techs, ground changes, chronicle). Seeds plus orders alone would let the game rebuild any turn, but saving state too means loading is instant.
- **Where:** a file on disk in the desktop app (#96), browser storage as a fallback, plus an export button. The settings-in-the-URL habit doesn't scale to a whole campaign, but a single battle from it can still be shared as a link.
- **Mid-battle saves** are not needed at first: a battle is at most about 30 minutes, and a battle can restart from its seed.

### C28. Grand battles (Needed for capitals and bosses)

- **A bigger map size** above Large (112 by 80 cells) for capital sieges and boss fights, with more sides from allies and vassals.
- **What it costs today:** on your PC an 8-side battle averaged 4.85 ms per tick of a 33 ms budget before #98, which made ticks about 20% faster. That leaves room for 4x speed in an 8-side battle; 8x, or a much bigger map at 4x, would not fit.
- **Keep them rare:** one grand battle per capital or boss, not every turn, so speed work can wait until they exist and are measured.

### C29. Simulation speed (Needed)

The campaign leans on the sim three ways: background battles each turn (C6), your habit of watching at 2x or 4x, and grand battles. In order of cost:

1. **More workers.** The desktop app can use every core for background battles; a 6-core PC runs five at once alongside the battle you watch.
2. **Slower thinking where nobody watches.** Background battles could run the Commander and targeting less often, if sims show results don't shift.
3. **Movement and separation** are still about 40% of a tick and the next lever, as noted after #97.
4. **Rust and Wasm** (see the shelved list): the earlier estimate was about 2x for the whole sim, 10 to 15% for pathfinding alone, and nothing on the GPU side.

### C30. The desktop app as home (Needed)

The Tauri app (#96) is the natural place for a campaign: file saves, all cores for background battles, and no browser tab throttling when you look away. The web build keeps working for single battles and short campaigns.

## Shelved items, second look

Five shelved items deserve a second look now that the scope is a campaign, four change shape, and the rest should stay shelved. The reason each was shelved is from the thread or doc where it was decided.

| Item | Why it was shelved | Campaign verdict |
| --- | --- | --- |
| **Weather** (PR #43, branch kept) | You chose not to have it for now (2026-11-08); it was looks only | **Second look.** Turns as seasons give weather a reason: snow in frost provinces in winter, fog on the coast. Start with the branch's visuals per province and season, and keep any effect on sight or aircraft opt-in as before |
| **Veterancy** | Single battles too short | **Yes,** kept to visible marks and named super units (C11) |
| **Wasm / Rust sim** | Profile was flat in #98, so the gain was small | **Second look later,** once background battles (C6) and grand battles (C28) are measured. Those are the first workloads where a 2x sim speed-up would be felt |
| **Fire spreading through towns and forests** | Parked early, with no strong reason recorded | **Second look** as a Firestorm signature tech; burned provinces staying burned (C17) makes the effect last |
| **Non-rectangular maps** | Only worth it for looks | **Second look** for coast and island provinces, which the Long Coast has many of; still not urgent |
| **Repair outpost** | Only healed Titans | **Changes shape:** a field depot as a province feature that heals armies between turns, not in battle |
| **Delve (tunnels)** | Bypassing the front hurts spectating | **Changes shape:** tunnelling as a strategic trait (move under one border per turn), with battles still fought at the front |
| **Flood god power** | Excluded from #45 | **Changes shape:** a scripted event (a dam province that floods its valley when it falls), or a Maelstrom boss move; not a player power |
| **Morale** | Retreating units bring back the "intact army walks away" look | **Only the safe kinds:** dig-in morale inside battles if ever, and New: war weariness at the nation level (a nation that loses many battles in a row builds slower). It never makes units walk off |
| **Damage-type tables** | You want behaviour, not tables | **Keep shelved, but note a conflict:** the Overseer boss adapts to damage types, so weapons need a simple tag (kinetic, blast, fire, energy). A tag per weapon, never a table of multipliers |
| **Resource economy** | Outposts already do the job | **Stays out of battles;** one industry number per province on the map (C19) |
| **Avenue queueing** (#65) | Too much bumping; streets weren't a real problem | **Stays shelved.** City provinces and capital sieges don't change the reason |
| **Possess a unit** | Excluded from god powers | **Stays shelved.** Unit cam (#75) on a named super unit gives the close-up without breaking the battle |
| **Instant replays** | Not wanted (2026-11-21) | **Stays shelved;** the turn report's "watch from minute" links cover the need |
| **Eras** | You ruled them out for the continent | **Stays out;** the tech tree replaces them |
| **Online multiplayer** | Parked | **Stays parked.** If ever, two people sharing one campaign with a nation each (hotseat or turn by turn) is far simpler than live play |
| **Commanding an army directly** | Parked | **Stays parked.** Your control is at army level on the map, plus rally and stance in battle |
| **Super-unit outpost gate** | Off by default, never revisited | **Leave off;** supers stay ordinary production in campaign battles too (C10) |

## New ideas

These haven't come up in earlier threads or docs. The first table lists ones I think a campaign needs; the second lists ones that would add to it. Ideas already marked New in the sections above (drafted tech picks, doctrine traits on the map, towns that remember, strategic threat avoidance, war weariness, weapon tags) are not repeated.

**Necessary**

| Idea | What it is | Why it's needed |
| --- | --- | --- |
| **Stand-in nations** | Unbuilt nations (20 of 42) fight as their nearest built doctrine with their own name and colour until they're built | Lets the whole continent be playable now, and each new doctrine PR simply replaces a stand-in |
| **Campaign sims** | A headless runner (like npm run sims) that plays whole campaigns with every nation on AI and reports who wins, how fast, and how often one nation snowballs | Balance at this layer can't be judged from single battles; it's the campaign's version of the balance passes |
| **How a lost battle ends** | As today, a battle ends when a base falls. Capital sieges add a long time limit: if the defender's base still stands at the end, "the line holds" and the attack fails | Keeps the biggest battles from running for hours, without ever showing an intact army walking away |
| **Neighbours join late** | An army in an adjacent province can march into a battle partway through, arriving from its map edge | Makes army placement on the map matter in battle, and gives the late-arriving relief force moments a watcher remembers |
| **Battle size by province** | Border skirmishes on small maps, heartland on medium, capitals and bosses on large or bigger | Varies pacing across a run and keeps most battles short |
| **Save versions** | Each save records the game version; old saves keep their state even when balance changes alter how a seed plays out | Balance passes change battles (about a third of winners flip on any sim change), so "watch it again" must warn when a battle would differ |
| **Auto-resolve my battle too** | A per-battle button to skip watching | A long campaign has dull battles too; the choice should be yours |
| **A first-turn guide** | A short tour of the map, an army and one order, the first time you start | The campaign adds the first real decisions to a toy that never needed instructions |

**Nice to have**

| Idea | What it is |
| --- | --- |
| **Named enemy Commanders** | Each AI nation's Commander gets a name and the voice lines from #79, and remembers you: "The Ashen Mandate will not forget Redwater Pass" |
| **Wandering threats** | A rogue super unit or a Nomad caravan that moves between neutral provinces and joins whatever battle it stumbles into (the old "third party" idea, at campaign scale) |
| **Campaign events** | Rare map-wide events that reuse god powers as nature: a meteor shower, a mite plague from a Hive province, a scrap storm |
| **Last stand** | When a capital is about to fall, its defender throws in every reserve and its super unit, if alive, for one final battle with special staging |
| **Mercenaries** | Town militias that remember you kindly (C17) can be hired as a small extra side |
| **Found your own nation** | The old custom-doctrine idea: build a nation from units of doctrines you've conquered, as a reward late in a run |
| **Scouting and fog on the map** | You see armies only near your borders; Skyline, Overwatch and Cipher see further |
| **Campaign photo album** | Photo mode shots saved into the chronicle at the turn they were taken |
| **Daily continent** | A shared seed each day, so friends can compare runs |
| **Strategic minimap in battle** | A small corner map showing which province this battle is for and which armies are near |

## Suggested order

Build the engine changes first, because everything else depends on battles that start from a saved army and end when it's spent. Then get one rough campaign playable end to end before adding depth; a thin campaign you can play tells us more than a deep one you can't.

*(Diagram in the original: campaign roadmap · 5 phases, 4 gates. Not exported.)*

Each phase ends at a gate worth playtesting before the next starts.

**A first PR sketch** (one PR each, stacked where they depend):

1. Uneven bases: base size and production rate per side, set from outside the battle (C7 item 1).
2. Per-side unit and weapon overrides, plus weapon tags (C7 item 2).
3. Ground save and replay onto a fresh map (C7 item 3).
4. Campaign data: the Long Coast's provinces, terrain bands and stand-in nations (C1).
5. Campaign state, turns, armies and saves, with quick-resolve (C2, C3, C6, C9, C27).
6. The map screen and turn report (C23, C24).
7. Strategic AI and background sims, then campaign sims (C6, C20).

The deeper features (techs, diplomacy, bosses) come after a few playtests of that skeleton. Battlefield variety (C31 to C37) can be built at any point, since single battles and ambient mode gain from it too.

## Open questions

These decide the shape of the work; each has my recommendation.

- [x] **Turns or continuous?** Agreed: simultaneous turns first (C2).
- [x] **Provinces per nation?** Agreed: 3 to 6 (C1).
- [x] **Background battles?** Agreed: real sims on the desktop app, quick-resolve as fallback (C6).
- [x] **How many signature techs?** Agreed: enough for full conquest, drafted three at a time (C12).
- [x] **Stand-in nations?** Agreed: start with the 22 built doctrines plus stand-ins.
- [x] **Weather as seasons?** Agreed: worth a second look.
- [x] **God powers:** your call, one campaign-wide reserve (C25).
- [ ] **Battle model:** bases on both sides, attacker in a forward camp sized by army strength (C5, C7, C10). Is that the shape you want to discuss from?
- [ ] **A spent army runs dry?** Production drops to a trickle when the attacker's strength runs out mid-battle (C9). Try it in sims, or leave production untouched?
- [ ] **Battlefield variety:** which generation styles, shapes and traits (C31 to C37) appeal most?

## Sources

- Campaign prototype: [The Continent](continent-atlas.md) (source in mech-battle/campaign/: data.js, geo.js)
- [Doctrine families, rivalries and campaign maps](https://claude.ai/artifact/LJvTTDmzMUQ7CLpp47xF41) and [New doctrine ideas: wave after next](https://claude.ai/artifact/Rvr1XUmTJYLK7mUeMdAHhu)
- [Feature ideas](https://claude.ai/artifact/PHyMGAFdnAbPkqgp8NuojD), [Reinforcement learning](https://claude.ai/artifact/5HEvrX7mUTrB989FhfQ4TP), [Performance](https://claude.ai/artifact/LpNBfMi1tdNMqBTPB7eF8y), [Commander AI plan](https://claude.ai/artifact/E5EcS1WnqWFBaf613r7PVH)
- Notes: plans-and-ideas-recap.md (2026-11-05, stale), tide-and-map-layout.md, damage-and-factions.md
- Main at 260c6bf and the merged PR list (#1 to #98); project threads on weather, cities, the continent campaign, and the desktop and sim speed work
