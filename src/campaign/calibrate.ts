import * as D from '../core/dmath';
import type { BattleRequest } from './province';
import { groundOf, GROUNDS } from './borders';
import { hashSeed, Rng } from '../core/rng';
import { QUICK, quickCosts, QuickParams, weigh, winChance } from './quick';
import type { BattleReport } from './report';
import { CampaignSession } from './session';

/*
 * Calibrating quick-resolve (campaign plan, PR 5): real battles played from
 * campaign requests, set against what quick-resolve would have said.
 *
 * The sims' opt-in `campaign` scenario plays battles exactly as all-AI
 * Strait campaigns ask for them, and `province` plays rolled provinces
 * (any doctrines, wider odds). scripts/calibrate.mjs turns a saved run into
 * calibration points, prints how well quick-resolve's chances and costs
 * match, and fits its numbers (QuickParams) to the battles.
 */

/** Battles taken from each Strait campaign, spread over its turns. */
const PER_CAMPAIGN = 6;
const campaigns = new Map<string, BattleRequest[]>();

/**
 * The n-th calibration battle (from 1): a battle an all-AI campaign on the
 * map (the Strait unless named) asked for. Which battles these are depends
 * on the AI and quick-resolve, not on the battlefields, so a run before and
 * after a battlefield change plays the same requests; calibration points
 * keep their requests anyway (see CalibrationPoint).
 */
export function campaignRequest(n: number, map = 'strait'): BattleRequest {
  const k = Math.floor((n - 1) / PER_CAMPAIGN);
  let list = campaigns.get(`${map}:${k}`);
  if (!list) {
    const s = new CampaignSession(map, map === 'strait' ? `cal${k}` : `cal-${map}-${k}`);
    s.playToEnd();
    list = s.requests.flat();
    campaigns.set(`${map}:${k}`, list);
  }
  const i = (n - 1) % PER_CAMPAIGN;
  return structuredClone(list[Math.floor((i * list.length) / PER_CAMPAIGN)]);
}

/** What quick-resolve reads of a request, and no more (so a point stays small). */
export type SlimRequest = Pick<BattleRequest, 'attackers' | 'defender' | 'reserve' | 'meeting' | 'turn' | 'border'> & {
  province: Pick<BattleRequest['province'], 'development' | 'band' | 'owner' | 'capital'>;
  nations: Pick<BattleRequest['nations'][number], 'id' | 'doctrine' | 'techs'>[];
};

export function slim(req: BattleRequest): SlimRequest {
  const { development, band, owner, capital } = req.province;
  return {
    province: { development, band, owner, capital },
    nations: req.nations.map(({ id, doctrine, techs }) => ({ id, doctrine, techs })),
    attackers: req.attackers,
    defender: req.defender,
    reserve: req.reserve,
    turn: req.turn,
    ...(req.meeting ? { meeting: true } : {}),
    ...(req.border ? { border: req.border } : {}),
  };
}

/** One real battle: the request and what happened. */
export interface CalibrationPoint {
  scenario: string;
  n: number;
  req: SlimRequest;
  winner: BattleReport['winner'];
  how: BattleReport['how'];
  minutes: number;
  sides: BattleReport['sides'];
}

const asRequest = (r: SlimRequest) => r as unknown as BattleRequest;
const attackersWon = (p: CalibrationPoint) => p.winner === 'attackers';

/** Log-likelihood of the battles' winners under a set of numbers. */
export function logLikelihood(points: CalibrationPoint[], params: QuickParams): number {
  let ll = 0;
  for (const p of points) {
    const c = Math.min(0.995, Math.max(0.005, winChance(asRequest(p.req), params)));
    ll += D.log(attackersWon(p) ? c : 1 - c);
  }
  return ll;
}

/** The numbers calibration may move, each with how far it trusts the old value (a prior, as the spread of its logarithm). */
interface Knob {
  name: string;
  get(p: QuickParams): number;
  set(p: QuickParams, v: number): void;
  prior: number;
}

