import * as DM from '../core/dmath';
import type { Rng } from '../core/rng';
import { campFor } from './generator';
import { Ground, groundOf } from './borders';
import { edgeFactor } from './matchups';
import type { BattleRequest } from './province';
import type { DoctrineId } from '../game/doctrines';
import type { BattleReport, SideReport } from './report';

/*
 * Quick-resolve (campaign plan, PRs 3 and 5): a battle's report without
 * playing it, for tests and campaign sims, where hundreds of whole campaigns
 * must run in seconds. It hands back the same report a real battle does
 * (report.ts), so aftermath.ts can't tell them apart.
 *
 * - Each side's weight: a defender's army (or what its reserve could put in
 *   the field, up to reserveDefence) plus the base's own defences
 *   (garrison), times its base tier or camp; an attacker's strength, which
 *   levels off for big armies (saturation), times its camp. Both times
 *   supply and techs (techEdge each: research only comes from fighting, so a
 *   nation that sits tight falls behind), and for an attacker its
 *   doctrine's edge over the defender's on that ground (matchups.ts).
 *   Armies attacking together add less than they would alone (join).
 * - The attackers win with chance A^k / (A^k + D^k).
 * - Costs follow what real battles cost (calibration, PR 5): a base fights
 *   on whatever its reserve holds (it builds while it stands), so a held
 *   base spends about what the attackers did and a fallen one a couple of
 *   armies; a winning attacker spends under half its army and gets much of
 *   that back, a beaten one spends most of it.
 *
 * The numbers were fitted to 1,179 real battles (campaign/calibrate.ts,
 * `npm run calibrate`): 100 as Strait campaigns asked for them, 100 rolled
 * provinces, and the 979 battles of 24 whole Strait campaigns fought for
 * real. Real battles care less about strength than a square law would
 * (exponent 1), a second army adds little, and a province from development
 * 2 up has a real base that holds out against one full army more often than
 * not. Tidewater fights about three times as hard as Armour or Raiders in
 * these battles, on every kind of ground (it won 88% of the real Strait
 * campaigns), so it carries that number here until the battles are
 * rebalanced; doctrines not yet measured count as 1. Refit after a balance
 * pass that changes how province battles go.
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
  /**
   * An attacker's pool buys staying power more than punch (a camp builds at
   * its own pace; a bigger pool only lasts longer), so strength counts as
   * S * (1 - e^(-s/S)): about linear for small armies, levelling off towards
   * S. Infinity for plain strength.
   */
  saturation: number;
  /** What each attacking army after the strongest adds, as a share of its weight: armies that come together don't fight as one. */
  join: number;
  /** How a doctrine fares in campaign battles beyond what the rest explains, attacking or defending (1 for even; missing ones count 1). */
  doctrine?: Record<string, number>;
  /** On top of that, by the ground the battle is fought on (borders.ts): a doctrine strong on wet ground and weak on dry. Missing ones count 1. */
  ground?: Record<string, Partial<Record<Ground, number>>>;
}

/** Fitted to the calibration battles of 2026-11-29 (log-likelihood -127 -> -105 over 200 battles; see the PR), rounded. */
export const QUICK: QuickParams = {
  exponent: 1,
  reserveDefence: 3.3,
  baseFactor: [0.28, 0.78, 2.5, 2.4, 2.4],
  garrison: [0.5, 1, 1.5, 2, 3],
  techEdge: 0.06,
  camp: { lightCamp: 0.65, camp: 0.7, fullCamp: 1 },
  cutOff: 0.72,
  saturation: 38,
  join: 0.19,
  // Measured on the Strait only (see above); every other doctrine counts as 1.
  doctrine: { armour: 1.05, raiders: 0.95, tidewater: 3.2 },
  // By ground (borders.ts): fitted on 1,020 real battles over all three maps, with and without borders (2026-11-30).
  ground: { tidewater: { wet: 2.2, mixed: 1.1, dry: 0.36, high: 0.42 } },
};

