# Campaign mode

The campaign is one long war on a province map. Nations take simultaneous
turns, every attack becomes a real battle built from the campaign's state,
and each battle's result changes the map. **It is the project's current
goal** (see [../vision.md](../vision.md)). Today it runs as an all-AI
campaign you watch. A human seat, the tech tree and most of the deeper
features are designed but not built.

The design is in [../design/](../design/README.md):
[campaign-mode.md](../design/campaign-mode.md) is the master design
(features C1 to C38), [campaign-turn-loop.md](../design/campaign-turn-loop.md)
the plan that built the current loop ("campaign plan, PR N" in comments),
and [battle-generator.md](../design/battle-generator.md) how a province
becomes a battle ("battle generator, step N").

## The loop

```
             orders (plain JSON, from each nation's seat)
                   │
  Campaign ──► playTurn (turn.ts) ──► BattleRequest per contested province
  (state.ts)        ▲                        │
                    │                        ▼
                    │            resolver: quickResolve (quick.ts)
                    │                  or  fightBattle (report.ts)
                    │                        │   └─ generateBattle (generator.ts)
                    │                        │        → BattleSettings → a normal battle
                    │                        ▼
                    └──── aftermath (aftermath.ts) ◄── BattleReport (report.ts)
```

1. **Upkeep**: supply traced from each capital, industry into the
   reserve, supplied armies reinforced, development rebuilding, heat
   fading, a new capital after one falls.
2. **Orders**: every nation's `DecisionMaker` gets a `NationView` and
   returns orders; `checkOrders` drops illegal ones.
3. **Stances, research, merges, new armies, then movement** one border at
   a time, with zones of control (C38).
4. **Battles**: each contested province is one `BattleRequest`, resolved
   by quick-resolve or a real battle, then its aftermath is applied.
5. **Report**, and the winner if there is one.

Battle side: `generateBattle` turns a request into ordinary
`BattleSettings` (biome, traits, base tiers and camps, map edges, strength
pools, per-side techs, supply, scars from province memory). The battle then
runs exactly like any other. **The anchor:** a full-strength attack on an
ordinary (developed) province with nothing remembered is today's standard
battle, two standard bases. That's what keeps single-battle balance work
meaningful for the campaign.

## Rules the campaign code keeps

- **Orders are the only input.** An AI and a person send the same orders,
  so a seat can change hands (or go over a network later) without the
  engine changing. The engine never reaches into an AI.
- **Deterministic.** Every random number comes from a stream named by the
  campaign seed and what it's for (`stream` in `state.ts`). Same state, same
  orders, same resolver: same next turn. A save is just map, seed and turns
  played (`session.ts`); loading replays them.
- **Pure functions at the seams.** `generateBattle`, `aftermath`,
  `quickResolve` and `checkOrders` take data and return data. Test them
  directly.
- **Quick-resolve and real battles return the same `BattleReport`**, so
  `aftermath` can't tell them apart. Keep it that way.
- **Province memory, not saved maps.** A province keeps a few hundred
  bytes (heat, front axis, forts, ruined towns, grudges, landmark hulks),
  and the generator rebuilds the look of past fighting on a fresh map.
  Battlefields are never saved.
- **Battle-side levers are settings.** Base tiers, pools, overrides and
  scars are ordinary battle settings that do nothing when unset, so
  single battles stay identical to main.

## Where the code is

