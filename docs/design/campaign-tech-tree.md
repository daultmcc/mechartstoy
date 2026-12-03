Companion to the [Continent Atlas](continent-atlas.md) and the [Campaign Mode Design Doc](campaign-mode.md) (C12 to C15) · round 10, 2026-11-28

# Campaign Tech Tree

> **Status (2026-12-02):** **Design in progress, not built.** The tree was still being iterated in rounds when this was exported (round 12 of an interactive page with star ratings, so several tables came through empty). In code there are only four common techs and a stand-in ladder of stat techs (`src/game/techs.ts`), built on per-side overrides (`src/game/overrides.ts`).
>
> Imported from the owner's design docs on 2026-12-02. "You" in this doc is the project owner; the author is a Claude session. Decisions recorded here are the owner's.

Each nation researches its own tree, and its upgrades apply to every army it fields. Separately, nations lend each other units, weapons and parts through the **exchange**, which now costs something. An army carries three **kit** slots for loans and garage designs, so two armies of one nation can fight differently.

**37 + 17** nation trees, plus wave 5 doctrine trees

**10** common branches, with production and cap tiers

**10** bosses spread over size and reach

**14 · 17** campaign events · doctrine ideas



### Celeste Dominion researches

**Rime tree**Slow thaw · Heavy ice bridges · Rime armour · Ice wall projector (new unit) · Shard lance (fork) · Glacier: ice spikes (super fork)

**Common branches**Vehicle lines I · Gas masks · Workshop (garage)

Upgrades: every Rime army gets these, with no slots used.


### Kit it can choose from

**Loans from the exchange**Hover skirts (a swap with Tidewater, one of its two treaties) · Flame troopers (from a taken Ember province, no treaty needed)

**Garage designs**“Floe skimmer”: light hull, hover skirts, frost gun · “Rimebreaker”: climbing legs, shard gun

Kit: the nation holds all of it; each army fields three.


#### Army of the North Shore coast, wet maps

*design*Floe skimmer

*loan*Hover skirts on freezer trucks

*design*Rimebreaker

Freezes the shallows, then crosses them where Tidewater can’t follow.

#### Army of the High Pass mountains, cliffs

*design*Rimebreaker

*loan*Flame troopers

*empty*Saved for a third loan

Climbs over the pass defences. The flame troopers burn out Verdant thickets.

## What round 12 changed

