// Calibrates quick-resolve against real battles (campaign plan, PR 5).
// Play the battles first with the sims, e.g.
//   npm run sims -- --only campaign,province --battles 100
// then `npm run calibrate -- --from sims-results/<run>.json`.
// `npm run calibrate -- --help` lists the options.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `Usage: npm run calibrate -- [options]

Sets quick-resolve's chances and costs against real battles, and fits its
numbers to them.

  --from a.json,b.json   saved sims runs (sims-results/*.json) with campaign
                         or province battles; their calibration points are
                         saved as sims-results/calibration-<time>.json
  --data a,b             calibration points saved before (.json, or .b64 as
                         printed by --b64, like those in calibration/), or
                         campaigns played with
                         campaign.mjs --resolve real --json
  --b64                  also print the points gzipped as base64, to carry
                         them from another machine
  --no-fit               just the report on quick-resolve as it is
  --no-doctrines         fit without a number per doctrine
  --by-doctrine          also split the report by the doctrines fighting
`;

const args = process.argv.slice(2);
if (args.includes('--help') || args.length === 0) {
  console.log(HELP);
  process.exit(0);
}
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const cal = (await runnerImport(join(root, 'src/campaign/calibrate.ts'))).module;
const { rollProvince } = (await runnerImport(join(root, 'src/campaign/roll.ts'))).module;
const { QUICK } = (await runnerImport(join(root, 'src/campaign/quick.ts'))).module;

/** Campaign scenarios and their maps. */
const MAPS = { campaign: 'strait', 'campaign-marches': 'marches', 'campaign-longcoast': 'longCoast' };
let points = [];
if (opt('--from')) {
  for (const file of opt('--from').split(',')) {
    const run = JSON.parse(readFileSync(resolve(file), 'utf8'));
    for (const b of run.battles) {
      if (!b.report || !(b.scenario in MAPS || b.scenario === 'province')) continue;
      const n = Number(b.seed.split('-').pop());
      const req = b.scenario === 'province' ? rollProvince(String(n)) : cal.campaignRequest(n, MAPS[b.scenario]);
      const r = b.report;
      points.push({ scenario: b.scenario, n, req: cal.slim(req), winner: r.winner, how: r.how, minutes: r.minutes, sides: r.sides });
    }
  }
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  mkdirSync(join(root, 'sims-results'), { recursive: true });
  writeFileSync(join(root, 'sims-results', `calibration-${stamp}.json`), JSON.stringify(points));
  console.log(`Saved ${points.length} calibration points as sims-results/calibration-${stamp}.json`);
}
for (const name of (opt('--data') ?? '').split(',').filter(Boolean)) {
  const file = resolve(name);
  const text = readFileSync(file, 'utf8');
  const data = JSON.parse(file.endsWith('.b64') ? gunzipSync(Buffer.from(text.replace(/\s+/g, ''), 'base64')).toString('utf8') : text);
  // Calibration points, or a campaign.mjs --resolve real --json file (its battles are points too).
  points.push(...(Array.isArray(data) ? data : data.fought.filter((f) => f.req)));
}
if (!points.length) {
  console.log('No campaign or province battles found.');
  process.exit(1);
}
if (args.includes('--b64')) {
  console.log('BASE64 START');
  console.log(gzipSync(JSON.stringify(points)).toString('base64'));
  console.log('BASE64 END');
}

console.log('');
console.log('Quick-resolve as it is');
console.log(cal.calibrationReport(points, QUICK, args.includes('--by-doctrine')));
if (!args.includes('--no-fit')) {
  const fit = cal.fitQuick(points, cal.fitStart(QUICK), 8, !args.includes('--no-doctrines'));
  console.log('');
  console.log(`Fitted (log-likelihood ${fit.before.toFixed(1)} -> ${fit.after.toFixed(1)}); each number with the range that fits nearly as well:`);
  for (const [name, [lo, hi]] of Object.entries(fit.spread)) {
    const get = (p) => name.split(/[.[\]]/).filter(Boolean).reduce((o, k) => o?.[k], p) ?? 1;
    console.log(`  ${name.padEnd(16)} ${String(+get(QUICK).toFixed(3)).padStart(6)} -> ${String(+get(fit.params).toFixed(3)).padStart(6)}   (${lo.toFixed(2)} to ${hi.toFixed(2)})`);
  }
  console.log('');
  console.log('Quick-resolve with the fitted numbers');
  console.log(cal.calibrationReport(points, fit.params, args.includes('--by-doctrine')));
  console.log('');
  console.log(`Fitted QuickParams: ${JSON.stringify(fit.params)}`);
}
