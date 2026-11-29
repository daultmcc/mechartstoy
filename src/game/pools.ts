import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Building, Faction, Guard, Health, Leaving, Producer, Rearguard, Transform, Unit } from './components';
import type { SimContext } from './context';
import { baseTierOf, MapEdge } from './baseTiers';
import { capCost, capFor, CATEGORIES } from './caps';
import { fightingStrength, strengthOf } from './offensive';
import { squadLineUp } from './systems/production';
import { UnitCategory, UnitDef, UnitId } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import { stakeWeights } from './sides';
import * as D from '../core/dmath';

/*
 * Strength and how battles end (battle generator, step 4). A side can bring
 * a strength pool: what it has to spend on this battle. Every unit it builds
 * is charged against it, the opening army included, and what's still alive
 * at the end comes back, scaled by its health. The pool is the stake, not
 * a brake, until it's spent: a camp then withdraws, and a home base, which
 * can't, builds on at a trickle (DRY_BUILD).
 *
 * When a camp's pool runs dry (a little past empty), its Commander orders a
 * fighting withdrawal, unless the enemy's base is about to fall: the
 * sturdiest units hold in front of the camp as a rearguard while the rest
 * head for the map edge they came from, the camp's buildings are blown up
 * one after another, towers last, and whatever reaches the edge leaves the
 * field and is refunded. The other side's units chase anything still about.
 * A home base never withdraws (a base can't retreat from itself): only
 * camps do. A withdrawal can also be ordered (Game.command 'withdraw').
 *
 * Two time limits round it off, both off by default: a siege limit, at
 * which every camp still besieging a home base withdraws and the defenders
 * have held, and a safety limit, at which the stronger army by the battle
 * picture wins.
 *
 * Every side's spending is counted whether it has a pool or not (for the
 * sims' numbers); with no pools and no limits set, nothing here changes a
 * battle.
 */

/** How far past empty a pool may go before the Commander withdraws, as a share of its size. */
export const GRACE = 0.1;
/** Production rate of a home base whose pool is spent (see Pools.buildRate): it can't withdraw, so it scrapes by. */
export const DRY_BUILD = 0.25;
/**
 * How many fills of a side's caps one army of strength is (see Pools.size). At 1 an
 * attacking camp quit after about as much as a home base spends just holding it off,
 * so camps of even strength took only 12% of Developed bases; at 2.5 a camp can see
 * an even fight through (42%, with no pools at all 58%, in Armour mirror matches).
 */
export const ARMY_FILLS = 2.5;
/** How far past empty it may go even with the enemy's base about to fall. */
export const HARD_DEBT = 0.4;
/** An enemy whose production buildings are down to this share of their health is about to fall: no withdrawing yet. */
export const NEAR_WIN = 0.35;
/** Share of a withdrawing side's ground army that stays behind as the rearguard, and most of them. */
export const REARGUARD_SHARE = 0.25;
export const REARGUARD_MOST = 8;
/** Seconds the rearguard holds before it falls back too (sooner once everyone else is out). */
export const REARGUARD_HOLD = 60;
/** Seconds after which a withdrawal is over: anything still on the field is lost. */
export const WITHDRAW_LIMIT = 180;
/** Seconds into a withdrawal before the first camp building goes up, and between the next ones. */
export const BLAST_START = 5;
export const BLAST_GAP = 3;
/** How close to the map's edge a withdrawing unit has to get to leave the field. */
export const EDGE_REACH = 3;
/** Seconds between checks for a pool run dry or a time limit. */
const CHECK = 1;

export type PoolState = 'fighting' | 'withdrawing' | 'gone';
/** Why a side withdrew: its pool ran dry, it was ordered to, or the siege time limit ran out. */
export type WithdrawReason = 'spent' | 'ordered' | 'siege';

export interface SidePool {
  /** What it brought, in strength points, or null for no limit. */
  size: number | null;
  /** What it's built so far, in strength points. */
  spent: number;
  /** What its units that got off the field were worth, refunded as they left. */
  escaped: number;
  state: PoolState;
  why: WithdrawReason | null;
  /** When its withdrawal began. */
  since: number;
  /** Where on the map edge it's falling back to, once withdrawing. */
  exit: { x: number; z: number; edge: MapEdge } | null;
  /** When the next camp building goes up. */
  nextBlast: number;
  /** Whether the rearguard has been let go. */
  released: boolean;
}