const KNOBS: Knob[] = [
  { name: 'exponent', get: (p) => p.exponent, set: (p, v) => (p.exponent = v), prior: 0.5 },
  { name: 'reserveDefence', get: (p) => p.reserveDefence, set: (p, v) => (p.reserveDefence = v), prior: 0.4 },
  ...[0, 1, 2, 3, 4].map((d) => ({ name: `baseFactor[${d}]`, get: (p: QuickParams) => p.baseFactor[d], set: (p: QuickParams, v: number) => (p.baseFactor[d] = v), prior: 0.3 })),
  ...['lightCamp', 'camp'].map((k) => ({ name: `camp.${k}`, get: (p: QuickParams) => p.camp[k], set: (p: QuickParams, v: number) => (p.camp[k] = v), prior: 0.2 })),
  { name: 'cutOff', get: (p) => p.cutOff, set: (p, v) => (p.cutOff = v), prior: 0.15 },
  { name: 'saturation', get: (p) => p.saturation, set: (p, v) => (p.saturation = v), prior: 1 },
  { name: 'join', get: (p) => p.join, set: (p, v) => (p.join = v), prior: 0.5 },
];

/** Where a fit starts: the numbers as they are, with a finite saturation (a fit can't scale infinity). */
export function fitStart(p: QuickParams = QUICK): QuickParams {
  const q = structuredClone(p);
  if (!Number.isFinite(q.saturation)) q.saturation = 30;
  return q;
}

/** Battles a doctrine must turn up in before the fit gives it a number of its own... */
const DOCTRINE_SEEN = 40;
/** ...and on one kind of ground before it gets a number for that ground. */
const GROUND_SEEN = 25;

const STEPS = Array.from({ length: 41 }, (_, i) => D.exp(((i - 20) / 20) * D.log(2)));

/**
 * Fit quick-resolve's numbers to the battles: the most likely numbers given
 * the winners, pulled towards the old ones by their priors (a couple of
 * hundred battles can't pin down eleven numbers alone). Coordinate ascent
 * over a grid of x0.5 to x2 per number.
 */
export function fitQuick(points: CalibrationPoint[], start: QuickParams = fitStart(), rounds = 8, doctrines = true, only?: (knob: string) => boolean): { params: QuickParams; before: number; after: number; spread: Record<string, [number, number]> } {
  const p: QuickParams = structuredClone(start);
  // A knob per doctrine seen often enough to say something about (in at least DOCTRINE_SEEN battles),
  // and per doctrine and ground (borders.ts) where it fought GROUND_SEEN battles on that ground.
  const seen = new Map<string, number>();
  const onGround = new Map<string, number>();
  for (const pt of points) {
    const g = groundOf(pt.req.province.band, pt.req.border);
    for (const d of new Set(pt.req.nations.map((n) => n.doctrine))) {
      seen.set(d, (seen.get(d) ?? 0) + 1);
      onGround.set(`${d}.${g}`, (onGround.get(`${d}.${g}`) ?? 0) + 1);
    }
  }
  p.doctrine = { ...(p.doctrine ?? {}) };
  p.ground = structuredClone(p.ground ?? {});
  const knobs: Knob[] = [...KNOBS];
  if (doctrines)
    for (const [d, n] of [...seen].sort()) {
      if (n < DOCTRINE_SEEN) continue;
      p.doctrine[d] ??= 1;
      knobs.push({ name: `doctrine.${d}`, get: (q) => q.doctrine?.[d] ?? 1, set: (q, v) => ((q.doctrine ??= {})[d] = v), prior: 0.25 });
      for (const g of GROUNDS) {
        if ((onGround.get(`${d}.${g}`) ?? 0) < GROUND_SEEN) continue;
        knobs.push({ name: `ground.${d}.${g}`, get: (q) => q.ground?.[d]?.[g] ?? 1, set: (q, v) => (((q.ground ??= {})[d] ??= {})[g] = v), prior: 0.5 });
      }
    }
  if (only) knobs.splice(0, knobs.length, ...knobs.filter((k) => only(k.name)));
  const first = structuredClone(p);
  const prior = (q: QuickParams) => knobs.reduce((t, k) => t - 0.5 * sq(D.log(k.get(q) / k.get(first)) / k.prior), 0);
  const score = (q: QuickParams) => logLikelihood(points, q) + prior(q);
  for (let r = 0; r < rounds; r++) {
    for (const k of knobs) {
      const base = k.get(p);
      let best = base;
      let bestScore = score(p);
      for (const m of STEPS) {
        k.set(p, base * m);
        const s = score(p);
        if (s > bestScore + 1e-9) {
          bestScore = s;
          best = base * m;
        }
      }
      k.set(p, best);
    }
  }
  // How far each number can move before the fit is clearly worse (2 log-likelihood units, about a 95% range).
  const spread: Record<string, [number, number]> = {};
  const top = score(p);
  for (const k of knobs) {
    const v = k.get(p);
    let lo = v;
    let hi = v;
    for (const m of STEPS) {
      k.set(p, v * m);
      if (score(p) > top - 2) {
        lo = Math.min(lo, v * m);
        hi = Math.max(hi, v * m);
      }
    }
    k.set(p, v);
    spread[k.name] = [lo, hi];
  }
  return { params: p, before: logLikelihood(points, start), after: logLikelihood(points, p), spread };
}

