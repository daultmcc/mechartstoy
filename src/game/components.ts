import { defineComponent, Entity } from '../core/ecs';
import { MoveClass } from '../world/moveClasses';
import { BuildingDef, ProductionEntry } from './buildings';
import { LaneId } from './lanes';
import { ProjectileKind, ShieldDef, UnitDef, UnitId, WeaponDef } from './units';

/**
 * Position and facing on the battlefield. `p*` fields hold the previous tick's
 * values so the renderer can interpolate between sim steps.
 */
export interface Transform {
  x: number;
  y: number;
  z: number;
  /** Facing angle around +y, radians. 0 faces +x. */
  heading: number;
  px: number;
  py: number;
  pz: number;
  pheading: number;
}
export const Transform = defineComponent<Transform>('Transform');

export function makeTransform(x: number, y: number, z: number, heading = 0): Transform {
  return { x, y, z, heading, px: x, py: y, pz: z, pheading: heading };
}

/** Faction id used for the civilian town, which nobody targets on purpose. */
export const NEUTRAL = -1;

/**
 * Faction id for an outpost's own defenders before anyone captures it: they
 * fight every side, and every side fights them.
 */
export const GARRISON = -2;
/** God powers (see god.ts): hostile to everyone, so bombs and quakes spare nobody. */
export const GOD = -3;
/**
 * A map trait's relics (old walls, hulks, columns; see game/traits.ts):
 * nobody's, nobody's enemy and nobody's ally, so nobody aims at them, but
 * they stop shots and stray fire wears them down.
 */
export const RELIC = -4;

/**
 * A town's militia (see towns.ts) is a faction of its own: MILITIA_BASE for
 * the first town, one less for each after. It fights only the sides that
 * have razed enough of its town (see Sides.grudges), and they fight it.
 */
export const MILITIA_BASE = -10;
export function militiaOf(town: number): number {
  return MILITIA_BASE - town;
}
/** Whether a faction id is a town's: its civilians (NEUTRAL) or its militia. */
export function isTownFaction(f: number): boolean {
  return f === NEUTRAL || f <= MILITIA_BASE;
}

/** Which side an entity belongs to (index into FACTIONS, NEUTRAL or GARRISON). */
export interface Faction {
  id: number;
}
export const Faction = defineComponent<Faction>('Faction');

/** Tells the renderer which model to draw. `model` is a key in the model registry. */
export interface Renderable {
  model: string;
  scale: number;
}
export const Renderable = defineComponent<Renderable>('Renderable');

/** Keeps an entity standing on the ground (or water surface) as it moves. */
export interface GroundFollow {
  /** Height above the surface, e.g. for hover units. */
  offset: number;
  /** How far up a building it has climbed (spiders, see groundFollowSystem). */
  lift?: number;
  /** An aircraft setting down on its airpad to rearm (see Ammo): it sinks to just above the ground. */
  landing?: boolean;
}
export const GroundFollow = defineComponent<GroundFollow>('GroundFollow');

/**
 * A vehicle's hull lying along the ground under it (see tiltSystem): its
 * pitch (nose up) and roll (toward its left side), radians, and the last
 * tick's, for drawing in between. Tanks, trucks and hovers have one;
 * walkers' legs take the slope and keep their bodies level.
 */
export interface Tilt {
  pitch: number;
  roll: number;
  ppitch: number;
  proll: number;
  /** Where the ground was last looked at, and when: a vehicle standing still needn't look again. */
  sx: number;
  sz: number;
  sheading: number;
  /** Where the hull is easing toward. */
  wantPitch: number;
  wantRoll: number;
  /** How far the hull rides above the ground at its middle, on the rims of a dip narrower than it. */
  lift: number;
}
export const Tilt = defineComponent<Tilt>('Tilt');

