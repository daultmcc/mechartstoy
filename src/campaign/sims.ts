import { strategicAI } from './ai';
import { Campaign, campaignHash, CampaignSettings, checkCampaign, newCampaign, province } from './state';
import { DecisionMaker, playTurn, Resolver } from './turn';
import { quickResolve } from './quick';

/*
 * All-AI campaigns as a test harness (campaign plan, PR 4): the campaign's
 * answer to the battle sims. scripts/campaign.mjs runs these and prints the
 * summary; tests run a few.
 */

export interface CampaignRunOptions {
  map?: string;
  /** Campaign seeds are `${prefix}${k}`. */
  prefix?: string;
  count: number;
  /** Rotate the doctrines and styles round the nations, campaign by campaign, so each plays each starting position. */
  rotate?: boolean;
  resolve?: Resolver;
  /** Changes to make to each new campaign before it starts (after the rotation). */
  setup?: (c: Campaign) => void;
  /** Settings to change from the map's defaults. */
  settings?: Partial<CampaignSettings>;
  seats?: (c: Campaign) => Record<string, DecisionMaker>;
  /** Called after each campaign, for progress. */
  onCampaign?: (k: number, r: CampaignResult) => void;
}

/** One campaign's numbers. */
export interface CampaignResult {
  seed: string;
  turns: number;
  winner: string;
  winnerDoctrine: string;
  how: 'conquest' | 'share' | 'capitals' | 'limit';
  /** Turn the winner first held more provinces than anyone else, for good (it never lost the lead after). */
  ledFrom: number;
  battles: number;
  captures: number;
  /** Attacks that went ahead at under 40% (quick-resolve's chance). */
  longShots: number;
  /** Attacks that won against those odds. */
  upsets: number;
  /** Army-turns with no move or attack, and all army-turns. */
  idle: number;
  armyTurns: number;
  /** Provinces each nation held at the end, by nation. */
  held: Record<string, number>;
  hash: string;
  /** Rule breaks found in any turn (should be none). */
  broken: string[];
}

export function playCampaign(seed: string, opts: Omit<CampaignRunOptions, 'count' | 'prefix' | 'onCampaign'> & { rotation?: number } = {}): CampaignResult {
  let c = newCampaign(opts.map ?? 'strait', seed);
  Object.assign(c.settings, opts.settings);
  if (opts.rotation) {
    const looks = c.nations.map((n) => ({ doctrine: n.doctrine, style: n.style }));
    c.nations.forEach((n, i) => Object.assign(n, looks[(i + opts.rotation!) % looks.length]));
  }
  opts.setup?.(c);
  const seats = opts.seats?.(c) ?? Object.fromEntries(c.nations.map((n) => [n.id, strategicAI]));
  const resolve = opts.resolve ?? quickResolve;
  const broken: string[] = [];
  const leaders: (string | null)[] = [];
  while (!c.winner) {
    c = playTurn(c, seats, resolve);
    for (const e of checkCampaign(c)) broken.push(`turn ${c.turn - 1}: ${e}`);
    for (const a of c.armies) if (province(c, a.province).owner !== a.nation) broken.push(`turn ${c.turn - 1}: army ${a.id} on foreign soil`);
    const counts = c.nations.map((n) => [n.id, c.provinces.filter((p) => p.owner === n.id).length] as const).sort((a, b) => b[1] - a[1]);
    leaders.push(counts[0][1] > (counts[1]?.[1] ?? 0) ? counts[0][0] : null);
  }
  const winner = c.winner;
  let ledFrom = leaders.length;
  while (ledFrom > 0 && leaders[ledFrom - 1] === winner) ledFrom--;
  const last = c.log.at(-1)!.lines.find((l) => l.includes('wins the war')) ?? '';
  const how = /last nation/.test(last) ? 'conquest' : /every capital/.test(last) ? 'capitals' : /turn limit/.test(last) ? 'limit' : 'share';
  const battles = c.log.flatMap((t) => t.battles ?? []);
  const idle = c.log.reduce((s, t) => s + Object.values(t.idle ?? {}).reduce((x, y) => x + y, 0), 0);
  const armyTurns = c.log.reduce((s, t) => s + (t.armies ?? 0), 0);
  return {
    seed,
    turns: c.turn - 1,
    winner,
    winnerDoctrine: c.nations.find((n) => n.id === winner)!.doctrine,
    how,
    ledFrom: ledFrom + 1,
    battles: battles.length,
    captures: battles.filter((b) => b.held !== b.defender).length,
    longShots: battles.filter((b) => b.chance < 0.4).length,
    upsets: battles.filter((b) => b.chance < 0.4 && b.held !== b.defender).length,
    idle,
    armyTurns,
    held: Object.fromEntries(c.nations.map((n) => [n.id, c.provinces.filter((p) => p.owner === n.id).length])),
    hash: campaignHash(c),
    broken,
  };
}

