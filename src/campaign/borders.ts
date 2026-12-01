import { hashSeed, Rng } from '../core/rng';
import type { DoctrineId } from '../game/doctrines';
import type { TerrainStyle } from '../world/terrainStyles';
import type { CampaignMap, LinkKind } from './maps/types';
import type { TerrainBand } from './province';

/*
 * Borders: the country between two provinces, which an attack has to cross.
 * A province's band says what it looks like (biome, towns, features); the
 * border an army comes over says the lie of the land it fights on: a
 * mountain wall crossed at its passes, a dry gorge, a river, a strait.
 *
 * Why: with the land's water and relief taken from the province alone,
 * nearly every campaign battle was on medium or wet ground (bands' water
 * 0.3 to 0.7, Tidewater's home ground adding a quarter), so Tidewater
 * fought on its best ground far more often than in the balance sims, where
 * dry and hilly maps are as common as wet ones. Borders spread campaign
 * battles over the same kinds of ground the sims balance on, fitted to the
 * provinces either side and the nations that hold them.
 */

export type BorderKind = 'open' | 'river' | 'strait' | 'shore' | 'lakes' | 'ridge' | 'canyon' | 'barrens' | 'woods' | 'hills';

export const BORDER_KINDS: BorderKind[] = ['open', 'river', 'strait', 'shore', 'lakes', 'ridge', 'canyon', 'barrens', 'woods', 'hills'];

/** The kind of ground a border gives, as the balance sims' map types see it: wet, medium, dry or high. */
export type Ground = 'wet' | 'mixed' | 'dry' | 'high';

export const GROUNDS: Ground[] = ['wet', 'mixed', 'dry', 'high'];

export interface BorderDef {
  label: string;
  /** How an attack comes over it, for a battle's one-line summary. */
  way: string;
  blurb: string;
  ground: Ground;
  /** Terrain styles it's fought in; null keeps the province band's gentler styles. */
  styles: TerrainStyle[] | null;
  /** The water it allows, min to max: the band's water and a defender's home ground are kept inside it. */
  water: [number, number];
  hills?: number;
  mountains?: number;
  cliffs?: number;
  /** Dense forest at least this much (barrens: at most). */
  forest?: number;
}

export const BORDERS: Record<BorderKind, BorderDef> = {
  open: { way: 'over open country', label: 'Open country', blurb: 'Farmland and plains, a little water', ground: 'mixed', styles: null, water: [0.25, 0.5] },
  river: { way: 'across the river', label: 'River', blurb: 'A river between the sides, bridged in a couple of places', ground: 'mixed', styles: ['river'], water: [0.45, 0.55] },
  strait: { way: 'across the strait', label: 'Strait', blurb: 'A sea crossing: coastline or islands', ground: 'wet', styles: ['coast', 'islands'], water: [0.65, 0.85] },
  shore: { way: 'along the shore', label: 'Shore', blurb: 'Along the coast, the sea down one side', ground: 'wet', styles: ['coast'], water: [0.6, 0.75] },
  lakes: { way: 'through the lake country', label: 'Lake country', blurb: 'Low ground full of lakes and channels', ground: 'wet', styles: ['rolling', 'flats'], water: [0.65, 0.8] },
  ridge: { way: 'over the mountain wall', label: 'Mountain wall', blurb: 'A sheer ridge crossed only at its passes, among mountains', ground: 'high', styles: ['ridge'], water: [0, 0.15], hills: 1.6, mountains: 0.35, cliffs: 0.3 },
  canyon: { way: 'across the gorge', label: 'Gorge', blurb: 'A deep dry gorge with a couple of ways down and up', ground: 'dry', styles: ['canyon'], water: [0, 0.1], hills: 1.2 },
  barrens: { way: 'over the dry plain', label: 'Dry plain', blurb: 'Open dry ground with no water to speak of', ground: 'dry', styles: ['flats', 'craters', 'rolling'], water: [0, 0.05], forest: 0.05 },
  woods: { way: 'through the forest', label: 'Forest', blurb: 'Dense woods and a few streams', ground: 'mixed', styles: ['rolling', 'terraces'], water: [0.2, 0.4], forest: 0.55 },
  hills: { way: 'through the hills', label: 'Hill country', blurb: 'Terraced hills and the odd crag, lakes in the valleys', ground: 'high', styles: ['terraces', 'rolling'], water: [0.3, 0.45], hills: 1.5, mountains: 0.15 },
};

