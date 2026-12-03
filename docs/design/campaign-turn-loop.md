# Campaign Map and Turn Loop Plan

> **Status (2026-12-02):** Phase 1 of the campaign. **PRs 1 to 7 are built** (code comments cite them as "campaign plan, PR N"). PR 8, background real sims in the app, is not: campaign turns are quick-resolved and a watched battle doesn't feed back into the campaign. The economy numbers here were starting values and have since been tuned (diminishing industry, capitulation, a reserve cap that grows with the empire); the code in `src/campaign/` has the current ones.
>
> Imported from the owner's design docs on 2026-12-02. "You" in this doc is the project owner; the author is a Claude session. Decisions recorded here are the owner's.

Nov 29, 2026 · @Jbt

## Summary

The next stage is a campaign that plays itself: nations on a province map take turns, every attack becomes a battle through the battle generator, and the results change the map. Nobody plays a nation. You watch, and later a person can take any nation's seat without the engine changing.

This is Phase 1 of the [Campaign Mode Design Doc](campaign-mode.md) ("a playable map"), with the player taken out, as you asked on 2026-11-28. It covers C1 to C4, C6, C18 to C21, C23, C24, C27 and C38 at their simplest. It leaves for later: research beyond the 4 test techs (C12), veterans and aces (C11), diplomacy and vassals (C13, C14), bosses (C15), Favour (C25), grand battles (C28) and any human seat.

**Three rules make it multiplayer-ready without building multiplayer:**

