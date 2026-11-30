import type { DoctrineId } from '../game/doctrines';
import type { Ground } from './borders';

/*
 * How one doctrine fares against another on a kind of ground, as an edge in
 * win rate: +0.1 means it wins 60% of even fights there. Quick-resolve and
 * the strategic AI read the same table, so the AI's sense of a matchup is
 * whatever quick-resolve believes.
 *
 * Ground is the border a battle is fought over (borders.ts). How a doctrine
 * fares on each kind of ground against anyone is measured from real
 * battles and lives in quick-resolve's numbers (QuickParams.ground); this
 * table is for edges between particular doctrines, none measured yet.
 */

type Edges = Partial<Record<Ground, number>>;

/** A doctrine's edge on a kind of ground against anyone, beyond what quick-resolve's fitted numbers say (none yet). */
const GROUND: Partial<Record<DoctrineId, Edges>> = {};

/** A doctrine's edge against one other doctrine, on any ground or on one. */
const AGAINST: Partial<Record<DoctrineId, Partial<Record<DoctrineId, Edges & { any?: number }>>>> = {};

const MAX_EDGE = 0.3;

/** The edge of `a` over `b` on that ground, in win rate (0 is even); edge(b, a) is its negative. */
export function edge(a: DoctrineId, b: DoctrineId, ground: Ground): number {
  if (a === b) return 0;
  const one = (x: DoctrineId, y: DoctrineId) => (GROUND[x]?.[ground] ?? 0) + (AGAINST[x]?.[y]?.[ground] ?? AGAINST[x]?.[y]?.any ?? 0);
  return Math.max(-MAX_EDGE, Math.min(MAX_EDGE, one(a, b) - one(b, a)));
}

/** The factor on a side's weight that gives it that edge in an even fight (win chance A^2 / (A^2 + D^2)). */
export function edgeFactor(a: DoctrineId, b: DoctrineId, ground: Ground): number {
  const e = edge(a, b, ground);
  return Math.sqrt((0.5 + e) / (0.5 - e));
}
