import { World } from '../../core/ecs';
import { MOVE_RULES } from '../../world/moveClasses';
import { Ai, Faction, Guard, Health, Mover, Transform, Unit } from '../components';
import { SimContext } from '../context';
import { fightingStrength } from '../offensive';
import { MAP_SIZES } from '../settings';
import { STRENGTH_CELL } from './strength';
import * as D from '../../core/dmath';

/*
 * The reserve and the flank ping. Before this, an attack went in all at once
 * down its lanes and ground into whatever met it head on. Now, when a side
 * attacks, its Commander holds back a reserve of its quickest squads a little
 * behind the push. Once the push has met the enemy and either stalled or
 * drawn in most of the enemy's army, the reserve swings out round the side of
 * the fight (the side with less of the enemy on it) and comes in on its
 * flank. If the enemy has emptied its base to meet the push, the reserve
 * slips past instead and hits the base where the guard is thin.
 *
 * An attack that never meets anything gets its reserve back after a while,
 * and one that ends or is called home takes the reserve with it. The rally
 * flag and a stance other than auto stand it down, like every other job.
 */

/** Share of the attacking army held back as the reserve. */
const RESERVE_SHARE = 0.2;
/** A reserve needs at least this much strength (about two tanks) to be worth holding. */
const LEAST_RESERVE = 50;
/** How far behind the front the reserve waits. */
const RESERVE_BACK = 12;
/** The waiting spot and the strike point only move once the fight has moved this far, so the reserve doesn't shuffle about. */
const SPOT_SLACK = 8;
/** How far round the front enemies count as meeting the push, and how much of them makes contact. */
const CONTACT_RADIUS = 24;
const CONTACT_LEAST = 40;
/** Seconds the push has to be in contact before the reserve goes in (not scaled by map size: a fight takes as long to settle on any map)... */
const COMMIT_DELAY = 12;
/** ...and after this long in contact it goes in whatever the fight looks like: a reserve that never moves is a waste. */
const COMMIT_MOST = 30;
/** Contact counts as broken only after this many seconds without it (fights flicker in and out of reach of the front). */
const CONTACT_LAPSE = 12;
/** ...and it goes once the push has gained less than this (share of the way) since contact, or the enemy has this share of its army at the front. */
const STALL_GAIN = 0.05;
const COMMIT_SHARE = 0.5;
/** Seconds (on a medium map) a reserve waits for contact before it rejoins the push. */
const RESERVE_MOST = 150;
/** How far out to the side of the fight the flank point is. */
const FLANK_OUT = 22;
/** Enemies within this of a flank point count as on that side. */
const SIDE_RADIUS = 14;
/** The reserve this close to its flank point (on average) turns in, or after this many seconds (on a medium map). */
const FLANK_REACHED = 9;
const FLANK_TIMEOUT = 60;
/** The enemy base's guard under this share of the reserve's strength is thin enough to go for. */
const THIN_GUARD = 0.5;
/** How far round the enemy base its guard is counted. */
const GUARD_REACH = 16;
/** Seconds (on a medium map) a strike lasts before the reserve rejoins the push, and the share of its strength at which it's spent. */
const STRIKE_TIME = 100;
const SPENT = 0.4;

export type FlankStage = 'reserve' | 'flank' | 'strike';

/** A side's reserve on one attack, and its flank ping. */
export interface Flank {
  id: number;
  side: number;
  /** The attack it was held back for (see Offensive.attack), and the side being attacked. */
  attack: number;
  target: number;
  stage: FlankStage;
  /** Where to go now: the waiting spot, the flank point or what it's striking. */
  x: number;
  z: number;
  /** For the flank and strike stages: the point round the side, and what it strikes. */
  viaX: number | null;
  viaZ: number | null;
  strikeX: number;
  strikeZ: number;
  /** Striking the enemy's base where its guard is thin, rather than the side of its army. */
  raid: boolean;
  squads: number[];
  launch: number;
  strength: number;
  /** When it was held back, when the push met the enemy (or null), and when the current stage began. */
  since: number;
  contactAt: number | null;
  /** When the push last had the enemy in front of it. */
  lastContact: number;
  contactProgress: number;
  stageAt: number;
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
  /** Can it be in the reserve (land units, not the super unit or artillery)? */
  free: boolean;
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
    if (!s) out.set(squad, (s = { side, strength: 0, x: 0, z: 0, units: 0, speed: Infinity, free: true }));
    s.strength += fightingStrength(world, e);
    s.x += t.x;
    s.z += t.z;
    s.units++;
    s.speed = Math.min(s.speed, mover.speed);
    if (mover.move === 'naval' || MOVE_RULES[mover.move].flies || def.category === 'super' || def.role === 'artillery') s.free = false;
  }
  for (const s of out.values()) {
    s.x /= s.units;
    s.z /= s.units;
  }
  return out;
}

