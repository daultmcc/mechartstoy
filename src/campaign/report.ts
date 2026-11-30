import { hashSeed } from '../core/rng';
import * as D from '../core/dmath';
import { Building, Faction, isTownFaction, RELIC, Rubble, Transform } from '../game/components';
import type { Outcome } from '../game/context';
import { Game, SIM_HZ } from '../game/game';
import { unitCost } from '../game/pools';
import type { RememberedFort } from '../world/scars';
import { generateBattle, GeneratedBattle } from './generator';
import type { BattleRequest } from './province';

/*
 * What a battle leaves behind, in the campaign's terms (campaign plan, PR 1):
 * who won, what each side spent and kept, and what the province will
 * remember. Plain data, so a quick-resolved battle can hand back the same
 * thing as a simulated one and aftermath.ts can't tell them apart.
 *
 * Sides are in the battle's faction order, the generator's: the defender
 * first, then the attackers in the request's order.
 */

export interface SideReport {
  /** Strength spent (the opening army and everything built), in full armies. */
  spent: number;
  /** What came back: survivors scaled by health, and what got off the field. */
  kept: number;
  /** Whether it withdrew. */
  withdrew: boolean;
}

export interface BattleReport {
  /** Which team won; null if nobody did (a battle cut short with no result), which counts as the defender holding. */
  winner: 'defender' | 'attackers' | null;
  how: NonNullable<Outcome['how']> | null;
  minutes: number;
  sides: SideReport[];
  /** Share of the defender's buildings destroyed, 0 to 1. */
  baseLost: number;
  /** The line the fighting centred on, as world/scars.ts reads it, or null if hardly anything died. */
  front: { angle: number; offset: number } | null;
  /** Fortifications standing at the end, outside the bases: field walls and towers, and old ones still up. */
  forts: RememberedFort[];
  /** Per town: the share of it in ruins, and the sides its people hold a grudge against. */
  towns: { ruined: number; grudges: number[] }[];
  /** Super units that fell: whose (side), what, and where along the front (-1 to 1). */
  supersLost: { side: number; name: string; along: number }[];
  /** Whether the dam broke. */
  damBroken: boolean;
  /** Quick-resolved, not played: it knows nothing of the map, so the province keeps its old forts. */
  quick?: boolean;
}

/** Field fortifications the province remembers, by building. */
const FORT_KIND: Record<string, RememberedFort['kind']> = {
  wall: 'wall',
  scrapWall: 'wall',
  oldWall: 'wall',
  tower: 'pillbox',
  fieldTower: 'pillbox',
  frostTower: 'pillbox',
  bunker: 'pillbox',
  pillbox: 'pillbox',
};
/** Pieces of the same fort: walls this close together are one run, towers one strongpoint. */
const FORT_JOIN = { wall: 9, pillbox: 5, trench: 9 };
const MAX_FORTS = 8;
/** How near an outpost a tower is the outpost's. */
const OUTPOST_CLEAR = 9;

/**
 * Watch a battle from its start and report on it when it's over: attach this
 * before the first step, call the result when the battle has ended.
 */
export function recordBattle(game: Game): () => BattleReport {
  const { world, ctx, field } = game;
  const deaths: { x: number; z: number; w: number }[] = [];
  const supers: { side: number; name: string; x: number; z: number }[] = [];
  // The defender's base as it stood at the start (walls and towers built later don't count).
  const base = new Set<number>();
  for (const e of world.query(Building, Faction)) if (world.get(e, Faction)!.id === 0) base.add(e);
  const baseAtStart = base.size;
  let baseDestroyed = 0;
  game.events.on('unitDestroyed', (e) => {
    if (e.faction < 0) return;
    deaths.push({ x: e.x, z: e.z, w: unitCost(e.def) });
    if (e.def.category === 'super') supers.push({ side: e.faction, name: e.def.name, x: e.x, z: e.z });
  });
  game.events.on('buildingDestroyed', (e) => {
    if (base.delete(e.entity)) baseDestroyed++;
  });

  return () => {
    const outcome = game.outcome;
    const pools = ctx.pools?.report(world) ?? [];
    const teamOf = (i: number) => game.settings.factions[i]?.team;
    const winner: BattleReport['winner'] = outcome && outcome.team !== null ? (outcome.team === teamOf(0) ? 'defender' : 'attackers') : null;
    const sides = game.settings.factions.map((_, i) => {
      const r = pools[i];
      const a = (x: number) => r2(x / Math.max(1, r?.army ?? 1));
      return { spent: r ? a(r.spent) : 0, kept: r ? a(r.kept) : 0, withdrew: !!r?.withdrew };
    });

    // The front: square across the way between the defender and the first attacker, through where the fighting was.
    const b = field.bounds;
    const mx = (b.minX + b.maxX) / 2;
    const mz = (b.minZ + b.maxZ) / 2;
    const hw = (b.maxX - b.minX) / 2;
    const hd = (b.maxZ - b.minZ) / 2;
    let front: BattleReport['front'] = null;
    let along = (_x: number, _z: number) => 0;
    const [s0, s1] = field.baseSites;
    const total = deaths.reduce((t, d) => t + d.w, 0);
    if (s0 && s1 && deaths.length >= 10) {
      const dx = s1.x - s0.x;
      const dz = s1.z - s0.z;
      const len = D.hypot(dx, dz) || 1;
      const ux = -dz / len;
      const uz = dx / len;
      const nx = -uz;
      const nz = ux;
      const cx = deaths.reduce((t, d) => t + d.x * d.w, 0) / total;
      const cz = deaths.reduce((t, d) => t + d.z * d.w, 0) / total;
      const half = Math.abs(nx) * hw + Math.abs(nz) * hd;
      const offset = ((cx - mx) * nx + (cz - mz) * nz) / half;
      front = { angle: Math.round((D.atan2(uz, ux) * 180) / Math.PI), offset: r2(Math.max(-1, Math.min(1, offset))) };
      const reach = Math.min(Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : Infinity, Math.abs(uz) > 1e-6 ? hd / Math.abs(uz) : Infinity);
      along = (x, z) => Math.max(-1, Math.min(1, ((x - cx) * ux + (z - cz) * uz) / reach));
    }

    return {
      winner,
      how: outcome?.how ?? null,
      minutes: r2((outcome ? outcome.time : world.time) / 60),
      sides,
      baseLost: baseAtStart > 0 ? r2(Math.min(1, baseDestroyed / baseAtStart)) : 0,
      front,
      forts: standingForts(game),
      towns: ruinedTowns(game),
      supersLost: supers.map((s) => ({ side: s.side, name: s.name, along: r2(along(s.x, s.z)) })),
      damBroken: !!ctx.flood && ctx.flood.state !== 'held',
    };
  };
}

