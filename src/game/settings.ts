import type { Scars } from '../world/scars';
import type { Style } from './commander/advice';
import { TerrainStyle } from '../world/terrainStyles';
import { MapOutline } from '../world/outlines';
import { MapTrait } from '../world/traits';
import { TownStyle } from '../world/biomes';
import { BattlefieldConfig, DEFAULT_BATTLEFIELD, OutpostKind, seatsFit } from '../world/battlefield';
import { BiomeId } from '../world/biomes';
import { BUILDING_DEFS, BuildingDef, BuildingId } from './buildings';
import { BaseTier, MapEdge } from './baseTiers';
import type { SideOverrides } from './overrides';
import type { TechId } from './techs';
import { FACTIONS, FactionDef, MAX_FACTIONS } from './factions';
import { trimFor } from './identity';
import { UNIT_DEFS, UnitCategory, UnitDef, UnitId } from './units';
import { defaultDoctrine, DoctrineId } from './doctrines';
import { defaultVariety, VarietySettings } from './variety';
import * as D from '../core/dmath';

/**
 * Everything a player can tune before a battle, in one plain object. The setup
 * screen edits it, the URL stores it, and the game derives its rules from it.
 * Multipliers are relative to the hand-tuned defaults in units.ts and
 * buildings.ts, so 1 always means "as designed".
 */
/**
 * - eternal: ruins are rebuilt and the war goes on;
 * - conquest: no rebuilding, and a side is out once its production is gone;
 * - hill: king of the hill. Conquest's rules, plus one outpost in the middle
 *   (the hill): the first team to hold it for `armies.hillHold` seconds in
 *   all wins (see game/hill.ts).
 */
export type BattleMode = 'eternal' | 'conquest' | 'hill';
/** The modes with escalation settings of their own; the hill escalates like Conquest. */
export type RampMode = 'eternal' | 'conquest';
export function rampMode(mode: BattleMode): RampMode {
  return mode === 'eternal' ? 'eternal' : 'conquest';
}
export type MapSize = 'small' | 'medium' | 'large' | 'huge' | 'vast';
/**
 * Where the bases go:
 * - ring: round the edge of the map, allies side by side;
 * - apart: round the edge, allies spread out between their enemies;
 * - lines: teams face each other from opposite ends of the map.
 */
export type BaseLayout = 'ring' | 'apart' | 'lines';
export type TownSize = 'small' | 'medium' | 'large';
/** When armies attack: once they're strong enough (see offensive.ts), or on the tide's clock (see tide.ts). */
export type AttackTiming = 'readiness' | 'tide';

export interface UnitTuning {
  hp: number;
  damage: number;
  speed: number;
  range: number;
}

/**
 * What makes a side's super-unit cap grow past its base (see caps.ts):
 * - none: it stays at the base all battle;
 * - tide: it grows with the tide ramp, up to 3× the base when the ramp tops out;
 * - outposts: each outpost held past the first adds one.
 */
export type SuperGrowth = 'none' | 'tide' | 'outposts';

/**
 * Escalation rates: each grows by this fraction every RAMP_INTERVAL seconds
 * (see tide.ts). 0 is off.
 */
export interface RampSettings {
  /** How much harder the tide swings production. */
  tide: number;
  /** How much harder hits on buildings land. */
  siege: number;
}

export interface FactionSettings {
  name: string;
  /** Main hull colour as 0xRRGGBB. */
  color: number;
  /** Sides with the same team are allies. Any number: every side on its own team is a free-for-all. */
  team: number;
  /** What kind of army it fields (see doctrines.ts). */
  doctrine: DoctrineId;
  /** Its Commander's temperament (see commander/advice.ts). */
  style: Style;
  /**
   * Kept through re-rolls between battles (see variety.ts): this side is
   * always in the battle, with its own doctrine, name and colour, while the
   * rest are re-rolled round it. Its team is still dealt out with the rest.
   */
  locked?: boolean;
  /**
   * What it starts with (see baseTiers.ts): a defender's base by its
   * development tier, or an attacker's forward camp. Unset is the standard
   * base ('developed').
   */
  base?: BaseTier;
  /** Campaign techs it has researched (see techs.ts). */
  techs?: TechId[];
  /**
   * The strength it brings to the battle, in full armies (see pools.ts):
   * every unit it builds is charged to it, and a camp withdraws once it's
   * spent. Unset is no limit.
   */
  strength?: number;
  /** Changes to its own army on top of its doctrine and techs (see overrides.ts); set by the battle generator, not kept in the link. */
  overrides?: SideOverrides;
  /** The map edge its base or camp sits at (see world/battlefield.ts edgeSpot). Unset is its usual seat. */
  edge?: MapEdge;
}