/** The ground a battle is fought on: its border's, or without one (rolled provinces, old saves) its band's. */
export function groundOf(band: TerrainBand, border?: BorderKind | null): Ground {
  if (border) return BORDERS[border].ground;
  return band === 'coast' ? 'wet' : band === 'desert' || band === 'scrap' || band === 'ruins' ? 'dry' : band === 'highland' ? 'high' : 'mixed';
}

export function isBorderKind(v: unknown): v is BorderKind {
  return typeof v === 'string' && v in BORDERS;
}

/** The borders each band offers, with weights: a link draws from both its provinces'. */
const BAND_BORDERS: Record<TerrainBand, Partial<Record<BorderKind, number>>> = {
  frost: { open: 2, ridge: 1, hills: 1, barrens: 1, lakes: 1 },
  forest: { woods: 3, open: 1, hills: 1, lakes: 1 },
  temperate: { open: 2, woods: 1, hills: 1, lakes: 1 },
  desert: { barrens: 3, canyon: 2, ridge: 1 },
  coast: { shore: 3, open: 1, hills: 1 },
  highland: { ridge: 3, hills: 2, canyon: 1 },
  scrap: { barrens: 2, open: 1, canyon: 1 },
  city: { open: 2, hills: 1 },
  ruins: { barrens: 2, open: 1, canyon: 1 },
};

/** Bands whose country has no shore or lake borders. */
const DRY_BANDS = new Set<TerrainBand>(['highland', 'desert']);
/** Borders into a province with a pass. */
const PASS_BORDERS = new Set<BorderKind>(['ridge', 'hills', 'canyon']);

/** The ground a doctrine fights best on, where the balance sims show one: a nation's borders lean that way, a little. */
export const HOME_GROUNDS: Partial<Record<DoctrineId, Ground>> = {
  tidewater: 'wet',
  leviathan: 'wet',
  bastion: 'high',
  bastionSpider: 'high',
  verdant: 'mixed',
  veil: 'mixed',
};

/**
 * The mix of ground the assignment steers towards, counting each border by
 * how much it's likely to be fought over (borders between nations at the
 * start count three times). Close to the balance sims' map types: wet,
 * medium, dry and hilly about equally, wet a little less since only sea
 * crossings are wet.
 */
export const TARGET_GROUND: Record<Ground, number> = { wet: 0.15, mixed: 0.35, dry: 0.25, high: 0.25 };
/** How much more a border between nations at the start counts towards the mix. */
const FRONTIER_WEIGHT = 3;
/** How much a nation's own doctrine leans the borders it starts on. */
const HOME_LEAN = 1.5;
/** At most this share of a nation's starting borders may be its own home ground (past the sea crossings it can't help). */
const HOME_CAP = 1 / 3;

const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** The border a link of this kind always is, if its kind decides it. */
export function fixedBorder(kind: LinkKind): BorderKind | null {
  return kind === 'sea' ? 'strait' : kind === 'river' ? 'river' : null;
}

/**
 * Borders for every link of a map, by the bands either side, the doctrines
 * of the nations holding them and the mix of ground (TARGET_GROUND): a
 * pure function of the map and the seed. Links whose kind decides it (sea,
 * river) keep that border; the rest are drawn one by one, the frontier
 * first, each draw weighted towards the kinds of ground the map is short
 * of so far.
 */
