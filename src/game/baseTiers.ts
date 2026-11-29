import type { BuildingId } from './buildings';
/**
 * Uneven bases (battle generator, step 2): what each side starts the battle
 * with. A defender's base is sized by its province's development tier, from
 * a frontier post to a capital; an attacker's forward camp by the strength
 * it commits. 'developed' is today's standard base, and a full camp is the
 * same base, so a full-strength attack on an ordinary province is exactly
 * today's battle (see world/settlements.ts layoutBase for where things go).
 */
export type BaseTier = 'frontier' | 'settled' | 'developed' | 'fortified' | 'capital' | 'lightCamp' | 'camp' | 'fullCamp';

export const BASE_TIER_IDS: BaseTier[] = ['frontier', 'settled', 'developed', 'fortified', 'capital', 'lightCamp', 'camp', 'fullCamp'];

/** The usual base: what a side gets when its settings don't say. */
export const DEFAULT_BASE_TIER: BaseTier = 'developed';

export interface BaseTierDef {
  label: string;
  blurb: string;
  /** An attacker's forward camp rather than a defender's base. */
  camp: boolean;
  /** The command centre (it trains the side's engineers, and some infantry). */
  hq: boolean;
  barracks: boolean;
  /** Vehicle factories: 1 is the usual, a capital has a second. */
  factories: number;
  /** More production buildings, round the flanks and the back. */
  more?: BuildingId[];
  /** The mech bay, which builds most doctrines' super units. */
  mechbay: boolean;
  /**
   * The doctrine's signature building (see DoctrineDef.signature): 'producing'
   * only when it turns out units (a doctrine that leans on one needs it; one
   * whose signature builds nothing gets its units from the factory).
   */
  signature: boolean | 'producing';
  /**
   * Guard towers across the front, against the usual three tried (of which
   * the factory's and barracks' aprons usually leave room for the middle
   * one): +n tries n more round the flanks, -n leaves out the last n that
   * were built, null builds none. The doctrine's extra towers still count.
   */
  towers: number | null;
  /** At most this many towers, doctrine's extras and all. */
  mostTowers?: number;
  /** A wall across the front with gaps at the production buildings' doors, ready at the start. */
  walls: boolean;
  /** Houses round the back, or null for the usual (filling the base up to 16 buildings). */
  houses: number | null;
  /** The opening army, as a share of the usual (see ArmySettings.startingArmy). */
  opening: number;
}

export const BASE_TIERS: Record<BaseTier, BaseTierDef> = {
  frontier: {
    label: 'Frontier post',
    blurb: 'Tier 0, empty borderland: a command post, one factory, a tower and a weak garrison',
    camp: false,
    hq: true,
    barracks: false,
    factories: 1,
    mechbay: false,
    signature: false,
    towers: 0,
    mostTowers: 1,
    walls: false,
    houses: 4,
    opening: 0.4,
  },
  settled: {
    label: 'Settled',
    blurb: 'Tier 1, an ordinary outer province: the standard base without its barracks and a tower',
    camp: false,
    hq: true,
    barracks: false,
    factories: 1,
    mechbay: true,
    signature: true,
    towers: -1,
    walls: false,
    houses: null,
    opening: 0.75,
  },
  developed: {
    label: 'Developed',
    blurb: 'Tier 2, an ordinary heartland: the standard base',
    camp: false,
    hq: true,
    barracks: true,
    factories: 1,
    mechbay: true,
    signature: true,
    towers: 0,
    walls: false,
    houses: null,
    opening: 1,
  },
  fortified: {
    label: 'Fortified',
    blurb: 'Tier 3, a province with a fort: the standard base with more towers and a wall across the front',
    camp: false,
    hq: true,
    barracks: true,
    factories: 1,
    mechbay: true,
    signature: true,
    towers: 2,
    walls: true,
    houses: null,
    opening: 1,
  },
  capital: {
    label: 'Capital',
    blurb: "Tier 4, the nation's capital: a fortified base with a second barracks, more towers and a bigger garrison",
    camp: false,
    hq: true,
    barracks: true,
    factories: 1,
    // (A second factory instead made it all but untakeable: a full camp won 8 to 10% against it, against a target of 20 to 30%; this gets 24%.)
    more: ['barracks'],
    mechbay: true,
    signature: true,
    towers: 4,
    walls: true,
    houses: null,
    opening: 1.5,
  },
  lightCamp: {
    label: 'Light camp',
    blurb: 'An attack with a small share of the army: a command post, a factory and a barracks (and the signature building, if it builds units), no towers',
    camp: true,
    // (Without its command post, the camp's two buildings fell to the first attack on it: 0 wins in 231 against a developed base.)
    hq: true,
    barracks: true,
    factories: 1,
    mechbay: false,
    signature: 'producing',
    towers: null,
    walls: false,
    houses: 0,
    opening: 0.5,
  },
  camp: {
    label: 'Camp',
    blurb: 'An attack with most of the army: the standard base without its towers',
    camp: true,
    hq: true,
    barracks: true,
    factories: 1,
    mechbay: true,
    signature: true,
    towers: null,
    walls: false,
    houses: 0,
    opening: 0.65,
  },
  fullCamp: {
    label: 'Full camp',
    blurb: "An attack with the whole army at full strength: the standard base, so the battle is today's against a developed base",
    camp: true,
    hq: true,
    barracks: true,
    factories: 1,
    mechbay: true,
    signature: true,
    towers: 0,
    walls: false,
    houses: null,
    opening: 1,
  },
};

export function isBaseTier(v: unknown): v is BaseTier {
  return typeof v === 'string' && (BASE_TIER_IDS as string[]).includes(v);
}

/** Which map edge a side's base or camp sits at: 'auto' is its usual seat (see world/battlefield.ts seatPoint). */
export type MapEdge = 'west' | 'east' | 'north' | 'south';

export const MAP_EDGES: MapEdge[] = ['west', 'east', 'north', 'south'];

export function isMapEdge(v: unknown): v is MapEdge {
  return typeof v === 'string' && (MAP_EDGES as string[]).includes(v);
}

/** A side's base tier, from its settings. */
export function baseTierOf(settings: { factions: { base?: BaseTier }[] }, faction: number): BaseTierDef {
  return BASE_TIERS[settings.factions[faction]?.base ?? DEFAULT_BASE_TIER] ?? BASE_TIERS[DEFAULT_BASE_TIER];
}
