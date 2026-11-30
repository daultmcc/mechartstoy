// Plays whole all-AI campaigns with quick-resolve battles and prints what a
// campaign-level balance pass needs: length, who wins (by starting position
// and by doctrine), snowball, tempo, and the rules checked every turn.
// Run with `npm run campaign`; `npm run campaign -- --help` lists the options.
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `Usage: npm run campaign -- [options]

Plays all-AI campaigns headlessly (quick-resolve battles) and prints stats.

  --campaigns N      how many campaigns (default 200)
  --map ID           campaign map (default strait)
  --seed PREFIX      campaign seeds are PREFIX0, PREFIX1, ... (default c)
  --rotate           rotate doctrines and styles round the nations, so each
                     plays each starting position equally often and "who
                     wins" splits doctrine from position
  --passive a,b      these nations give no orders (e.g. a two-nation test)
  --set k=v,k=v      campaign settings: attacksPerTurn, turnLimit, winShare
  --json FILE        also save every campaign's numbers as JSON
  --check N          replay the first N campaigns and check they come out
                     the same (default 5)
  --resolve real     fight every battle for real (the battle sim), one
                     campaign per worker, and compare with the same
                     campaigns quick-resolved. Slow: a Strait campaign is
                     about 35 battles, half a minute each
  --workers N        with --resolve real, campaigns side by side (default:
                     CPU cores - 1)
`;

// A worker plays one campaign with real battles and reports back.
if (!isMainThread) {
  const { seed, options } = workerData;
  const sims = (await runnerImport(join(root, 'src/campaign/sims.ts'))).module;
  const { fightBattle } = (await runnerImport(join(root, 'src/campaign/report.ts'))).module;
  const { winChance } = (await runnerImport(join(root, 'src/campaign/quick.ts'))).module;
  const { slim } = (await runnerImport(join(root, 'src/campaign/calibrate.ts'))).module;
  const fought = [];
  const resolve = (req) => {
    const t = performance.now();
    const { report } = fightBattle(req);
    // Each battle also as a calibration point (npm run calibrate -- --data <this --json file>).
    fought.push({ chance: winChance(req), won: report.winner === 'attackers', seconds: (performance.now() - t) / 1000, scenario: 'campaign-real', n: fought.length, req: slim(req), winner: report.winner, how: report.how, minutes: report.minutes, sides: report.sides, baseLost: report.baseLost });
    return report;
  };
  const result = sims.playCampaign(seed, { ...options, resolve });
  parentPort.postMessage({ result, fought });
  process.exit(0);
}

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log(HELP);
  process.exit(0);
}
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};

const { runCampaigns, playCampaign, summarize } = (await runnerImport(join(root, 'src/campaign/sims.ts'))).module;
const { strategicAI } = (await runnerImport(join(root, 'src/campaign/ai.ts'))).module;
const { passive } = (await runnerImport(join(root, 'src/campaign/turn.ts'))).module;

const count = Number(opt('--campaigns', 200));
const map = opt('--map', 'strait');
const prefix = opt('--seed', 'c');
const rotate = args.includes('--rotate');
const quiet = new Set((opt('--passive', '') || '').split(',').filter(Boolean));
const settings = Object.fromEntries(
  (opt('--set', '') || '')
    .split(',')
    .filter(Boolean)
    .map((kv) => kv.split('='))
    .map(([k, v]) => [k, Number(v)]),
);
const seats = quiet.size ? (c) => Object.fromEntries(c.nations.map((n) => [n.id, quiet.has(n.id) ? passive : strategicAI])) : undefined;
const options = { map, prefix, count, rotate, settings, seats };

if (opt('--resolve') === 'real') {
  const workers = Math.max(1, Math.min(count, Number(opt('--workers', availableParallelism() - 1))));
  const seeds = Array.from({ length: count }, (_, k) => [`${prefix}${k}`, rotate ? k % 3 : 0]);
  const real = [];
  const fought = [];
  const t0 = performance.now();
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < seeds.length) {
        const [seed, rotation] = seeds[next++];
        const out = await new Promise((ok, fail) => {
          const w = new Worker(fileURLToPath(import.meta.url), { workerData: { seed, options: { map, settings, rotation } } });
          w.once('message', ok);
          w.once('error', fail);
        });
        real.push(out.result);
        fought.push(...out.fought);
        console.log(`${seed}: ${out.result.turns} turns, ${out.result.battles} battles, ${out.result.winner} won (${((performance.now() - t0) / 60000).toFixed(1)} min in)`);
      }
    }),
  );
  real.sort((a, b) => a.seed.localeCompare(b.seed, undefined, { numeric: true }));
  const quick = seeds.map(([seed, rotation]) => playCampaign(seed, { map, settings, rotation }));
  console.log(`\n${map}, ${count} campaigns with real battles (${((performance.now() - t0) / 60000).toFixed(1)} minutes)\n`);
  console.log(summarize(real));
  console.log(`\nThe same campaigns quick-resolved:\n`);
  console.log(summarize(quick));
  console.log('\nReal battles in these campaigns: the attackers\' chance as quick-resolve put it, against how often they won');
  for (const [a, b] of [[0, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1.01]]) {
    const g = fought.filter((f) => f.chance >= a && f.chance < b);
    if (g.length) console.log(`  ${Math.round(100 * a)}-${Math.min(100, Math.round(100 * b))}%: ${g.length} battles, won ${Math.round((100 * g.filter((f) => f.won).length) / g.length)}%, expected ${Math.round((100 * g.reduce((t, f) => t + f.chance, 0)) / g.length)}%`);
  }
  const secs = fought.map((f) => f.seconds).sort((x, y) => x - y);
  console.log(`  ${fought.length} battles; each took ${secs[Math.floor(secs.length / 2)]?.toFixed(0)} s to play (median)`);
  const json = opt('--json');
  if (json) {
    mkdirSync(dirname(resolve(json)), { recursive: true });
    writeFileSync(json, JSON.stringify({ map, count, settings, real, quick, fought }, null, 1));
  }
  process.exit(0);
}

const t0 = performance.now();
const results = runCampaigns({
  ...options,
  onCampaign: (k) => {
    if (process.stdout.isTTY) process.stdout.write(`\r${k + 1}/${count} campaigns`);
  },
});
if (process.stdout.isTTY) process.stdout.write('\n');
const seconds = (performance.now() - t0) / 1000;

// Determinism: the same seed plays the same campaign.
const checks = Math.min(count, Number(opt('--check', 5)));
const nations = results.length ? Object.keys(results[0].held).length : 1;
const differ = [];
for (let k = 0; k < checks; k++) {
  const again = playCampaign(`${prefix}${k}`, { ...options, rotation: rotate ? k % nations : 0 });
  if (again.hash !== results[k].hash) differ.push(results[k].seed);
}

console.log(`${map}, ${count} campaigns${rotate ? ', doctrines rotated' : ''}${quiet.size ? `, ${[...quiet].join(' and ')} passive` : ''} (${seconds.toFixed(1)} s)\n`);
console.log(summarize(results));
console.log(`Replays: ${differ.length ? `${differ.length} of ${checks} came out different (${differ.join(', ')})` : `the first ${checks} replayed exactly`}`);

const json = opt('--json');
if (json) {
  mkdirSync(dirname(resolve(json)), { recursive: true });
  writeFileSync(json, JSON.stringify({ map, count, rotate, settings, results }, null, 1));
  console.log(`Saved ${json}`);
}
if (differ.length || results.some((r) => r.broken.length)) process.exit(1);
