// Plays the balance scenarios in src/sim/simulate.ts headlessly, in parallel,
// and prints a stats table. Run with `npm run sims`; `npm run sims -- --help`
// lists the options. Results (every battle, with a replay link) are saved
// under sims-results/.
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { runnerImport } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const load = async () => (await runnerImport(join(root, 'src/sim/simulate.ts'))).module;
const loadDuels = async () => (await runnerImport(join(root, 'src/sim/duel.ts'))).module;
const loadTrace = async () => (await runnerImport(join(root, 'src/sim/trace.ts'))).module;

const HELP = `Usage: npm run sims -- [options]

Plays battles headlessly at full speed and prints stats per scenario.

  --quick            fewer battles per scenario (about a third)
  --only a,b         just these scenarios (see --list)
  --battles N        N battles per scenario, overriding the defaults
  --workers N        battles run side by side (default: CPU cores - 1)
  --doctrines        give sides doctrines from an orthogonal array, so every
                     pairing of doctrines between any two sides comes up
                     equally often, and print win rates per doctrine (the
                     battle count is rounded to whole passes over the array)
  --units            also print a unit report per doctrine: how many of each
                     unit type were built and lost, their kills, damage done
                     and taken, damage per minute of cap slot, how much of
                     the time they were firing, and what they killed and
                     died to most (always on with --doctrines; saved as a
                     -units.csv either way)
  --maps a,b         play on these map types: medium, wet, dry, hilly,
                     rugged, small, large, huge, vast, notown, city, metropolis,
                     or your own as
                     name:settings (e.g. "flat:hills=0"). With --doctrines
                     the map type is one more column of the array, so every
                     doctrine meets every map type equally often in the same
                     number of battles (exactly so with 1, 2, 4 or 8 types);
                     win rates are then also split by map type
  --every-map        with --maps, play every battle on every map type instead
                     (that many times as many battles)
  --set QUERY        change settings for every battle, written as in the
                     battle's URL, e.g. --set "sgrow=none&scap=2"; the
                     same seeds are played, so runs compare like for like
  --compare A B      compare two saved runs (sims-results/*.json) instead of
                     playing: lengths, doctrine win rates and whether each
                     change is beyond the noise, battles that changed
                     winner, and units whose damage per cap slot moved
  --duel "X vs Y"    instead of battles, set two groups on each other on an
                     empty map, e.g. --duel "tank*4 vs trooper*12" or
                     "lancer+trooper*6 vs warhound*2". Separate several duels
                     with ";". --rounds N plays each N times on different
                     ground (default 20), --gap D starts them D apart
                     (default 30), and --set changes settings as for battles
  --seeds 3,7-9      play only these battle numbers of each scenario (with
                     the same doctrines and map types they get in a full run)
  --involving a,b    with --latin, play only the battles that have one of
                     these doctrines on a side (against every doctrine), with
                     the same battle numbers as in a full run, e.g.
                     --involving aegis,rime for a run on just the new ones
  --profile          time each part of the sim and print where the time
                     goes, with the slowest tick and when it came
  --timeline         save each battle's timeline (every side's units,
                     buildings, outposts and attacks every 30 s) in the JSON
  --battle SEED      play one battle, e.g. --battle 1v1-7, and print its
                     timeline and profile instead of a stats table. --set
                     applies as usual; --from FILE takes the doctrines, map
                     type and settings that battle had in a saved run
                     (--map NAME picks one when it was played on several)
  --sweep SPEC       play the same battles once per value of a setting and
                     compare them, e.g. --sweep "tforce=0,0.35,0.7" (any
                     setting as written in the battle's link) or
                     --sweep "skimmer.hp=0.9,1,1.1" (a unit's hp, damage,
                     speed or range multiplier), for sizing a change
                     before making it
  --latin            matchups apart from maps, for two-sided scenarios:
                     every pairing of two different doctrines meets every
                     map type (--maps) once, taking turns at which is side
                     1, and the pairings are shown per map type. 28 battles
                     per map type; --battles rounds to whole passes
  --offset N         number the battles from N+1 instead of 1, so the run
                     plays fresh seeds (same plan of doctrines and maps,
                     different maps and battles). Runs compare with --compare
                     only when they used the same offset
  --fresh            like --offset, with an offset picked at random (printed
                     and saved with the run)
  --pool A B ...     add up several saved runs (e.g. Latin passes on
                     different offsets) and print their combined length,
                     doctrine, niche and unit tables
  --niche            also print the niche report: what each doctrine builds
                     and kills by unit class, how its supers trade, and its
                     win rate by map type, battle size and battle length
                     (shorter vs longer half; always on with
                     --doctrines, --latin and --pool)
  --mix              also print the army mix over time: per doctrine, units
                     alive by type in each stretch of the battle (0-5 min,
                     5-10...), pooled over battles (also with --niche)
  --moments          also print each battle's big moments (super units
                     falling, production lost, sides out, the winners'
                     closest call), each with a link that opens the battle
                     just before it (--page URL sets the page's address).
                     With --from FILE and nothing to play, lists a saved
                     run's moments; --battle SEED with it picks one battle
  --trace LINK       replay the battle a link shows (the page's whole
                     address, or just what follows the ?) and write down
                     what each Commander is up to: its plan, the army it
                     has and needs, where its army is (home, on the hill,
                     at an enemy base, in the field), and the moments a
                     plan changes, an outpost or the hill changes hands or
                     the hill's clock runs down. For "why did the AI do
                     that?". --every 30s sets how often (default 30 s) and
                     --minutes N where to stop (default 60)
  --baseline REF     play the same battles on another version of the code
                     too (a branch, tag or commit, e.g. main or HEAD~3)
                     and compare the two with --compare's report. It's
                     checked out into a temporary copy, played first with
                     the same options, then removed; both runs are saved
  --list             list the scenarios and stop
  --help             this text

Results for every battle, with a link to replay it in the browser, are
saved to sims-results/<date-time>.json and .csv. Win rates come with a 95%
margin of error (±): differences inside it are likely noise.`;