/** Movement toward a target point. AI systems set the target; the movement system finds the way. */
export interface Mover {
  speed: number;
  /** Max turn rate, radians per second. */
  turnRate: number;
  targetX: number | null;
  targetZ: number | null;
  /** Where to face while standing idle (e.g. toward the enemy), if anywhere. */
  faceX: number | null;
  faceZ: number | null;
  /** How it gets around: which nav grid it plans on, and what terrain it can cross (see moveClasses.ts). */
  move: MoveClass;
  /** Route-following and unsticking state, owned by the movement system. */
  nav: NavState;
  /**
   * Planes (see UnitDef.fixedWing): always flying at full speed, never
   * stopping; with nowhere to go they circle the loiter point, the last place
   * they were sent.
   */
  cruise?: boolean;
  loiterX?: number;
  loiterZ?: number;
  /** A melee unit charging what it's closing on (see MeleeDef.charge): its speed multiplier for now. */
  surge?: number;
  /**
   * Slower than full speed for now, as a share of it: a unit walking an
   * outpost's or the hill's perimeter keeps to the patrol's own pace
   * instead of hurrying to its place and stopping there (see patrol in
   * systems/ai.ts). The AI sets it every tick it wants it.
   */
  pace?: number;
  /**
   * A lunge or a knock under way (see systems/melee.ts): it's carried along
   * at (vx, vz) for `left` more seconds, a quick dash rather than a jump.
   */
  dash?: { vx: number; vz: number; left: number };
}
export const Mover = defineComponent<Mover>('Mover');

export interface NavState {
  /** Planned waypoints toward pathGoal, or null when heading straight there. */
  path: { x: number; z: number }[] | null;
  pathIndex: number;
  pathGoalX: number;
  pathGoalZ: number;
  /** NavGrid version the path was last checked against (see NavObstacles.changedSince). */
  pathVersion: number;
  /** The cells the path runs through, as a rectangle (with room for the unit): only changes there make it re-plan. */
  pathI0: number;
  pathJ0: number;
  pathI1: number;
  pathJ1: number;
  replanAt: number;
  /** Cached "straight line to the goal is clear" answer, and when to re-check it. */
  direct: boolean;
  directCheckAt: number;
  /** Progress check for stuck detection. */
  checkAt: number;
  checkX: number;
  checkZ: number;
  stuckFor: number;
  /** Temporary sidestep point used to wriggle free when stuck. */
  detourX: number;
  detourZ: number;
  detourUntil: number;
  /**
   * Where the unit actually heads for its target: the target itself, or the
   * nearest spot it fits in when the target is inside a building or on ground
   * it can't stand on (a rally point a wall went up on). Worked out again
   * when the target moves (asked) or the map changes (goalVersion).
   */
  askedX: number;
  askedZ: number;
  goalX: number;
  goalZ: number;
  goalVersion: number;
  /** Gave up short of the goal in a crowd (see checkStuck): stays put while sent within SETTLE of the same place. */
  settled: boolean;
  /**
   * The narrow passage (a bridge, later a city street) the route runs along
   * next, by its id in Traffic, and which way (1 from its a end to b, -1
   * back), or -1 for none; and when to look again (see traffic.ts).
   */
  lane: number;
  laneDir: number;
  laneCheckAt: number;
  /** Waiting at a narrow's mouth for oncoming traffic until this time, at this spot off to the side (see traffic.ts). */
  holdUntil: number;
  holdX: number;
  holdZ: number;
  /** When it started waiting there (Infinity while not), so nothing waits for good. */
  heldSince: number;
  /** Let onto its narrow (see traffic.ts): it keeps the way from then until it's on. */
  laneGo: boolean;
}

export function makeNavState(): NavState {
  return {
    path: null,
    pathIndex: 0,
    pathGoalX: 0,
    pathGoalZ: 0,
    pathVersion: -1,
    pathI0: 0,
    pathJ0: 0,
    pathI1: -1,
    pathJ1: -1,
    replanAt: 0,
    direct: false,
    directCheckAt: 0,
    checkAt: 0,
    checkX: 0,
    checkZ: 0,
    stuckFor: 0,
    detourX: 0,
    detourZ: 0,
    detourUntil: -1,
    askedX: NaN,
    askedZ: NaN,
    goalX: 0,
    goalZ: 0,
    goalVersion: -1,
    settled: false,
    lane: -1,
    laneDir: 0,
    laneCheckAt: 0,
    holdUntil: -1,
    holdX: 0,
    holdZ: 0,
    heldSince: Infinity,
    laneGo: false,
  };
}

/** Marks a combat unit and links it to its definition. */
export interface Unit {
  def: UnitDef;
}
export const Unit = defineComponent<Unit>('Unit');