/** One side's strength at the end of a battle (see Pools.report). */
export interface StrengthReport {
  size: number | null;
  spent: number;
  /** Survivors' worth (scaled by health) plus what got off the field. */
  kept: number;
  /** Spent less kept: what the battle cost it. */
  lost: number;
  /** What's left of the pool: its size less what was lost, or null with no pool. */
  left: number | null;
  withdrew: WithdrawReason | null;
  /** When it began withdrawing, seconds in, or null. */
  withdrewAt: number | null;
  /** What a full army of its is worth (see armyValue), to put these in armies. */
  army: number;
}

/**
 * What a unit costs: its fighting strength fresh (see offensive.strengthOf),
 * the measure the battle picture already uses, so the pool and the time
 * limit's verdict are in one currency. A Titan costs some twenty rifle
 * squads' worth; an engineer, which barely fights, costs a token amount.
 */
export function unitCost(def: UnitDef): number {
  return Math.max(1, strengthOf(def.hp, def.armor, [def.weapon, ...(def.mounts ?? []).map((m) => m.weapon)]));
}

/** Whether a side's base is a camp (see BaseTierDef.camp): only camps withdraw. */
export function isCamp(ctx: SimContext, faction: number): boolean {
  return baseTierOf(ctx.settings, faction).camp;
}

export class Pools {
  readonly sides: SidePool[];
  /** What each unit built was charged, and to whom. */
  private readonly paid = new Map<Entity, { side: number; cost: number }>();
  private sized = false;
  /** What a full army of each side's is worth (see armyValue), once the battle's started. */
  readonly armies: number[];

  constructor(count: number) {
    this.armies = new Array<number>(count).fill(0);
    this.sides = Array.from({ length: count }, () => ({ size: null, spent: 0, escaped: 0, state: 'fighting', why: null, since: 0, exit: null, nextBlast: 0, released: false }));
  }

  /** Charge a side for a unit it's just built (see spawn.ts). */
  charge(ctx: SimContext, e: Entity, def: UnitDef, faction: number): void {
    const side = this.sides[faction];
    if (!side) return;
    const cost = unitCost(ctx.units[def.id as UnitId] ?? def);
    side.spent += cost;
    this.paid.set(e, { side: faction, cost });
  }

  /** What a unit still standing is worth to the side that paid for it, scaled by its health (0 if it wasn't charged or changed sides). */
  worth(world: World, e: Entity): number {
    const p = this.paid.get(e);
    if (!p || !world.isAlive(e) || world.get(e, Faction)?.id !== p.side) return 0;
    const h = world.get(e, Health);
    return h ? p.cost * Math.max(0, Math.min(1, h.hp / h.max)) : 0;
  }

  /** Strength a side has left in its pool right now (before refunds), or null with no pool. */
  left(faction: number): number | null {
    const s = this.sides[faction];
    return s && s.size !== null ? s.size - s.spent + s.escaped : null;
  }

  /** Whether a side has stopped fighting for the field (withdrawing, or gone). */
  halted(faction: number): boolean {
    return (this.sides[faction]?.state ?? 'fighting') !== 'fighting';
  }

  /**
   * How fast a side's production runs for what it has left: a home base whose pool
   * is spent (past GRACE) can't withdraw, so it builds on at DRY_BUILD from what
   * the province can still scrape together, rather than for nothing.
   */
  buildRate(ctx: SimContext, faction: number): number {
    const s = this.sides[faction];
    if (!s || s.size === null || s.state !== 'fighting' || isCamp(ctx, faction)) return 1;
    return s.size - s.spent + s.escaped < -GRACE * s.size ? DRY_BUILD : 1;
  }

  withdrawing(faction: number): boolean {
    return this.sides[faction]?.state === 'withdrawing';
  }

  /**
   * Set each side's pool from its settings, once its buildings are up:
   * strength is given in armies, each ARMY_FILLS fills of its caps (see
   * armyValue).
   */
  size(world: World, ctx: SimContext): void {
    if (this.sized) return;
    this.sized = true;
    // A side whose stake makes its army bigger (see Sides.strength, stakeWeights) has bigger caps, so its
    // army is worth more; its pool is counted in ordinary armies, or a big stake would count twice.
    const weighed = stakeWeights(ctx.settings.factions.map((f) => f.strength), ctx.settings.armies.weigh ?? 0) !== null;
    ctx.settings.factions.forEach((f, i) => {
      this.armies[i] = (armyValue(world, ctx, i) * ARMY_FILLS) / (weighed ? ctx.sides.strength[i] : 1);
      if (f.strength !== undefined && f.strength > 0) this.sides[i].size = f.strength * this.armies[i];
    });
  }