function parseArgs(argv) {
  const opts = {
    quick: false,
    only: null,
    battles: null,
    workers: Math.max(1, availableParallelism() - 1),
    list: false,
    help: false,
    set: '',
    doctrines: false,
    units: false,
    maps: [],
    everyMap: false,
    compare: null,
    duel: null,
    rounds: 20,
    gap: 30,
    seeds: null,
    involving: null,
    profile: false,
    timeline: false,
    battle: null,
    from: null,
    map: null,
    sweep: null,
    latin: false,
    offset: 0,
    pool: null,
    niche: false,
    mix: false,
    moments: false,
    page: 'http://localhost:5173/',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--quick') opts.quick = true;
    else if (a === '--list') opts.list = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--only') opts.only = argv[++i].split(',').map((s) => s.trim());
    else if (a === '--battles') opts.battles = Math.max(1, Number(argv[++i]));
    else if (a === '--workers') opts.workers = Math.max(1, Number(argv[++i]));
    else if (a === '--set') opts.set = argv[++i];
    else if (a === '--doctrines') opts.doctrines = true;
    else if (a === '--units') opts.units = true;
    else if (a === '--maps') opts.maps = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--every-map') opts.everyMap = true;
    else if (a === '--compare') opts.compare = [argv[++i], argv[++i]];
    else if (a === '--duel') opts.duel = argv[++i];
    else if (a === '--rounds') opts.rounds = Math.max(1, Number(argv[++i]));
    else if (a === '--gap') opts.gap = Math.max(4, Number(argv[++i]));
    else if (a === '--seeds') opts.seeds = argv[++i];
    else if (a === '--involving') opts.involving = argv[++i].split(',').map((d) => d.trim()).filter(Boolean);
    else if (a === '--profile') opts.profile = true;
    else if (a === '--timeline') opts.timeline = true;
    else if (a === '--battle') opts.battle = argv[++i];
    else if (a === '--from') opts.from = argv[++i];
    else if (a === '--map') opts.map = argv[++i];
    else if (a === '--sweep') opts.sweep = argv[++i];
    else if (a === '--latin') opts.latin = true;
    else if (a === '--offset') opts.offset = Math.max(0, Math.floor(Number(argv[++i])));
    else if (a === '--fresh') opts.offset = 1000 * (1 + Math.floor(Math.random() * 99000));
    else if (a === '--niche') opts.niche = true;
    else if (a === '--mix') opts.mix = true;
    else if (a === '--moments') opts.moments = true;
    else if (a === '--page') opts.page = argv[++i];
    else if (a === '--trace') opts.trace = argv[++i];
    else if (a === '--every') opts.every = parseSeconds(argv[++i]);
    else if (a === '--minutes') opts.minutes = Math.max(1, Number(argv[++i]));
    else if (a === '--baseline') opts.baseline = argv[++i];
    else if (a === '--pool') {
      opts.pool = [];
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opts.pool.push(argv[++i]);
    }
    else throw new Error(`Unknown option ${a} (try --help)`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return console.log(HELP);
  const sim = await load();
  if (opts.compare) {
    const [before, after] = opts.compare.map((f) => {
      if (!f) throw new Error('--compare needs two saved runs, e.g. --compare sims-results/a.json sims-results/b.json');
      return JSON.parse(readFileSync(resolve(f), 'utf8'));
    });
    return console.log(sim.compareRuns(before, after));
  }
  if (opts.moments && opts.from) {
    // A saved run's moments, without playing anything.
    const saved = JSON.parse(readFileSync(resolve(opts.from), 'utf8'));
    return console.log(sim.formatMoments(saved.battles, opts.page, opts.battle ?? undefined));
  }
  if (opts.trace) return trace(opts);
  if (opts.pool) return pool(sim, opts.pool, opts);
  if (opts.duel) return duels(opts);
  if (opts.battle) return oneBattle(sim, opts);
  if (opts.baseline && (opts.list || opts.sweep)) throw new Error('--baseline compares two runs of battles: leave out --list and --sweep');
  // The other version's run, played first so it doesn't compete with this one for the cores.
  const before = opts.baseline ? baselineRun(opts.baseline) : null;
  if (opts.list) {
    for (const s of sim.SCENARIOS) console.log(`${s.id.padEnd(16)} ${s.label} (${s.battles} battles, ${s.quick} quick)`);
    return;
  }
  const scenarios = opts.only ? sim.SCENARIOS.filter((s) => opts.only.includes(s.id)) : sim.SCENARIOS.filter((s) => !s.optIn);
  if (opts.only && scenarios.length !== opts.only.length) throw new Error(`Unknown scenario in --only (try --list)`);
  for (const m of opts.maps) sim.mapType(m);
  if (opts.doctrines && opts.maps.length > 0 && !opts.everyMap && 8 % opts.maps.length !== 0) {
    console.error(`Note: with ${opts.maps.length} map types, doctrines meet them only roughly equally often (exactly with 1, 2, 4 or 8).`);
  }
  const picked = opts.seeds ? sim.parseBattleNumbers(opts.seeds) : null;
  const variants = opts.sweep ? sim.sweepVariants(opts.sweep) : null;
  if (opts.latin && opts.doctrines) throw new Error('--latin picks the doctrines itself: leave out --doctrines');
  if (opts.involving && !opts.latin) throw new Error('--involving picks battles of a --latin run: add --latin');
  for (const d of opts.involving ?? []) if (!sim.DOCTRINE_IDS.includes(d)) throw new Error(`Unknown doctrine in --involving: ${d} (one of ${sim.DOCTRINE_IDS.join(', ')})`);
  const involves = (p) => !opts.involving || opts.involving.some((d) => new RegExp(`(^|&)doc[12]=${d}(&|$)`).test(p.set));
  const planned = scenarios.flatMap((s) => {
    // Enough battles in the plan to reach the highest number picked.
    const normal = opts.battles ?? (opts.quick ? s.quick : s.battles);
    const n = picked ? Math.max(normal, picked[picked.length - 1]) : normal;
    // With doctrines, each pass over the orthogonal array plays every row once, on fresh maps.
    const sides = sim.scenarioSettings(s, 1, opts.set).factions.length;
    if (opts.latin && sides !== 2) throw new Error(`--latin is for two-sided scenarios; ${s.id} has ${sides} sides (try --only 1v1)`);
    const plans = opts.latin
      ? sim.latinPlans(opts.battles ?? 0, opts.maps, opts.set)
      : sim.battlePlans(sides, n, { set: opts.set, doctrines: opts.doctrines, maps: opts.maps, cross: opts.everyMap });
    const only = picked && new Set(picked);
    return plans
      .filter((p) => (!only || only.has(p.battle)) && involves(p))
      .map((p) => ({ scenario: s.id, ...p, battle: p.battle + opts.offset, options: { profile: opts.profile, timeline: opts.timeline } }));
  });
  // A sweep plays every battle once per value, the value first so it wins over --set.
  const jobs = variants ? variants.flatMap((v) => planned.map((j) => ({ ...j, set: [v.set, j.set].filter(Boolean).join('&'), variant: v.label }))) : planned;
  if (jobs.length === 0) throw new Error('No battles to play: --seeds picked battle numbers past the end of the run (try --battles)');
  // Big battles first, so the run doesn't end waiting on one of them.
  const size = { small: 0.6, medium: 1, large: 2 };
  const cost = new Map(scenarios.map((s) => {
    const settings = sim.scenarioSettings(s, 1);
    return [s.id, settings.factions.length * size[settings.map.size]];
  }));
  jobs.sort((a, b) => cost.get(b.scenario) - cost.get(a.scenario));
  const workers = Math.min(opts.workers, jobs.length);
  console.error(`${jobs.length} battles in ${scenarios.length} scenarios, ${workers} at a time${opts.set ? `, with ${opts.set}` : ''}${opts.maps.length ? ` on ${opts.maps.join(', ')}` : ''}${variants ? `, ${variants.length} variants` : ''}${opts.offset ? `, battles numbered from ${opts.offset + 1}` : ''}…`);

  const results = [];
  const started = Date.now();
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, () =>
      new Promise((done, fail) => {
        const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { worker: true } });
        const feed = () => {
          if (next >= jobs.length) return worker.postMessage(null);
          worker.postMessage(jobs[next++]);
        };
        worker.on('message', (msg) => {
          if (msg.ready) return feed();
          results.push(msg.result);
          const r = msg.result;
          const outcome = r.winner !== null ? `team ${r.winner} won` : r.decided ? 'draw' : 'no winner';
          console.error(`[${results.length}/${jobs.length}] ${r.seed}${r.map ? ` (${r.map})` : ''}${r.variant ? ` [${r.variant}]` : ''}: ${r.minutes.toFixed(1)} min, ${outcome}`);
          feed();
        });
        worker.on('error', fail);
        worker.on('exit', () => done());
      }),
    ),
  );

  const summaries = scenarios.map((s) => sim.summarize(s, results.filter((r) => r.scenario === s.id).sort((a, b) => a.seed.localeCompare(b.seed, undefined, { numeric: true }))));
  const eternal = new Set(scenarios.filter((s) => s.minutes).map((s) => s.id));
  console.log('');
  if (variants) {
    console.log(`Sweep of ${opts.sweep}:`);
    console.log(sim.formatSweep(results, variants));
    console.log('');
    const endings = sim.formatEndings(results);
    if (endings) console.log(endings + '\n');
  } else {
    console.log(sim.formatTable(summaries, eternal));
    console.log('');
    console.log(sim.formatLengths(results.filter((r) => !eternal.has(r.scenario))));
    console.log('');
    const endings = sim.formatEndings(results);
    if (endings) console.log(endings + '\n');
    if (opts.doctrines || opts.latin || opts.maps.length > 1) {
      console.log(sim.formatDoctrines(results));
      console.log('');
    }
    if (opts.latin) {
      console.log(sim.formatLatin(results));
      console.log('');
    }
  }
  if ((opts.doctrines || opts.latin || opts.niche) && !variants) {
    console.log(sim.formatNiche(results));
    console.log('');
  }
  if ((opts.mix || opts.niche) && !variants) {
    console.log(sim.formatMix(results));
    console.log('');
  }
  if (opts.moments) {
    console.log('Moments worth watching:');
    console.log(sim.formatMoments(results, opts.page));
    console.log('');
  }
  if ((opts.doctrines || opts.latin || opts.units) && !variants) {
    console.log('Units, all battles together:');
    console.log(sim.formatUnits(results));
    console.log('');
  }
  if (opts.profile) {
    console.log(`Where the sim's time goes (${workers} battles at a time, so each ran slower than it would alone):`);
    console.log(sim.formatProfile(results));
    console.log('');
  }
  console.log('Lengths in minutes. Wins by team: T1 is the first side\'s team (the lone side in 1v3).');
  console.log('Kills, razed, outposts and attacks are per battle, all sides together. Margin is the winners\' share of the armies\' strength at the end.');
  if (opts.set) console.log(`Settings changed for every battle: ${opts.set}`);
  console.log(`Took ${((Date.now() - started) / 60000).toFixed(1)} minutes.`);

  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const dir = join(root, 'sims-results');
  mkdirSync(dir, { recursive: true });
  const run = { set: opts.set, maps: opts.maps, sweep: opts.sweep, latin: opts.latin, offset: opts.offset, commit: gitCommit(), summaries, battles: results };
  writeFileSync(join(dir, `${stamp}.json`), JSON.stringify(run, null, 2));
  const csv = [
    'scenario,seed,map,variant,doctrines,minutes,winner,margin,decided,kills,razed,captured,attacks,ms_per_tick,link',
    ...results.map((r) => {
      const sum = (k) => r.sides.reduce((a, s) => a + s[k], 0);
      return [r.scenario, r.seed, r.map, r.variant ?? '', r.sides.map((s) => s.doctrine).join(' '), r.minutes.toFixed(2), r.winner ?? '', r.margin == null ? '' : r.margin.toFixed(3), r.decided, sum('kills'), sum('razed'), sum('captured'), sum('attacks'), r.msPerTick.toFixed(3), `?${r.link}`].join(',');
    }),
  ].join('\n');
  writeFileSync(join(dir, `${stamp}.csv`), csv + '\n');
  writeFileSync(join(dir, `${stamp}-units.csv`), sim.unitsCsv(results));
  console.log(`Saved sims-results/${stamp}.json, .csv and -units.csv. Compare two runs with --compare.`);
  const longest = summaries.filter((s) => !eternal.has(s.scenario)).sort((a, b) => b.longest - a.longest)[0];
  const replay = longest && results.find((r) => r.seed === longest.longestSeed);
  if (replay) console.log(`To watch one, run \`npm run dev\` and open its link, e.g. the longest (${replay.seed}): http://localhost:5173/?${replay.link}`);
  if (before) {
    console.log('');
    console.log(`Against ${opts.baseline} (${before.run.commit || 'its run'}, saved as ${before.file}):`);
    console.log(sim.compareRuns(before.run, run));
  }
}