/** Marks a structure and links it to its definition. */
export interface Building {
  def: BuildingDef;
}
export const Building = defineComponent<Building>('Building');

/** Who dealt a blow: the attacker's unit or building id and side. */
export interface Hit {
  source: string;
  faction: number;
  /** The weapon's name (WeaponDef.name), for damage by weapon in the stats; left out for burning ground, crushes and the like. */
  weapon?: string;
}

export interface Health {
  hp: number;
  max: number;
  /** Taken off every hit (see applyDamage). */
  armor: number;
  /** The last thing that hurt this, which gets the credit if it dies. */
  lastHit: Hit | null;
  /** Sim time it was last hurt (-Infinity if never), for healing out of combat (see territory.ts). */
  hurtAt: number;
}
export const Health = defineComponent<Health>('Health');

/** Physical footprint for separation and hit tests. */
export interface Collider {
  radius: number;
}
export const Collider = defineComponent<Collider>('Collider');

/**
 * Can be shot at. Indexed in the spatial grid each tick; removed when the
 * entity dies, which is how other systems know a target is gone.
 */
export interface Targetable {
  kind: 'unit' | 'building';
}
export const Targetable = defineComponent<Targetable>('Targetable');

export interface Armed {
  weapon: WeaponDef;
  /** How far this weapon's owner looks for targets. */
  sight: number;
  /** Aims independently of the hull (turret) rather than turning the body. */
  turret: boolean;
  turnRate: number;
  /** Distance from the entity centre to the muzzle, horizontally. */
  muzzleOffset: number;
  /** Prefer buildings over units when choosing targets (artillery). */
  siege: boolean;
  target: Entity | null;
  nextTargetAt: number;
  /**
   * Direct fire only: the target is out of sight behind a building or the
   * ground (see lineOfFire.ts), so the weapon holds fire and the unit heads
   * for `spotX/Z`, a nearby spot with a clear shot (null if none was found).
   */
  blocked: boolean;
  spotX: number | null;
  spotZ: number | null;
  /** World-space heading the weapon/turret currently points. */
  aim: number;
  /** How far up the barrels are pitched off the turret, radians (see mounts.ts). */
  elev: number;
  /** Shots fired, to take turns along a mount's muzzles. */
  shot: number;
  /** Seconds until the next trigger pull. */
  cooldown: number;
  /** Shots left in the current burst and time until the next one. */
  burstLeft: number;
  burstTimer: number;
  /** Sim time of the last trigger pull (-Infinity if never), for healing out of combat. */
  firedAt: number;
  /** The side of what it last fired at (null if it never has), so a Commander knows whose guns are shelling it (see commander/hunts.ts). */
  firedOn: number | null;
  /**
   * The mount it's on (a key in MOUNTS, see mounts.ts), for a weapon on a
   * mount of its own (see Arsenal); without one, the model's own mount.
   */
  mount?: string;
  /** Jammed (Cipher; see hacking.ts) until this sim time: it reloads at `jamPace` of its usual rate. */
  jammed?: number;
  jamPace?: number;
}
export const Armed = defineComponent<Armed>('Armed');

/**
 * A unit's (or building's) weapons beyond its main one (Armed), each on a
 * mount of its own with its own target, aim and cooldown (see
 * UnitDef.mounts). The main weapon steers the unit; these just fight with
 * whatever it brings them near. See arsenal.ts for going over all of a
 * unit's weapons at once.
 */
export interface Arsenal {
  arms: Armed[];
}
export const Arsenal = defineComponent<Arsenal>('Arsenal');

/** Battlefield AI: chase targets in sight, otherwise attack or hold depending on the tide. */
export interface Ai {
  /** Where to push when attacking (inside the enemy base). */
  objectiveX: number;
  objectiveZ: number;
  /** This unit's spot relative to its rally point, so groups spread out. */
  rallyOffsetX: number;
  rallyOffsetZ: number;
  /** Units spawned together form a squad and take the same lane. */
  squad: number;
  /** Lane for the current attack (see lanes.ts), and which attack it was picked for. */
  lane: LaneId;
  laneAttack: number;
  /** The enemy side this unit's current attack goes after, or -1 for none. */
  target: number;
  /**
   * Artillery and support units look around for nearby threats and frontline
   * allies (see Role) twice a second, not every tick; the answers are kept here.
   */
  roleCheckAt: number;
  /** Enemy unit inside an artillery unit's minimum range. */
  threat: Entity | null;
  /** The frontline ally a support unit follows. */
  escort: Entity | null;
  /** A plane's attack run (see UnitDef.fixedWing): having flown over its target, it carries on to here before turning round. */
  runX?: number;
  runZ?: number;
  runUntil?: number;
}
export const Ai = defineComponent<Ai>('Ai');

