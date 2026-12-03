# Balance Testing: Experiment Design and Plans

> **Status (2026-12-02):** **The current plan for balance work** (2026-12-01). Step 0 is done and step 1, the Tidewater pass, was in progress when this was written; check the git log for where it stands. The targets table and the balancing loop are the reference for any balance change.
>
> Imported from the owner's design docs on 2026-12-02. "You" in this doc is the project owner; the author is a Claude session. Decisions recorded here are the owner's.

Dec 1, 2026 · @Jbt

## Summary

Yes to both: weighted maps and leave-one-out rounds each answer a question the procedural maps alone can't. Weighted maps show which ground a doctrine wins on. Leave-one-out shows who is next in line once the standout is fixed.

- **Weighted maps** measure each doctrine on each kind of ground (wet, mixed, dry, high, and later close country such as forest and city). That separates "strong everywhere" from "broken on one ground", and it is exactly the table quick-resolve needs.
- **Leave-one-out** costs nothing at the battle level: one-on-one battles don't involve the missing doctrine, so we drop its rows and re-rank. At the campaign level it needs runs with the standout replaced or neutralised. Those runs only mean something once quick-resolve knows every doctrine. Today it knows three.
- **Procedural campaign maps** take the map out of the result: many seeds, doctrines rotated through the seats, and a fairness check per map.
- **Quick-resolve** stays accurate because it is a small model of about 20 numbers. It is fitted to the battles campaigns actually ask for, and it only has to be right on average over a campaign. Techs keep it tractable if each tier has a design value, so we only measure departures from it. Synergies are then found by screening random loadouts, not by testing every pair.

The plan has five steps: Tidewater pass (other thread), then a province-battle Latin so quick-resolve learns every doctrine, then the procedural test bed, then the weighted-ground matrix, then shadow standings to pick the next outlier.

## What we are trying to learn

Fair means different things at each level, so each level gets its own target. A doctrine can be fair in open battles and still win every campaign, as Tidewater shows.

| Level | Question | Target (proposed) |
| --- | --- | --- |
| Open battle, overall | Is any doctrine simply stronger? | Every doctrine 45-55% over all maps |
| Open battle, by ground | Is a doctrine broken on one kind of ground? | 30-70% on each ground. Counters are wanted, blowouts are not |
| Province battle | Does strength and base tier matter as designed? | One full army vs base: frontier ~90%, settled ~70, developed ~50, fortified ~35, capital 20-30 |
| Province battle, by doctrine | Does a doctrine fight above its weight in campaign battles? | Within 0.8-1.25x an even doctrine's weight |
| Campaign | Does any doctrine win too many campaigns? | Each doctrine wins 0.5-2x its fair share (1 in N nations). Loose on purpose: with 10+ doctrines a weaker doctrine doubles as a harder pick, a difficulty choice inside the rules |
| Map | Does a seat on the map win regardless of doctrine? | No seat over 1.5x its fair share with doctrines rotated |

The province-battle row is the one Tidewater breaks today. It fights about 3.2 times as hard as Armour in campaign battles, while its open-battle win rate is close to fair. Province battles reward a fast raze, so tempo doctrines and slow doctrines move in different directions (Sabre 44 to 68%, Raiders 58 to 39% in the 2026-11-30 tempo check).

## The instruments we have

There are four instruments, from expensive and true to cheap and approximate. Real battles are the only ground truth. Everything above them is a model that has to be checked against them.