/** "30s", "1m", "90" (seconds), for --every. */
function parseSeconds(value) {
  const m = /^(\d+(?:\.\d+)?)(s|m)?$/.exec(String(value ?? '').trim());
  if (!m) throw new Error(`--every takes a time like 30s or 2m, not "${value}"`);
  return Number(m[1]) * (m[2] === 'm' ? 60 : 1);
}

/** --trace: one battle from its link, described as it goes (see src/sim/trace.ts). */
async function trace(opts) {
  const { traceBattle } = await loadTrace();
  console.error('Tracing…');
  console.log(traceBattle(opts.trace, { every: opts.every, minutes: opts.minutes }));
}

/**
 * --baseline: the same run on another version of the code. It's checked out
 * into a temporary worktree (sharing this one's installed packages), its own
 * sims script plays it with the same options, minus --baseline, and its saved
 * run is copied into this sims-results folder before the worktree goes.
 */
function baselineRun(ref) {
  const commit = execFileSync('git', ['rev-parse', '--short', `${ref}^{commit}`], { cwd: root }).toString().trim();
  const dir = join(tmpdir(), `sims-baseline-${commit}-${process.pid}`);
  console.error(`Baseline: playing the same battles on ${ref} (${commit}) first…`);
  execFileSync('git', ['worktree', 'add', '--detach', '--quiet', dir, commit], { cwd: root, stdio: 'inherit' });
  try {
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
    const args = [];
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '--baseline') i++;
      else args.push(argv[i]);
    }
    const r = spawnSync(process.execPath, [join(dir, 'scripts/sims.mjs'), ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] });
    const out = r.stdout.toString();
    const saved = /Saved sims-results\/(\S+)\.json/.exec(out);
    if (r.status !== 0 || !saved) throw new Error(`The baseline run on ${ref} failed${r.status !== 0 ? ` (exit ${r.status})` : ''}:\n${out.slice(-2000)}`);
    const text = readFileSync(join(dir, 'sims-results', `${saved[1]}.json`), 'utf8');
    const results = join(root, 'sims-results');
    mkdirSync(results, { recursive: true });
    const file = `sims-results/${saved[1]}-baseline-${commit}.json`;
    writeFileSync(join(root, file), text);
    console.error(`Baseline done (${file}). Now this version…`);
    const run = JSON.parse(text);
    if (!run.commit) run.commit = commit;
    return { run, file };
  } finally {
    execFileSync('git', ['worktree', 'remove', '--force', dir], { cwd: root });
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  }
}

