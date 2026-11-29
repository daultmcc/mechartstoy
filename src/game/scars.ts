import { World } from '../core/ecs';
import { Rng } from '../core/rng';
import { makeTransform, Renderable, Rubble, Transform } from './components';
import type { SimContext } from './context';
import type { BuildingDef } from './buildings';

/*
 * Province memory in the battle (battle generator, step 7): the scars the
 * map can't hold (world/scars.ts lays the rest). A town starts with its
 * remembered share of buildings in ruins, which its engineer rebuilds as
 * usual, and with its old grudges: its people are militia against those
 * sides from the start.
 */

/**
 * Which of a town's buildings start in ruins: the remembered share of them,
 * picked on a stream of the town's own, so the same town ruins the same way.
 */
export function ruinedLots(ctx: SimContext, town: number, count: number, seed: number): Set<number> {
  const share = Math.max(0, Math.min(1, ctx.settings.map.scars?.towns?.[town]?.ruined ?? 0));
  const out = new Set<number>();
  const n = Math.round(share * count);
  if (n <= 0) return out;
  const rng = new Rng((seed ^ 0x7275696e) + town * 7919);
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (const i of order.slice(0, n)) out.add(i);
  return out;
}

/** A building that starts as rubble (as one destroyed in the battle leaves, see systems/death.ts). */
export function spawnRuin(world: World, def: BuildingDef, faction: number, x: number, y: number, z: number, heading: number): void {
  const r = world.create();
  world.add(r, Transform, makeTransform(x, y, z, heading));
  world.add(r, Renderable, { model: 'rubble', scale: def.radius });
  world.add(r, Rubble, { def, faction, heading, rebuildAt: def.rebuildDelay });
}

/** Towns' remembered grudges: their people are militia against those sides from the start. */
export function rememberGrudges(ctx: SimContext): void {
  ctx.settings.map.scars?.towns?.forEach((t, k) => {
    for (const side of t.grudges ?? []) if (k < ctx.towns.towns.length) ctx.towns.bearGrudge(ctx, k, side);
  });
}