export function assignBorders(map: Pick<CampaignMap, 'provinces' | 'links' | 'nations'>, seed: string): Map<string, BorderKind> {
  const rng = new Rng(hashSeed(`${seed}:borders`));
  const prov = new Map(map.provinces.map((p) => [p.id, p]));
  const doctrine = new Map(map.nations.map((n) => [n.id, n.doctrine]));
  const homeOf = (id: string): Ground | undefined => HOME_GROUNDS[doctrine.get(prov.get(id)!.nation)!];
  const frontier = (a: string, b: string) => prov.get(a)!.nation !== prov.get(b)!.nation;
  const out = new Map<string, BorderKind>();
  const weight = new Map<Ground, number>(GROUNDS.map((g) => [g, 0]));
  let total = 0;
  // Per nation: its starting borders, by ground, and how many of them are its home ground.
  const homeCount = new Map<string, { home: number; all: number; by: Record<Ground, number> }>(map.nations.map((n) => [n.id, { home: 0, all: 0, by: { wet: 0, mixed: 0, dry: 0, high: 0 } }]));
  const count = (a: string, b: string, kind: BorderKind) => {
    const w = frontier(a, b) ? FRONTIER_WEIGHT : 1;
    const g = BORDERS[kind].ground;
    weight.set(g, weight.get(g)! + w);
    total += w;
    if (!frontier(a, b)) return;
    for (const id of [a, b]) {
      const n = homeCount.get(prov.get(id)!.nation)!;
      n.all++;
      n.by[g]++;
      if (homeOf(id) === g) n.home++;
    }
  };
  for (const [a, b, kind] of map.links) {
    const fixed = fixedBorder(kind);
    if (!fixed) continue;
    out.set(key(a, b), fixed);
    count(a, b, fixed);
  }
  // The rest: the frontier first, then inside nations, each in an order shuffled once.
  const rest = map.links.filter(([, , kind]) => !fixedBorder(kind));
  const order = rest.map((l, i) => ({ l, r: rng.next(), f: frontier(l[0], l[1]) ? 0 : 1, i }));
  order.sort((x, y) => x.f - y.f || x.r - y.r || x.i - y.i);
  for (const { l } of order) {
    const [a, b] = l;
    const pa = prov.get(a)!;
    const pb = prov.get(b)!;
    const weights = new Map<BorderKind, number>();
    for (const p of [pa, pb]) for (const [k, w] of Object.entries(BAND_BORDERS[p.band]) as [BorderKind, number][]) weights.set(k, (weights.get(k) ?? 0) + w);
    // A pass is a way through high ground.
    if (pa.features.includes('pass') || pb.features.includes('pass')) weights.set('ridge', (weights.get('ridge') ?? 0) + 2);
    // No shore or lakes along mountain or desert country: wet borders stay in low, green country.
    if ([pa, pb].some((p) => DRY_BANDS.has(p.band))) for (const k of [...weights.keys()]) if (BORDERS[k].ground === 'wet') weights.delete(k);
    // And the way into a pass is over the mountains, whatever the country on the other side.
    if (pa.features.includes('pass') || pb.features.includes('pass')) for (const k of [...weights.keys()]) if (!PASS_BORDERS.has(k)) weights.delete(k);
    const isFront = frontier(a, b);
    const options: [BorderKind, number][] = [];
    for (const [k, w0] of weights) {
      const g = BORDERS[k].ground;
      let w = w0;
      for (const id of [a, b]) {
        const n = homeCount.get(prov.get(id)!.nation)!;
        // Each nation's own frontier steers towards the mix too, so none starts ringed by one kind of ground.
        if (isFront && n.all > 0) w *= Math.min(4, Math.max(0.2, (TARGET_GROUND[g] + 0.05) / (n.by[g] / n.all + 0.05)));
        if (homeOf(id) !== g) continue;
        w *= HOME_LEAN;
        // A nation already holding its share of home-ground borders gets no more of them.
        if (isFront && (n.home + 1) / (n.all + 2) > HOME_CAP) w *= 0.05;
      }
      const share = total > 0 ? weight.get(g)! / total : 0;
      const short = (TARGET_GROUND[g] + 0.03) / (share + 0.03);
      w *= Math.min(6, Math.max(0.15, short * short));
      options.push([k, w]);
    }
    const sum = options.reduce((t, [, w]) => t + w, 0);
    let r = rng.next() * sum;
    let chosen = options[options.length - 1][0];
    for (const [k, w] of options) {
      r -= w;
      if (r <= 0) {
        chosen = k;
        break;
      }
    }
    out.set(key(a, b), chosen);
    count(a, b, chosen);
  }
  return out;
}

/** The share of each kind of ground among a map's borders, the frontier counted three times (for tests and the write-up). */
export function groundMix(map: Pick<CampaignMap, 'provinces' | 'links'>): Record<Ground, number> {
  const prov = new Map(map.provinces.map((p) => [p.id, p]));
  const w: Record<Ground, number> = { wet: 0, mixed: 0, dry: 0, high: 0 };
  let total = 0;
  for (const [a, b, kind, border] of map.links) {
    const k = border ?? fixedBorder(kind) ?? 'open';
    const f = prov.get(a)!.nation !== prov.get(b)!.nation ? FRONTIER_WEIGHT : 1;
    w[BORDERS[k].ground] += f;
    total += f;
  }
  for (const g of GROUNDS) w[g] = Math.round((w[g] / total) * 100) / 100;
  return w;
}
