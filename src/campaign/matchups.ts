import type { DoctrineId } from '../game/doctrines';
import type { TerrainBand } from './province';

/*
 * How one doctrine fares against another on a kind of ground, as an edge in
 * win rate: +0.1 means it wins 60% of even fights there. Quick-resolve and
 * the strategic AI read the same table, so the AI's sense of a matchup is
 * whatever quick-resolve believes.
 *
 * A stand-in for now: the one edge every balance pass has shown (Tidewater
 * on wet ground, weaker on dry), everything else even. PR 5 fills it from
 * province-scenario sims.
 */

type Edges = Partial<Record<TerrainBand, number>>;

/** A doctrine's edge on a kind of ground against anyone. */
const GROUND: Partial<Record<DoctrineId, Edges>> = {
  tidewater: { coast: 0.12, forest: 0.03, desert: -0.06, highland: -0.06 },
};

/** A doctrine's edge against one other doctrine, on any ground or on one. */
const AGAINST: Partial<Record<DoctrineId, Partial<Record<DoctrineId, Edges & { any?: number }>>>> = {};

const MAX_EDGE = 0.3;

/** The edge of `a` over `b` on `band`, in win rate (0 is even); edge(b, a) is its negative. */
export function edge(a: DoctrineId, b: DoctrineId, band: TerrainBand): number {
  if (a === b) return 0;
  const one = (x: DoctrineId, y: DoctrineId) => (GROUND[x]?.[band] ?? 0) + (AGAINST[x]?.[y]?.[band] ?? AGAINST[x]?.[y]?.any ?? 0);
  return Math.max(-MAX_EDGE, Math.min(MAX_EDGE, one(a, b) - one(b, a)));
}

/** The factor on a side's weight that gives it that edge in an even fight (win chance A^2 / (A^2 + D^2)). */
export function edgeFactor(a: DoctrineId, b: DoctrineId, band: TerrainBand): number {
  const e = edge(a, b, band);
  return Math.sqrt((0.5 + e) / (0.5 - e));
}