| Instrument | What it plays | Cost | Answers |
| --- | --- | --- | --- |
| Open battle sims (`npm run sims`, `--latin`, `--maps`) | Full 1v1 or multi-side battles on a map style | ~300 battles per PC hour at half the PC; cloud is slower | Doctrine strength, per map style, behaviour bugs |
| Province battles (`campaign`/`province` scenarios, `npm run calibrate`) | Real battles exactly as a campaign asks for them: tier, stake, camp, border | Same as above, a bit faster (median ~7 min of game time) | Strength and tier targets, doctrine power in campaigns, quick-resolve fit |
| Quick-resolve campaigns | Whole campaigns with every battle resolved by formula | Hundreds of campaigns in minutes, cloud is fine | Campaign winners, pacing, snowballing, map seat effects |
| Real campaigns | Whole campaigns with every battle played | ~25-40 real battles per campaign; ~24 Strait campaigns overnight | Spot checks that quick-resolve campaigns tell the truth |

Rule of thumb: ask each question of the cheapest instrument that can answer it, and confirm a decision one level down. The PC takes runs of over ~10 minutes (shared with the other thread at ~5 workers). The cloud takes probes and anything under ~100 battles.

## Experiment types

Seven designs cover what we need. Most balance passes use the paired design plus one of the others.

### 1. Open Latin (battle level)

Every doctrine plays every other on each map style, seeds rotated. This is the base measurement of doctrine strength. Read it as ratings (see Sample sizes), not raw win rates, so a doctrine isn't flattered by a soft schedule.

### 2. Weighted ground (battle and campaign level)

Force every battle onto one kind of ground, for example all high ground (hills, ridges, canyons) or all close country (dense forest, city). This answers your first question: yes, it pays off. Weighted maps give three things the mixed maps can't:

- **The doctrine by ground matrix.** Today we know it for Tidewater (open battles: wet 81%, dry 52, medium 48, metropolis 33, hilly 29). For everyone else it is buried in averages. A doctrine that is 50% overall can be 80% on hills and 20% in cities. On a hilly campaign map that doctrine runs away, and the average never warns us.
- **Quick-resolve's ground table.** QuickParams.ground holds exactly this matrix. Weighted runs fill it directly instead of untangling it from mixed maps.
- **Campaign stress tests.** A deliberately skewed campaign (an all-highland Marches, a forest-heavy Long Coast) checks that no doctrine runs away when the mix goes wrong. Procedural maps will produce skewed mixes by chance, so we should know the damage in advance.

We need a fifth ground for this: close country (dense forest and city) behaves differently from open mixed ground. Metropolis is already Tidewater's second-worst style. Decided (Jbt, 12-01): close country comes from the first-town-becomes-city option; full Metropolis maps stay for specific situations.

Weighted maps are a diagnostic, not the target. Balance is still judged on realistic mixes; on a single ground only the looser per-ground band applies. Their main use is explaining a result: if a doctrine's campaign edge is bigger than its ground edges add up to, the cause is elsewhere (AI, economy, map seat).

### 3. Leave-one-out and shadow standings

This answers your second question, and it splits by level.

- **Battle level: free.** A Tidewater-versus-Raiders battle tells us nothing about Armour versus Sabre. Drop the standout's rows from the Latin data and re-rank: those are the shadow standings, the doctrine next in line. We should publish them with every balance pass, so the next outlier never surprises us.
- **Campaign level: needs its own runs.** In a campaign the standout changes everything around it. Its neighbours spend their armies on it, and whoever borders it is weakened. Decided (Jbt, 12-01): remove it outright, so those campaigns run with one nation fewer. Putting Armour in its seat would skew the result toward doctrines that happen to do well or badly against Armour.
- **The catch.** Today quick-resolve knows only Armour, Raiders and Tidewater; everyone else counts as even. So "who wins the Long Coast without Tidewater" from quick-resolve alone would measure the map and the AI, not the doctrines. Step 2 of the order of work fixes this.

Two refinements. Repeat it: remove the leader, see who rises, remove that one too, and the order they surface in is a tuning priority list. And read it as where to look next, not a verdict: a doctrine that looks strong only because it preys on the leader sinks once the leader is fixed. Campaigns with random 3-4 doctrine subsets catch those rock-paper-scissors chains.

### 4. Procedural campaign Latin

