import { Entity, World } from '../../core/ecs';
import { MOVE_RULES } from '../../world/moveClasses';
import { Ai, Armed, Building, Faction, Guard, Health, Mover, Targetable, Transform, Unit, Wreck } from '../components';
import { SimContext } from '../context';
import { fightingStrength } from '../offensive';
import { MAP_SIZES } from '../settings';
import * as D from '../../core/dmath';

/*
 * The home watch: guarding what a side leaves behind while its army is out.
 * Before this, a base had one answer to raiders: once enough of them were at
 * it, the whole army was called home and its attack fell apart. Now each
 * Commander also:
 *
 * - remembers which way raids have come at its base from (by direction, and
 *   whether over land or from the water), fading over a few minutes;
 * - keeps a small guard posted on each approach raided lately, sized to the
 *   raids seen there and taken out of the army the way task forces are, even
 *   while the rest attacks. On a water approach the guard stands on the
 *   shore and is made of units that can hit boats (guns with the reach, not
 *   melee or short-range squads), so boats are answered by what can answer
 *   them without pulling in the rest;
 * - posts a picket (a small, fast squad) further out on the approach raided
 *   most, so raiders are seen coming sooner;
 * - sends an interception at raiders it can see (by any unit's or
 *   building's sight) heading for its base, its outposts, its engineers at
 *   work or its crawlers on the move: the guard there first, then the
 *   nearest free squads, sized to beat the raid, meeting it before it
 *   arrives. A raid as big as the enemy's army is an attack, not a raid:
 *   that's still for the whole army (Sides.recalling).
 *
 * None of it is about one doctrine: boats, raiding trucks, flanking task
 * forces and dropped squads are all raiders. The rally flag, a stance other
 * than auto and a recall to the base stand it down, like every other job.
 */

/** Directions round a base raids are remembered by. */
const SECTORS = 8;
/** How far out from a base's edge enemies count as raiding it. */
const RAID_REACH = 22;
/** Seconds for a remembered raid's strength to halve. */
const RAID_HALF_LIFE = 240;
/** Raids weaker than this aren't worth a guard. */
const RAID_LEAST = 18;
/** A guard is this many times the raids remembered on its approach. */
const GUARD_MARGIN = 1.2;
/** Most of the army one guard takes (a guard against raids, not against the enemy's whole army). */
const GUARD_MOST = 0.12;
/** Most of the army the guards, pickets and interceptions take between them. */
const WATCH_SHARE = 0.3;
/** Most approaches guarded at once. */
const POSTS_MOST = 2;
/** How far out from the base's edge a guard post is, and a picket. */
const POST_OUT = 5;
const PICKET_OUT = 22;
/** A picket is a squad of at most this many units. */
const PICKET_UNITS = 3;
/** How far out from a base raiders get intercepted, and round an outpost, an engineer or a crawler. */
const INTERCEPT_REACH = 30;
/** ...and no further than this share of the way to the nearest enemy base (on a small map the middle is the front, not the approach). */
const INTERCEPT_WAY = 0.4;
/** Enemies within this of a raider count as the body it's part of... */
const BODY_RADIUS = 40;
/** ...and a body with this share of its side's ground army in it is that side's main push, not a raid: the whole army meets that together. */
const BODY_SHARE = 0.2;
/** Nor is it a raid with the enemy's main army (its middle) no more than this much further from the base than the raider: the push is right behind it. */
const PUSH_BEHIND = 20;
/** The army steps out to meet an attack this share of the way from its base to the attack's head, no nearer the base's edge than MEET_OUT. */
const MEET_WAY = 0.55;
const MEET_OUT = 6;
/** Seconds (on a medium map) after an interception ends before the side sends another, so it doesn't flicker on and off. */
const INTERCEPT_COOLDOWN = 12;
const ASSET_REACH = 18;
/** Enemies within this of the raider spotted count as one raid. */
const RAID_RADIUS = 14;
/** An interception is this many times the raid, and at least this strong. */
const INTERCEPT_MARGIN = 1.4;
const INTERCEPT_LEAST = 30;
/** A raid over this share of the side's own army is an attack: the whole army deals with that. */
const RAID_MOST = 0.5;
/** Seconds (on a medium map) an interception gets, and the share of its strength at which it's spent. */
const INTERCEPT_TIMEOUT = 120;
const SPENT = 0.4;
/** Most interceptions a side runs at once. */
const INTERCEPTS_MOST = 2;
/** What sees farthest, for finding who might have seen a raider. */
const SIGHT_MOST = 30;
/** Against boats: an interception is this many times the fleet near the raider, may go out at this share of what it needs... */
const SHORE_MARGIN = 1;
const SHORE_ENOUGH = 0.6;
/** ...and may take this much more of the army than the watch's usual share. */
const SHORE_EXTRA = 0.15;
/** A gun needs this much reach to answer boats from the shore. */
const SHORE_REACH = 12;