/** Field fortifications standing at the end, outside every base: the newest province memory of them. */
function standingForts(game: Game): RememberedFort[] {
  const { world, field } = game;
  const b = field.bounds;
  const mx = (b.minX + b.maxX) / 2;
  const mz = (b.minZ + b.maxZ) / 2;
  const hw = (b.maxX - b.minX) / 2;
  const hd = (b.maxZ - b.minZ) / 2;
  const found: { kind: RememberedFort['kind']; x: number; z: number; heading: number }[] = [];
  for (const e of world.query(Building, Faction, Transform)) {
    const def = world.get(e, Building)!.def;
    const kind = FORT_KIND[def.id];
    if (!kind) continue;
    const f = world.get(e, Faction)!.id;
    if (f < 0 && f !== RELIC) continue;
    const t = world.get(e, Transform)!;
    if (field.baseSites.some((s) => D.hypot(t.x - s.x, t.z - s.z) < s.radius + 3)) continue;
    // An outpost's own towers belong to the outpost, not the front.
    if (game.ctx.outposts.some((o) => D.hypot(t.x - o.x, t.z - o.z) < OUTPOST_CLEAR)) continue;
    if (found.some((g) => g.kind === kind && D.hypot(g.x - t.x, g.z - t.z) < FORT_JOIN[kind])) continue;
    found.push({ kind, x: t.x, z: t.z, heading: t.heading });
  }
  // Nearest the middle first: those are the ones that marked the front.
  found.sort((a, b) => D.hypot(a.x - mx, a.z - mz) - D.hypot(b.x - mx, b.z - mz));
  return found.slice(0, MAX_FORTS).map((g) => ({
    kind: g.kind,
    x: r2(Math.max(-1, Math.min(1, (g.x - mx) / hw))),
    z: r2(Math.max(-1, Math.min(1, (g.z - mz) / hd))),
    heading: ((Math.round((-g.heading * 180) / Math.PI) % 180) + 180) % 180,
  }));
}

/** Each town's share in ruins at the end, and its grudges (by side). */
function ruinedTowns(game: Game): BattleReport['towns'] {
  const { world, field, ctx } = game;
  const sites = field.townSites;
  const standing = sites.map(() => 0);
  const ruined = sites.map(() => 0);
  const nearest = (x: number, z: number): number => {
    let best = -1;
    let bestD = Infinity;
    sites.forEach((s, k) => {
      const d = D.hypot(x - s.x, z - s.z);
      if (d < s.radius + 4 && d < bestD) {
        best = k;
        bestD = d;
      }
    });
    return best;
  };
  for (const e of world.query(Building, Faction, Transform)) {
    if (!isTownFaction(world.get(e, Faction)!.id)) continue;
    const t = world.get(e, Transform)!;
    const k = nearest(t.x, t.z);
    if (k >= 0) standing[k]++;
  }
  for (const e of world.query(Rubble, Transform)) {
    if (!isTownFaction(world.get(e, Rubble)!.faction)) continue;
    const t = world.get(e, Transform)!;
    const k = nearest(t.x, t.z);
    if (k >= 0) ruined[k]++;
  }
  return sites.map((_, k) => ({
    ruined: standing[k] + ruined[k] > 0 ? r2(ruined[k] / (standing[k] + ruined[k])) : 0,
    grudges: [...(ctx.towns.towns[k]?.grudges ?? [])].filter((g) => g >= 0).sort((a, b) => a - b),
  }));
}

/** How long a battle may run before it's cut short (the generator's safety limit ends it well before). */
const HARD_STOP_MINUTES = 75;

/**
 * Generate a battle for a request, simulate it to the end and report on it:
 * the whole of a real battle, headless. Deterministic: the same request
 * gives the same report.
 */
export function fightBattle(req: BattleRequest, options: { minutes?: number } = {}): { battle: GeneratedBattle; report: BattleReport } {
  const battle = generateBattle(req);
  const game = new Game(hashSeed(battle.settings.seed), { settings: battle.settings });
  const finish = recordBattle(game);
  const limit = (options.minutes ?? HARD_STOP_MINUTES) * 60;
  const dt = 1 / SIM_HZ;
  while (game.outcome === null && game.world.time < limit) game.step(dt);
  return { battle, report: finish() };
}

function r2(v: number): number {
  return Math.round(v * 100) / 100 || 0;
}