/** --pool: several saved runs added up, as if they were one. */
async function pool(sim, files, opts) {
  if (files.length === 0) throw new Error('--pool needs saved runs, e.g. --pool sims-results/a.json sims-results/b.json');
  const runs = files.map((f) => ({ f, run: JSON.parse(readFileSync(resolve(f), 'utf8')) }));
  const commits = [...new Set(runs.map((r) => r.run.commit ?? '?'))];
  if (commits.length > 1) console.error(`Note: these runs come from different code (${commits.join(', ')}); pooling them mixes versions.`);
  const sets = [...new Set(runs.map((r) => r.run.set ?? ''))];
  if (sets.length > 1) console.error(`Note: these runs used different --set settings (${sets.map((x) => x || 'none').join(' | ')}).`);
  const seen = new Map();
  const results = [];
  for (const { f, run } of runs) {
    for (const b of run.battles) {
      const key = `${b.scenario}|${b.seed}|${b.map ?? ''}|${b.set ?? ''}`;
      if (seen.has(key)) {
        console.error(`Note: ${b.seed}${b.map ? ` (${b.map})` : ''} is in both ${seen.get(key)} and ${f}; counting it once.`);
        continue;
      }
      seen.set(key, f);
      results.push(b);
    }
  }
  const ids = [...new Set(results.map((r) => r.scenario))];
  const scenarios = ids.map((id) => sim.SCENARIOS.find((s) => s.id === id) ?? { id, label: id });
  const eternal = new Set(scenarios.filter((s) => s.minutes).map((s) => s.id));
  const summaries = scenarios.map((s) => sim.summarize(s, results.filter((r) => r.scenario === s.id)));
  console.log(`${results.length} battles from ${runs.length} runs (offsets ${[...new Set(runs.map((r) => r.run.offset ?? 0))].join(', ')}).`);
  console.log('');
  console.log(sim.formatTable(summaries, eternal));
  console.log('');
  console.log(sim.formatLengths(results.filter((r) => !eternal.has(r.scenario))));
  console.log('');
  console.log(sim.formatDoctrines(results));
  console.log('');
  if (runs.some((r) => r.run.latin)) {
    console.log(sim.formatLatin(results));
    console.log('');
  }
  console.log(sim.formatNiche(results));
  console.log('');
  console.log(sim.formatMix(results));
  console.log('');
  if (opts.moments) {
    console.log(sim.formatMoments(results, opts.page));
    console.log('');
  }
  console.log('Units, all battles together:');
  console.log(sim.formatUnits(results));
}