export type WatchKind = 'guard' | 'picket' | 'intercept';

/** A watch job: the squads on it, and where they go. */
export interface WatchJob {
  id: number;
  side: number;
  kind: WatchKind;
  /** Where to stand (a post) or go (the raid, for an interception). */
  x: number;
  z: number;
  /** Which way the post faces: out along its approach. */
  faceX: number;
  faceZ: number;
  /** For a guard or a picket: the approach, and whether it's over water. */
  sector: number;
  water: boolean;
  squads: number[];
  launch: number;
  strength: number;
  since: number;
  /** For an interception: the raider it's after. */
  raider: Entity | null;
  /** Where its squads are, on average. */
  fromX: number;
  fromZ: number;
}

interface SquadInfo {
  side: number;
  strength: number;
  x: number;
  z: number;
  units: number;
  speed: number;
  /** Can it go on a watch job at all (land units, not the super unit or artillery)? */
  free: boolean;
  /** Can every unit in it shoot at boats from the shore? */
  shore: boolean;
}

/** A remembered raid on one approach: how strong, and when last seen. */
interface Raid {
  strength: number;
  at: number;
}

function squadsOf(world: World): Map<number, SquadInfo> {
  const out = new Map<number, SquadInfo>();
  for (const e of world.query(Ai, Unit, Faction, Transform, Health, Mover)) {
    if (world.has(e, Guard)) continue;
    const side = world.req(e, Faction).id;
    if (side < 0) continue;
    const def = world.req(e, Unit).def;
    if (def.builds || def.deploys) continue;
    const squad = world.req(e, Ai).squad;
    const t = world.req(e, Transform);
    const mover = world.req(e, Mover);
    let s = out.get(squad);
    if (!s) out.set(squad, (s = { side, strength: 0, x: 0, z: 0, units: 0, speed: Infinity, free: true, shore: true }));
    s.strength += fightingStrength(world, e);
    s.x += t.x;
    s.z += t.z;
    s.units++;
    s.speed = Math.min(s.speed, mover.speed);
    if (mover.move === 'naval' || MOVE_RULES[mover.move].flies || def.category === 'super' || def.role === 'artillery') s.free = false;
    const w = world.get(e, Armed)?.weapon;
    if (!w || w.melee || w.range < SHORE_REACH || w.targets === 'air') s.shore = false;
  }
  for (const s of out.values()) {
    s.x /= s.units;
    s.z /= s.units;
  }
  return out;
}

export class Watch {
  jobs: WatchJob[] = [];
  private bySquad = new Map<number, WatchJob>();
  private nextId = 0;
  /** Per side, per approach (sector, and sector + SECTORS for water): the raids remembered there. */
  private raids: Raid[][] = [];
  /** Per side, where its army at home should step out to meet an enemy push heading for its base, if one is (see meetPoint). */
  private meets: ({ x: number; z: number; face: { x: number; z: number } } | null)[] = [];
  /** Per side, when it may next send an interception (see INTERCEPT_COOLDOWN). */
  private interceptAt: number[] = [];

  /** The watch job a squad is on, if any. */
  forSquad(squad: number): WatchJob | undefined {
    return this.bySquad.get(squad);
  }

  /**
   * Where a side's army at home should form up to meet an enemy's main push coming at its base, before it gets
   * there: out in front of the base toward the push's head, so the whole army meets it together instead of a few
   * squads going out to it (that's a raid's answer) or everyone waiting till it's at the gates.
   */
  meetPoint(side: number): { x: number; z: number; face: { x: number; z: number } } | null {
    return this.meets[side] ?? null;
  }

  /** How strong the raids remembered on each approach of a side's base are now (for tests and the panel). */
  remembered(side: number, time: number): number[] {
    return (this.raids[side] ?? []).map((r) => decayed(r, time));
  }