/** The plain-text report scripts/calibrate.mjs prints: chances against results, then costs. */
export function calibrationReport(points: CalibrationPoint[], params: QuickParams = QUICK, byDoctrine = false): string {
  const lines: string[] = [];
  const n = points.length;
  const pct = (x: number) => `${Math.round(100 * x)}%`;
  const won = points.filter(attackersWon).length;
  const expected = points.reduce((t, p) => t + winChance(asRequest(p.req), params), 0);
  const brier = points.reduce((t, p) => t + sq(winChance(asRequest(p.req), params) - (attackersWon(p) ? 1 : 0)), 0) / Math.max(1, n);
  lines.push(`${n} battles; attackers won ${won} (${pct(won / Math.max(1, n))}), quick-resolve expected ${expected.toFixed(1)} (${pct(expected / Math.max(1, n))})`);
  lines.push(`log-likelihood ${logLikelihood(points, params).toFixed(1)} (a coin flip scores ${(n * D.log(0.5)).toFixed(1)}), Brier ${brier.toFixed(3)} (a coin flip 0.250)`);
  lines.push('');
  const table = (title: string, groups: [string, CalibrationPoint[]][]) => {
    lines.push(title);
    lines.push(`  ${'group'.padEnd(26)} ${'battles'.padStart(7)} ${'won'.padStart(6)} ${'expected'.padStart(9)}`);
    for (const [label, g] of groups) {
      if (!g.length) continue;
      const w = g.filter(attackersWon).length / g.length;
      const e = g.reduce((t, p) => t + winChance(asRequest(p.req), params), 0) / g.length;
      const se = Math.sqrt(Math.max(e * (1 - e), 0.01) / g.length);
      const flag = Math.abs(w - e) > 2 * se ? '  <- off' : '';
      lines.push(`  ${label.padEnd(26)} ${String(g.length).padStart(7)} ${pct(w).padStart(6)} ${pct(e).padStart(9)}${flag}`);
    }
    lines.push('');
  };
  const chance = (p: CalibrationPoint) => winChance(asRequest(p.req), params);
  table(
    'Attackers\' chance, as quick-resolve put it, against how often they won',
    [
      [0, 0.2],
      [0.2, 0.4],
      [0.4, 0.6],
      [0.6, 0.8],
      [0.8, 1.01],
    ].map(([a, b]) => [`chance ${pct(a)}-${pct(Math.min(1, b))}`, points.filter((p) => chance(p) >= a && chance(p) < b)]),
  );
  const by = (key: (p: CalibrationPoint) => string) => {
    const m = new Map<string, CalibrationPoint[]>();
    for (const p of points) m.set(key(p), [...(m.get(key(p)) ?? []), p]);
    return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  };
  table('By source', by((p) => p.scenario));
  table('By kind', by((p) => (p.req.meeting ? 'meeting' : p.req.defender ? 'siege (army in the base)' : 'assault (reserve defends)')));
  table('By development', by((p) => `development ${p.req.province.development}`));
  table('By attackers', by((p) => `${p.req.attackers.length} attacker${p.req.attackers.length > 1 ? 's' : ''}`));
  if (byDoctrine) {
    const docOf = (p: CalibrationPoint, id: string) => p.req.nations.find((n) => n.id === id)?.doctrine ?? '?';
    table('By the attackers\' doctrine', by((p) => docOf(p, p.req.attackers[0].nation)));
    table('By the defender\'s doctrine', by((p) => docOf(p, p.req.defender?.nation ?? p.req.province.owner)));
  }
  table(
    'By strength brought (attackers against the defender\'s army or reserve)',
    by((p) => {
      const a = p.req.attackers.reduce((t, x) => t + x.strength, 0);
      const d = p.req.defender?.strength ?? p.req.reserve;
      const r = a / Math.max(0.5, d);
      return r < 0.75 ? 'a: under 0.75x' : r < 1.25 ? 'b: 0.75-1.25x' : r < 2 ? 'c: 1.25-2x' : 'd: 2x or more';
    }),
  );

  // Costs: what each side spent and kept, against what quick-resolve hands back for the same battle with the same winner.
  lines.push('Costs, in full armies: real battles, and quick-resolve on the same battles with the same winner in brackets');
  const mean = (xs: number[]) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : NaN);
  const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '-');
  const rng = new Rng(hashSeed('calibration costs'));
  const rows = points.map((p) => {
    const req = asRequest(p.req);
    const w = weigh(req, params);
    const q = quickCosts(req, attackersWon(p), rng);
    const sum = (xs: { spent: number; kept: number }[], k: 'spent' | 'kept') => xs.reduce((t, x) => t + x[k], 0);
    return {
      p,
      pool: p.req.attackers.reduce((t, a) => t + a.strength, 0),
      real: { attSpent: sum(p.sides.slice(1), 'spent'), attKept: sum(p.sides.slice(1), 'kept'), defSpent: p.sides[0].spent, defKept: p.sides[0].kept, withdrew: p.sides.slice(1).some((s) => s.withdrew) },
      quick: { attSpent: sum(q.attackers, 'spent'), attKept: sum(q.attackers, 'kept'), defSpent: q.defender.spent, defKept: q.defender.kept, withdrew: q.withdrew },
      close: Math.min(w.A, w.D) / Math.max(w.A, w.D),
    };
  });
  for (const [label, g] of [
    ['attackers won', rows.filter((r) => attackersWon(r.p))],
    ['defender held', rows.filter((r) => !attackersWon(r.p))],
  ] as const) {
    if (!g.length) continue;
    const both = (f: (x: (typeof g)[number]['real']) => number) => `${f2(mean(g.map((r) => f(r.real))))} [${f2(mean(g.map((r) => f(r.quick))))}]`;
    lines.push(`  ${label} (${g.length}), attackers bringing ${f2(mean(g.map((r) => r.pool)))} on average:`);
    lines.push(`    attackers spent ${both((x) => x.attSpent)}, kept ${both((x) => x.attKept)}; defender spent ${both((x) => x.defSpent)}, kept ${both((x) => x.defKept)}`);
    if (label === 'defender held') lines.push(`    beaten attackers withdrew in ${pct(g.filter((r) => r.real.withdrew).length / g.length)} [${pct(g.filter((r) => r.quick.withdrew).length / g.length)}]`);
  }
  const mins = rows.map((r) => r.p.minutes);
  lines.push(`  minutes: median ${f2([...mins].sort((a, b) => a - b)[Math.floor(mins.length / 2)] ?? NaN)}; close fights (within 1.5x) ${f2(mean(rows.filter((r) => r.close > 0.67).map((r) => r.p.minutes)))}, lopsided ${f2(mean(rows.filter((r) => r.close <= 0.67).map((r) => r.p.minutes)))}`);
  lines.push(`  how they ended: ${[...by((p) => p.how ?? 'undecided')].map(([k, g]) => `${k} ${g.length}`).join(', ')}`);
  return lines.join('\n');
}

function sq(x: number): number {
  return x * x;
}