Many procedural maps (15-25 provinces each), each played with doctrines rotated through the seats, so every doctrine plays every seat. Results split into a doctrine effect and a seat effect. A map whose seat effect is too large is rerolled or fixed, and doctrine standings come from many maps, not one layout. The geography layer (coasts and mountain ranges at the map's edges setting bands and borders) is part of this, so the test maps look like the maps people will play.

### 5. Paired before/after

The same seeds or the same campaign requests, played before and after a change. Only battles whose result flips carry information, so a change shows up in a fraction of the battles an unpaired comparison needs. We used this for borders: the same 120 Marches requests, Tidewater 68 to 53%. Every balance change should be measured this way.

### 6. Tech screening

For the tech tree, see the quick-resolve section: random loadouts first, to measure every tech at once, then paired tests on the few techs and pairs that stand out.

### 7. Tier and stake sweeps

The frontier-to-capital sweep with full camps, already used for PR #135. Rerun it after any change to strength, pools or bases.

**Allies.** Since #135, campaign battles play with Team boost (evenTeams) at 0: a lone defender no longer builds faster against two attackers. Quick-resolve's join factor (an ally adds 19% of its weight) was fitted on battles from before #135, with the boost on, so it is stale. The sweep adds two-army attacks at Team boost 0, 0.3 and 0.5. Proposed targets: two full armies take a developed base about 70-75% of the time (as one nation's double stake does) and a capital about 50%. Pick the boost that lands closest, then refit join.

## Sample sizes and reading results

Size each run to its question: 80 battles settle a coarse question, 400 pin a win rate to about 5 points. The margin on a win rate near 50% shrinks with the square root of the battles, so halving the margin costs four times the battles.

| Battles | 95% margin on a win rate | Good for |
| --- | --- | --- |
| 25 | ±20 points | Spotting a blowout (90% vs 50%) |
| 80 | ±11 | Coarse tuning: is it near 8% or 25%? |
| 100-150 paired | detects a ~10-point change | Before/after on one change |
| 400 | ±5 | One doctrine's overall win rate |
| 1,000 | ±3 | Final check of a pass |

What that costs with our roster of 22 doctrines:

- **One open Latin round** is 231 battles, which is only 21 battles per doctrine (±21 points). Standings need about 5 rounds, around 1,150 battles or 4 PC hours at half the PC.
- **The weighted-ground matrix** at 2 rounds per ground is about 460 battles per ground, about 2,300 for five grounds: two nights on the PC. Each doctrine-ground cell then rests on 42 battles. That is coarse alone, but ratings pool information across cells (below).
- **The province-battle Latin** that teaches quick-resolve every doctrine is about 700 battles (about 60 per doctrine), roughly 2-3 PC hours.

Three reading rules:

1. **Ratings, not raw win rates.** Fit one strength number per doctrine (per ground, for the matrix) to all battles at once, a Bradley-Terry fit, like Elo for a fixed set. A doctrine that drew weak opponents isn't flattered, and every battle informs two ratings. Quick-resolve's doctrine power is the same kind of number, so a rating can go straight into it.
2. **Paired whenever possible.** Same seeds or requests before and after. An unpaired comparison needs about four times the battles to see the same change.
3. **Expect chance outliers.** At ±10 points across 22 doctrines, one or two will land outside 40-60% by chance alone. Act on an outlier when it shows in two independent runs, or when it is outside the band by more than its margin.

## How quick-resolve is calibrated

Quick-resolve is a small formula of about 20 numbers, fitted to real battles drawn from campaigns. It only has to be right on average over a campaign, which is why about 1,500 battles are enough today. Techs will keep it tractable if each one has a design value by tier and synergies are found by screening, not by testing every pair.

### What it computes

Each side gets a weight. For an attacker that is its army strength (levelling off for very large armies), times its camp, supply, techs and its doctrine's power on the ground being fought over. A defender's weight is its army or reserve plus the base's garrison, times the base's tier. Several attackers add up, but each army after the strongest counts for only 19%. Then:

```latex
P(\text{attackers win}) = \frac{A^k}{A^k + D^k}, \quad k = 1
```

With k = 1 this is the same shape as a Bradley-Terry rating: a side twice the weight wins two times in three. Costs (strength each side loses) follow their own fitted rules.

### How the fit works

1. **Play the battles campaigns ask for.** All-AI campaigns on the Strait, Marches and Long Coast run with quick-resolve. The sims then play a sample of their battle requests for real, plus rolled provinces for wider odds. Each battle becomes a calibration point: the request, who won, and what it cost.
2. **Maximum likelihood.** Search the ~20 numbers for the set that makes the real results most likely (`npm run calibrate`). PR #133 took the fit from -127 to -105 log-likelihood on 200 held battles.
3. **Check calibration.** Battles quick-resolve gave 70% should be won about 70% of the time, bucket by bucket. Costs are compared the same way.
4. **Check whole campaigns.** Quick-resolve campaigns are set against fully real ones (24 real Strait campaigns so far): same winners, similar pacing.

### Why it doesn't need thousands of battles

- **Few numbers, all shared.** Every battle informs the exponent, the tier factors and the join factor at once. 1,500 battles over ~20 numbers is plenty. A table of every situation would need far more.
- **Fitted where campaigns live.** The battles are the ones campaigns actually ask for, so accuracy goes where it matters.
- **Noise averages out, bias doesn't.** A campaign runs 30-100 battles, so a per-battle error of a few points washes out. What breaks a campaign is a systematic error, a doctrine or ground always misjudged. Residuals catch those: when errors cluster by doctrine, ground or tier, a term is missing. That is how Tidewater's 3.2 and its ground terms were found.

### What it doesn't know yet

- 19 of 22 doctrines count as even. Only Armour (1.05), Raiders (0.95) and Tidewater (3.2, plus wet 2.2, mixed 1.1, dry 0.36, high 0.42) are measured.
- Every tech is worth the same flat 6%.
- No doctrine-versus-doctrine edges (the matchup table is empty).
- Any battle balance change makes it stale. The Tidewater pass will need a refit.

### Scaling to the tech tree

A term for every tech, every doctrine-and-tech and every pair of techs would need hundreds of thousands of battles. The plan keeps the free numbers few:

1. **Design value as the starting point.** Each tier has a design value (your "generic value per tier" from the tech tree rounds), for example a tier 1 tech worth about 5% more weight. Quick-resolve assumes every tech is on-design and only measures departures. An unmeasured tech is then roughly right, not unknown.
2. **Screen many techs at once.** Test battles give each side a random loadout within a tier budget. One regression estimates every tech from the same battles, because each battle varies many techs at once. For 60 techs, about 1,500-2,000 battles pin every tech to about ±3% weight. One tech at a time would take about 6,000.
3. **Find synergies from residuals, not pair tests.** 60 techs make 1,770 pairs; we can't test them all. After the main fit, look for pairs that beat their predicted value whenever they appear together, plus pairs the design flags (linked picks, keystones, same category). Confirm the handful that show up with paired tests. Real ones get their own term.
4. **Doctrine-specific values only when the data insists.** A tech's value for one doctrine is pulled toward its value for everyone (partial pooling) until enough battles show a real difference. A doctrine's own tree is only measured inside that doctrine anyway.
5. **A frozen validation set.** About 200 saved requests with real results. After every balance or tech change, replay them (paired) and compare quick-resolve's error. A jump means refit; no jump means the model still holds. This is cheap and tells us when it has gone stale.
6. **Spend real battles where it matters.** Choose new calibration battles where the prediction is near 50% and campaign outcomes are most sensitive, not uniformly.

Three more safeguards:

- **Compute before fitting.** Where a tech's value can be worked out (a stat change, or a short mirror-match micro-sim with and without it), use that as its starting value, so the fit only corrects it.
- **Confirm a suspected synergy with a 2x2.** Neither, A only, B only, both, on the same seeds. A real synergy is the gap between "both" and the sum of the two alone.
- **Let unusual battles be played.** A boss fight or a rare loadout the model hasn't seen can fall back to a real battle instead of a guess.

**Emergent synergies stay** (Jbt, 12-01). Game design comes first: visible emergent behaviour from simple rules is one of the best things to discover in play, and signature upgrades should deliver it. Calibration adapts to that, not the other way round. Stat-up techs are computed and screened cheaply, and the battle budget goes to signature upgrades and the combinations meant to be exciting, each confirmed with a 2x2 on the PC. Rough budget per wave of 20 new techs: about 600 screening battles, 200 confirmations and the 200-battle validation replay, around 1,000 battles or 3-4 PC hours. A wave heavy in signature upgrades will cost more.

## The balancing loop

One balance pass is nine steps, and the first step of the next pass is the last step of this one. Fixes stay behaviour-driven, as you prefer: a doctrine is tuned by how it fights (canals, targeting, retreats) before its numbers are touched.

1. **Measure.** Current ratings: open Latin overall and by ground, province-battle doctrine power, and the shadow standings without the current leader.
2. **Pick one outlier.** The doctrine furthest outside its band, weighted by how often its situation comes up in campaigns. One at a time, so each pass's cause is clear.
3. **Diagnose.** Watch battles where it over- or under-performs and find the behaviour behind it. Weighted-ground and province results say where to look.
4. **Probe in the cloud.** Scripted scenarios and 20-40 battle checks of candidate fixes.
5. **Sweep on the PC.** Paired, about 60-80 battles per variant, 2-4 variants.
6. **Confirm.** One Latin round with the chosen variant, checking that nobody else moved out of band. Read the new shadow standings.
7. **Refit quick-resolve** if battles changed: the frozen validation replay first, a full refit if it drifted.
8. **Check campaigns.** Procedural campaign Latin with quick-resolve, then a few real campaigns as a spot check.
9. **Record.** Ratings, the change and its effect go in the balance notes. The new ratings are step 1 of the next pass.

When to stop: every doctrine is inside its bands in two independent runs. Beyond that, extra precision costs more PC time than it is worth, because new techs and doctrines will move things again.

## Order of work

Quick-resolve learns every doctrine before the procedural test bed starts. Without that step, campaign results would measure the maps and the AI, not the doctrines.

| Step | What | Size | Status |
| --- | --- | --- | --- |
| 0 | Cross-platform map determinism | done | Done (d57b7a5; the PC regenerates both maps byte for byte) |
| 1 | Tidewater balance pass | other thread | In progress |
| 2 | Province-battle Latin for all doctrines, Team boost sweep for allied attacks, quick-resolve refit, frozen validation set | ~700 battles, 2-3 PC hours | Next |
| 3 | Procedural test bed: geography layer (coasts and ranges at the map edges), per-map seat fairness check with reroll, campaign Latin script | 2-3 PRs | After 2 |
| 4 | Weighted-ground matrix, with close country as a fifth ground | ~2,300 battles, two nights | After 3, or alongside |
| 5 | Shadow standings, next outlier, balancing loop | per pass | Ongoing |
| 6 | Tech tree: tier design values, loadout screening harness, validation replay | before the first real tech wave | Later |

### Open questions

- [ ] How much PC time can go to standing runs? Jbt: daytime while at work too, not only nights, once the PC stays reachable (it slept on 12-01 morning).
- [ ] Are the ally targets right (two armies: developed ~70-75%, capital ~50%)?

Answered by Jbt on 12-01: the bands are fine and the campaign band can be looser (now 0.5-2x). Close country comes from first-town-becomes-city. Leave-one-out campaigns remove the doctrine outright. Emergent synergies stay.