  /** Re-plan every side's watch. `busy` says whether a squad is on another job (a task force or a hunt). */
  update(world: World, ctx: SimContext, busy: (squad: number) => boolean): void {
    if (!ctx.settings.armies.watch) {
      this.jobs = [];
      this.meets = [];
      this.bySquad.clear();
      return;
    }
    const time = world.time;
    const scale = Math.max(1, ctx.field.config.cols / MAP_SIZES.medium.cols);
    const squads = squadsOf(world);
    const kept: WatchJob[] = [];
    for (let side = 0; side < ctx.sides.count; side++) {
      if (ctx.sides.eliminated[side]) continue;
      this.remember(world, ctx, side, time);
      this.meets[side] = ctx.offensive.attacking(side, time) ? null : this.meet(world, ctx, side);
      const orders = ctx.orders[side];
      // The flag, a stance and a recall to the base stand the watch down: everyone's needed elsewhere.
      if (orders.stance !== 'auto' || orders.rally !== null || ctx.sides.recalling[side]) continue;
      let army = 0;
      for (const s of squads.values()) if (s.side === side) army += s.strength;
      // Carry on with the jobs still worth doing (refreshed with where their squads are).
      for (const job of this.jobs) {
        if (job.side !== side) continue;
        job.squads = job.squads.filter((q) => squads.has(q) && !busy(q));
        job.strength = job.squads.reduce((sum, q) => sum + squads.get(q)!.strength, 0);
        if (job.squads.length === 0) continue;
        if (job.kind === 'intercept') {
          // Once it's dead it's a wreck (same entity, still with a Transform): the job's done, not a hulk to stand guard on.
          const raider = job.raider !== null && world.isAlive(job.raider) && world.has(job.raider, Unit) && world.has(job.raider, Targetable) && !world.has(job.raider, Wreck) ? job.raider : null;
          const rt = raider !== null ? world.req(raider, Transform) : null;
          const f = raider !== null ? world.get(raider, Faction)?.id ?? -1 : -1;
          if (!rt || job.strength < job.launch * SPENT || time - job.since > INTERCEPT_TIMEOUT * scale || !this.threatening(world, ctx, side, rt.x, rt.z) || (!job.water && !this.raid(ctx, side, f, rt.x, rt.z))) {
            // A raider killed: on to the next one straight away. Otherwise wait a little before trying again.
            if (rt) this.interceptAt[side] = time + INTERCEPT_COOLDOWN * scale;
            continue;
          }
          const spot = job.water ? shoreToward(ctx, rt.x, rt.z, job.x, job.z) : { x: rt.x, z: rt.z };
          job.x = spot.x;
          job.z = spot.z;
          job.faceX = rt.x;
          job.faceZ = rt.z;
        } else if (!this.top(side, time).includes(job.sector + (job.water ? SECTORS : 0))) continue;
        kept.push(job);
      }
      const taken = new Set(kept.flatMap((j) => j.squads));
      const free: [number, SquadInfo][] = [];
      for (const [q, s] of squads) if (s.side === side && s.free && !busy(q) && !taken.has(q)) free.push([q, s]);
      let budget = army * WATCH_SHARE - kept.filter((j) => j.side === side).reduce((sum, j) => sum + j.strength, 0);
      budget -= this.intercept(world, ctx, side, army, budget, free, kept, time);
      this.post(ctx, side, budget, free, kept, time);
    }
    // Where each job's squads are, for the map.
    for (const j of kept) {
      let x = 0;
      let z = 0;
      let units = 0;
      for (const q of j.squads) {
        const s = squads.get(q);
        if (!s) continue;
        x += s.x * s.units;
        z += s.z * s.units;
        units += s.units;
      }
      if (units > 0) {
        j.fromX = x / units;
        j.fromZ = z / units;
      }
    }
    this.jobs = kept;
    this.bySquad.clear();
    for (const j of kept) for (const q of j.squads) this.bySquad.set(q, j);
  }

  /** Note the enemies raiding a side's base now, by approach, keeping the stronger of now and the faded memory. */
  private remember(world: World, ctx: SimContext, side: number, time: number): void {
    const raids = (this.raids[side] ??= Array.from({ length: SECTORS * 2 }, () => ({ strength: 0, at: -Infinity })));
    const base = ctx.field.baseSites[side];
    const now = new Array<number>(SECTORS * 2).fill(0);
    ctx.grid.forEachNear(base.x, base.z, base.radius + RAID_REACH, (e: Entity) => {
      const f = world.get(e, Faction);
      if (!f || f.id < 0 || !ctx.sides.hostile(side, f.id) || !world.has(e, Unit) || world.has(e, Guard)) return;
      const mover = world.get(e, Mover);
      if (!mover || MOVE_RULES[mover.move].flies) return;
      const t = world.req(e, Transform);
      now[sectorOf(base, t.x, t.z) + (mover.move === 'naval' ? SECTORS : 0)] += fightingStrength(world, e);
    });
    now.forEach((s, k) => {
      if (s > 0 && s >= decayed(raids[k], time)) raids[k] = { strength: s, at: time };
    });
  }