/** The first cut's numbers (PR 3), for comparison. */
export const QUICK_PR3: QuickParams = {
  exponent: 2,
  reserveDefence: 4,
  baseFactor: [0.7, 0.85, 1, 1.3, 1.6],
  garrison: [0.5, 1, 1.5, 2, 3],
  techEdge: 0.06,
  camp: { lightCamp: 0.75, camp: 0.9, fullCamp: 1 },
  cutOff: 0.85,
  saturation: Infinity,
  join: 1,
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
  const defDoctrine = doctrine(req.defender?.nation ?? req.province.owner);
  const ground = groundOf(req.province.band, req.border);
  const power = (d: string | undefined) => doctrinePower(d, ground, p);
  const D = Math.max(0.1, (defStrength + garrison) * defFactor * (req.defender && !req.defender.supplied ? p.cutOff : 1) * tech(req.defender?.nation ?? req.province.owner) * power(defDoctrine));
  const weights = req.attackers.map((a) => {
    const d = doctrine(a.nation);
    const matchup = d && defDoctrine ? edgeFactor(d, defDoctrine, ground) : 1;
    const s = p.saturation === Infinity ? a.strength : p.saturation * (1 - DM.exp(-a.strength / p.saturation));
    return s * p.camp[campFor(a.committed)] * (a.supplied ? 1 : p.cutOff) * matchup * tech(a.nation) * power(d);
  });
  const order = [...weights].sort((x, y) => y - x);
  const A = Math.max(0.1, order.reduce((t, w, i) => t + (i === 0 ? w : w * p.join), 0));
  return { defStrength, garrison, D, weights, A };
}

/** How hard a doctrine fights on a kind of ground, as quick-resolve sees it (1 for even). */
export function doctrinePower(d: string | undefined, ground: Ground, p: QuickParams = QUICK): number {
  if (!d) return 1;
  return (p.doctrine?.[d] || 1) * (p.ground?.[d]?.[ground] || 1);
}

/** How much more `a` is worth than `b` on that ground (for the strategic AI's sense of a threat). */
export function matchupFactor(a: DoctrineId, b: DoctrineId, ground: Ground, p: QuickParams = QUICK): number {
  return (doctrinePower(a, ground, p) / doctrinePower(b, ground, p)) * edgeFactor(a, b, ground);
}

/** The attackers' chance of winning, as quick-resolve sees it. */
export function winChance(req: BattleRequest, p: QuickParams = QUICK): number {
  const { A, D } = weigh(req, p);
  return 1 / (1 + DM.pow(D / A, p.exponent));
}

export function quickResolve(req: BattleRequest, rng: Rng): BattleReport {
  const { D, A } = weigh(req);
  const attackersWin = rng.next() < 1 / (1 + DM.pow(D / A, QUICK.exponent));
  const { defender, attackers, withdrew } = quickCosts(req, attackersWin, rng);
  const close = Math.min(A, D) / Math.max(A, D);
  return {
    winner: attackersWin ? 'attackers' : 'defender',
    how: attackersWin ? 'razed' : withdrew ? 'withdrawal' : 'razed',
    minutes: r2(4 + 10 * close * rng.range(0.5, 1.5)),
    sides: [defender, ...attackers],
    baseLost: attackersWin ? 1 : r2(rng.range(0, 0.6) * close),
    front: null,
    forts: [],
    towns: [],
    supersLost: [],
    damBroken: false,
    quick: true,
  };
}

/**
 * What each side spends and gets back, in full armies, once the winner is
 * known; the ranges are around the calibration battles' averages.
 */
export function quickCosts(req: BattleRequest, attackersWin: boolean, rng: Rng): { defender: SideReport; attackers: SideReport[]; withdrew: boolean } {
  if (attackersWin) {
    // The base fell: it spent one or two armies, whatever its reserve; the attackers about a third of theirs, and kept nearly half of that.
    const attackers = req.attackers.map((a) => {
      const spent = a.strength * rng.range(0.2, 0.47);
      return { spent: r2(spent), kept: r2(spent * rng.range(0.3, 0.5)), withdrew: false };
    });
    return { defender: { spent: r2(rng.range(0.8, 2.1)), kept: 0, withdrew: false }, attackers, withdrew: false };
  }
  // The base held: the attackers spent over half of what they brought (and got a little back if they pulled out in time); the base a little less, and kept a quarter of it.
  const withdrew = rng.chance(0.27);
  const attackers = req.attackers.map((a) => {
    const spent = a.strength * rng.range(0.35, 0.7);
    return { spent: r2(spent), kept: r2(withdrew ? spent * rng.range(0.03, 0.14) : 0), withdrew };
  });
  const spent = attackers.reduce((t, a) => t + a.spent, 0) * rng.range(0.5, 0.95);
  return { defender: { spent: r2(spent), kept: r2(spent * rng.range(0.15, 0.38)), withdrew: false }, attackers, withdrew };
}

function r2(v: number): number {
  return Math.round(v * 100) / 100 || 0;
}
