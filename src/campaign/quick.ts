import type { Rng } from '../core/rng';
import { campFor } from './generator';
import { edgeFactor } from './matchups';
import type { BattleRequest } from './province';
import type { BattleReport } from './report';

/*
 * Quick-resolve, first cut (campaign plan, PR 3): a battle's report without
 * playing it, for tests and campaign sims, where hundreds of whole campaigns
 * must run in seconds. It hands back the same report a real battle does
 * (report.ts), so aftermath.ts can't tell them apart. The numbers here are
 * stand-ins; PR 5 fits them to province-scenario sims and checks them
 * against real campaigns.
 *
 * - Each side's weight: its strength (a base fighting from the reserve
 *   counts what it could build, up to RESERVE_DEFENCE; a base also counts
 *   its own turrets and walls, GARRISON), times its base tier
 *   or camp, times supply, times its techs (TECH_EDGE each: research only
 *   comes from fighting, so a nation that sits tight falls behind), and for
 *   an attacker its doctrine's edge over the defender's on that ground
 *   (matchups.ts).
 * - The attackers win with chance A^2 / (A^2 + D^2), Lanchester-style.
 * - The loser spends most of what it brought; the winner spends in
 *   proportion to how hard the loser pushed. Survivors come back.
 */

/** Quick-resolve's numbers, in one place so calibration (calibrate.ts) can try others. */
export interface QuickParams {
  /** Win chance is A^k / (A^k + D^k). */
  exponent: number;
  /** A base with no army stationed defends with what its reserve could build in one battle, at most. */
  reserveDefence: number;
  /** How much a defending base multiplies its strength, by development (frontier to capital). */
  baseFactor: number[];
  /** What a base's own defences are worth, in full armies, by development: they fight even with the reserve spent. */
  garrison: number[];
  /** How much each tech a nation has researched adds to its weight in battle. */
  techEdge: number;
  /** A camp's worth, by kind (an attacker's, or a defender's in a meeting). */
  camp: Record<string, number>;
  /** A side out of supply. */
  cutOff: number;
}

export const QUICK: QuickParams = {
  exponent: 2,
  reserveDefence: 4,
  baseFactor: [0.7, 0.85, 1, 1.3, 1.6],
  garrison: [0.5, 1, 1.5, 2, 3],
  techEdge: 0.06,
  camp: { lightCamp: 0.75, camp: 0.9, fullCamp: 1 },
  cutOff: 0.85,
};
export const RESERVE_DEFENCE = QUICK.reserveDefence;
export const GARRISON = QUICK.garrison;
export const TECH_EDGE = QUICK.techEdge;

/** Each side's weight in a battle (see the notes at the top): the defender's, and each attacker's. */
export function weigh(req: BattleRequest, p: QuickParams = QUICK): { defStrength: number; garrison: number; D: number; weights: number[]; A: number } {
  const doctrine = (id: string) => req.nations.find((n) => n.id === id)?.doctrine;
  const tech = (id: string) => 1 + p.techEdge * (req.nations.find((n) => n.id === id)?.techs.length ?? 0);
  const defStrength = req.defender?.strength ?? Math.min(req.reserve, p.reserveDefence);
  const garrison = req.meeting ? 0 : p.garrison[req.province.development];
  const defFactor = req.meeting ? p.camp[campFor(req.defender?.committed ?? 1)] : p.baseFactor[req.province.development];
  const D = Math.max(0.1, (defStrength + garrison) * defFactor * (req.defender && !req.defender.supplied ? p.cutOff : 1) * tech(req.defender?.nation ?? req.province.owner));
  const defDoctrine = doctrine(req.defender?.nation ?? req.province.owner);
  const weights = req.attackers.map((a) => {
    const d = doctrine(a.nation);
    const matchup = d && defDoctrine ? edgeFactor(d, defDoctrine, req.province.band) : 1;
    return a.strength * p.camp[campFor(a.committed)] * (a.supplied ? 1 : p.cutOff) * matchup * tech(a.nation);
  });
  const A = Math.max(0.1, weights.reduce((t, w) => t + w, 0));
  return { defStrength, garrison, D, weights, A };
}

/** The attackers' chance of winning, as quick-resolve sees it. */
export function winChance(req: BattleRequest, p: QuickParams = QUICK): number {
  const { A, D } = weigh(req, p);
  return 1 / (1 + Math.pow(D / A, p.exponent));
}

export function quickResolve(req: BattleRequest, rng: Rng): BattleReport {
  const { defStrength, garrison, D, weights, A } = weigh(req);
  const attackersWin = rng.next() < 1 / (1 + Math.pow(D / A, QUICK.exponent));

  // The loser spends most of what it brought; the winner what it took to beat that. A fallen base's own defences cost nobody's reserve.
  const loserBrought = attackersWin ? defStrength + garrison : req.attackers.reduce((t, a) => t + a.strength, 0);
  const loserSpent = loserBrought * rng.range(0.75, 1.05);
  const winnerSpent = loserSpent * (attackersWin ? D / A : A / D) * rng.range(0.7, 1.1);
  const withdrew = !attackersWin && rng.chance(0.5);
  const defender = attackersWin
    ? { spent: r2(Math.min(loserSpent, defStrength)), kept: 0, withdrew: false }
    : { spent: r2(winnerSpent), kept: r2(winnerSpent * rng.range(0.15, 0.35)), withdrew: false };
  const attackerSide = (k: number) => {
    const share = weights[k] / A;
    return attackersWin
      ? { spent: r2(winnerSpent * share), kept: r2(winnerSpent * share * rng.range(0.15, 0.35)), withdrew: false }
      : { spent: r2(loserSpent * share), kept: r2(withdrew ? loserSpent * share * rng.range(0.05, 0.15) : 0), withdrew };
  };
  const close = Math.min(A, D) / Math.max(A, D);
  return {
    winner: attackersWin ? 'attackers' : 'defender',
    how: attackersWin ? 'razed' : withdrew ? 'withdrawal' : 'razed',
    minutes: r2(5 + 25 * close * rng.range(0.7, 1.2)),
    sides: [defender, ...req.attackers.map((_, k) => attackerSide(k))],
    baseLost: attackersWin ? 1 : r2(rng.range(0, 0.6) * close),
    front: null,
    forts: [],
    towns: [],
    supersLost: [],
    damBroken: false,
    quick: true,
  };
}

function r2(v: number): number {
  return Math.round(v * 100) / 100 || 0;
}