  /** Whether enemies at a point threaten something of a side's: its base, an outpost it holds, an engineer at work or a crawler. */
  private threatening(world: World, ctx: SimContext, side: number, x: number, z: number): boolean {
    const base = ctx.field.baseSites[side];
    const d = D.hypot(x - base.x, z - base.z);
    if (d < base.radius + INTERCEPT_REACH && d < this.wayOut(ctx, side)) return true;
    for (const o of ctx.outposts) if (ctx.sides.allied(o.owner, side) && D.hypot(x - o.x, z - o.z) < ASSET_REACH) return true;
    let near = false;
    ctx.grid.forEachNear(x, z, ASSET_REACH, (e: Entity) => {
      if (near || world.get(e, Faction)?.id !== side) return;
      const def = world.get(e, Unit)?.def;
      if (def && (def.deploys || (def.builds && ctx.commander.engineers.jobFor(e)))) near = true;
    });
    return near;
  }

  /**
   * Whether enemies of side `enemy` at a point are a raid rather than its main push: not part of a body holding
   * BODY_SHARE of its ground army, and not with its army's middle close behind them. Meeting the front of an
   * attack with a few squads while the rest of the army waits at home just feeds them in.
   */
  private raid(ctx: SimContext, side: number, enemy: number, x: number, z: number): boolean {
    // Garrisons and the like (no side of their own) aren't anyone's push or raid.
    const picture = ctx.commander.sides[enemy];
    if (enemy < 0 || !picture) return false;
    const body = ctx.commander.strength.near(ctx.commander.strength.ground, enemy, x, z, BODY_RADIUS);
    if (picture.ground > 0 && body >= picture.ground * BODY_SHARE) return false;
    if (picture.armyX !== null && picture.armyZ !== null) {
      const base = ctx.field.baseSites[side];
      const raider = D.hypot(x - base.x, z - base.z);
      const army = D.hypot(picture.armyX - base.x, picture.armyZ - base.z);
      if (army < raider + PUSH_BEHIND) return false;
    }
    return true;
  }

  /** The nearest head of an enemy push (not a raid) on its way into this side's approaches, and where to meet it. */
  private meet(world: World, ctx: SimContext, side: number): { x: number; z: number; face: { x: number; z: number } } | null {
    const base = ctx.field.baseSites[side];
    const reach = Math.min(base.radius + INTERCEPT_REACH, this.wayOut(ctx, side));
    let head: { x: number; z: number; d: number } | null = null;
    ctx.grid.forEachNear(base.x, base.z, reach, (e: Entity) => {
      const f = world.get(e, Faction);
      if (!f || f.id < 0 || !ctx.sides.hostile(side, f.id) || !world.has(e, Unit) || world.has(e, Guard)) return;
      const mover = world.get(e, Mover);
      if (!mover || MOVE_RULES[mover.move].flies || mover.move === 'naval') return;
      const t = world.req(e, Transform);
      const d = D.hypot(t.x - base.x, t.z - base.z);
      if (d >= reach || (head && d >= head.d) || this.raid(ctx, side, f.id, t.x, t.z)) return;
      head = { x: t.x, z: t.z, d };
    });
    if (!head) return null;
    const h: { x: number; z: number; d: number } = head;
    const ux = (h.x - base.x) / Math.max(0.1, h.d);
    const uz = (h.z - base.z) / Math.max(0.1, h.d);
    const at = landAlong(ctx, base, ux, uz, Math.max(base.radius + MEET_OUT, h.d * MEET_WAY));
    return at ? { x: at.x, z: at.z, face: { x: h.x, z: h.z } } : null;
  }