/** The checked-out commit (with "+changes" if the tree is dirty), saved with each run so pooled runs can be checked. */
function gitCommit() {
  try {
    const head = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
    const dirty = execSync('git status --porcelain -- src', { cwd: root }).toString().trim() !== '';
    return dirty ? `${head}+changes` : head;
  } catch {
    return '';
  }
}

/** --battle: one battle on this thread, with its timeline and profile. */
async function oneBattle(sim, opts) {
  const found = sim.parseSeed(opts.battle);
  if (!found) throw new Error(`"${opts.battle}" isn't a battle seed: use a scenario and a battle number, e.g. 1v1-7 (see --list)`);
  let set = opts.set;
  let map = '';
  if (opts.from) {
    const saved = JSON.parse(readFileSync(resolve(opts.from), 'utf8'));
    const matches = saved.battles.filter((r) => r.seed === found.scenario.id + '-' + found.battle && (!opts.map || r.map === opts.map));
    if (matches.length === 0) throw new Error(`No battle ${opts.battle}${opts.map ? ` on ${opts.map}` : ''} in ${opts.from}`);
    if (matches.length > 1) console.error(`Note: ${opts.battle} was played on ${matches.map((r) => r.map).join(', ')}; using ${matches[0].map} (pick with --map).`);
    set = [matches[0].set, opts.set].filter(Boolean).join('&');
    map = matches[0].map;
  }
  console.error(`Playing ${opts.battle}${map ? ` on ${map}` : ''}${set ? ` with ${set}` : ''}…`);
  const r = sim.runBattle(found.scenario, found.battle, undefined, set, map, { profile: true, timeline: true });
  const result = r.winner !== null ? `team ${r.winner} won` : r.decided ? 'a draw' : 'no winner';
  console.log(`${r.seed}: ${result} after ${r.minutes.toFixed(1)} minutes.`);
  for (const s of r.sides) console.log(`  ${s.name} (${s.doctrine}, team ${s.team}): ${s.kills} kills, ${s.lost} lost, ${s.razed} razed, ${s.captured} outposts taken, ${s.attacks} attacks${s.out !== null ? `, out at ${s.out.toFixed(1)} min` : ''}`);
  console.log('');
  console.log(sim.formatTimeline(r));
  console.log('');
  console.log(`Sim time: ${r.msPerTick.toFixed(2)} ms per tick on average.`);
  console.log(sim.formatProfile([r]));
  console.log('');
  console.log(`To watch it, run \`npm run dev\` and open http://localhost:5173/?${r.link}`);
}

