import type { DoctrineId } from '../../game/doctrines';
import type { Style } from '../../game/commander/advice';
import type { Development, ProvinceFeature, TerrainBand } from '../province';

/*
 * A campaign map as authored: provinces with a place on the map, the links
 * between them and the nations that start there. A campaign (state.ts) is
 * started from one of these and a seed.
 */

/** How two provinces join: over land, across a strait (sea), along a railway, or over a river crossing. */
export type LinkKind = 'land' | 'sea' | 'rail' | 'river';

export interface MapProvince {
  id: string;
  name: string;
  /** Where its middle lies on the map, 0 to 100 each way, y running south. */
  x: number;
  y: number;
  band: TerrainBand;
  features: ProvinceFeature[];
  /** Its development when the campaign starts, which it rebuilds towards after a battle. */
  development: Development;
  /** The nation that starts with it. */
  nation: string;
  /** The nation's capital. */
  capital?: boolean;
}

export interface MapNation {
  id: string;
  name: string;
  /** Hull colour, 0xRRGGBB. */
  color: number;
  doctrine: DoctrineId;
  style: Style;
}

export interface CampaignMap {
  id: string;
  name: string;
  provinces: MapProvince[];
  links: [string, string, LinkKind][];
  nations: MapNation[];
  /** The map's own campaign settings, over the defaults (state.ts). */
  settings?: { winShare?: number; turnLimit?: number; attacksPerTurn?: number };
}