Built from your notes on round 11. Each [boss](#bosses) now keeps only the units you picked, and the rest of its army is borrowed from the doctrines round it, named in its retinue.

- **Boss rosters:** for example, Nomad’s crawlers now stamp out the Ironclad’s cheap tanks, the Throne’s deep walkers rise out of the water, the Undefeated’s knights are Sabre’s and its cavalry Slipstream’s lance sleds, and the Wild Hunt’s beasts come from Serum and its flushers from Howl. Deep walkers and Rotor walkers replace the Diving bells and Beacon teams rewards.
- **Reasons:** every guess you said was right now has its check mark, including the ten from round 7 that I had missed, and your own reasons replace mine where you gave them.

- **Doctrines:** Chrome’s super is the Mastermind, a big agrav saucer with a glass dome (its forks keep your stars). The Comet is now slow and ploughs through. The Keystone holds six links and fires back the hits the chain soaks. Recoil loses its field guns, Kiln its common tanks, and Tether gets a full tree.
- **Low picks:** every 1 and 2 star pick from round 11 is replaced. Minefield had the most, and Skycrane’s Dead drop moves up to be its signature.

## The exchange: loans between nations

Every doctrine has a short loan list, shown under each tree below. A loan is a unit, a weapon or part for the garage, a chassis, or a building. Nobody researches a loan. You get one from the nation that owns it:

| Way | What you give | Uses a treaty? |
| --- | --- | --- |
| Swap | One of your own loans, to an ally | Yes, on both sides |
| Duty | An army that fights in one of the lender’s battles | Yes |
| Conquest | Nothing: you hold a province of theirs with a workshop or foundry | No, but lose the province and you lose the loan |
| Vassal | A suzerain and its vassal lend to each other freely | No |

### Who lends what, after the audit

- Common to everyone, so never loaned: flak tank, scout copter, battle tank, rocket truck.
- Shared by two doctrines already (strider, jet, light tank): either owner can lend it.
- Armour lends the Lancer, the one signature unit on any loan list, since it has nothing else of its own.
- Strike jets and missile boats are now Air and water techs any nation can research.

### What a loan costs

- **Treaties.** Each nation can keep two loan agreements at a time. Treaty office in Logistics adds a third. This is the main brake on swapping everything.
- **A price to sign,** paid once in strength: more for a unit, less for a part or chassis.
- **Upkeep,** a small strength cost each turn per active treaty. It’s a dial, set low to start, so sims can show whether it’s needed on top of the treaty cap.
- **War ends it.** If lender and borrower go to war, their treaties end and loaned units stop being built.

### In battle

A loaned unit joins the army’s production list and is built at its own factories, like any other unit. Loaned units may fill at most a quarter of the army’s cap, so the doctrine’s own core always leads.

### Kit slots

A nation holds many loans and designs, and each army fields three. You change kit between turns, in supplied territory. The AI picks kit from the sims database against the doctrine it expects to meet.

## Where research comes from

One number, “lessons”, earned in battle. It never comes from provinces, so a big empire doesn’t research faster.

| Source | How much | Why |
| --- | --- | --- |
| A battle fought | Scaled by the strength both sides spent, capped per turn | Big battles teach more, but farming small fights doesn’t pay |
| Losing it | A quarter more than the winner (settled to start) | A slight rubber band |
| The capital | A small flat trickle each turn | Even a nation at peace moves forward |
| Diffusion | A quarter off a common-branch tech two neighbours already own | Stragglers catch up |
| Cost of the next tech | Rises with every tech owned | Slows the late game |
| Budget | Enough over a full campaign to finish your own tree, and more if you go on after more bosses | Your call: finishing should be possible |
| Breakthrough | Free pick from two, after a boss or a capital | The only random offer in the tree |

## The garage: custom units from parts you own

A design is a chassis, weapons on its hardpoints, at most one system, and an armour part. Parts come from your own roster and from loans. The design becomes a new unit for that nation only. It builds on the per-side overrides from the battle generator, the mount points from #61 and the multi-weapon units from #66.

| Piece | Where it comes from | Rule |
| --- | --- | --- |
| Chassis | Your own vehicles and walkers (not supers), generic hulls, loaned chassis | Light 1 hardpoint, medium 2, heavy 3 |
| Weapons | Your own, plus loaned weapons | One per hardpoint |
| System | Dome emitter, smoke launchers, jammer, spotter mast, point-defence laser, synchroniser | One per design (Prototype allows two) |
| Armour | Composite plating, spaced armour, scrap armour, or hover skirts | One; hover skirts take this slot |

### What a design costs

Strength, build time and cap all rise with each part. The price comes from one formula fitted to the existing units, checked by one rule: a design that copies an existing unit must cost what that unit costs.

### Limits

- Two designs per nation, more with Design bureau.
- Built at a workshop: one per base, and a Full camp gets one.
- Supers are never customised; their forks are how they change.
- Each design is named by the identity generator, like “Ember-pattern Lancer”.

## Nation trees

Every nation has at least nine picks: three general upgrades at tier I; a general upgrade, a new unit and a fork at tier II; a super fork, a plain capstone and a **signature capstone** at tier III. Under each tree are more ideas that didn’t make it, its loans, and its weakest matchup in the current sims. Nations marked “idea” aren’t built yet, so they have no sims behind them. Trees marked “wave 5” belong to the doctrine ideas you accepted. Where a tier was all three-star picks, it now has a fourth.

Tags: **part** changes a model, **weapon** changes a gun, **unit** adds to the production list, **stat** is a number with no new look, **trade** is a behaviour that comes with a cost or a number.

## Behaviours that should just be default

These were techs in round 1. An army shouldn’t be dumb until it buys them, so they belong in the base game, campaign or not. Gun hunts already work for everyone, and hull-down would look awkward, so both are off the list. Rate these by how much you want each as its own small PR.

| Behaviour | What every army would do | Rating |
| --- | --- | --- |

## Common branches

Any nation can research these. The arm branches open with plain production and cap steps, which are dull but steady picks for a nation whose own tree doesn’t fit the war it’s in. Pivot gets Transformations cheaper and can go deeper.

## Balance guards

| Flag | Rule that handles it |
| --- | --- |
| Every nation swapping for everything | Two treaties per nation, a price to sign, an upkeep dial, and the quarter-of-cap limit. |
| Aegis domes plus Lumen point defence closed the artillery loop | One screen per army: domes, point defence, shield walls and the shield walker are all screens. |
| Hover skirts too strong on the Long Coast | A garage part that takes the armour slot and costs one more cap. |
| Research scaling with land snowballs | Research from battles, with rising costs. |
| Production and cap tiers stacking with doctrine bonuses | Each step is 10%, and the cap steps come after a speed step, so they can’t be rushed. |
| Techs could swamp the base roster’s balance | Every tech gets a one-tech-against-none sim (below). |

### How techs get tested

Every tech gets a one-tech-against-none mirror sim on the usual map mix. Target gains, as a first guess to tune once we can test: tier I about 2 to 4 points of win rate, tier II about 4 to 6, tier III about 6 to 9. The two sides of a fork should land within 3 points of each other. A nation with its whole tree against one with none should win about 70%, never 95%.

### Battle balance stays first

Each tree has one pick aimed at its worst matchup. That doesn’t replace fixing the base roster. The Armour, Raiders and Legion triangle should be fixed there first, and the trees can sharpen it after.

## Bosses by formula

Every boss is also a doctrine that works in sandbox on any map, the way Leviathan already does. In a campaign its phases are separate battles in different provinces. Retinues now borrow their world’s units, so each boss is the centre of a shared look.

1. **A real doctrine.** A retinue with a base and production, and the boss as its super. It plays in sandbox on any map size and type.
2. **An answer to everything.** It covers ground, air, infantry and armour, with at least three damage tags.
3. **One adaptive rule.** It reads the battle and changes what it does against what you brought, slowly and with a visible tell, so a mixed army does better than a single counter.
4. **A centrepiece that changes.** It grows, swaps modes, or loses parts.
5. **Phases are battles.** In a campaign, a boss takes three battles in three provinces, each with different ground and a different stage of the boss.
6. **Its own square.** Few, medium or many units, at short, medium or long reach. A new boss should take an empty square, or play very differently from the one already there.
7. **A campaign footprint.** It moves, grows or changes provinces between turns, and gets stronger with the turn number.

### Where the ten sit

Two share a square: the Ironclad and the Overseer are both many at medium reach, but one is a factory ship and the other a drone cloud that learns your weapons. The six added in the campaign rounds are in the accent colour.

### The ten bosses

Each sheet says what you see when it adapts and how to beat it, and lists three techs you can win by conquering it. The note at the bottom says what changed in recent rounds.

## Events

As you put it, a campaign event and a map event are the same thing. Each is forecast a turn or two ahead, comes about once every sixteen turns, lasts four to eight turns over a region, and changes the battles fought there, so you can steer round it or pick your fights in it. In sandbox, each one is a battle setting, like the map traits. Fire season, Spring tides and Hard freeze are new, built on the wildfire, tide and frozen-lake features you already have.

## Doctrine ideas

All of them work in sandbox on any map, and each has counterplay that other doctrines already have. Timberline and Shunt are struck this round, and Kiln is reworked. Every card now has a “More detail” section with its base, how a battle goes, tree seeds and campaign place.

| Gap | Who covers it today | Filled by |
| --- | --- | --- |

### Struck so far

| Struck | Why |
| --- | --- |

## Set aside and favourites

Ideas you rate one or two stars land here, so they stay around for comparison, each with the reason it was set aside: **You said** is your reason, **My guess** is mine, and a **★** after it means you’ve checked it. Five-star ideas are listed too. Ratings are saved with the page, so I can read them back and use them in the next round.

### Set aside (one or two stars)

### Favourites (five stars)

## Questions for round 13

A few on what changed most. A quick “yes”, “no” or “depends” is plenty.

No sims behind any number on this page. Gains, costs and slot counts are starting points for the tech sims.