  /** How far out from a side's base its own approaches go: INTERCEPT_WAY of the way to the nearest enemy base. */
  private wayOut(ctx: SimContext, side: number): number {
    const base = ctx.field.baseSites[side];
    let gap = Infinity;
    for (const g of ctx.sides.enemiesOf(side)) {
      const other = ctx.field.baseSites[g];
      if (other && !ctx.sides.eliminated[g]) gap = Math.min(gap, D.hypot(other.x - base.x, other.z - base.z));
    }
    return Math.max(base.radius + 6, gap * INTERCEPT_WAY);
  }

  /** Whether anything of a side's can see a point (a unit's or a building's sight). */
  private seen(world: World, ctx: SimContext, side: number, x: number, z: number): boolean {
    let seen = false;
    ctx.grid.forEachNear(x, z, SIGHT_MOST, (e: Entity) => {
      if (seen || world.get(e, Faction)?.id !== side) return;
      const sight = world.get(e, Unit)?.def.sight ?? world.get(e, Building)?.def.sight ?? 0;
      if (sight <= 0) return;
      const t = world.req(e, Transform);
      if (D.hypot(t.x - x, t.z - z) <= sight) seen = true;
    });
    return seen;
  }

  /**
   * Maybe send an interception at the strongest raid a side can see heading for
   * something of its; returns the strength sent.
   */
  private intercept(world: World, ctx: SimContext, side: number, army: number, budget: number, free: [number, SquadInfo][], jobs: WatchJob[], time: number): number {
    const running = jobs.filter((j) => j.side === side && j.kind === 'intercept');
    if (running.length >= INTERCEPTS_MOST || time < (this.interceptAt[side] ?? 0)) return 0;
    const chased = new Set(running.map((j) => j.raider));
    // The raiders: enemy land units and boats threatening something of ours, that we can see.
    let best: { raider: Entity; x: number; z: number; strength: number; water: boolean } | null = null;
    const base = ctx.field.baseSites[side];
    const looked = new Set<Entity>();
    ctx.grid.forEachNear(base.x, base.z, base.radius + INTERCEPT_REACH + 40, (e: Entity) => {
      const f = world.get(e, Faction);
      if (!f || f.id < 0 || !ctx.sides.hostile(side, f.id) || !world.has(e, Unit) || world.has(e, Guard) || chased.has(e) || looked.has(e)) return;
      looked.add(e);
      const mover = world.get(e, Mover);
      if (!mover || MOVE_RULES[mover.move].flies) return;
      const t = world.req(e, Transform);
      // Out in the middle or by its own lines, it's the front, not a raid.
      const own = ctx.field.baseSites[f.id];
      if (own && D.hypot(t.x - own.x, t.z - own.z) < D.hypot(t.x - base.x, t.z - base.z)) return;
      // Boats are always met from the shore, however many: the army can't step out onto the water to meet them, so
      // it's guns that can reach them or nothing.
      const water = mover.move === 'naval';
      if (!this.threatening(world, ctx, side, t.x, t.z) || (!water && !this.raid(ctx, side, f.id, t.x, t.z)) || !this.seen(world, ctx, side, t.x, t.z)) return;
      // Sized by the body it's part of, not just what's right by it: a raid that's the tip of a bigger group is the bigger group.
      const strength = water ? raidAt(world, ctx, side, t.x, t.z) : Math.max(raidAt(world, ctx, side, t.x, t.z), ctx.commander.strength.near(ctx.commander.strength.ground, f.id, t.x, t.z, BODY_RADIUS));
      if (!best || strength > best.strength) best = { raider: e, x: t.x, z: t.z, strength, water };
    });
    if (!best) return 0;
    const raid: { raider: Entity; x: number; z: number; strength: number; water: boolean } = best;
    // An attack, not a raid: the whole army answers that.
    if (!raid.water && raid.strength > army * RAID_MOST) return 0;
    // Guns on the shore have the better of boats that come close enough to shell the base, so less of a margin will
    // do, and a fleet gets a bigger share of the army: nothing else can answer it.
    const need = Math.max(INTERCEPT_LEAST, raid.strength * (raid.water ? SHORE_MARGIN : INTERCEPT_MARGIN));
    // The guard on that approach comes first (it's posted there for this), then the quickest free squads.
    const spot = raid.water ? shoreToward(ctx, raid.x, raid.z, base.x, base.z) : { x: raid.x, z: raid.z };
    const guards = jobs.filter((j) => j.side === side && j.kind === 'guard' && j.water === raid.water && j.sector === sectorOf(base, raid.x, raid.z));
    const pool: [number, SquadInfo][] = free.filter(([, s]) => !raid.water || s.shore);
    const eta = (s: SquadInfo) => D.hypot(s.x - spot.x, s.z - spot.z) / Math.max(0.5, s.speed);
    pool.sort((a, b) => eta(a[1]) - eta(b[1]) || a[0] - b[0]);
    const picked: number[] = [];
    let strength = 0;
    for (const g of guards) {
      for (const q of g.squads) picked.push(q);
      strength += g.strength;
    }
    const spend = Math.max(0, budget + (raid.water ? army * SHORE_EXTRA : 0));
    let spent = 0;
    for (const [q, s] of pool) {
      if (strength >= need) break;
      if (spent + s.strength > spend * 1.25) continue;
      picked.push(q);
      strength += s.strength;
      spent += s.strength;
    }
    if (strength < need * (raid.water ? SHORE_ENOUGH : 1)) return 0;
    // The guard goes with it (its post waits till it's back).
    for (const g of guards) jobs.splice(jobs.indexOf(g), 1);
    const pickedSet = new Set(picked);
    for (let k = free.length - 1; k >= 0; k--) if (pickedSet.has(free[k][0])) free.splice(k, 1);
    jobs.push({ id: this.nextId++, side, kind: 'intercept', x: spot.x, z: spot.z, faceX: raid.x, faceZ: raid.z, sector: sectorOf(base, raid.x, raid.z), water: raid.water, squads: picked, launch: strength, strength, since: time, raider: raid.raider, fromX: spot.x, fromZ: spot.z });
    ctx.events.emit('intercept', { faction: side, x: raid.x, z: raid.z, water: raid.water });
    return spent;
  }