  /** Each side's strength at the end (or now). */
  report(world: World): StrengthReport[] {
    const survivors = this.sides.map(() => 0);
    for (const [e, p] of this.paid) survivors[p.side] += this.worth(world, e);
    return this.sides.map((s, i) => {
      const kept = s.escaped + survivors[i];
      const lost = s.spent - kept;
      return { size: s.size, spent: s.spent, kept, lost, left: s.size === null ? null : s.size - lost, withdrew: s.why, withdrewAt: s.why ? s.since : null, army: this.armies[i] };
    });
  }

  /** Forget what a unit was worth (it was caught in a withdrawal that ran out of time). */
  forfeit(e: Entity): void {
    this.paid.delete(e);
  }

  /** A side's withdrawal state, to copy onto a mirror of the battle (see sim/mirror.ts). */
  get state(): Pick<SidePool, 'size' | 'spent' | 'escaped' | 'state' | 'why'>[] {
    return this.sides.map(({ size, spent, escaped, state, why }) => ({ size, spent, escaped, state, why }));
  }

  set state(list: Pick<SidePool, 'size' | 'spent' | 'escaped' | 'state' | 'why'>[]) {
    list.forEach((s, i) => Object.assign(this.sides[i], s));
  }
}

/**
 * What a full army of a side's is worth: each category's cap times what a
 * cap slot of it costs on average, by the weights of what its production
 * buildings turn out. Boats (berthed, not capped) and engineers don't count.
 */
export function armyValue(world: World, ctx: SimContext, faction: number): number {
  const cost = new Map<UnitCategory, number>();
  const slots = new Map<UnitCategory, number>();
  for (const e of world.query(Producer, Faction)) {
    if (world.req(e, Faction).id !== faction) continue;
    for (const entry of world.req(e, Producer).table) {
      for (const id of squadLineUp(entry)) {
        const def = ctx.units[id];
        if (def.builds || (def.move === 'naval' && def.category !== 'super')) continue;
        cost.set(def.category, (cost.get(def.category) ?? 0) + entry.weight * unitCost(def));
        slots.set(def.category, (slots.get(def.category) ?? 0) + entry.weight * capCost(def));
      }
    }
  }
  let value = 0;
  for (const c of CATEGORIES) {
    const s = slots.get(c) ?? 0;
    if (s > 0) value += capFor(ctx, faction, c) * ((cost.get(c) ?? 0) / s);
  }
  return value;
}

/** Where on its map edge a side falls back to: the edge its camp was put on, else the nearest to it. */
function exitFor(ctx: SimContext, faction: number): { x: number; z: number; edge: MapEdge } {
  const base = ctx.field.baseSites[faction];
  const b = ctx.field.bounds;
  const gaps: [MapEdge, number][] = [
    ['west', base.x - b.minX],
    ['east', b.maxX - base.x],
    ['north', base.z - b.minZ],
    ['south', b.maxZ - base.z],
  ];
  const edge = ctx.settings.factions[faction]?.edge ?? gaps.reduce((a, g) => (g[1] < a[1] ? g : a))[0];
  const m = 1.5;
  switch (edge) {
    case 'west':
      return { x: b.minX + m, z: base.z, edge };
    case 'east':
      return { x: b.maxX - m, z: base.z, edge };
    case 'north':
      return { x: base.x, z: b.minZ + m, edge };
    case 'south':
      return { x: base.x, z: b.maxZ - m, edge };
  }
}

/** A unit's own spot along the exit edge, so they don't all queue for one point. */
function exitSpot(ctx: SimContext, exit: { x: number; z: number; edge: MapEdge }, e: Entity): { x: number; z: number } {
  const along = (((e * 0.618034) % 1) - 0.5) * 24;
  const b = ctx.field.bounds;
  return exit.edge === 'west' || exit.edge === 'east' ? { x: exit.x, z: Math.max(b.minZ + 2, Math.min(b.maxZ - 2, exit.z + along)) } : { x: Math.max(b.minX + 2, Math.min(b.maxX - 2, exit.x + along)), z: exit.z };
}

/** How much punishment a unit can still take (its health through its armour), for picking the rearguard. */
function toughness(world: World, e: Entity): number {
  const h = world.req(e, Health);
  return h.hp / (1 - h.armor / (h.armor + 30));
}

/** A side's own units in the battle (not outpost guards). */
function unitsOf(world: World, faction: number): Entity[] {
  const out: Entity[] = [];
  for (const e of world.query(Unit, Faction, Transform)) if (world.req(e, Faction).id === faction && !world.has(e, Guard)) out.push(e);
  return out;
}