export class Flanks {
  flanks: Flank[] = [];
  private bySquad = new Map<number, Flank>();
  private nextId = 0;
  /** Per side, the attack it last held a reserve back for (one reserve an attack). */
  private heldFor: number[] = [];

  /** The reserve a squad is in, if any. */
  forSquad(squad: number): Flank | undefined {
    return this.bySquad.get(squad);
  }

  /** Re-plan every side's reserve. `busy` says whether a squad is on another job. */
  update(world: World, ctx: SimContext, busy: (squad: number) => boolean): void {
    if (!ctx.settings.armies.reserve) {
      this.flanks = [];
      this.bySquad.clear();
      return;
    }
    const time = world.time;
    const scale = Math.max(1, ctx.field.config.cols / MAP_SIZES.medium.cols);
    const squads = squadsOf(world);
    const kept: Flank[] = [];
    for (let side = 0; side < ctx.sides.count; side++) {
      if (ctx.sides.eliminated[side]) continue;
      const orders = ctx.orders[side];
      const attacking = orders.stance === 'auto' && orders.rally === null && !ctx.sides.recalling[side] && ctx.offensive.attacking(side, time);
      if (!attacking) continue;
      const attack = ctx.offensive.attack(side, time);
      const target = ctx.sides.target(side, attack);
      if (target === null) continue;
      const mine = this.flanks.find((f) => f.side === side && f.attack === attack && f.target === target);
      // The push: the side's squads not on another job, and where its front is.
      const push: SquadInfo[] = [];
      for (const [q, s] of squads) if (s.side === side && !busy(q) && !mine?.squads.includes(q)) push.push(s);
      const front = frontOf(ctx, side, target, push);
      if (mine) {
        if (this.carryOn(ctx, mine, squads, busy, front, time, scale)) kept.push(mine);
        continue;
      }
      if (this.heldFor[side] === attack) continue;
      this.heldFor[side] = attack;
      const held = this.holdBack(ctx, side, attack, target, squads, busy, front, time);
      if (held) kept.push(held);
    }
    this.flanks = kept;
    this.bySquad.clear();
    for (const f of kept) for (const q of f.squads) this.bySquad.set(q, f);
  }

  /** Hold back the quickest free squads as the reserve for a new attack. */
  private holdBack(ctx: SimContext, side: number, attack: number, target: number, squads: Map<number, SquadInfo>, busy: (q: number) => boolean, front: Front | null, time: number): Flank | null {
    if (!front) return null;
    let army = 0;
    const free: [number, SquadInfo][] = [];
    for (const [q, s] of squads) {
      if (s.side !== side) continue;
      army += s.strength;
      if (s.free && !busy(q)) free.push([q, s]);
    }
    const need = army * RESERVE_SHARE;
    if (need < LEAST_RESERVE) return null;
    free.sort((a, b) => b[1].speed - a[1].speed || a[0] - b[0]);
    const picked: number[] = [];
    let strength = 0;
    let x = 0;
    let z = 0;
    let units = 0;
    for (const [q, s] of free) {
      if (strength >= need) break;
      if (strength + s.strength > need * 1.3) continue;
      picked.push(q);
      strength += s.strength;
      x += s.x * s.units;
      z += s.z * s.units;
      units += s.units;
    }
    // Most of the army still has to go in: no reserve out of a handful of squads.
    if (strength < LEAST_RESERVE || picked.length * 3 > free.length) return null;
    const wait = waitingSpot(ctx, front);
    return {
      id: this.nextId++,
      side,
      attack,
      target,
      stage: 'reserve',
      x: wait.x,
      z: wait.z,
      viaX: null,
      viaZ: null,
      strikeX: front.x,
      strikeZ: front.z,
      raid: false,
      squads: picked,
      launch: strength,
      strength,
      since: time,
      contactAt: null,
      lastContact: -Infinity,
      contactProgress: 0,
      stageAt: time,
      fromX: x / units,
      fromZ: z / units,
    };
  }