/** Duels run on this thread: each round takes well under a second. */
async function duels(opts) {
  const duel = await loadDuels();
  const matchups = opts.duel.split(';').map((d) => d.trim()).filter(Boolean).map(duel.parseDuel);
  const results = [];
  for (const m of matchups) {
    for (let round = 1; round <= opts.rounds; round++) results.push(duel.runDuel(m, round, { gap: opts.gap, set: opts.set }));
    console.error(`${m.label}: ${opts.rounds} rounds done`);
  }
  console.log('');
  console.log(duel.formatDuels(results));
  console.log('');
  console.log(`A and B start ${opts.gap} apart on open ground and march on each other. A draw is both groups still standing after 3 minutes, or gone together.`);
  console.log('A wins has a 95% margin of error. "Health left when won" is the winner\'s remaining health over its starting health, averaged over its wins.');
  if (opts.set) console.log(`Settings changed: ${opts.set}`);
}

async function workerMain() {
  const sim = await load();
  parentPort.on('message', (job) => {
    if (job === null) return process.exit(0);
    const scenario = sim.SCENARIOS.find((s) => s.id === job.scenario);
    const result = sim.runBattle(scenario, job.battle, undefined, job.set, job.map, job.options);
    parentPort.postMessage({ result: job.variant ? { ...result, variant: job.variant } : result });
  });
  parentPort.postMessage({ ready: true });
}

if (isMainThread) {
  main().catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
} else if (workerData?.worker) {
  workerMain();
}
