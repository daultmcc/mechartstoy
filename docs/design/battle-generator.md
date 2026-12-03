# Battle Generator Design

> **Status (2026-12-02):** **Built, steps 1 to 8** (PRs #123 to #127; code comments cite "battle generator, step N"). The open questions at the end were settled by later work, mostly in [campaign-turn-loop.md](campaign-turn-loop.md); for example, an undefended province spends the nation's reserve.
>
> Imported from the owner's design docs on 2026-12-02. "You" in this doc is the project owner; the author is a Claude session. Decisions recorded here are the owner's.

Nov 26, 2026 · @Jbt

## Summary

The battle generator turns one contested province, and the armies fighting over it, into the settings of an ordinary battle: bases and production on both sides, as today. It works in three stages (the battlefield, who fights from where, what each side brings) and writes back a short summary of what happened. It never saves the battlefield itself.

It expands C7 of the [Campaign Mode Design Doc](campaign-mode.md), with your 2026-11-25 and 2026-11-26 calls folded in: production stays, supers are ordinary production, persistence is approximated, and old wreckage gives scrap doctrines no head start.

**Main recommendations**

1. **Bases on both sides, always.** The defender's base is sized by its province's development tier; the attacker builds a forward camp sized by the strength it commits. A screen attack on a newly arrived army gives a meeting engagement, with camps on both sides.
2. **Strength is spent per unit built,** never by the clock, so today's production ramp is untouched.
3. **An empty pool means the Commander orders a withdrawal** rather than production drying up: a visible rearguard action that ends the battle, and an order you can also give yourself.
4. **Province memory, not saved maps:** about 300 bytes per province (a few counters and lists) that the generator turns back into craters, ruins, fortifications and an old-battlefield look on a fresh map.
5. **Engine work is four PRs:** uneven bases, per-side overrides, strength accounting with withdrawal, and province memory. Each can be tested with the existing sims before any campaign UI exists.

## Pipeline

*(Diagram in the original: battle generator pipeline · 3 stages and the loop back. Not exported.)*

The province and the armies feed three stages; the battle runs unchanged; only a summary flows back, and the next battle in that province starts from it.

## Stage 1: the battlefield

The first stage builds the land from the province alone, so the same province always looks like itself, and neighbouring provinces look related. Its output is today's map settings plus a few new ones.

| Step | Decided by | Becomes | Exists today? |
| --- | --- | --- | --- |
| Biome | The province's terrain band (frost, forest, temperate, desert, coast, highland, scrap, city, ruins) | One of the biomes, including the new ones (ash, scrapland, jungle, tundra, steppe, crystal) | 4 of 10 biomes |
| Generation style | The band offers 2 to 4 styles; the province's seed picks one, once | River valley, ridge line, mesa, archipelago, frozen lake and so on | Map styles are slider presets; real styles are new |
| Shape | Coastal and island provinces only | Island, isthmus, ring, crescent, peninsula, long front | New (a shape mask) |
| Home-ground nudge | The defender's doctrine | Shifts sliders toward what suits it: wetter for Tidewater, higher for Bastion, denser woods for Verdant | Sliders exist |
| Traits (1 or 2) | Province features (fort, rail, dam, crashed hulk) and province memory (Stage 4) | Fortified line, rail line, dam, old battlefield, citadel and so on | New, mostly |
| Towns | The nation's town style (a handful of shared styles, not one per doctrine) and development | Town count, size, district city or none | Towns, cities, districts exist |
| Outposts | Province features and traits | Which outpost kinds appear, and where | 7 kinds exist |
| Map size | The kind of battle (Stage 2) and the province's importance | Small border skirmish, medium heartland, large capital, extra large for bosses and grand battles | Sizes exist; size is tied to side count today |

**Three engine needs come out of this stage:**

- **Size apart from sides.** Today a map grows with the number of sides (up to 3 times its base size). The generator needs to pick size directly, which is also the single-battle option you asked for: the biggest maps without 8 sides.
- **Taller land and hard cliffs.** The maximum height is 9 units today. Plateaus and mountains need more, and a cliff edge needs to be impassable in the nav grid (a new ground or edge rule), not just steep. Ridge line, mesa and canyon styles depend on it.
- **Styles as generators, not sliders.** Each style is a short function that shapes the height map (carve a river, raise a ridge with passes, cut mesas), then hands over to the existing water, forest, town and road steps.

**Seeds.** Each province keeps one battlefield seed for its whole life, so its land is stable. What changes battle to battle is the province memory on top (Stage 4) and who fights there. Bases sit in seats that don't move the terrain (true since #10), so the same land works for any pair of sides.

## Stage 2: who fights from where

The second stage picks the kind of battle and builds each side's base. One anchor keeps balance data useful: **a full-strength attack on an ordinary province is exactly today's battle,** two standard bases. Everything else is a step up or down from that.

### Defender: base by development tier

| Tier | Province | Defender's base |
| --- | --- | --- |
| 0 Frontier | Empty borderland, newly taken ground | A small post: one factory, a tower, a weak garrison |
| 1 Settled | Ordinary outer province | A standard base missing a tower and one production building |
| 2 Developed | Ordinary heartland | Today's standard base |
| 3 Fortified | A province with a fort | Standard base plus extra towers and walls ready at the start |
| 4 Capital | The nation's capital | Fortified base plus one more factory and the region's features |

Development drops when a defender loses buildings, even in a battle it wins, and rebuilds by one step every few turns. Repeated attacks therefore wear a border down without any map being saved.

### Attacker: forward camp by strength committed

| Camp | Strength committed | What it is |
| --- | --- | --- |
| Light | A small share of the army | One factory and a barracks, no towers |
| Standard | Most of the army | A standard base without its towers |
| Full | The whole army, at full strength | A standard base, so the battle is today's battle against a tier 2 defender |

The camp sits at the map edge that faces the province the army came from, so the direction of attack on the campaign map is the direction of attack in the battle. Two armies attacking from different provinces arrive from different edges.

### Kinds of battle

| Kind | When | Bases | Ends when |
| --- | --- | --- | --- |
| **Assault** | An army attacks a held province | Defender's base against a forward camp | A base falls, or the attacker withdraws |
| **Siege** | An army attacks a capital | Tier 4 base against a camp | Base falls, withdrawal, or a long time limit (the defender holds) |
| **Meeting engagement** | A screening army hits an army that just arrived (C38) | Two forward camps | A camp falls or a side withdraws |
| **Pass or bridge** | A province whose feature is a pass, bridge or citadel | Both bases, plus the hill | The hill is held long enough, or a base falls |
| **Relief** | A neighbouring army joins partway through | The newcomer arrives from its own edge as a reinforcement wave, or as an allied side | As the battle it joins |
| **Boss** | A boss province | The boss's own rules (C15) | Boss-specific |
| **Many sides** | Allies, vassals, or three nations meeting | Each side brings its own base or camp, on teams | Last team with a base |

The meeting engagement is new but cheap: it is an assault where both sides happen to have camps.

## Stage 3: what each side brings

The third stage fills each base with an army, a production list and its techs. Most of a side still comes from its doctrine exactly as today; the campaign adds a few layers on top.

| Layer | What it adds | How it enters the battle |
| --- | --- | --- |
| **Opening army** | Today's doctrine opening, scaled with the camp or base tier | Spawned at the start, as now |
| **Named aces** | A super unit, crew or veteran squad with a name and history (C11) | Joins the opening army instead of being built; if it dies, it's gone for good and enters the chronicle's roll of the fallen |
| **Attachments** | Units outside the doctrine: bought from an ally, captured, or (later) custom-built in the garage | Listed per army by type and count. They join the opening army, and a Full camp can include one allied building that builds them slowly, paid from strength |
| **Techs** | Per-side overrides: a changed stat, an added mount or weapon, a behaviour flag, or an unlocked unit in the production list | Applied as data on top of the doctrine's UnitDef and WeaponDef when the battle starts. Some may be invisible, as you said, to avoid over-greebling |
| **Production rate** | Today's rate and ramp, times a supply factor | Supplied: unchanged. Cut off: a penalty (your call: lighter than half rate, to be tuned) |
| **Favour** | Your campaign-wide god power reserve (C25) | The god tab shows costs and the reserve; spending is deducted live |

**The defender's strength.** If an army is stationed in the province, the defender spends that army's strength. If not, it spends the nation's home reserve, a pool that refills each turn. A home reserve never triggers a withdrawal (a base can't retreat from itself), but spending it weakens the whole nation, so a province attacked every turn costs its owner dearly even when it holds.