export interface BattleSettings {
  /** Free text; hashed into the RNG seed. Empty means "pick a random one". */
  seed: string;
  /** Eternal: buildings rebuild and the war never ends. Conquest: last side with production standing wins. */
  mode: BattleMode;
  map: {
    size: MapSize;
    /** 0 (dry) to 1 (lots of lakes). */
    water: number;
    /** Terrain height multiplier, 0 (flat) to 3. */
    hills: number;
    /** Mountains, 0 (none) to 1: tall massifs whose sheer crags only spiders and aircraft get over (see world/highground.ts). */
    mountains: number;
    /** Cliffs, 0 (none) to 1: flat-topped mesas with sheer sides, reached by a ramp or two. */
    cliffs: number;
    /** The lie of the land: a generation style (see world/terrainStyles.ts), 'rolling' for the usual. */
    terrain: TerrainStyle;
    /** The outline of the land, sea beyond it (see world/outlines.ts): 'full' for land edge to edge. */
    outline: MapOutline;
    /** How civilian buildings look: 'biome' for the biome's own style (see world/biomes.ts). Looks only. */
    townStyle: TownStyle | 'biome';
    /** Special features laid over the map, a headline each (see world/traits.ts): none for the usual map. */
    traits: MapTrait[];
    /**
     * A campaign province's memory of earlier fighting here, put back on the map as craters along
     * the front, an old battlefield's hulks, old forts, ruined towns and named hulks (see
     * world/scars.ts and game/scars.ts). Missing for none.
     */
    scars?: Scars;
    /**
     * Width over depth, relative to the size's usual shape: above 1 is wider
     * and shallower, below 1 narrower and deeper, with about the same area.
     */
    shape: number;
    /** Ground, water, scenery and town style (see biomes.ts). Looks only. */
    biome: BiomeId;
    /** Where the bases go. */
    layout: BaseLayout;
    /** Civilian towns in no-man's land, and how big they are. */
    towns: number;
    townSize: TownSize;
    /**
     * The first town is a city instead (see world/city.ts): blocks of
     * buildings with alleys only infantry fit down, and avenues vehicles
     * take single file. 'district' makes the first town a city (it needs at
     * least one town); 'sprawl' covers the whole map in one, instead of towns.
     */
    city: CityMode;
    /** Townsfolk: people in the towns, a town engineer who grows each town, and a militia once a side razes too much of it (see towns.ts). */
    townLife: boolean;
    /** Join the bases' water with channels and bridge them (see waterways.ts). */
    waterways: boolean;
    /** Dense forest, 0 (none) to 1: patches of big trees that block shots and slow vehicles until they're knocked down (see woods.ts). */
    forest: number;
    /**
     * Wildfire, 0 (off) to 1: fire that gets going in the woods spreads
     * through them, slowly, burning everyone in it (see wildfire.ts).
     * Missing in settings saved before it existed.
     */
    wildfire?: number;
    /** Wrecked vehicles pile up into scrap that's hard going for tracks and hovers (see scrap.ts). */
    scrap: boolean;
    /** How much junk a wrecked vehicle leaves on the ground, 0 (none) to 2; 1 is the usual (see wreckage.ts). */
    wreckage: number;
    /** How long that junk lasts, 0.25 to 3 times the usual. */
    wreckageLife: number;
    /** Super units leave a small crater where they blow up, so long battles slowly reshape the ground (see craters.ts). */
    craters: boolean;
    /** The map's bridges come down under heavy fire, for good (see bridges.ts). Missing in settings saved before it existed. */
    bridgesFall?: boolean;
    /** Capturable outposts in no-man's land: a number, or 'auto' for one per side. */
    outposts: number | 'auto';
    /** The kinds of outpost to deal out (see OUTPOST_KINDS in outposts.ts); empty means supply depots only. */
    outpostKinds: OutpostKind[];
    /**
     * Bases, towns and outposts placed by hand (on the setup screen's map), as
     * fractions of the map's half-width and half-depth (-1 to 1), or null to
     * place them automatically. Bases are listed by side. A list that doesn't
     * match the number of sides, towns or outposts is ignored.
     */
    placed: Placements;
  };
  armies: {
    /** Units each side can have alive per category (see caps.ts). Super is the base, before it grows. */
    caps: Record<UnitCategory, number>;
    /** What makes the super-unit cap grow during a battle. */
    superGrowth: SuperGrowth;
    /**
     * On maps with outposts, super units are only built while the side holds one. Off by
     * default: whoever reached readiness first took the outposts, and with them every Titan
     * (1v1 large went 7–1 to the first side). Worth revisiting with squad-level Commander AI.
     */
    superGate: boolean;
    /** Production speed multiplier. */
    production: number;
    /** Groups each side starts with. */
    startingArmy: number;
    /** When armies attack. */
    attackTiming: AttackTiming;
    /** How hard the tide swings production, 0 (steady) to 1. */
    tideStrength: number;
    /** Seconds for a full tide cycle (both sides attack once). */
    tidePeriod: number;
    /** Building health multiplier. */
    buildingHp: number;
    /** Share of squads sent down the flanks instead of the centre, 0 to 1. */
    flanking: number;
    /**
     * How much bigger armies sides on smaller teams get: production and unit cap are
     * multiplied by (largest team ÷ their team) to this power. 0 is off; 1 is in full
     * proportion (alone against three, 3×). The default, 0.85 (about 2.5×), was
     * roughly even in 1v3 Conquest with attacks on readiness, where a lone side
     * keeps its army together and picks the others off one at a time.
     */
    evenTeams: number;
    /** How fast the battle escalates, per mode (see RampSettings). */
    ramp: Record<RampMode, RampSettings>;
    /** King of the hill: seconds a team has to hold the hill, in all, to win. */
    hillHold: number;
    /** Multiplier on what holding an outpost gives (see outposts.ts); 0 makes them worth nothing but ground. */
    outpostBonus: number;
    /**
     * Share of the squads on an outpost's lane that hold it between attacks, 0 to 1. Off by
     * default: holding leaves bases thinner, which made Conquest battles about a minute shorter.
     */
    outpostHold: number;
    /**
     * Most of a side's army, by strength, that its Commander may send off as task forces
     * between attacks, to take outposts or hold its own (see commander/taskForces.ts). 0 is
     * off: the whole army masses and attacks together.
     */
    taskForces: number;
    /**
     * Most the Commander leans production toward what the battle needs (more flak against
     * aircraft, and so on), as a share of each unit's weight in its doctrine's table: 0.3 is
     * ±30%. 0 is off. See commander/advice.ts.
     */
    advice: number;
    /**
     * Most engineers each side's HQ trains to fortify where its army masses (see
     * commander/engineers.ts). 0 is off.
     */
    engineers: number;
    /**
     * Whether the Commander keeps squads out of where they're weak: lanes and detours that
     * steer round ground dangerous to their kind of unit (see commander/threats.ts).
     */
    avoidance: boolean;
    /** Whether Commanders send fast squads to hunt down long-range guns shelling their side, round a flank if need be (see commander/hunts.ts). */
    hunts: boolean;
    /** Whether Commanders guard what they leave behind: guards on the approaches raided lately, a picket, and squads sent to cut off raiders (see commander/watch.ts). */
    watch: boolean;
    /** Whether attacking Commanders hold back a reserve of quick squads and, once the push has met the enemy and stalled, send it round the thinner side of the fight, or past it at a base left thin (see commander/flanks.ts). */
    reserve: boolean;
    /**
     * Whether land armies' Commanders have their engineers bridge narrow water where a
     * bridge makes the way to the enemy or an outpost much shorter (see commander/shortcuts.ts).
     */
    shortcuts: boolean;
    /**
     * Siege time limit, minutes (0 or missing is none): at it, every camp still besieging a home base
     * withdraws, and the defenders have held (see pools.ts).
     */
    siegeLimit?: number;
    /** Safety time limit, minutes (0 or missing is none): at it, the stronger army by the battle picture wins. */
    timeLimit?: number;
    /**
     * How much the strength each side brings (FactionSettings.strength) shows on the
     * field, 0 (missing) to 1: with every side bringing some, each side's production,
     * unit caps and opening army are scaled by its strength over the battle's average
     * (geometric), to this power, within WEIGH_MOST either way, in place of the team
     * boost (evenTeams). So at 1 an army twice the other's fields about twice as much,
     * which wins every time. Off in the sandbox; the battle generator sets it (see
     * campaign/generator.ts STAKE_WEIGH).
     */
    weigh?: number;
  };
  units: Record<UnitId, UnitTuning>;
  /** Two or more sides, up to MAX_FACTIONS. */
  factions: FactionSettings[];
  /** What to re-roll between battles (see variety.ts). Not used by the battle itself. */
  variety: VarietySettings;
}