/**
 * Order a side to withdraw. Only a camp can, and only while it's still
 * fighting for the field; returns whether it did.
 */
export function withdraw(world: World, ctx: SimContext, faction: number, why: WithdrawReason): boolean {
  const pools = ctx.pools;
  const pool = pools?.sides[faction];
  if (!pools || !pool || pool.state !== 'fighting' || ctx.sides.eliminated[faction] || ctx.outcome || !isCamp(ctx, faction)) return false;
  pool.state = 'withdrawing';
  pool.why = why;
  pool.since = world.time;
  pool.nextBlast = world.time + BLAST_START;
  const exit = (pool.exit = exitFor(ctx, faction));
  const base = ctx.field.baseSites[faction];
  // The rearguard holds between the camp and whoever it was fighting.
  const enemy = ctx.sides.target(faction, ctx.offensive.attack(faction, world.time));
  const front = enemy !== null ? ctx.field.baseSites[enemy] : { x: 0, z: 0 };
  const d = Math.max(1, D.hypot(front.x - base.x, front.z - base.z));
  const holdX = base.x + ((front.x - base.x) / d) * base.radius * 0.8;
  const holdZ = base.z + ((front.z - base.z) / d) * base.radius * 0.8;
  const units = unitsOf(world, faction);
  const ground = units.filter((e) => {
    const def = world.req(e, Unit).def;
    return world.has(e, Ai) && world.has(e, Armed) && !def.builds && !MOVE_RULES[def.move].flies && def.move !== 'naval';
  });
  ground.sort((a, b) => toughness(world, b) - toughness(world, a) || a - b);
  const guard = new Set(ground.slice(0, Math.min(REARGUARD_MOST, Math.ceil(ground.length * REARGUARD_SHARE))));
  for (const e of units) {
    if (guard.has(e)) {
      const ai = world.req(e, Ai);
      world.add(e, Rearguard, { x: holdX + ai.rallyOffsetX * 0.8, z: holdZ + ai.rallyOffsetZ * 0.8 });
    } else world.add(e, Leaving, exitSpot(ctx, exit, e));
  }
  ctx.events.emit('withdrawal', { faction, why, x: base.x, z: base.z });
  return true;
}

/** A unit built by a side that's withdrawing goes straight for the edge (see spawn.ts). */
export function leaveAtOnce(world: World, ctx: SimContext, e: Entity, faction: number): void {
  const exit = ctx.pools?.sides[faction]?.exit;
  if (exit && ctx.pools!.halted(faction)) world.add(e, Leaving, exitSpot(ctx, exit, e));
}

/** Blow up one of a withdrawing side's camp buildings: towers only once the rearguard has gone. */
function blast(world: World, faction: number, towers: boolean): boolean {
  let other: Entity | null = null;
  let tower: Entity | null = null;
  for (const e of world.query(Building, Health, Faction)) {
    if (world.req(e, Faction).id !== faction || world.req(e, Health).hp <= 0) continue;
    // The lowest id first, so it goes the same way every time.
    if (world.has(e, Armed)) tower = tower === null ? e : Math.min(tower, e);
    else other = other === null ? e : Math.min(other, e);
  }
  const pick = other ?? (towers ? tower : null);
  if (pick === null) return false;
  const h = world.req(pick, Health);
  h.hp = 0;
  h.lastHit = null;
  return true;
}

/** End a side's withdrawal: anything of it still on the field is lost, and what's left of the camp goes up. */
function finish(world: World, ctx: SimContext, faction: number): void {
  const pools = ctx.pools!;
  pools.sides[faction].state = 'gone';
  for (const e of unitsOf(world, faction)) {
    pools.forfeit(e);
    if (!world.has(e, Leaving)) {
      world.remove(e, Rearguard);
      world.add(e, Leaving, exitSpot(ctx, pools.sides[faction].exit!, e));
    }
  }
  // Its engineers' works go too (docks and the like), so nothing keeps it in.
  while (blast(world, faction, true));
}

/** The stronger team by the battle picture: each team's units' fighting strength, added up. */
function strongestTeam(world: World, ctx: SimContext): number | null {
  const by = new Map<number, number>();
  for (const e of world.query(Unit, Faction)) {
    const f = world.req(e, Faction).id;
    if (f < 0 || ctx.sides.eliminated[f] || ctx.pools?.halted(f) || world.has(e, Guard)) continue;
    const t = ctx.sides.teams[f];
    by.set(t, (by.get(t) ?? 0) + fightingStrength(world, e));
  }
  let best: number | null = null;
  let most = -1;
  for (const f of ctx.sides.standing()) {
    const t = ctx.sides.teams[f];
    const s = by.get(t) ?? 0;
    if (s > most) {
      most = s;
      best = t;
    }
  }
  return best;
}

