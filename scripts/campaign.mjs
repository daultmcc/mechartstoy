// Plays whole all-AI campaigns with quick-resolve battles and prints what a
// campaign-level balance pass needs: length, who wins (by starting position
// and by doctrine), snowball, tempo, and the rules checked every turn.
// Run with `npm run campaign`; `npm run campaign -- --help` lists the options.
import { mkdirSync, writeFileSync } from 'node:fs';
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
`;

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