/**
 * Outpost kinds dealt out by default: all but the comms relay, whose bonus
 * (attacks set out sooner) belongs to the readiness rule that Commander AI
 * is going to replace.
 */
// The newer kinds (shipyard, sensor station, repair yard, signal fire) are off by default, like the relay, so the usual battles stay as they were.
export const DEFAULT_OUTPOST_KINDS: OutpostKind[] = ['supply', 'airstrip', 'gun', 'fuel', 'factory'];

/** Town radius per size. */
/** A city: none, one in place of the first town, or one over the whole map (see BattleSettings.map.city). */
export type CityMode = 'off' | 'district' | 'sprawl';
export const CITY_MODES: CityMode[] = ['off', 'district', 'sprawl'];

export const TOWN_SIZES: Record<TownSize, { radius: number; label: string }> = {
  small: { radius: 8, label: 'Small' },
  medium: { radius: 11, label: 'Medium' },
  large: { radius: 15, label: 'Large' },
};

/** Water from which waterways also dig an inlet to bases that have no water (see WaterwayOptions.everyBase). */
export const INLETS_FROM = 0.6;

export const MAP_SIZES: Record<MapSize, { cols: number; rows: number; label: string }> = {
  small: { cols: 64, rows: 50, label: 'Small' },
  medium: { cols: 84, rows: 64, label: 'Medium' },
  large: { cols: 112, rows: 80, label: 'Large' },
  // As big as eight sides make a map, without needing eight sides.
  huge: { cols: 160, rows: 114, label: 'Huge' },
  vast: { cols: 210, rows: 150, label: 'Vast' },
};