**Supers stay ordinary production** (your call): built in battle on the doctrine's usual schedule, with the #36 rebuild wait. A super that survives a battle can earn a name and carry over as an ace, which is the campaign's way of making one matter.

**The garage, later.** A custom unit is a new UnitDef registered for that side only: a chassis, up to the chassis' mounts of weapons and traits from unlocked or borrowed techs, and a cost in strength, build time and cap that rises with what's fitted. The per-side override system above is the groundwork, so the garage is a UI plus validation rules, not a new engine.

## Strength and how battles end

Strength is charged per unit built and refunded for units still alive at the end, so a side that trades well keeps its army and production behaves exactly as today. When an attacker's pool runs out, its Commander orders a withdrawal instead of production drying up.

### Accounting

- **Cost per unit** comes from what the game already measures: cap slots and build time (the balancing tools have tracked cap-slot time since #22). A Titan costs far more than a rifle squad.
- **Charged when built,** including the opening army, which is paid up front. The production ramp is untouched: a battle that goes long builds more and so costs more, which is the stake.
- **Refunded at the end** for every unit still alive, scaled by its health. Surviving well is what keeps an army strong between battles, which rewards the composition-improves-over-time dynamic you like.

### When the attacker's pool runs out

| Option | What happens | Verdict |
| --- | --- | --- |
| A. Production dries up | The camp builds at a trickle | Your concern stands: it reverses the ramp and reads as nothing happening |
| B. Withdrawal (recommended) | The Commander orders a fighting withdrawal; you can order one too | A visible decision with a cost, at a moment the battle picture already understands |
| C. Keep going on debt | No limit; overspend becomes war weariness at home | Removes the stake within a battle |

**A grace margin.** The pool may run a little negative before withdrawal, and the Commander only withdraws if the battle picture says the base isn't about to fall. A push that is winning isn't aborted a minute from victory.

### Making a withdrawal look right

The ruled-out look was an intact army turning round and walking off. A withdrawal avoids it in three ways:

1. **It comes when the army is spent,** so what falls back is usually the remnant, not a full army.
2. **A rearguard holds.** The sturdiest units and the camp's towers stay and fight while the rest fall back to the map edge; the camp's buildings are blown up as they go. The director camera follows the rearguard.
3. **It costs.** The defender's units chase, and anything caught is lost. Units that reach the edge leave the map and are refunded as above.

You can also order a withdrawal from the battle panel in campaign battles, for when you can see a fight is lost. Since it's already a loss, I'd leave it free rather than Favour-priced.

### Time limits

- **Sieges** have a long limit (around 40 minutes, to be tuned). If the capital's base still stands, the line holds and the attack fails.
- **Every battle** has a safety limit (around 60 minutes), decided like tournament matches that overrun: the stronger army by the battle picture wins.

### Outcomes

| Result | Province | Attacker | Defender |
| --- | --- | --- | --- |
| Base razed | Changes hands, development drops two tiers | Survivors refunded; army moves in | Survivors fall back to a neighbouring province, or are lost if surrounded |
| Attacker withdraws | Held | Strength spent, survivors refunded, army stays in its own province | Development drops if buildings were lost |
| Siege time limit | Held | As a withdrawal | As above |
| Meeting engagement won | Winner holds the field | Loser falls back one province | (same) |

## Province memory

You're right that saving every battlefield exactly is the wrong tool, though storage is the smaller reason. Each province instead keeps a memory of a few hundred bytes, and the generator rebuilds the look of past fighting from it on a fresh map.

### What exact saves would cost

Estimates from the map's data layout, not measured: a large map has about 9,200 height points and 9,000 ground cells. Saving only what a battle changed, plus wrecks, junk, walls and trenches, comes to roughly 10 to 40 KB per province after compression. Across 200 provinces that is 2 to 8 MB per save. That is large but not prohibitive. The stronger reasons are elsewhere:

- **Design.** As you pointed out, carried-over wreck mass hands scrap doctrines a free army, and battlefields would silt up into permanent scrap fields over a long campaign.
- **Fragility.** Replaying saved ground changes onto a map only works while map generation produces exactly the same land. Any change to the generator (taller land, new styles) would break every saved province.
- **Speed.** Hundreds of carried-over wrecks per province add work to every battle fought there.

### What a province remembers

| Field | Size | Example |
| --- | --- | --- |
| Battles fought, last battle's turn | 4 bytes | 6 battles, last on turn 31 |
| Heat: how much was destroyed here, fading each turn | 2 bytes | High after a big siege, low after a quiet decade |
| Front axis: the line where fighting centred | 4 bytes | An angle and an offset across the map |
| Fortifications kept (up to 8) | about 64 bytes | Legion trench, east side, a third of the way in |
| Towns: share of each town in ruins, militia grudges | about 32 bytes | Northern town 60% ruined, angry at the Crimson Brigade |
| Changed features | a few bytes | Dam broken, rail bridge down |
| Landmark hulks (up to 3) | about 48 bytes | The wreck of the Dreadnought *Kestrel*, turn 18 |
| Development tier, owner | 2 bytes | Tier 1, Teal Concord |

About 300 bytes per province, so roughly 60 KB for a 200-province campaign.

### How the generator uses it

1. **Craters and scorched ground** are scattered along the front axis, as many as the heat says, from the province's seed. They land in the right place without being saved one by one.
2. **Old battlefield trait.** Above a heat threshold the province gets it: decorative hulks and junk along the front axis. **These are picked clean:** scenery only, with no salvage, so Hive, Lodestar and Leviathan gain nothing from them. Scrap doctrines eat only what dies in the current battle.
3. **Fortifications** are placed again near their remembered spots, snapped to valid ground. They crumble after a few turns unless the owner holds a fort there.
4. **Towns** start with their remembered share of buildings in ruins, rebuilding over turns, and their grudges intact.
5. **Landmark hulks** sit where the front axis says, as named props that the chronicle can point at.

The generator changing later doesn't break this: memory says what kind of scars a province has, not where every cell was.

## Engine changes and PR order

Every piece below is a setting on ordinary battles first, so it can be built, sim-tested and watched before any campaign screen exists. With each one switched off, battles must stay identical to main (the "Same battles as main" check).

1. **Map size apart from sides.** Pick any size for any number of sides. Small, and useful on its own (your largest-map ask).
2. **Uneven bases.** A base tier per side (frontier to capital) and camp tiers placed at a chosen map edge, as settings with URL keys, so sims and the setup screen can use them.
3. **Per-side overrides.** A side can patch unit and weapon stats, add a mount or weapon, set a behaviour flag, or add a unit to its production list. Groundwork for techs, attachments and the garage.
4. **Strength and withdrawal.** Optional strength pools per side, cost per unit, refunds at the end, the Commander's withdrawal decision with a rearguard, a withdraw button, and battle outcomes beyond "base razed".
5. **Taller land and cliffs.** A higher height limit and impassable cliff edges in the nav grid, with the Commander and engineers treating cliffs as walls.
6. **Generation styles,** one at a time, starting with river valley and ridge line (they use existing water and bridge code most).
7. **Province memory to map.** Craters along a front axis, picked-clean hulks, re-placed fortifications, ruined towns, landmark hulks.
8. **The generator itself:** a pure function from a province and its armies to battle settings, plus a "roll a province" option for single battles that exercises all of the above.

Items 1 to 4 are the core; 5 to 7 can run alongside campaign map work.

## Balance and testing

The existing sims tools cover nearly everything; the new part is a few target numbers for uneven bases.

- **Uneven bases** get a sweep of camp tier against defender tier across the roster (the --sweep and --latin tools from #37). Proposed targets, to agree before tuning: Full camp against tier 2 is about 50% by construction; Standard against tier 2 about 35 to 40%; Light against tier 2 about 15 to 25%; Full against a capital about 20 to 30%, so capitals need allies, techs or several attacks.
- **Withdrawal** is measured by how often it fires, how long the rearguard lasts, and how much strength comes back. The moments list and screenshot pairs (#73) check that it reads well on screen.
- **Province memory** is checked by eye: screenshots of the same province at heat levels low, medium and high (npm run shot).
- **Per-side overrides** need a test that a battle with an empty override matches main exactly.
- **Later:** campaign sims (whole campaigns on AI) once the map exists.
- **Where it runs:** long sweeps on your PC through Remote Control, as for the roster passes, once usage allows.

## Open questions

- [ ] **Withdrawal over "runs dry"?** Recommended: the Commander withdraws when the pool is spent and the battle isn't nearly won; you can order it too, for free.
- [ ] **Uneven-base targets:** do the proposed win rates (Standard 35 to 40%, Light 15 to 25%, Full against a capital 20 to 30%) match how hard you want invasions to be?
- [ ] **Defender's home reserve:** should an undefended province spend the nation's reserve, or fight with a fixed garrison that costs nothing?
- [ ] **Old battlefields:** picked-clean scenery with no salvage, as proposed, or a small, equal salvage amount every doctrine can see?
- [ ] **Attachments:** a few units in the opening army, or also a slow allied production building in Full camps?
- [ ] **Map size first?** It is small and useful today; I'd start there when usage allows.

## Sources

- [Campaign Mode Design Doc](campaign-mode.md), C5, C7, C9, C10, C17, C31 to C38, and your calls of 2026-11-25 and 2026-11-26
- Main at 260c6bf: map sizing in settings.ts (maps grow with side count up to 3x), battlefield defaults (cell size 1.5, maximum height 9)