  /** Move a reserve on through its stages; false once it's done (it rejoins the push). */
  private carryOn(ctx: SimContext, f: Flank, squads: Map<number, SquadInfo>, busy: (q: number) => boolean, front: Front | null, time: number, scale: number): boolean {
    f.squads = f.squads.filter((q) => squads.has(q) && !busy(q));
    let x = 0;
    let z = 0;
    let units = 0;
    f.strength = 0;
    for (const q of f.squads) {
      const s = squads.get(q)!;
      f.strength += s.strength;
      x += s.x * s.units;
      z += s.z * s.units;
      units += s.units;
    }
    if (units === 0 || f.strength < f.launch * SPENT) return false;
    f.fromX = x / units;
    f.fromZ = z / units;
    const contact = front ? this.contact(ctx, f.side, front) : null;
    if (f.stage === 'reserve') {
      if (!front) return false;
      const wait = waitingSpot(ctx, front);
      if (D.hypot(wait.x - f.x, wait.z - f.z) > SPOT_SLACK) {
        f.x = wait.x;
        f.z = wait.z;
      }
      if (!contact) {
        if (time - f.lastContact > CONTACT_LAPSE) f.contactAt = null;
        return f.contactAt !== null || time - f.since < RESERVE_MOST * scale;
      }
      f.lastContact = time;
      if (f.contactAt === null) {
        f.contactAt = time;
        f.contactProgress = front.progress;
        return true;
      }
      if (time - f.contactAt < COMMIT_DELAY) return true;
      const stalled = front.progress - f.contactProgress < STALL_GAIN;
      const enemyArmy = ctx.sides.enemiesOf(f.side).reduce((sum, g) => sum + (ctx.commander.sides[g]?.ground ?? 0), 0);
      const committed = enemyArmy > 0 && contact.strength >= enemyArmy * COMMIT_SHARE;
      if (!stalled && !committed && time - f.contactAt < COMMIT_MOST) return true;
      this.swingOut(ctx, f, front, contact, committed, time);
      return true;
    }
    if (f.stage === 'flank') {
      const reached = f.viaX !== null && f.viaZ !== null && D.hypot(f.fromX - f.viaX, f.fromZ - f.viaZ) < FLANK_REACHED;
      if (reached || time - f.stageAt > FLANK_TIMEOUT * scale) {
        f.stage = 'strike';
        f.stageAt = time;
      }
    }
    if (f.stage === 'strike') {
      // Into the side of the fight as it moves (a raid keeps on for the base).
      if (!f.raid && contact && D.hypot(contact.x - f.strikeX, contact.z - f.strikeZ) > SPOT_SLACK) {
        f.strikeX = contact.x;
        f.strikeZ = contact.z;
      }
      f.x = f.strikeX;
      f.z = f.strikeZ;
      return time - f.stageAt < STRIKE_TIME * scale;
    }
    return true;
  }

  /** Send the reserve round the thinner side of the fight, at the fight or, if the enemy's base is left thin, past it at the base. */
  private swingOut(ctx: SimContext, f: Flank, front: Front, contact: Contact, committed: boolean, time: number): void {
    const nav = ctx.navs.land;
    let dx = contact.x - front.x;
    let dz = contact.z - front.z;
    let d = D.hypot(dx, dz);
    if (d < 2) {
      const base = ctx.field.baseSites[f.target];
      dx = base.x - front.x;
      dz = base.z - front.z;
      d = Math.max(0.1, D.hypot(dx, dz));
    }
    const ux = dx / d;
    const uz = dz / d;
    const enemies = ctx.sides.enemiesOf(f.side);
    const enemyNear = (x: number, z: number, r: number) => enemies.reduce((sum, g) => sum + ctx.commander.strength.near(ctx.commander.strength.ground, g, x, z, r), 0);
    const from = { x: f.fromX, z: f.fromZ };
    let best: { x: number; z: number; cost: number } | null = null;
    for (const s of [1, -1]) {
      for (const out of [FLANK_OUT, FLANK_OUT * 0.65]) {
        const p = { x: contact.x - uz * s * out, z: contact.z + ux * s * out };
        if (!nav.terrainAllowsAt(p.x, p.z) || !nav.connected(from, p)) continue;
        const cost = enemyNear(p.x, p.z, SIDE_RADIUS) + D.hypot(p.x - from.x, p.z - from.z) * 0.2;
        if (!best || cost < best.cost) best = { ...p, cost };
        break;
      }
    }
    f.stage = best ? 'flank' : 'strike';
    f.stageAt = time;
    f.viaX = best ? best.x : null;
    f.viaZ = best ? best.z : null;
    f.strikeX = contact.x;
    f.strikeZ = contact.z;
    // Where the guard is thin: with its army drawn in at the front, the enemy's base is open.
    const base = ctx.field.baseSites[f.target];
    if (committed && best && enemyNear(base.x, base.z, base.radius + GUARD_REACH) < f.strength * THIN_GUARD && nav.connected(best, base)) {
      f.raid = true;
      f.strikeX = base.x;
      f.strikeZ = base.z;
    }
    f.x = f.viaX ?? f.strikeX;
    f.z = f.viaZ ?? f.strikeZ;
    ctx.events.emit('flank', { faction: f.side, x: f.viaX ?? f.strikeX, z: f.viaZ ?? f.strikeZ, raid: f.raid, target: f.target });
  }