/**
 * The sizes re-rolls and dice pick from between battles. Huge and Vast make
 * long, slow battles for a few sides, so they're only ever chosen by hand.
 */
export const ROLLED_MAP_SIZES: MapSize[] = ['small', 'medium', 'large'];

export const UNIT_IDS = Object.keys(UNIT_DEFS) as UnitId[];

/** Ranges the UI offers; the URL parser clamps to them too. */
export const LIMITS = {
  water: { min: 0, max: 1 },
  hills: { min: 0, max: 3 },
  mountains: { min: 0, max: 1 },
  cliffs: { min: 0, max: 1 },
  shape: { min: 0.4, max: 2.5 },
  towns: { min: 0, max: 4 },
  infantryCap: { min: 5, max: 120 },
  vehicleCap: { min: 0, max: 60 },
  airCap: { min: 0, max: 40 },
  superCap: { min: 0, max: 6 },
  production: { min: 0.25, max: 3 },
  startingArmy: { min: 0, max: 12 },
  tideStrength: { min: 0, max: 1 },
  tidePeriod: { min: 60, max: 400 },
  buildingHp: { min: 0.25, max: 4 },
  flanking: { min: 0, max: 1 },
  evenTeams: { min: 0, max: 1.5 },
  ramp: { min: 0, max: 1 },
  hillHold: { min: 30, max: 900 },
  outposts: { min: 0, max: 12 },
  forest: { min: 0, max: 1 },
  wildfire: { min: 0, max: 1 },
  wreckage: { min: 0, max: 2 },
  wreckageLife: { min: 0.25, max: 3 },
  outpostBonus: { min: 0, max: 3 },
  outpostHold: { min: 0, max: 1 },
  taskForces: { min: 0, max: 0.8 },
  advice: { min: 0, max: 0.6 },
  engineers: { min: 0, max: 4 },
  unitStat: { min: 0.25, max: 3 },
  entrants: { min: 2, max: 16 },
  strength: { min: 0, max: 20 },
  heat: { min: 0, max: 1 },
  siegeLimit: { min: 0, max: 240 },
  timeLimit: { min: 0, max: 240 },
  weigh: { min: 0, max: 2 },
} as const;