export function runCampaigns(opts: CampaignRunOptions): CampaignResult[] {
  const out: CampaignResult[] = [];
  const nations = newCampaign(opts.map ?? 'strait', 'x').nations.length;
  for (let k = 0; k < opts.count; k++) {
    const r = playCampaign(`${opts.prefix ?? 'c'}${k}`, { ...opts, rotation: opts.rotate ? k % nations : 0 });
    out.push(r);
    opts.onCampaign?.(k, r);
  }
  return out;
}

/** The summary scripts/campaign.mjs prints. */
export function summarize(results: CampaignResult[]): string {
  const n = results.length;
  const pct = (x: number) => `${Math.round((100 * x) / Math.max(1, n))}%`;
  const q = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(f * xs.length))] ?? 0;
  const turns = results.map((r) => r.turns);
  const lines: string[] = [];
  lines.push(`${n} campaigns`);
  lines.push('');
  lines.push('Length');
  lines.push(`  turns: median ${q(turns, 0.5)}, 10% ${q(turns, 0.1)}, 90% ${q(turns, 0.9)}, longest ${Math.max(...turns)}`);
  lines.push(`  decided by turn 10: ${pct(results.filter((r) => r.turns <= 10).length)}; hit the turn limit: ${pct(results.filter((r) => r.how === 'limit').length)}`);
  const hows = ['share', 'capitals', 'conquest', 'limit'] as const;
  lines.push(`  won by: ${hows.map((h) => `${h} ${pct(results.filter((r) => r.how === h).length)}`).join(', ')}`);
  lines.push('');
  lines.push('Who wins');
  const tally = (key: (r: CampaignResult) => string) => {
    const m = new Map<string, number>();
    for (const r of results) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v)}`).join(', ');
  };
  lines.push(`  by starting position: ${tally((r) => r.winner)}`);
  lines.push(`  by doctrine: ${tally((r) => r.winnerDoctrine)}`);
  lines.push('');
  lines.push('Snowball');
  const led = results.map((r) => r.ledFrom);
  const run = results.map((r) => r.turns - r.ledFrom + 1);
  lines.push(`  winner led for good from turn: median ${q(led, 0.5)}, 10% ${q(led, 0.1)}, 90% ${q(led, 0.9)}`);
  lines.push(`  turns from taking the lead to winning: median ${q(run, 0.5)}, 10% ${q(run, 0.1)}, 90% ${q(run, 0.9)}`);
  lines.push('');
  lines.push('Tempo');
  const sum = (f: (r: CampaignResult) => number) => results.reduce((s, r) => s + f(r), 0);
  const allTurns = sum((r) => r.turns);
  const battles = sum((r) => r.battles);
  lines.push(`  battles a turn: ${(battles / Math.max(1, allTurns)).toFixed(2)}; provinces changing hands a turn: ${(sum((r) => r.captures) / Math.max(1, allTurns)).toFixed(2)}`);
  lines.push(`  attacks taken: ${pct2(sum((r) => r.captures), battles)} of battles; long shots (under 40%): ${pct2(sum((r) => r.longShots), battles)}, of which won ${pct2(sum((r) => r.upsets), sum((r) => r.longShots))}`);
  lines.push(`  idle armies: ${pct2(sum((r) => r.idle), sum((r) => r.armyTurns))} of army-turns`);
  lines.push('');
  const broken = results.filter((r) => r.broken.length);
  lines.push(`Invariants: ${broken.length ? `${broken.length} campaigns broke a rule, first: ${broken[0].seed} ${broken[0].broken[0]}` : 'every turn of every campaign kept the rules'}`);
  return lines.join('\n');
}

function pct2(a: number, b: number): string {
  return `${Math.round((100 * a) / Math.max(1, b))}%`;
}