1. The campaign changes only through **orders**, which are plain data. An AI and a person send the same orders.
2. **Resolving a turn is deterministic**: the same state and the same orders give the same next state, battles included (the battle sim has been deterministic since #44).
3. The engine **never reaches into an AI**. It hands each nation a view of the world and gets orders back.

The first milestone is small on purpose: a 12-province test map with three nations, run headless from the command line, start to finish, in under a minute with quick-resolve. The Long Coast and the map screen come after the loop works.

## Where the battle generator leaves us

The way in is done; the way back is not. PRs #125 to #127 turn a province and its armies into a battle. Nothing yet turns a finished battle back into a changed province.

| Direction | What exists | What this stage adds |
| --- | --- | --- |
| Campaign to battle | `generateBattle(request)` (#127): biome, traits, bases, camps, edges, pools, supply, scars | Building the request from campaign state: which armies, which edges, the reserve |
| Battle to campaign | `Outcome` (winner, how it ended) and the strength report per side (#125): spent, kept, lost, left, withdrew | `aftermath(request, result)`: owner, army strengths, retreats, development, memory |
| Memory | Scars drawn from memory (#126) | Memory written from the battle: heat from what was destroyed, the front line, supers lost as landmarks, towns ruined |

So the first PR of this stage is the aftermath function, with the battle result carrying the few extra numbers memory needs (destroyed share, where the fighting centred, supers lost). It is pure and testable on its own, like the generator.

## Campaign state

The whole campaign is one JSON object, so a save is the state itself. Provinces reuse the `Province` type from #127 unchanged, so the generator needs no adapter.

| Part | Holds | Size |
| --- | --- | --- |
| `Campaign` | version, campaign seed, turn, map id, settings (win condition, turn limit, attacks per nation per turn) | tiny |
| `provinces` | the #127 `Province`: owner, band, features, development, capital, memory, its own battlefield seed; plus `home` development (what it recovers to) | about 300 bytes each |
| `links` | pairs of province ids, each `land`, `sea`, `rail` or `river` | 20 bytes each |
| `nations` | the #127 `Nation` (doctrine, style, techs, colour) plus capital, reserve, industry stock, alive | about 200 bytes each |
| `armies` | id, nation, province, strength in full armies, stance, supplied, `cameFrom` (for retreats) | about 80 bytes each |
| `log` | one record per turn: orders given, battles fought (their request and result), changes made | grows; can be trimmed |

The Long Coast at about 170 provinces comes to roughly 60 KB without the log, small enough for browser storage and for a link to a whole campaign later.

**Determinism.** Every random choice draws from a stream named by the campaign seed, the turn and what it is for (`turn 12: nation n3 orders`, `turn 12: province p40 battle`). Battle seeds come from the province's own seed plus the turn. So a campaign is fully described by its starting state plus every turn's orders, which is what replays, saves and multiplayer all need. A test runs a campaign twice and checks the two final states hash the same.

## The map

Two maps, in this order: a tiny test map to build the loop on, then The Long Coast, your favourite from the continent page.

**The Strait (test map).** 12 provinces, 3 nations of 4 provinces each, with a sea strait and one land bridge between two of them. Hand-written in a few dozen lines. Every test and every quick campaign sim runs on it, because a full campaign there takes seconds with quick-resolve.

**The Long Coast.** The continent page already places 42 nations on it (frost in the west through the industrial heartland to the desert in the east, energy plateau in the north, navies on the south coast). To make provinces:

1. Scatter 3 to 6 province centres inside each nation's cell (more for big nations), relaxed so they spread evenly. About 170 provinces in all.
2. Voronoi cells give the borders. Neighbouring cells are `land` links; coastal provinces close across water get `sea` links.
3. Each province takes its nation's terrain band, with neighbouring bands bleeding in near borders, so a frost nation's southern province can be forest.
4. Features: a capital per nation; rail along the main corridors; a `pass` where highland meets lowland; a `bridge` where a river crosses a border; oil, ruins, groves and so on by band.
5. **Generated once, then committed** as a data file, and hand-tweaked where it reads wrong. The map stays fixed between runs (C1); randomness comes from battlefields and techs.

**Stand-in nations.** 22 doctrines are built today; the other nations borrow the closest built doctrine under their own name and colour, as the campaign doc planned. A nation's doctrine swaps to its real one when that doctrine ships, with no change to the map.

**The map screen (C23)** comes after the loop works: province polygons coloured by owner, army tokens with their strength, fronts drawn where hostile provinces touch, this turn's battles marked. Clicking a battle opens it in the battle view from its settings, so any battle can be watched, live or after the fact.

## The turn

Turns are simultaneous (C2): every nation gives its orders, then the engine resolves them all together. One turn is a season of the war.

*(Diagram in the original: the turn loop · 6 phases. Not exported.)*

Orders are the only input; everything else in the loop is the engine.

1. **Upkeep.** Provinces yield industry; supply is traced from each capital; development climbs back a step every 4 turns towards the province's home level; heat fades by a fifth; armies in supply are reinforced from the reserve.
2. **Orders.** Each nation's decision-maker gets its view and returns orders: move an army, attack a neighbour, set a stance, raise an army, merge two armies, pick research. The engine checks every order and drops illegal ones, the same for AI and people.
3. **Movement in steps (C38).** Every army steps one border at a time, all together. An army stepping next to an enemy army stops there (zone of control). Two armies swapping provinces meet at the border. Reactions then resolve in a fixed order: holds, screens, advances.
4. **Battles.** Each contested province becomes one `BattleRequest`: every attacker there on one team, the stationed army or the home reserve defending, edges from where each army came from. The generator makes the settings; the battle is simulated or quick-resolved (next sections).
5. **Aftermath.** The winner holds or takes the province. Armies keep what they had left plus the refund for survivors; a withdrawing army falls back to the province it came from. A taken province loses a development level (two if the base was razed). Memory is written.
6. **Report (C24).** A few lines per battle and per changed border, each battle with its link.

**Battles per turn.** A cap on attacks per nation per turn keeps turns short and is the difficulty lever you suggested: a nation that fights more also earns more research. Start at 1 attack per nation per turn; the Strait's 3 nations then fight at most 3 battles a turn, the Long Coast's 42 at most 42.

## Who decides

Every nation has a seat, and a seat holds a decision-maker: one function from a view of the world to a list of orders. Today every seat holds the strategic AI.

```ts
interface DecisionMaker {
  orders(view: NationView, rng: Rng): Order[];
}
```

- **The view** is the campaign state as that nation may see it. For now it is everything (perfect information, your call on C24). Fog of war or spies later is only a different filter, with no change to any AI.
- **Orders** are small JSON: `{type: 'move', army, to}`, `{type: 'attack', army, province}`, `{type: 'stance', army, stance}`, `{type: 'raise', province}`, `{type: 'merge', armies}`, `{type: 'research', tech}`. The engine validates them, so a buggy AI can't cheat by accident.
- **The AI's randomness** comes from its own stream (campaign seed, turn, nation), so an all-AI campaign replays exactly.

**The strategic AI, first version (C20).** A scorer, not a planner, in the spirit of the battle Commander:

1. Score every border: own strength near it against the enemy's, the ground's band, and this doctrine's win rate against that enemy on that ground (from the sims database, starting with the 22-doctrine balance runs).
2. Score goals: take a weak neighbour's border province, defend a threatened one, go for an exposed capital. Keep out of bad matchups (a Tidewater nation doesn't push inland into Armour).
3. Hand armies to the best goals, nearest first; leave the rest screening the border, and hold the capital.
4. Style colours the weights: aggressive attacks at worse odds, careful holds more, raiders go for weak and far provinces.

**Multiplayer, kept possible but not built.** Because orders are the only input and resolution is deterministic, a human seat just sends orders from the map screen. A remote human sends the same orders over the network, a few hundred bytes a turn. Simultaneous turns suit this: everyone plans at once, with a turn timer. One person can hold several seats (your idea from 2026-11-26). The hard parts later are a host that runs the battles and shares their results, and keeping hidden information hidden; neither touches the engine.

**When a person commands in battle** (your note of 2026-11-29). Rally, attack, retreat and interventions such as airstrikes are inputs the sim can't predict. They keep a battle replayable if each one is logged with the tick it happened on: the battle is then its settings plus that command list, and the turn report keeps the list. What they do break is player-against-player battles, which would need either no commands between players or real synchronous netcode. That is later work.

## Fighting the battles

Every battle in a campaign you watch is really simulated (your call on C6). Quick-resolve exists for testing and tuning, where hundreds of whole campaigns must run.

| Resolver | Cost per battle | Used for |
| --- | --- | --- |
| Real sim, in background workers | about 1 minute per worker on your PC (504 battles in 49 minutes on 11 workers); 24 rolled provinces took 3.4 minutes on 3 cloud workers | campaigns you watch; spot checks of quick-resolve |
| Quick-resolve | well under a millisecond | campaign sims and tests; slow machines |

**What a turn costs with real sims.** The Long Coast at 1 attack per nation is up to 42 battles a turn: about 4 minutes on your PC's 11 workers, which fits inside one battle you watch. A 100-turn campaign is then about 7 hours of background sims, fine for a campaign that runs while you watch, too slow for tuning. So campaign tuning runs on quick-resolve, then a few whole campaigns run real sims overnight to check the two agree.

**Quick-resolve** returns the same shape as a real battle (winner, how it ended, the strength report, and memory numbers), so the aftermath can't tell them apart. It starts simple: win chance from the strength ratio, base tier against camp, and the doctrine matchup on that band, with strength spent drawn around the sims' averages. It is calibrated from province-scenario sims (the opt-in `province` scenario from #127 already logs every input it needs) and re-checked on every balance pass.

**Where real sims run.** In Node, the sims script's worker pool (the same one that ran 504 battles). In the browser and desktop app, the existing sim worker (`simWorker.ts`) can run several at once while the battle you watch plays. Every battle is deterministic from its settings, so the turn report's link opens any of them afterwards, from the start or from a minute.

## Economy, supply and recovery

One resource, industry, and it only turns into strength (C19). Every number below is a starting guess for the campaign sims to tune, not a balance claim.

| Rule | Starting value | Why |
| --- | --- | --- |
| Industry per province | 1, 2, 3, 3, 5 by development (frontier to capital); +1 for oil or rail | a heartland of 4 developed provinces makes about 12 a turn |
| Industry into reserve | 6 industry buys 1 full army | regains about one battle's losses every 2 to 3 turns (a side spends 3 to 8 armies a battle and keeps about a tenth) |
| Reserve cap | 10 full armies | stops a quiet nation from banking a doom stack |
| Raise an army | from the reserve, in a supplied province of development 2 or more | armies start in the heartland, not on the border |
| Reinforce | +1 army a turn from the reserve to each supplied army, up to 8 | a beaten army can come back if it is in supply |
| Supply (C18) | traced from the capital through own provinces | cut off: no reinforcement, and 0.75 build rate in battle (#127) |
| Recovery | development +1 every 4 turns, up to the province's home level; heat fades by a fifth a turn | old battlefields cool, taken provinces rebuild |
| Capital lost | industry halved until a new capital is named, 3 turns later | the doc's rump nations (C4) |
| Research | 1 point per battle fought, 2 if won; never from territory | your call on C19: research mustn't snowball with land |

The defender's home reserve (#127's `reserve`) is this same national reserve: a battle in a province with no army spends it, so a nation stretched thin across many attacks runs out of defence at home.

## Winning, and the campaign as a test harness

The default win is small (your call on C4): hold half the provinces, or every capital but your own, by a turn limit (60 on the Strait, 150 on the Long Coast). Full conquest is a setting. A nation is out when it has no provinces and no armies.

An all-AI campaign is the main test tool for this stage, the way 1v1 sims were for battles:

```
node scripts/campaign.mjs --map strait --campaigns 200 --resolve quick
```

It reports what a campaign-level balance pass needs:

- **Length:** turns to a winner, and how many hit the turn limit.
- **Who wins:** by doctrine and by starting position, so a strong corner shows up like a strong doctrine.
- **Snowball:** how fast the leader's share of provinces grows once ahead. A campaign that is decided by turn 10 is as broken as one that never ends.
- **Tempo:** battles per turn, attacks that went ahead against bad odds, armies that sat idle.
- **Invariants,** checked every turn: every province has one owner, no army is in two places, no strength is negative, and the same seed gives the same final hash.

The same script with `--resolve real` runs a handful of campaigns with real battles, on your PC, to check quick-resolve against the real thing.

## PR order

Eight PRs, stacked like the generator's, each usable or testable on its own. The loop works headless after PR 4; you can watch it after PR 7.

1. **Aftermath.** `aftermath(request, result)` and the extra battle numbers memory needs. Pure, with tests: a won assault changes the owner and drops development, a withdrawal falls back, memory grows.
2. **Campaign state and the Strait.** The types, the 12-province test map, save and load, the determinism hash.
3. **The turn engine.** Upkeep, order checking, movement in steps with zones of control and stances, battles through a stand-in resolver, aftermath, report lines. A test campaign with scripted orders.
4. **The strategic AI and campaign sims.** The scorer from "Who decides", plus `scripts/campaign.mjs`. The first runs of 200 Strait campaigns, with quick-resolve.
5. **Quick-resolve, calibrated.** Fitted from a province-scenario sweep (on your PC), then checked against a few real-sim Strait campaigns.
6. **The Long Coast.** Provinces generated from the continent page, committed as data, with stand-in nations. Campaign sims on it.
7. **The map screen.** Watch a campaign turn by turn: owners, armies, fronts, battle markers, the turn report, click a battle to watch it.
8. **Background real sims in the app.** Several battles in sim workers while you watch one, so a watched campaign is all real battles.

After that, in the campaign doc's order: research picks and the tech trees, veterans and aces, diplomacy, bosses, Favour, and a human seat.

## Open questions

You agreed to all of these on 2026-11-29. Your notes sit under the ones you commented on.

- [x] **Attacks per nation per turn:** start at 1, as a setting. More makes the map move faster but multiplies sim time and the AI's mistakes.

  Agreed: the safest and most balanced for testing; it may even want tuning down later so the map doesn't change too fast.
- [x] **Armies per province:** at most 2 of one nation; more must merge.
- [x] **Several attackers on one province:** one battle, all on one team. Allies attacking together waits for diplomacy.
- [x] **Where a beaten attacker goes:** back to the province it came from; if that has fallen too, to the nearest own province; with none, it is lost.
- [x] **The Strait before the Long Coast:** yes.

  Agreed: the Long Coast has many nations whose doctrines aren't in the game yet.
- [x] **Generated-then-committed Long Coast** rather than drawn by hand.
- [x] **Stand-ins:** the closest built doctrine under the nation's own name and colour, swapped for the real one when it ships.
- [x] **Real sims in tuning runs:** no; quick-resolve for tuning, real sims to check it and for campaigns you watch.
- [x] **Multiplayer:** keep it possible and build none of it in this stage.

## Sources

- [Campaign Mode Design Doc](campaign-mode.md): C1 to C38 and your calls of 2026-11-26
- [Battle Generator Design](battle-generator.md): steps 1 to 8, finished by PRs #123 to #127
- [The Continent](continent-atlas.md): The Long Coast's nations and layout