/**
 * A vehicle hacked by Cipher (see hacking.ts). While `turned`, its Faction
 * is the hacker's and its own AI is set aside in `ai`: it stands where it
 * is and fights whatever is near it. After that it's itself again, and the
 * component stays on until `proofUntil` so it can't be turned again at once.
 */
export interface Hacked {
  home: number;
  turned: boolean;
  until: number;
  proofUntil: number;
  ai: Ai | null;
}
export const Hacked = defineComponent<Hacked>('Hacked');

/**
 * A stealthy unit (Veil; see UnitDef.stealth and smoke.ts): `hidden` once it
 * has gone long enough without firing (and, for some, without moving), so
 * enemies can't pick it out unless they're close or spotting for it.
 */
export interface Veiled {
  hidden: boolean;
}
export const Veiled = defineComponent<Veiled>('Veiled');

/** An energy dome over an entity (see ShieldDef and shields.ts). */
export interface Shield {
  def: ShieldDef;
  hp: number;
  /** Down (collapsed) until this sim time; -Infinity while it's up. */
  downUntil: number;
  /** Sim time it was last hit, for when it starts to build back. */
  hitAt: number;
}
export const Shield = defineComponent<Shield>('Shield');

/** Carries an infantry squad and drops it off near the fight (see systems/carriers.ts and UnitDef.carries). */
export interface Carrier {
  /** Whether a squad is aboard. */
  loaded: boolean;
  /** Sim time a fresh squad is ready (for carriers that keep turning them out). */
  reloadAt: number;
}
export const Carrier = defineComponent<Carrier>('Carrier');

/** Turns out units on a timer. */
export interface Producer {
  table: ProductionEntry[];
  interval: number;
  /** Seconds until the next batch. */
  timer: number;
  /**
   * A super unit it builds on a slow timer of its own, beside its usual
   * batches (Tidewater's dock and its Dreadnought; see DoctrineDef.production).
   * Flat fields rather than an object, so the page's copy keeps up (see mirror.ts).
   */
  flagship?: UnitId;
  flagshipInterval?: number;
  flagshipTimer?: number;
}
export const Producer = defineComponent<Producer>('Producer');

/** A building going up. It's targetable but doesn't produce or shoot until done. */
export interface Construction {
  elapsed: number;
  duration: number;
}
export const Construction = defineComponent<Construction>('Construction');

/** What's left of a destroyed building; rebuilt after a delay. */
export interface Rubble {
  def: BuildingDef;
  faction: number;
  heading: number;
  rebuildAt: number;
}
export const Rubble = defineComponent<Rubble>('Rubble');

/**
 * A shot in flight. It travels from start to end over `duration`; the path is
 * fixed at launch (with spread already applied) so flight is deterministic.
 */
export interface Projectile {
  kind: ProjectileKind;
  weapon: WeaponDef;
  faction: number;
  /** The firing unit's or building's definition id, for kill credit. */
  source: string;
  /**
   * The entity the shot will hit: for direct fire, whatever was first in its
   * path when it was fired (the target, a bystander or a building); for
   * lobbed shots, the target. It takes the hit if still near the impact point.
   */
  target: Entity | null;
  sx: number;
  sy: number;
  sz: number;
  ex: number;
  ey: number;
  ez: number;
  /** Peak height of a lobbed arc above the straight line. */
  arcHeight: number;
  /** The emitter of an enemy energy dome the shot bursts on (see shields.ts), if one's in the way. */
  dome?: Entity;
  elapsed: number;
  duration: number;
}
export const Projectile = defineComponent<Projectile>('Projectile');

/** Part of an outpost (its post, towers or bunker), or the rubble of one. */
export interface OutpostPart {
  /** Index in SimContext.outposts. */
  outpost: number;
}
export const OutpostPart = defineComponent<OutpostPart>('OutpostPart');