  /** Enemies meeting the push at its front: how strong, and their middle. */
  private contact(ctx: SimContext, side: number, front: Front): Contact | null {
    const map = ctx.commander.strength;
    const { minX, minZ } = ctx.field.bounds;
    const i0 = Math.max(0, Math.floor((front.x - CONTACT_RADIUS - minX) / STRENGTH_CELL));
    const i1 = Math.min(map.cols - 1, Math.floor((front.x + CONTACT_RADIUS - minX) / STRENGTH_CELL));
    const j0 = Math.max(0, Math.floor((front.z - CONTACT_RADIUS - minZ) / STRENGTH_CELL));
    const j1 = Math.min(map.rows - 1, Math.floor((front.z + CONTACT_RADIUS - minZ) / STRENGTH_CELL));
    let sum = 0;
    let x = 0;
    let z = 0;
    for (const g of ctx.sides.enemiesOf(side)) {
      const cells = map.ground[g];
      if (!cells) continue;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const s = cells[j * map.cols + i];
          if (s <= 0) continue;
          const cx = minX + (i + 0.5) * STRENGTH_CELL;
          const cz = minZ + (j + 0.5) * STRENGTH_CELL;
          if (D.hypot(cx - front.x, cz - front.z) > CONTACT_RADIUS) continue;
          sum += s;
          x += cx * s;
          z += cz * s;
        }
      }
    }
    if (sum < CONTACT_LEAST) return null;
    return { strength: sum, x: x / sum, z: z / sum };
  }

  /** What the page shows (see sim/mirror.ts). */
  get state(): Flank[] {
    return this.flanks;
  }

  set state(flanks: Flank[]) {
    this.flanks = flanks;
    this.bySquad.clear();
    for (const f of flanks) for (const q of f.squads) this.bySquad.set(q, f);
  }
}

/** The front of a push: the middle of its leading squads, how far along the way they are, and which way the enemy is. */
interface Front {
  x: number;
  z: number;
  progress: number;
  /** Toward the enemy base. */
  ux: number;
  uz: number;
}

interface Contact {
  strength: number;
  x: number;
  z: number;
}

/** How far up the way the push has got: the squads within a little of the furthest along. */
function frontOf(ctx: SimContext, side: number, target: number, push: SquadInfo[]): Front | null {
  const land = push.filter((s) => s.free);
  if (land.length === 0) return null;
  const along = land.map((s) => ctx.lanes.progress(side, target, s.x, s.z));
  const most = Math.max(...along);
  let x = 0;
  let z = 0;
  let w = 0;
  land.forEach((s, k) => {
    if (along[k] < most - 0.12) return;
    x += s.x * s.strength;
    z += s.z * s.strength;
    w += s.strength;
  });
  if (w <= 0) return null;
  x /= w;
  z /= w;
  const base = ctx.field.baseSites[target];
  const d = Math.max(0.1, D.hypot(base.x - x, base.z - z));
  return { x, z, progress: most, ux: (base.x - x) / d, uz: (base.z - z) / d };
}

/** Where the reserve waits: a little behind the front, on ground it can stand on. */
function waitingSpot(ctx: SimContext, front: Front): { x: number; z: number } {
  const nav = ctx.navs.land;
  for (const back of [RESERVE_BACK, RESERVE_BACK * 0.6, RESERVE_BACK * 1.5]) {
    const p = { x: front.x - front.ux * back, z: front.z - front.uz * back };
    if (nav.terrainAllowsAt(p.x, p.z)) return p;
  }
  return { x: front.x, z: front.z };
}