  /** The approaches (sector, plus SECTORS for water) raided most lately, worth a guard, most first. */
  private top(side: number, time: number): number[] {
    return (this.raids[side] ?? [])
      .map((r, k) => ({ k, strength: decayed(r, time) }))
      .filter((a) => a.strength >= RAID_LEAST)
      .sort((a, b) => b.strength - a.strength || a.k - b.k)
      .slice(0, POSTS_MOST)
      .map((a) => a.k);
  }

  /** Post guards on the approaches raided most lately, and a picket out on the worst one. */
  private post(ctx: SimContext, side: number, budget: number, free: [number, SquadInfo][], jobs: WatchJob[], time: number): void {
    const raids = this.raids[side];
    const base = ctx.field.baseSites[side];
    const approaches = this.top(side, time).map((k) => ({ k, strength: decayed(raids[k], time) }));
    const army = free.reduce((sum, [, s]) => sum + s.strength, 0) + jobs.filter((j) => j.side === side).reduce((sum, j) => sum + j.strength, 0);
    for (const [rank, a] of approaches.entries()) {
      const sector = a.k % SECTORS;
      const water = a.k >= SECTORS;
      const angle = ((sector + 0.5) / SECTORS) * Math.PI * 2;
      const ux = D.cos(angle);
      const uz = D.sin(angle);
      const out = { x: base.x + ux * (base.radius + PICKET_OUT * 2), z: base.z + uz * (base.radius + PICKET_OUT * 2) };
      const mine = jobs.filter((j) => j.side === side && j.sector === sector && j.water === water);
      // The guard.
      if (!mine.some((j) => j.kind === 'guard' || j.kind === 'intercept')) {
        const at = water ? shoreToward(ctx, out.x, out.z, base.x, base.z, base.radius + RAID_REACH + 10) : landAlong(ctx, base, ux, uz, base.radius + POST_OUT);
        if (at) {
          const need = Math.min(a.strength * GUARD_MARGIN, army * GUARD_MOST);
          const pool = free.filter(([, s]) => !water || s.shore);
          pool.sort((p, q) => D.hypot(p[1].x - at.x, p[1].z - at.z) - D.hypot(q[1].x - at.x, q[1].z - at.z) || p[0] - q[0]);
          const picked: number[] = [];
          let strength = 0;
          for (const [q, s] of pool) {
            if (strength >= need) break;
            if (strength + s.strength > budget * 1.25) continue;
            picked.push(q);
            strength += s.strength;
          }
          if (picked.length > 0 && strength >= Math.min(need, RAID_LEAST)) {
            budget -= strength;
            const set = new Set(picked);
            for (let k = free.length - 1; k >= 0; k--) if (set.has(free[k][0])) free.splice(k, 1);
            jobs.push({ id: this.nextId++, side, kind: 'guard', x: at.x, z: at.z, faceX: out.x, faceZ: out.z, sector, water, squads: picked, launch: strength, strength, since: time, raider: null, fromX: at.x, fromZ: at.z });
          }
        }
      }
      // A picket further out on the approach raided most, to see raiders coming.
      if (rank === 0 && !mine.some((j) => j.kind === 'picket')) {
        const at = landAlong(ctx, base, ux, uz, base.radius + PICKET_OUT);
        const scout = free.filter(([, s]) => s.units <= PICKET_UNITS && s.strength <= budget).sort((p, q) => q[1].speed - p[1].speed || p[0] - q[0])[0];
        if (at && scout) {
          budget -= scout[1].strength;
          free.splice(free.indexOf(scout), 1);
          jobs.push({ id: this.nextId++, side, kind: 'picket', x: at.x, z: at.z, faceX: out.x, faceZ: out.z, sector, water, squads: [scout[0]], launch: scout[1].strength, strength: scout[1].strength, since: time, raider: null, fromX: at.x, fromZ: at.z });
        }
      }
    }
  }

