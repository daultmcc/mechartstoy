# Tooling

Every question about this game is answered by running something, and the
tools differ in cost by four orders of magnitude. Pick the cheapest one that
can answer the question, and confirm a decision one level up. Outputs land
in git-ignored folders (`sims-results/`, `bench-results/`, `fps-results/`,
`maps-out/`, `shots-out/`, `sounds-out/`).

## Which tool for which question

| Question | Tool | Rough cost |
| --- | --- | --- |
| Did I break anything? | `npm test` (vitest, 91 files, ~830 tests) | ~30 s |
| Does it typecheck and build? | `npm run build` (or `npm run typecheck`) | a few seconds |
| Does unit A beat unit B? | `npm run sims -- --duel "tank*4 vs trooper*12"` | ~1 s |
| Why did the AI do that in this battle? | `npm run sims -- --trace LINK` | seconds to a minute, by battle length |
| What does this one battle look like over time? | `npm run sims -- --battle 1v1-7` | ~10 s for a 1v1 |
| What does a map/seed look like? | `npm run map -- "seed=abc&biome=desert"` | ~1 s |
| What does it look like on screen? | `npm run shot -- 1v1-7 --at 12m` (needs Playwright) | under a minute |
| Did my change alter any model or scene? | `npm run pairs` (needs Playwright) | minutes |
| Is a doctrine/setting balanced? | `npm run sims` with `--doctrines`, `--latin`, `--maps`, `--sweep`, `--baseline` | tens of minutes to hours (about 300 battles per PC-hour at half the cores) |
| Did a speed-up change any battle? | `npm run bench` and `--compare` (CI runs this on every PR) | minutes |
| Is drawing fast enough? | `npm run fps` (needs Playwright) | minutes |
| Does a long battle leak memory? | `npm run leaks` | 90 battle-minutes headless |
| Does anything flicker? | `npm run flicker` (needs Playwright) | minutes |
| Do the sounds measure right? | `npm run sounds` | ~10 s |
| Do whole campaigns play out sensibly? | `npm run campaign` (quick-resolve) | ~3 s for 200 Strait campaigns |
| Is quick-resolve still accurate? | `npm run calibrate` on real province battles | the battles take hours; the fit is quick |

