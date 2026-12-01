import type { DoctrineId } from '../game/doctrines';
import type { Style } from '../game/commander/advice';
import type { MapEdge } from '../game/baseTiers';
import type { TechId } from '../game/techs';
import type { RememberedFort } from '../world/scars';
import type { BorderKind } from './borders';

/*
 * What the campaign keeps about a province and the armies fighting over
 * it: plain data, a few hundred bytes a province, so a whole campaign saves
 * small and the battle generator (generator.ts) can be a pure function of
 * it. Nothing here knows about a battle in progress.
 */

/** The kind of country a province is: it decides the biome and the lie of the land (see generator.ts). */
export type TerrainBand = 'frost' | 'forest' | 'temperate' | 'desert' | 'coast' | 'highland' | 'scrap' | 'city' | 'ruins';

export const TERRAIN_BANDS: TerrainBand[] = ['frost', 'forest', 'temperate', 'desert', 'coast', 'highland', 'scrap', 'city', 'ruins'];

/** Something a province is known for, which the battlefield shows as a map trait (or, for a pass or bridge, a hill to hold). */
export type ProvinceFeature = 'fort' | 'rail' | 'dam' | 'hulk' | 'oil' | 'geysers' | 'ruins' | 'grove' | 'citadel' | 'landing' | 'tidal' | 'frozen' | 'pass' | 'bridge';

export const PROVINCE_FEATURES: ProvinceFeature[] = ['fort', 'rail', 'dam', 'hulk', 'oil', 'geysers', 'ruins', 'grove', 'citadel', 'landing', 'tidal', 'frozen', 'pass', 'bridge'];

/**
 * Development: 0 frontier, 1 settled, 2 developed (an ordinary heartland,
 * today's standard base), 3 fortified, 4 capital. It drops when a defender
 * loses buildings and climbs back a step every few turns.
 */
export type Development = 0 | 1 | 2 | 3 | 4;

/** What a province remembers of the fighting there (the doc's "province memory"). */
export interface ProvinceMemory {
  battles: number;
  /** The turn of the last battle here, or -1 for none yet. */
  lastTurn: number;
  /** How much was destroyed here lately, 0 to 1, fading each turn. */
  heat: number;
  /** The line the fighting centred on (see world/scars.ts), or null before any. */
  front: { angle: number; offset: number } | null;
  /** Up to 8 fortifications still standing. */
  forts: RememberedFort[];
  /** Per town: the share of it in ruins, and the nations its people hold a grudge against (by id). */
  towns: { ruined: number; grudges: string[] }[];
  /** Features that a battle changed for good. */
  changed: { damBroken?: boolean };
  /** Up to 3 named wrecks: whose they were, when they fell, and where along the front (-1 to 1). */
  landmarks: { name: string; turn: number; along?: number }[];
}

export interface Province {
  id: string;
  name: string;
  /** Its battlefield's seed, kept for its whole life so its land always looks like itself. */
  seed: string;
  band: TerrainBand;
  features: ProvinceFeature[];
  development: Development;
  /** The nation holding it (by id). */
  owner: string;
  /** The nation's capital: a battle here is a siege. */
  capital: boolean;
  /** The doctrine of the nation whose homeland it was at the start, which shaped the land (its home ground); unset = the holder's. */
  homeland?: DoctrineId;
  memory: ProvinceMemory;
}

/** A nation's standing in a battle: who it is and what its armies field. */
export interface Nation {
  id: string;
  name: string;
  /** Hull colour, 0xRRGGBB. */
  color: number;
  doctrine: DoctrineId;
  style: Style;
  /** Techs researched (see game/techs.ts). */
  techs: TechId[];
}

/** An army in a battle. */
export interface BattleArmy {
  nation: string;
  /** Strength it brings, in full armies (see game/pools.ts). */
  strength: number;
  /** For an attacker: the share of its whole army it commits, 0 to 1, which sizes its camp (light, standard or full). */
  committed: number;
  /** The edge of the battlefield it arrives from: the way its own province lies. */
  from: MapEdge | null;
  /** Whether it's in supply; cut off, it builds slower. */
  supplied: boolean;
}

/** What the campaign asks the generator for: a battle over a province. */
export interface BattleRequest {
  province: Province;
  nations: Nation[];
  /** The campaign turn. */
  turn: number;
  /** The armies attacking (on one team). */
  attackers: BattleArmy[];
  /**
   * The army stationed in the province, if any. With none, the defender
   * fights from its nation's home reserve (`reserve`, in full armies),
   * which never withdraws: a base can't retreat from itself.
   */
  defender: BattleArmy | null;
  reserve: number;
  /**
   * A meeting engagement: the defender's army has only just arrived and
   * has a camp of its own, not the province's base (C38's screening
   * attack).
   */
  meeting?: boolean;
  /** The border the (first) attacker comes over, which sets the lie of the land (see borders.ts); unset, the province's band alone does. */
  border?: BorderKind;
}

/** A province with nothing remembered yet. */
export function freshMemory(): ProvinceMemory {
  return { battles: 0, lastTurn: -1, heat: 0, front: null, forts: [], towns: [], changed: {}, landmarks: [] };
}