  /** What the page shows (see sim/mirror.ts). */
  get state(): WatchJob[] {
    return this.jobs;
  }

  set state(jobs: WatchJob[]) {
    this.jobs = jobs;
    this.bySquad.clear();
    for (const j of jobs) for (const q of j.squads) this.bySquad.set(q, j);
  }
}

/** A remembered raid's strength now, faded by its age. */
function decayed(r: Raid | undefined, time: number): number {
  if (!r || r.strength <= 0) return 0;
  return r.strength * D.pow(0.5, (time - r.at) / RAID_HALF_LIFE);
}

/** Which approach of a base a point is on. */
function sectorOf(base: { x: number; z: number }, x: number, z: number): number {
  const a = D.atan2(z - base.z, x - base.x);
  return ((Math.floor(((a / (Math.PI * 2)) * SECTORS) % SECTORS) + SECTORS) % SECTORS);
}

/** Enemy strength (land and water) round a raider, as a side sees it. */
function raidAt(world: World, ctx: SimContext, side: number, x: number, z: number): number {
  let sum = 0;
  ctx.grid.forEachNear(x, z, RAID_RADIUS, (e: Entity) => {
    const f = world.get(e, Faction);
    if (!f || f.id < 0 || !ctx.sides.hostile(side, f.id) || !world.has(e, Unit) || world.has(e, Guard)) return;
    const mover = world.get(e, Mover);
    if (mover && MOVE_RULES[mover.move].flies) return;
    sum += fightingStrength(world, e);
  });
  return sum;
}

/** The first dry ground land units can stand on along a direction from a base, from `from` out, or null. */
function landAlong(ctx: SimContext, base: { x: number; z: number }, ux: number, uz: number, from: number): { x: number; z: number } | null {
  const nav = ctx.navs.land;
  for (let d = from; d > from * 0.5; d -= 1.5) {
    const x = base.x + ux * d;
    const z = base.z + uz * d;
    if (ctx.field.contains(x, z, 2) && !ctx.field.isWater(x, z) && nav.terrainAllowsAt(x, z)) return { x, z };
  }
  for (let d = from; d < from * 1.6; d += 1.5) {
    const x = base.x + ux * d;
    const z = base.z + uz * d;
    if (ctx.field.contains(x, z, 2) && !ctx.field.isWater(x, z) && nav.terrainAllowsAt(x, z)) return { x, z };
  }
  return null;
}

/**
 * The shore nearest a point on the water, on the way from it toward (hx, hz):
 * the first dry ground land units can stand on, a step inland. The point
 * itself if it's on land; with `most`, no further than that from (hx, hz)
 * (else null).
 */
function shoreToward(ctx: SimContext, x: number, z: number, hx: number, hz: number, most?: number): { x: number; z: number } {
  const nav = ctx.navs.land;
  const d = D.hypot(hx - x, hz - z);
  if (d < 1) return { x, z };
  const ux = (hx - x) / d;
  const uz = (hz - z) / d;
  for (let s = 0; s < d; s += 1) {
    const px = x + ux * s;
    const pz = z + uz * s;
    if (most !== undefined && D.hypot(hx - px, hz - pz) > most) continue;
    if (!ctx.field.isWater(px, pz) && nav.terrainAllowsAt(px, pz)) return { x: px + ux * 2, z: pz + uz * 2 };
  }
  return { x: hx, z: hz };
}