function defaultUnitTuning(): Record<UnitId, UnitTuning> {
  return Object.fromEntries(UNIT_IDS.map((id) => [id, { hp: 1, damage: 1, speed: 1, range: 1 }])) as Record<UnitId, UnitTuning>;
}

export function defaultSettings(): BattleSettings {
  return {
    seed: '',
    mode: 'eternal',
    map: { size: 'medium', water: 0.5, hills: 1, mountains: 0, cliffs: 0, terrain: 'rolling', outline: 'full', townStyle: 'biome', traits: [], shape: 1, biome: 'temperate', layout: 'ring', towns: 1, townSize: 'medium', city: 'off', townLife: true, waterways: true, forest: 0.2, scrap: true, wreckage: 1, wreckageLife: 1, craters: true, outposts: 'auto', outpostKinds: [...DEFAULT_OUTPOST_KINDS], placed: { bases: null, towns: null, outposts: null } },
    armies: {
      caps: { infantry: 45, vehicle: 15, air: 4, super: 1 },
      superGrowth: 'tide',
      superGate: false,
      production: 1,
      startingArmy: 4,
      attackTiming: 'readiness',
      tideStrength: 0.6,
      tidePeriod: 150,
      buildingHp: 1,
      flanking: 0.5,
      evenTeams: 0.85,
      ramp: { conquest: { tide: 0.5, siege: 0.5 }, eternal: { tide: 0, siege: 0 } },
      hillHold: 300,
      outpostBonus: 1,
      outpostHold: 0,
      taskForces: 0.35,
      advice: 0.3,
      engineers: 2,
      avoidance: true,
      hunts: true,
      watch: true,
      reserve: true,
      shortcuts: true,
    },
    units: defaultUnitTuning(),
    factions: [defaultFaction(0), defaultFaction(1)],
    variety: defaultVariety(),
  };
}

/** The default name, colour and doctrine for the side in slot `i`, on its own team. */
export function defaultFaction(i: number): FactionSettings {
  return { name: FACTIONS[i].name, color: FACTIONS[i].primary, team: i, doctrine: defaultDoctrine(i), style: 'balanced' };
}

export { MAX_FACTIONS };

/**
 * Renumber teams 0, 1, 2... in order of first appearance, keeping who is
 * allied with whom. Keeps team numbers within the number of sides after a
 * side is removed.
 */
export function compactTeams(s: BattleSettings): void {
  const order = [...new Set(s.factions.map((f) => f.team))];
  for (const f of s.factions) f.team = order.indexOf(f.team);
}

export function cloneSettings(s: BattleSettings): BattleSettings {
  return structuredClone(s);
}

/** The escalation rates for the settings' mode. */
export function rampFor(s: BattleSettings): RampSettings {
  return s.armies.ramp[rampMode(s.mode)];
}

/**
 * "Team 1", "Team 2"... per side, numbered in order of each team's first
 * side, or empty strings when every side is on its own (a free-for-all
 * needs no labels).
 */
export function teamLabels(s: BattleSettings): string[] {
  const order = [...new Set(s.factions.map((f) => f.team))];
  if (order.length === s.factions.length) return s.factions.map(() => '');
  return s.factions.map((f) => `Team ${order.indexOf(f.team) + 1}`);
}

