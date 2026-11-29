import type { Rng } from '../core/rng';
import { campFor } from './generator';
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
 *   counts what it could build, up to RESERVE_DEFENCE), times its base tier
 *   or camp, times supply.
 * - The attackers win with chance A^2 / (A^2 + D^2), Lanchester-style.
 * - The loser spends most of what it brought; the winner spends in
 *   proportion to how hard the loser pushed. Survivors come back.
 */

/** A base with no army stationed defends with what its reserve could build in one battle, at most. */
export const RESERVE_DEFENCE = 4;
/** How much a defending base multiplies its strength, by development (frontier to capital). */
const BASE_FACTOR = [0.7, 0.85, 1, 1.3, 1.6];
const CAMP_FACTOR: Record<string, number> = { lightCamp: 0.75, camp: 0.9, fullCamp: 1 };
const CUT_OFF = 0.85;

export function quickResolve(req: BattleRequest, rng: Rng): BattleReport {
  const defStrength = req.defender?.strength ?? Math.min(req.reserve, RESERVE_DEFENCE);
  const defFactor = req.meeting ? CAMP_FACTOR[campFor(req.defender?.committed ?? 1)] : BASE_FACTOR[req.province.development];
  const D = Math.max(0.1, defStrength * defFactor * (req.defender && !req.defender.supplied ? CUT_OFF : 1));
  const weights = req.attackers.map((a) => a.strength * CAMP_FACTOR[campFor(a.committed)] * (a.supplied ? 1 : CUT_OFF));
  const A = Math.max(0.1, weights.reduce((t, w) => t + w, 0));
  const attackersWin = rng.next() < (A * A) / (A * A + D * D);

  // The loser spends most of what it brought; the winner what it took to beat that.
  const loserBrought = attackersWin ? defStrength : req.attackers.reduce((t, a) => t + a.strength, 0);
  const loserSpent = loserBrought * rng.range(0.75, 1.05);
  const winnerSpent = loserSpent * (attackersWin ? D / A : A / D) * rng.range(0.7, 1.1);
  const withdrew = !attackersWin && rng.chance(0.5);
  const defender = attackersWin
    ? { spent: r2(loserSpent), kept: 0, withdrew: false }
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
