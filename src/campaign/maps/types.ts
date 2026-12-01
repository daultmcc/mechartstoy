import type { DoctrineId } from '../../game/doctrines';
import type { Style } from '../../game/commander/advice';
import type { Development, ProvinceFeature, TerrainBand } from '../province';
import type { CampaignSettings } from '../state';
import type { BorderKind } from '../borders';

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
  /** The doctrine it really has, if that isn't in the game yet: it fights as `doctrine` meanwhile (a stand-in). */
  standIn?: string;
}

/** A smooth blob of land (or, as a hole, of sea), as the continent page drew them; see maps/generate.ts. */
export interface LandBlob {
  kind: 'blob' | 'hole';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Superellipse power: 2 an ellipse, higher squarer. */
  p: number;
  seed: number;
  /** How wavy its edge is. */
  amp: number;
}

export interface CampaignMap {
  id: string;
  name: string;
  provinces: MapProvince[];
  /** Each link, and the border between the two (see borders.ts; sea links are straits and river links rivers either way). */
  links: [string, string, LinkKind, BorderKind?][];
  nations: MapNation[];
  /** The coastline, for maps drawn with one (generated maps); provinces are then the Voronoi cells of their middles, on land. */
  land?: { width: number; height: number; blobs: LandBlob[] };
  /** The map's own campaign settings, over the defaults (state.ts). */
  settings?: Partial<Pick<CampaignSettings, 'winShare' | 'turnLimit' | 'attacksPerTurn' | 'provincesPerAttack' | 'captureLoss' | 'capitulate' | 'isolationLoss' | 'reservePerProvince' | 'industryPower'>>;
}