| File | What it does |
| --- | --- |
| `campaign/state.ts` | The whole campaign as one JSON object: provinces, links, nations, armies, settings, log; `newCampaign`, `stream`, helpers |
| `campaign/province.ts` | `Province`, `Nation`, `BattleArmy`, `BattleRequest`, province memory types |
| `campaign/orders.ts` | Order types and `checkOrders`; tech costs |
| `campaign/turn.ts` | `playTurn`: the turn engine; `DecisionMaker` and `Resolver` types |
| `campaign/ai.ts` | The strategic AI: a scorer over provinces and attacks, styled per nation |
| `campaign/generator.ts` | `generateBattle`: province and armies → battle settings |
| `campaign/borders.ts` | The country between two provinces (pass, river, strait…), which sets the battle's ground |
| `campaign/report.ts` | `BattleReport`; `recordBattle` and `fightBattle` for real battles |
| `campaign/quick.ts` | Quick-resolve and its fitted numbers (`QUICK`) |
| `campaign/matchups.ts` | Doctrine-against-doctrine edges by ground (empty until measured) |
| `campaign/aftermath.ts` | What a finished battle changes: owner, armies, development, memory, research |
| `campaign/calibrate.ts` | Fitting quick-resolve to real battles (`npm run calibrate`) |
| `campaign/sims.ts` | All-AI campaigns as a test harness (`npm run campaign`) |
| `campaign/session.ts` | A watched campaign: every turn's state and battle requests, save and load |
| `campaign/roll.ts` | "Roll a province": a made-up province for single battles and tests |
| `campaign/maps/` | Map types; the Strait (12-province test map), the Marches (procedural, committed), the Long Coast (generated from `longCoastSpec.ts`, committed); `generate.ts` and `procedural.ts` make maps from descriptions or seeds |
| `ui/campaignScreen.ts` | The campaign screen: start, play turns, step back, read reports, open any battle to watch |
| `game/baseTiers.ts` | Uneven bases: defender tiers (frontier to capital) and attacker camps |
| `game/pools.ts` | Strength pools: units charged when built, refunded at the end; withdrawal when spent |
| `game/overrides.ts`, `game/techs.ts` | Per-side overrides, and techs as named sets of them |
| `game/scars.ts`, `world/scars.ts` | Province memory put back on the map |

Tests: `aftermath`, `borders`, `calibrate`, `campaignAI`, `campaignMaps`,
`campaignSession`, `campaignState`, `generator`, `turn`, `techLadder`,
`overrides`, `baseTiers`, `scars` in `test/`.

## What's built, by design feature

Against [campaign-mode.md](../design/campaign-mode.md)'s ids. "Partly"
says what's missing.

| Feature | Status |
| --- | --- |
| C1 Continent and provinces | Built: Strait, Marches, Long Coast (stand-in doctrines for unbuilt nations) |
| C2 Simultaneous turns | Built |
| C3 Armies on the map | Partly: strength pools; no tracked units (aces, attachments) |
| C4 Winning and losing | Built: province share by a turn limit, capitulation |
| C5 Kinds of battle | Built: assault, siege, meeting, pass |
| C6 Resolving battles | Partly: quick-resolve for every turn; real battles only in `npm run campaign -- --resolve real` and when you open one to watch, which doesn't feed back (plan PR 8) |
| C7 Battle generator | Built |
| C8 Seeds and reproducibility | Built |
| C9 Army strength, withdrawal | Built |
| C10 Bases and production | Built (base tiers, camps) |
| C11 Veterans, named supers | Not built (fallen supers are remembered as landmarks) |
| C12 Tech tree | Stand-in only: four common techs and a stat ladder ([campaign-tech-tree.md](../design/campaign-tech-tree.md) is still in design) |
| C13, C14 Adoption, diplomacy, vassals | Not built |
| C15 Bosses | Not built (Leviathan exists as a doctrine) |
| C16 Doctrine traits on the map | Not built |
| C17 Provinces that remember | Built (province memory) |
| C18 Supply, C19 Industry | Built |
| C20 Strategic AI | Built, first version |
| C21 Campaign that runs itself | Built (it's the only mode) |
| C23 Map screen, C24 Turn report | Built; no chronicle yet |
| C25 Favour (god powers in a campaign) | Not built |
| C26 Briefing and outro | Not built |
| C27 Saving | Built (browser storage: map, seed, turns) |
| C38 Zones of control and stances | Built |
| Human seat, garage | Not built |

Battlefield variety (C31 to C37) is largely built for single battles too:
terrain styles, outlines, map traits, more biomes, outpost kinds.

## Tuning it

- Campaign balance runs on quick-resolve (`npm run campaign`), checked
  against a few real campaigns. See [../tooling.md](../tooling.md) and
  [balance-testing.md](../design/balance-testing.md).
- **Any battle balance change makes quick-resolve stale.** Refit it
  (`npm run calibrate`, data in `calibration/`) after a change that moves
  how province battles go, and say so in the PR.
- Quick-resolve has measured only Armour, Raiders and Tidewater so far
  (`QUICK.doctrine` in `quick.ts`); every other doctrine counts as even. So
  quick-resolve campaigns say little about doctrine balance until the
  province-battle Latin in [balance-testing.md](../design/balance-testing.md)
  (step 2) is done.