/** Whether any enemy of a side has its production buildings down to NEAR_WIN of their health. */
function enemyNearlyDown(world: World, ctx: SimContext, faction: number): boolean {
  const hp = new Map<number, [number, number]>();
  for (const e of world.query(Producer, Building, Health, Faction)) {
    const f = world.req(e, Faction).id;
    if (f < 0 || !ctx.sides.hostile(faction, f) || world.req(e, Building).def.field) continue;
    const h = world.req(e, Health);
    const sum = hp.get(f) ?? [0, 0];
    sum[0] += Math.max(0, h.hp);
    sum[1] += h.max;
    hp.set(f, sum);
  }
  for (const [, [now, max]] of hp) if (max > 0 && now / max < NEAR_WIN) return true;
  return false;
}

/**
 * Pools run dry, withdrawals carried out, and the time limits. Runs before
 * conquest, which holds off knocking a withdrawing side out until it's gone.
 */
export function strengthSystem(ctx: SimContext): System {
  let nextCheck = 0;
  let siegeCalled = false;
  return {
    name: 'strength',
    update(world) {
      const pools = ctx.pools;
      if (!pools) return;
      pools.size(world, ctx);
      // Withdrawals under way.
      for (let f = 0; f < pools.sides.length; f++) {
        const pool = pools.sides[f];
        if (pool.state !== 'withdrawing') continue;
        let leaving = 0;
        let left = 0;
        for (const e of unitsOf(world, f)) {
          left++;
          if (!world.has(e, Leaving)) continue;
          leaving++;
          const t = world.req(e, Transform);
          if (ctx.field.contains(t.x, t.z, EDGE_REACH)) continue;
          // Off the field: home, and refunded.
          pool.escaped += pools.worth(world, e);
          pools.forfeit(e);
          world.destroy(e);
          leaving--;
          left--;
        }
        if (!pool.released && (leaving === 0 || world.time - pool.since > REARGUARD_HOLD)) {
          pool.released = true;
          for (const e of unitsOf(world, f)) {
            if (!world.has(e, Rearguard)) continue;
            world.remove(e, Rearguard);
            world.add(e, Leaving, exitSpot(ctx, pool.exit!, e));
          }
        }
        if (world.time >= pool.nextBlast) {
          pool.nextBlast = world.time + BLAST_GAP;
          blast(world, f, pool.released);
        }
        if (left === 0 || world.time - pool.since > WITHDRAW_LIMIT) finish(world, ctx, f);
      }
      if (ctx.settings.mode === 'eternal' || ctx.outcome || world.time < nextCheck) return;
      nextCheck = world.time + CHECK;
      // Pools run dry: a camp withdraws, unless it's about to win.
      for (let f = 0; f < pools.sides.length; f++) {
        const pool = pools.sides[f];
        const left = pools.left(f);
        if (pool.state !== 'fighting' || left === null || pool.size === null || ctx.sides.eliminated[f] || !isCamp(ctx, f)) continue;
        const debt = -left / pool.size;
        if (debt > HARD_DEBT || (debt > GRACE && !enemyNearlyDown(world, ctx, f))) withdraw(world, ctx, f, 'spent');
      }
      const { siegeLimit = 0, timeLimit = 0 } = ctx.settings.armies;
      // The siege limit: every camp still besieging a home base withdraws, and the defenders have held.
      if (siegeLimit > 0 && !siegeCalled && world.time >= siegeLimit * 60) {
        siegeCalled = true;
        const standing = ctx.sides.standing();
        for (const f of standing) {
          if (isCamp(ctx, f) && standing.some((g) => !isCamp(ctx, g) && ctx.sides.hostile(f, g))) withdraw(world, ctx, f, 'siege');
        }
      }
      // The safety limit: the stronger army wins.
      if (timeLimit > 0 && world.time >= timeLimit * 60) {
        const team = strongestTeam(world, ctx);
        ctx.outcome = { team, winners: team === null ? [] : ctx.sides.teams.flatMap((t, f) => (t === team ? [f] : [])), time: world.time, how: 'timeLimit' };
        ctx.events.emit('battleOver', ctx.outcome);
      }
    },
  };
}