/** An outpost bunker that keeps a few guards at the post for whoever holds it. */
export interface Garrison {
  /** Seconds until the next guard. */
  timer: number;
}
export const Garrison = defineComponent<Garrison>('Garrison');

/** A town's people (see towns.ts): which town, and what they do there. */
export interface Townsfolk {
  town: number;
  role: 'civilian' | 'engineer' | 'militia';
  /** When it next picks somewhere to go. */
  nextAt: number;
  /** Its place in the town's guard, for militia. */
  post: number;
}
export const Townsfolk = defineComponent<Townsfolk>('Townsfolk');

/** A unit that stays at an outpost and defends it instead of joining the army. */
export interface Guard {
  outpost: number;
}
export const Guard = defineComponent<Guard>('Guard');

/**
 * Shots before an aircraft has to fly home to rearm (see UnitDef.ammo): it
 * goes back to its airpad (or its base, if it has none), sets down, and
 * comes back loaded.
 */
export interface Ammo {
  left: number;
  max: number;
  rearming: boolean;
  /** Sim time it's loaded again, once it has set down (null until then). */
  readyAt: number | null;
}
export const Ammo = defineComponent<Ammo>('Ammo');

/** A shot-down aircraft still flying on as it falls: it explodes where it hits the ground. */
export interface Falling {
  vx: number;
  vz: number;
  /** Radians per second it spins round as it goes down (helicopters). */
  spin: number;
  /** What its crash does. */
  damage: number;
  radius: number;
  /** The crater it leaves where it comes down (a super unit; see craters.ts). */
  crater?: { radius: number; depth: number };
}
export const Falling = defineComponent<Falling>('Falling');

/** A destroyed unit's hulk, left on the field for a while before it falls apart (see CRUMBLE_TIME in systems/death.ts). */
export interface Wreck {
  removeAt: number;
  /** Wreckage it leaves where it falls apart (see wreckage.ts), in tank-sized wrecks. */
  mass?: number;
  /** How far its wreckage spreads when it falls apart, world units (its footprint). */
  size?: number;
}
export const Wreck = defineComponent<Wreck>('Wreck');

/**
 * A drop pod (Zenith; see zenith.ts): a little shelter that comes down from
 * orbit by a beacon and lets its squad out one at a time, then crumbles.
 * Shooting it down cuts the squad short.
 */
export interface DropPod {
  /** Who's still aboard, in the order they come out. */
  aboard: UnitId[];
  squad: number;
  /** When it lands (it falls until then), and when the next one comes out. */
  landAt: number;
  nextAt: number;
  /** Where it falls from, and to. */
  fromY: number;
  groundY: number;
  /** When it crumbles, once it's empty. */
  crumbleAt: number;
}
export const DropPod = defineComponent<DropPod>('DropPod');

/** A Nomad crawler or its camp (see nomad.ts): which of its side's slots it holds, so each keeps its own place in the line, and when a packing camp is done. */
export interface Nomad {
  slot: number;
  packAt: number | null;
}
export const Nomad = defineComponent<Nomad>('Nomad');

/** Falling back to its base to mend (see UnitDef.retreats and retreat.ts): since when. */
export interface FallingBack {
  since: number;
}
export const FallingBack = defineComponent<FallingBack>('FallingBack');

/** Pulling out of the battle in a withdrawal (see pools.ts): heading for this spot on the map edge, where it leaves the field. */
export interface Leaving {
  x: number;
  z: number;
}
export const Leaving = defineComponent<Leaving>('Leaving');

/** Holding the line in front of the camp while the rest of a withdrawing army gets away (see pools.ts). */
export interface Rearguard {
  x: number;
  z: number;
}
export const Rearguard = defineComponent<Rearguard>('Rearguard');

/** A Tin Soldiers toy's clockwork (see windup.ts): run left, when it's done winding back up, when it's back on its feet, its health last tick, and which side it fell on. */
export interface WindUp {
  left: number;
  rewindUntil: number;
  downUntil: number;
  hp: number;
  side: number;
}
export const WindUp = defineComponent<WindUp>('WindUp');

/** A Mirage hologram (see mirage.ts): when it fizzles out. */
export interface Decoy {
  until: number;
}
export const Decoy = defineComponent<Decoy>('Decoy');