Playwright isn't a dependency: `npm i --no-save playwright && npx
playwright install chromium` when a tool needs it (as CI does). Times in seconds were measured on a desktop on 2026-12-02; the rest are estimates.

Long balance runs (hundreds of battles) are run on the owner's PC, not in
cloud sessions. In a cloud session, keep to probes: duels, single battles,
`--quick` runs and runs of a few dozen battles. See
[design/balance-testing.md](design/balance-testing.md) for how balance
experiments are designed and how big a run a question needs.

## Balance runs: `npm run sims`

`npm run sims` plays a representative set of battles (1v1 on each map size,
without outposts, with attacks on the tide, 2v2, 1v3, free-for-alls of 3, 4
and 6 sides, and a stretch of Eternal) at full speed with no rendering,
several at once, and prints a table per scenario: battle length (median,
mean, range), wins per team, and per-battle kills, buildings razed,
outposts taken and attacks launched. `--quick` runs about a third as many,
`--only 1v1,2v2` picks scenarios, `--battles N` and `--workers N` override
the counts, and `--list` shows the scenarios. `--set "sgrow=none&scap=2"`
changes settings for every battle (written as in the page URL), so running
the same scenarios with each option of a setting compares them on the same
battles. Every side plays Armour, so plain runs compare settings in mirror
matches. `--doctrines` gives each battle's sides doctrines from an
orthogonal array (every pair of doctrines meets equally often in each
pair of slots, without playing every combination; see `orthogonalArray`)
and adds a table of win rates per doctrine and head to head. The array
needs a prime power number of doctrines (2, 3, 4, 5, 7, 8, 9...). Win
rates come with a 95% margin of error (`56% ±12`): two doctrines inside
each other's margins may well be even. "vs par" scores wins against a fair
share (one over the number of teams), so 1.00x is even in any team setup.

With `--doctrines` (or `--units` on its own) it also prints a unit report
per doctrine: for each unit type, how many were built and lost, kills and
buildings razed, damage done and taken per unit (after armour, overkill not
counted), damage and kills per minute of cap slot spent on it, how much of
its time on the field it spent firing, where its damage went (infantry,
vehicles, air, super units, buildings), and which enemy types it killed
most and died to most (outpost garrisons show as e.g. "outpost tower").
Kills alone overrate weapons that mow down infantry; damage and the per
cap-slot numbers show what a unit is worth for the room it takes up, and a
low firing share points at units that idle. It's saved as `-units.csv`
next to the other results.

`--maps wet,dry,hilly` plays on several map types (`medium`, `wet`, `dry`,
`hilly`, `rugged`, `small`, `large`, `notown`, or your own as
`name:settings`, e.g. `flat:hills=0`) and splits the win rates by map type.
With `--doctrines` the map type is one more column of the orthogonal array,
so every doctrine meets every map type equally often in the same 64
battles; `--every-map` plays every battle on every map type instead, for
tighter numbers per map at that many times the cost. The niche report
(`--niche`) also splits each doctrine's win rate between the shorter and
the longer half of the battles, which shows a doctrine that wins early
and fades, or one that only comes good in long battles.

`--mix` (and `--niche`) prints the **army mix over time**: for each
doctrine, the units it had alive by type in each stretch of the battle
(0-5 minutes, 5-10 and so on), averaged per side and as a share of its
army, pooled over every battle it played while it was still in the war.
It answers questions like "what is Aegis's army made of late on?" without
a one-off script. Every battle records it, so `--pool` prints it for
saved runs too.

`--moments` lists each battle's **big moments**, longest battles first:
super units falling, production buildings lost, sides knocked out, and
the winners' closest call (their lowest share of the armies' strength),
each with a link that opens the battle 20 seconds before it (`&at=`).
`--moments --from sims-results/x.json` lists a saved run's moments
without playing anything (add `--battle 1v1-7` for just that one), so
the interesting battles of a big run are easy to find and watch.

`--compare a.json b.json` compares two saved runs without playing anything:
battle lengths, doctrine win rates (flagging changes bigger than the
noise), how many of the same battles changed winner, and the units whose
damage per cap slot moved most. Run the same command before and after a
change and compare the two.

`--baseline main` does both in one go: it plays the same battles on
another version of the code (a branch, tag or commit) first, in a
temporary copy it removes afterwards, then on this one, and prints the
`--compare` report between them. Both runs are saved. With no change to
the sim in between, every battle comes out the same.

`--trace LINK` replays the battle a link shows (the page's whole address,
or just what follows the `?`) and writes down **what each Commander is up
to**: every 30 seconds (`--every 1m` to change it) its plan (massing, and
how much of the army it needs it has; attacking; regrouping; defending;
all in for the hill), each side's army and where it stands (home, on the
hill, at an enemy base, in the field), and in between the moments a plan
changes, an outpost or the hill changes hands, the hill's clock runs down
or a super unit falls. It stops at the end or at `--minutes` (default
60). For "why did the AI do that?": paste the link of the battle where it
happened. The code is in `src/sim/trace.ts`.

`--duel "tank*4 vs trooper*12"` skips battles and sets two groups on each
other on open ground, with no bases or reinforcements, over `--rounds`
(default 20) different maps, and prints who won, how fast and with how
much health left. Line-ups mix with `+` (`lancer+trooper*6`), several duels
go in one run separated by `;`, `--gap` sets the starting distance and
`--set` changes settings as usual (e.g. `tank=1.2,1,1,1` for tanks with
1.2× health). Duels take seconds and have no tide, AI timing or map
luck in them, so they answer "does this unit beat that one" much more
cheaply than battles. The code is in `src/sim/duel.ts`.

To dig into particular battles: `--seeds 3,7-9` plays just those battle
numbers of each scenario (with the doctrines and map types they get in a
full run), `--latin --involving aegis,rime` plays just the Latin battles
that have one of those doctrines on a side (against every doctrine, with
the same battle numbers as a full run, so it pools and compares with
one), and `--battle 1v1-7` plays one battle on its own and prints its
**timeline** (every side's units, buildings, production, outposts, kills
and attacks every 30 seconds) and where the sim's time went. `--from
sims-results/x.json` takes that battle's doctrines, map type and settings
from a saved run. `--timeline` saves timelines for every battle in the
JSON, and `--profile` prints how long each part of the sim took (per
system, see `World.profile`) and the slowest tick.

Every battle also gets a **score beyond win or loss**: each side's team's
share of all the armies' fighting strength, averaged over the battle, and
for a won battle the **margin**, the winners' share at the end. The
doctrine table shows the share against par as **Strength** (1.00x is even),
over every battle a doctrine played, won, lost or undecided, so a close loss
counts for more than a rout and fewer battles give a clear answer;
`--compare` compares it too.

`--sweep "tforce=0,0.35,0.7"` plays the same battles once per value of a
setting (any setting as written in a battle's link, or a unit's stat
multiplier written `skimmer.hp=0.9,1,1.1`) and prints lengths, wins,
margins and doctrine win rates and strength per value side by side, for
sizing a change before making it.

`--latin` (two-sided scenarios, with `--maps`) separates matchups from
maps: every pairing of two different doctrines meets every map type once,
taking turns at which is side 1, and the results are shown per pairing and
map type, with the pairings each doctrine wins on some map type and loses
on another. That's 28 battles per map type (112 on four), against the
doctrine array's 64 or 128 where each pairing lands on one or two map
types.

To watch a battle at a particular point, add `&at=25m` (or `90s`, or
`12:30`) to its link: the battle opens straight away, fast-forwarded to
that point in the worker, and plays on from there.

Every battle is saved to
`sims-results/` (JSON and CSV) with a link that replays it in the browser:
each battle's seed is named after its scenario and number (`1v1-7`), so the
same battle plays out the same way on any machine. The scenarios live in
`src/sim/simulate.ts`; PRs that change the balance add to them and say which
to run.

## Campaign runs

`npm run campaign` plays whole all-AI campaigns with quick-resolve battles
and prints what a campaign-level balance pass needs: length, who wins (by
starting position and by doctrine), snowball, tempo, and the invariants
checked every turn (one owner per province, no army in two places, no
negative strength, same seed gives the same final hash). `--map strait`
(default), `marches` or `longCoast`; `--campaigns N` (default 200);
`--rotate` rotates doctrines through the seats; `--set` changes campaign
settings; `--resolve real` plays a few campaigns with every battle fought
for real, in workers, to check quick-resolve against the real thing (slow:
tens of battles per campaign). `npm run campaign -- --help` lists the rest.

`npm run calibrate` fits quick-resolve's numbers (`src/campaign/quick.ts`)
to real battles. Play the battles first with the sims, e.g. `npm run sims --
--only campaign,province --battles 100`, then `npm run calibrate -- --from
sims-results/<run>.json`. The committed calibration data and how to refit
from it are in `calibration/README.md`. Refit after any balance change that
changes how province battles go.

`npm run genmap` regenerates the committed campaign maps
(`src/campaign/maps/longCoast.ts` from `longCoastSpec.ts`, and
`marches.ts` from a procedural seed). `--try SEED` prints stats for a
procedural map instead of writing anything.

## Performance

`npm run bench` plays three fixed battles (1v1 medium, 2v2 large, an
8-side free-for-all on a large map) for five minutes each, one at a time,
and prints milliseconds per tick (mean, median, 95th percentile, slowest
and when), the slowest systems, and a **fingerprint**: a hash of where
every entity ended up. A change meant only to make the sim faster must
keep every fingerprint; `--compare a.json b.json` shows the timing changes
and whether the battles still played out the same. CI does this on every
pull request (two minutes per battle, on the PR and on the branch it
targets) and puts the comparison in the **Same battles as main** job's
summary, with a warning when the battles changed, which is expected for a
balance change and a bug in a speed-up. In the browser, **P** shows the
same numbers live, with draw calls, triangles and meshes.

The drawing has its own numbers. **P** also shows where each frame's
time goes on the page, part by part (`units` posing and batching the
models, `wreckage`, `effects`, `sim snapshot` reading the worker's state,
`draw: scene`, `draw: shadows` and `draw: post` handing the frame to
three.js, the HUD and audio), and GPU milliseconds per pass (scene,
shadows, post) where the browser has GPU timers (Chrome and Edge do; see
`src/render/renderProfile.ts`), with draw calls split into the shadow
pass and the rest, triangles, and how many models were drawn of how many
there are (models off screen aren't; see `EntityView.cull`). Frames whose
page work runs past 25 ms go in a **hitch log** with the parts that took
the time (and to the console). The **Cost check** button turns shadows,
the tilt-shift blur, multisampling, half the pixels, and
each layer (terrain, woods and props, wreckage, units, effects) off in
turn for a moment on whatever's on screen, and reports what each saved
in page and GPU time on this machine. Where the browser has no GPU
timers, each frame waits for the GPU during the check (a one-pixel
read-back), and "GPU done" is how long after the frame began the GPU had
finished it. **Copy** puts the readout and the last check on the
clipboard.

What keeps the drawing cheap: the dense forest and the roads are drawn in
map squares, so squares off screen or out of the shadow's reach are
skipped; trees and cacti switch to shapes with fewer sides when zoomed out
(`src/render/plantLod.ts`) and cast their shadows from plainer stand-ins
drawn only into the shadow map (they sit on a layer the screen's camera
doesn't see); a city's streets are merged into a mesh or two per square
instead of one per street; and models with no moving parts that haven't
moved (a city's houses) aren't re-posed each frame.

`npm run fps` does the same headlessly on fixed scenes (the bench battles
at 5, 10 and 25 minutes, the whole map or close on a fight): page time by
part, GPU time by pass, frame time, draw calls; `--compare a.json b.json`
diffs two runs, `--cost` adds the cost check, `--cpu-profile` saves a
profile for Chrome DevTools' Performance tab, and `--paused` measures a
frozen moment. Headless Chromium draws in software, so its page times are
real but its frame times aren't: on a machine with a GPU, `--headed` (or
`--channel chrome`) gives real frame and GPU times.

`npm run leaks` checks that a long battle settles down instead of piling
up memory: it plays an Eternal battle headlessly for 90 minutes and
prints, every 10, the live entities, the JS heap after a garbage
collection, and every collection (Map, Set or array) reachable from the
battle that kept growing after the first 20 minutes by more than the
entities did, such as a cache keyed by something that never repeats. It
exits with an error if anything did. `--minutes`, `--every`, `--warmup`,
`--set` and `--seed` change the battle; collections with a cap in the
code are listed in `BOUNDED` in `src/sim/leaks.ts`. It can't see inside
closures (a system's own local state), so the heap line is the backstop
for those. `--page` checks the page instead: it plays `--battles`
battles back to back in headless Chromium, as ambient mode does, and
prints the GPU geometries, textures and shader programs, scene objects,
DOM nodes and JS heap after each. A 120-minute battle on main held at
27-28 MB with nothing growing, and six battles in a row on the page held
at about 40 geometries, 13 textures and 21 programs.
`test/leaks.test.ts` plays a shorter battle (24 minutes on a small map)
on every test run.

## Looking at maps, models and battles

`npm run map -- WHAT` draws the map a battle would get, top down, as a PNG
in `maps-out/`: WHAT is a battle link or query string, or a sims seed such
as `1v1-7`. `--count N` draws N seeds of it, `--set` changes settings.

`npm run shot -- WHAT` saves screenshots of a battle from the real renderer,
in headless Chromium (it needs Playwright: `npm i --no-save playwright && npx
playwright install chromium`), to `shots-out/`. `--at 12m` fast-forwards
first, `--look x,z,zoom` (or `base2`, `fight` to follow the fighting, `director` or `unit`)
points the camera, `--every 30s --count 6` takes a series, `--clean` hides
the HUD and panel, `--plans` shows the Commanders' plans, and `--size`
sets the picture size. `npm run shot -- --help` lists the rest.

**Model viewer:** open the page with `?models` to see every unit of a
doctrine (or every building) standing on a slope, drawn by the battle's own
entity view. Sliders set the slope, the aim and the guns' elevation; buttons
turn the models round, walk them round a little circle, make the melee units
strike, wreck them (and give another set of wreck poses), and fade the
stealthy ones out. Click a model to look closer. Everything is in the link
(`?models&doctrine=sabre&slope=20&wreck=1`), so `npm run shot -- --models
"doctrine=sabre&slope=20&wreck=1"` takes the same picture again, which makes
checking a changed model a minute's work.

**Arena:** `?arena=reaver*4,lancer*4` (or `reaver*4 vs lancer*4`) puts two
hand-picked groups on open ground in the real page, the duel tool's rounds
(see `--duel`) one after another, with each side's units left, health left
and damage dealt on screen, and the tally of rounds won. `gap=40` sets the
starting distance and the link's other settings (unit multipliers such as
`tank=1.2,1,1,1`, `hills=1.2`) apply as they do to `--duel --set`.

In the browser, **O** opens the **debug overlays**: every side's lanes
and rally points, each unit's planned route, targets and line of fire
(red where a shot is blocked, with a line to the spot the unit is moving
to for a clear one), the strength map the Commanders read, and what the
ground costs each movement class to cross. They stay on across battles
until switched off.

`npm run flicker` plays a battle in headless Chromium, slowed down so
every moment is drawn, and watches how every unit, building and effect
looks: parts shown, how far a unit has faded out, an effect's opacity.
Anything that goes back and forth more than twice in one second of
battle is listed as flicker, worst first, and the command fails. The
default battle is an eight-way free-for-all of the doctrines with the
most going on (Veil, Cipher, Aegis, Rime, Firestorm, Skyline, Sabre,
Tidewater); give it a link or seed to watch another, `--at` and
`--seconds` to pick the stretch. It caught Veil's ghost tanks blinking
between solid and faint four times a second as they hid between shots;
they now stay solid until they've been hidden for 0.6 seconds.

`npm run pairs` takes the same fixed set of pictures (the model viewer
for every doctrine, upright and wrecked, the buildings, and four battle
moments from fixed camera spots) from the branch a change is based on
(`--base`, default `origin/main`) and from the working tree, and saves
each pair side by side in `shots-out/pairs/` with how much of the picture
changed and an `index.html` to look through. CI does this on every pull
request and uploads the pairs as the **screenshot-pairs** artifact.