/**
 * Base seats in order round the map: sides grouped by team (teams in order
 * of their lowest member), so allies are neighbours. With the 'apart'
 * layout, teams take turns instead, so allies are spread round the map.
 */
export function seating(s: BattleSettings): number[] {
  const firstOf = new Map<number, number>();
  s.factions.forEach((f, i) => firstOf.has(f.team) || firstOf.set(f.team, i));
  const grouped = s.factions.map((_, i) => i).sort((a, b) => firstOf.get(s.factions[a].team)! - firstOf.get(s.factions[b].team)! || a - b);
  if (s.map.layout !== 'apart') return grouped;
  // Deal teams round the table: first of each team, then second of each, and so on.
  const teams = [...firstOf.keys()].map((t) => grouped.filter((i) => s.factions[i].team === t));
  const out: number[] = [];
  for (let k = 0; out.length < grouped.length; k++) for (const team of teams) if (team[k] !== undefined) out.push(team[k]);
  return out;
}

/**
 * Base places for the 'lines' layout, per seat: teams alternate between the
 * west and east ends (the first team west), and each end's bases spread
 * evenly from north to south. Null for the other layouts.
 */
export function basePlaces(s: BattleSettings, seats: number[]): { x: number; z: number }[] | null {
  if (s.map.layout !== 'lines') return null;
  const teams = [...new Set(seats.map((f) => s.factions[f].team))];
  const west = seats.filter((f) => teams.indexOf(s.factions[f].team) % 2 === 0);
  const east = seats.filter((f) => teams.indexOf(s.factions[f].team) % 2 === 1);
  const along = (k: number, n: number) => (n === 1 ? 0 : -0.6 + (1.2 * k) / (n - 1));
  return seats.map((f) => {
    const side = west.includes(f) ? west : east;
    return { x: side === west ? -0.72 : 0.72, z: along(side.indexOf(f), side.length) };
  });
}

/** A spot on the map as fractions of its half-width and half-depth: -1 to 1 from one edge to the other. */
export interface MapSpot {
  x: number;
  z: number;
}

export interface Placements {
  bases: MapSpot[] | null;
  towns: MapSpot[] | null;
  outposts: MapSpot[] | null;
}

/** The hand placements that apply to these settings (lists of the right length), the rest null. */
export function placementsInUse(s: BattleSettings): Placements {
  const { bases, towns, outposts } = s.map.placed;
  return {
    bases: bases && bases.length === s.factions.length ? bases : null,
    towns: towns && towns.length === s.map.towns ? towns : null,
    outposts: outposts && outposts.length === outpostCount(s) ? outposts : null,
  };
}

/** How many outposts to place: 'auto' is one per side. */
export function outpostCount(s: BattleSettings): number {
  return s.map.outposts === 'auto' ? s.factions.length : s.map.outposts;
}

/** Terrain parameters for these settings. */
export function battlefieldConfig(s: BattleSettings): BattlefieldConfig {
  const size = MAP_SIZES[s.map.size];
  const maxHeight = DEFAULT_BATTLEFIELD.maxHeight * s.map.hills;
  // Water level scales with the hills so "some water" looks the same on any terrain.
  // The factor makes the defaults (water 0.5, hills 1) match the hand-tuned map.
  const seaLevel = maxHeight * s.map.water * ((DEFAULT_BATTLEFIELD.seaLevel / DEFAULT_BATTLEFIELD.maxHeight) * 2);
  // The size is the smallest the map will be. More sides need more room: grow it (keeping its shape) until every base fits with space between.
  const { cellSize, baseRadius } = DEFAULT_BATTLEFIELD;
  const n = s.factions.length;
  // The shape stretches one way and squeezes the other, keeping the area.
  const stretch = Math.sqrt(s.map.shape);
  const cols = size.cols * stretch;
  const rows = size.rows / stretch;
  const seats = seating(s);
  const placed = placementsInUse(s);
  const places = placed.bases ? seats.map((f) => placed.bases![f]) : basePlaces(s, seats);
  // Bases on a line need room along the map's depth instead.
  const fits = (scale: number) => {
    const width = Math.round(cols * scale) * cellSize;
    const depth = Math.round(rows * scale) * cellSize;
    if (!places) return seatsFit(n, width, depth, baseRadius);
    // Placed by hand: every pair of bases has room between them.
    if (placed.bases) return places.every((a, i) => places.every((b, j) => j <= i || D.hypot(((a.x - b.x) * width) / 2, ((a.z - b.z) * depth) / 2) >= baseRadius * 2 + 4));
    const perSide = Math.max(...[-1, 1].map((sign) => places.filter((p) => Math.sign(p.x) === sign).length));
    return perSide <= 1 || (1.2 * depth) / 2 / (perSide - 1) >= baseRadius * 2 + 8;
  };
  let scale = 1;
  while (scale < 3 && !fits(scale)) scale += 0.05;
  return {
    ...DEFAULT_BATTLEFIELD,
    cols: Math.round(cols * scale),
    rows: Math.round(rows * scale),
    maxHeight,
    seaLevel,
    seats,
    places,
    edges: seats.some((f) => s.factions[f].edge) ? seats.map((f) => s.factions[f].edge ?? null) : null,
    outposts: outpostCount(s),
    hill: s.mode === 'hill',
    outpostKinds: s.map.outpostKinds.length > 0 ? s.map.outpostKinds : ['supply'],
    biome: s.map.biome,
    waterways: !s.map.waterways ? 'off' : s.map.water >= INLETS_FROM ? 'everyBase' : 'joined',
    forest: s.map.forest,
    // A city over the whole map has no towns besides.
    towns: s.map.city === 'sprawl' ? 0 : s.map.towns,
    townRadius: TOWN_SIZES[s.map.townSize].radius,
    // At most about two thirds of the map's depth, if it fits between the bases.
    cityRadius: s.map.city === 'district' ? Math.round(Math.min(cols * scale, rows * scale) * cellSize * 0.32) : 0,
    citySprawl: s.map.city === 'sprawl',
    townPlaces: s.map.city === 'sprawl' ? null : placed.towns,
    outpostPlaces: placed.outposts,
    mountains: s.map.mountains,
    cliffs: s.map.cliffs,
    terrain: s.map.terrain,
    outline: s.map.outline,
    townStyle: s.map.townStyle,
    traits: [...(s.map.traits ?? [])],
    ...(s.map.scars ? { scars: s.map.scars } : {}),
  };
}

/** Unit definitions with the per-unit multipliers applied. */
export function tunedUnits(s: BattleSettings): Record<UnitId, UnitDef> {
  const out = {} as Record<UnitId, UnitDef>;
  for (const id of UNIT_IDS) {
    const base: UnitDef = UNIT_DEFS[id];
    const t = s.units[id];
    out[id] = {
      ...base,
      hp: Math.round(base.hp * t.hp),
      speed: base.speed * t.speed,
      // Units have to see far enough to use their range.
      sight: base.sight * Math.max(1, t.range),
      weapon: {
        ...base.weapon,
        damage: base.weapon.damage * t.damage,
        range: base.weapon.range * t.range,
        minRange: base.weapon.minRange * t.range,
      },
    };
  }
  return out;
}

/** Building definitions with the building health multiplier applied. */
export function tunedBuildings(s: BattleSettings): Record<BuildingId, BuildingDef> {
  const out = {} as Record<BuildingId, BuildingDef>;
  for (const id of Object.keys(BUILDING_DEFS) as BuildingId[]) {
    const base: BuildingDef = BUILDING_DEFS[id];
    out[id] = { ...base, hp: Math.round(base.hp * s.armies.buildingHp) };
  }
  return out;
}

/** Faction display definitions (names and colours) for these settings, one per side. */
export function factionDefs(s: BattleSettings): FactionDef[] {
  // The trim colour goes with the hull colour: a standard faction's own trim
  // (a side can wear another slot's colours after a re-roll), else one worked
  // out from the hull (see identity.ts).
  return s.factions.map((f, i) => ({
    ...FACTIONS[i],
    name: f.name.trim() || FACTIONS[i].name,
    primary: f.color,
    secondary: trimFor(f.color),
  }));
}
