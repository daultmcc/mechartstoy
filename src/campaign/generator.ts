import { Rng, hashSeed } from '../core/rng';
import { BaseTier, BASE_TIERS, MapEdge } from '../game/baseTiers';
import type { DoctrineId } from '../game/doctrines';
import { BattleSettings, defaultSettings, FactionSettings, MapSize, TownSize } from '../game/settings';
import type { BiomeId } from '../world/biomes';
import type { MapOutline } from '../world/outlines';
import type { Scars } from '../world/scars';
import type { TerrainStyle } from '../world/terrainStyles';
import { MAP_TRAIT_IDS, MapTrait } from '../world/traits';
import { BORDERS } from './borders';
import type { BattleArmy, BattleRequest, Development, Nation, Province, ProvinceFeature, TerrainBand } from './province';

/*
 * The battle generator (battle generator, step 8): a pure function from a
 * province and the armies fighting over it to the settings of an ordinary
 * battle. The same request always gives the same battle. Three stages, as
 * the design doc lays out:
 *
 * 1. The battlefield, from the province alone (its band, features, seed and
 *    memory), so a province always looks like itself; the defender's
 *    doctrine nudges it toward home ground.
 * 2. Who fights from where: the defender's base by development (or a camp
 *    of its own in a meeting engagement), each attacker's forward camp by
 *    the share of its army it commits, on the edge it arrives from.
 * 3. What each side brings: doctrine, style, techs, strength pool and, cut
 *    off from supply, slower production.
 *
 * The anchor: a full-strength attack on an ordinary (developed) province
 * with nothing remembered is today's battle, two standard bases.
 */

/** What the generator made: the battle's settings and a line saying what it is. */
export interface GeneratedBattle {
  settings: BattleSettings;
  kind: BattleKind;
  summary: string;
}

export type BattleKind = 'assault' | 'siege' | 'meeting' | 'pass';

/** Siege and safety time limits, minutes (see game/pools.ts). */
export const SIEGE_MINUTES = 40;
export const SAFETY_MINUTES = 60;
/**
 * How much each side's strength shows on the field (ArmySettings.weigh; see Sides.strength). Gentle on
 * purpose: an army's size counts about squared in a fight, so at 1 twice the strength won every time in
 * minutes. At 0.1, 15 armies against 7.5 at a Developed base won 75% (59% at 0, 48% at even strength).
 */
export const STAKE_WEIGH = 0.1;
/** Production rate for an army cut off from supply. */
export const CUT_OFF_BUILD = 0.75;

/** The biomes and lie of the land each band offers; the province's seed picks one of each, once. */
const BANDS: Record<TerrainBand, { biomes: BiomeId[]; styles: TerrainStyle[]; water: number; hills: number; forest: number; mountains?: number; cliffs?: number; outlines?: MapOutline[] }> = {
  frost: { biomes: ['snow', 'tundra'], styles: ['rolling', 'ridge', 'flats'], water: 0.4, hills: 1, forest: 0.2 },
  forest: { biomes: ['forest', 'jungle'], styles: ['rolling', 'river', 'ridge'], water: 0.45, hills: 1, forest: 0.55 },
  temperate: { biomes: ['temperate', 'steppe'], styles: ['rolling', 'river', 'terraces'], water: 0.5, hills: 1, forest: 0.2 },
  desert: { biomes: ['desert'], styles: ['flats', 'canyon', 'rolling', 'craters'], water: 0.15, hills: 1.1, forest: 0 },
  coast: { biomes: ['temperate', 'jungle', 'desert'], styles: ['coast', 'islands'], water: 0.7, hills: 0.9, forest: 0.2, outlines: ['full', 'peninsula', 'crescent', 'isthmus', 'island'] },
  highland: { biomes: ['temperate', 'tundra', 'steppe'], styles: ['ridge', 'canyon', 'terraces'], water: 0.3, hills: 1.6, forest: 0.25, mountains: 0.4, cliffs: 0.4 },
  scrap: { biomes: ['scrap', 'ash'], styles: ['flats', 'craters', 'rolling'], water: 0.3, hills: 0.9, forest: 0.05 },
  city: { biomes: ['temperate', 'steppe'], styles: ['rolling', 'river'], water: 0.4, hills: 0.8, forest: 0.1 },
  ruins: { biomes: ['crystal', 'ash', 'desert'], styles: ['rolling', 'craters'], water: 0.3, hills: 1, forest: 0.1 },
};

/** Styles an open border keeps from the band (none of the sheer or sea ones). */
const GENTLE: ReadonlySet<TerrainStyle> = new Set<TerrainStyle>(['rolling', 'river', 'terraces', 'flats', 'craters', 'coast']);

/** Home ground: how each doctrine that has a preference shaped the land of its homeland (a province's starting nation; the defender's when unknown). */
const HOME_GROUND: Partial<Record<DoctrineId, { water?: number; hills?: number; forest?: number }>> = {
  tidewater: { water: 0.25 },
  leviathan: { water: 0.25 },
  bastion: { hills: 0.4 },
  bastionSpider: { hills: 0.4 },
  verdant: { forest: 0.3 },
  veil: { forest: 0.15 },
  rime: { water: 0.1 },
};

/** The map trait each feature shows as (a pass or bridge is a hill to hold instead). */
const FEATURE_TRAITS: Partial<Record<ProvinceFeature, MapTrait>> = {
  fort: 'fortLine',
  rail: 'rail',
  dam: 'dam',
  hulk: 'hulk',
  oil: 'oil',
  geysers: 'geysers',
  ruins: 'ruins',
  grove: 'grove',
  citadel: 'citadel',
  landing: 'landing',
  tidal: 'tidal',
  frozen: 'frozen',
};

const TIERS: Record<Development, BaseTier> = { 0: 'frontier', 1: 'settled', 2: 'developed', 3: 'fortified', 4: 'capital' };

/** Towns by development: how many, and how big (a capital in the city band gets a city district). */
const TOWNS: Record<Development, { towns: [number, number]; size: TownSize }> = {
  0: { towns: [0, 1], size: 'small' },
  1: { towns: [1, 1], size: 'small' },
  2: { towns: [1, 2], size: 'medium' },
  3: { towns: [1, 2], size: 'medium' },
  4: { towns: [2, 2], size: 'large' },
};

const OPPOSITE: Record<MapEdge, MapEdge> = { west: 'east', east: 'west', north: 'south', south: 'north' };

/** A camp by the share of its army an attacker commits. */
export function campFor(committed: number): BaseTier {
  return committed >= 0.85 ? 'fullCamp' : committed > 0.4 ? 'camp' : 'lightCamp';
}

/** The battle for a request (see the notes at the top). Pure: the same request gives the same battle. */
export function generateBattle(req: BattleRequest): GeneratedBattle {
  const { province } = req;
  if (req.attackers.length === 0) throw new Error('A battle needs an attacker');
  const nation = (id: string): Nation => {
    const n = req.nations.find((x) => x.id === id);
    if (!n) throw new Error(`Unknown nation ${id}`);
    return n;
  };
  const defenderNation = nation(req.defender?.nation ?? province.owner);
  const kind: BattleKind = req.meeting ? 'meeting' : province.capital ? 'siege' : province.features.includes('pass') || province.features.includes('bridge') ? 'pass' : 'assault';

  const s = defaultSettings();
  s.seed = province.seed;
  s.mode = kind === 'pass' ? 'hill' : 'conquest';
  // Stage 1: the battlefield, from the province (its own stream, so it doesn't depend on who fights).
  const land = new Rng(hashSeed(`${province.seed}:land`));
  const band = BANDS[province.band];
  s.map.biome = pick(land, band.biomes);
  const border = req.border ? BORDERS[req.border] : null;
  if (!border) {
    s.map.terrain = pick(land, band.styles);
    s.map.outline = band.outlines ? pick(land, band.outlines) : 'full';
    s.map.water = band.water;
    s.map.hills = band.hills;
    s.map.forest = band.forest;
    s.map.mountains = band.mountains ?? 0;
    s.map.cliffs = band.cliffs ?? 0;
  } else {
    // The border the attack comes over sets the lie of the land; the band keeps the look.
    const gentle = band.styles.filter((t) => GENTLE.has(t));
    s.map.terrain = pick(land, border.styles ?? (gentle.length ? gentle : ['rolling']));
    // A coast province fought over open country or a strait keeps its coastline.
    const outlines = band.outlines && (req.border === 'strait' || req.border === 'open') ? band.outlines.filter((o) => req.border === 'strait' || o !== 'island') : null;
    s.map.outline = outlines?.length ? pick(land, outlines) : 'full';
    s.map.water = clampTo(band.water, border.water);
    s.map.hills = border.hills ?? Math.min(band.hills, 1.1);
    s.map.forest = req.border === 'barrens' ? Math.min(band.forest, border.forest ?? 0) : Math.max(band.forest, border.forest ?? 0);
    s.map.mountains = border.mountains ?? 0;
    s.map.cliffs = border.cliffs ?? 0;
  }
  // The land keeps its homeland's character whoever holds it: a captured province doesn't flood for its new owner.
  const home = HOME_GROUND[province.homeland ?? defenderNation.doctrine];
  if (home) {
    // (Rounded, so the link carries them exactly.) Over a border, home ground stays inside what the border allows: no sea in a dry gorge.
    const water = clamp01(s.map.water + (home.water ?? 0));
    s.map.water = round2(border ? clampTo(water, border.water) : water);
    s.map.hills = round2(Math.min(3, s.map.hills + (home.hills ?? 0)));
    s.map.forest = round2(clamp01(s.map.forest + (home.forest ?? 0)));
  }
  const traits: MapTrait[] = [];
  for (const f of province.features) {
    const t = FEATURE_TRAITS[f];
    if (!t || (t === 'dam' && province.memory.changed.damBroken)) continue;
    if (!traits.includes(t)) traits.push(t);
  }
  if (province.band === 'ruins' && !traits.includes('ruins')) traits.push('ruins');
  // One or two traits, as the doc has it, in the standard order (as the link keeps them).
  const kept = traits.slice(0, 2);
  s.map.traits = MAP_TRAIT_IDS.filter((t) => kept.includes(t));
  const towns = TOWNS[province.development];
  s.map.towns = land.int(towns.towns[0], towns.towns[1]);
  s.map.townSize = towns.size;
  if (province.band === 'city') {
    s.map.city = 'district';
    s.map.towns = Math.max(1, s.map.towns);
  }
  s.map.size = mapSize(province, req, kind);

  // Stage 2: who fights from where. The defender is side 0, team 0; the attackers are team 1.
  const factions: FactionSettings[] = [];
  const side = (n: Nation, team: number, base: BaseTier, army: BattleArmy | null, edge: MapEdge | null): FactionSettings => {
    const f: FactionSettings = { name: n.name, color: n.color, team, doctrine: n.doctrine, style: n.style };
    if (base !== 'developed') f.base = base;
    if (edge) f.edge = edge;
    if (n.techs.length) f.techs = [...n.techs];
    const strength = army ? army.strength : req.reserve;
    if (strength > 0) f.strength = round2(strength);
    if (army && !army.supplied) f.overrides = { build: { infantry: CUT_OFF_BUILD, vehicle: CUT_OFF_BUILD, air: CUT_OFF_BUILD, super: CUT_OFF_BUILD } };
    return f;
  };
  const firstFrom = req.attackers.find((a) => a.from)?.from ?? null;
  const defenderBase = kind === 'meeting' && req.defender ? campFor(req.defender.committed) : TIERS[province.development];
  factions.push(side(defenderNation, 0, defenderBase, req.defender, kind === 'meeting' ? (req.defender?.from ?? (firstFrom ? OPPOSITE[firstFrom] : null)) : firstFrom ? OPPOSITE[firstFrom] : null));
  const used = new Set<MapEdge>(factions[0].edge ? [factions[0].edge] : []);
  for (const a of req.attackers) {
    // Two armies from the same edge: the second comes round another (the map slides camps apart anyway).
    let edge = a.from;
    if (edge && used.has(edge)) edge = (['north', 'south', 'west', 'east'] as MapEdge[]).find((e) => !used.has(e)) ?? null;
    if (edge) used.add(edge);
    factions.push(side(nation(a.nation), 1, campFor(a.committed), a, edge));
  }
  s.factions = factions;

  // Time limits: a siege can be held out, and nothing goes on for ever.
  if (kind === 'siege') s.armies.siegeLimit = SIEGE_MINUTES;
  s.armies.timeLimit = SAFETY_MINUTES;
  // Each army fields what its strength says, and no team boost on top: a second attacking army is a
  // second army, not a reason for the defender to build twice as fast (see Sides.strength).
  s.armies.evenTeams = 0;
  s.armies.weigh = STAKE_WEIGH;

  // What the province remembers, back on the map (grudges against nations not in this battle are left out).
  const scars = scarsFor(province, req, factions);
  if (scars) s.map.scars = scars;

  return { settings: s, kind, summary: summarize(req, kind, factions, defenderNation) };
}

/** Map size: a border skirmish small, a heartland medium, a capital large (the map grows on its own for many sides). */
function mapSize(province: Province, req: BattleRequest, kind: BattleKind): MapSize {
  if (kind === 'siege') return 'large';
  if (province.development <= 1 && req.attackers.length === 1) return 'small';
  return 'medium';
}

/** The province's memory as battle scars, or null if it remembers nothing worth showing. */
function scarsFor(province: Province, req: BattleRequest, factions: FactionSettings[]): Scars | null {
  const m = province.memory;
  const sides = [req.defender?.nation ?? province.owner, ...req.attackers.map((a) => a.nation)];
  const towns = m.towns.map((t) => {
    const grudges = t.grudges.map((g) => sides.indexOf(g)).filter((i) => i >= 0 && i < factions.length);
    return { ruined: clamp01(t.ruined), ...(grudges.length ? { grudges } : {}) };
  });
  const any = m.heat > 0 || m.forts.length > 0 || m.landmarks.length > 0 || towns.some((t) => t.ruined > 0 || t.grudges);
  if (!any) return null;
  return {
    heat: clamp01(m.heat),
    ...(m.front ? { front: { ...m.front } } : {}),
    ...(m.forts.length ? { forts: m.forts.slice(0, 8).map((f) => ({ ...f })) } : {}),
    ...(towns.length ? { towns } : {}),
    ...(m.landmarks.length ? { landmarks: m.landmarks.slice(0, 3).map((l) => (l.along === undefined ? { name: l.name } : { name: l.name, along: l.along })) } : {}),
  };
}

const KIND_NAMES: Record<BattleKind, string> = { assault: 'Assault on', siege: 'Siege of', meeting: 'Meeting engagement at', pass: 'Battle for the pass at' };

/** One line saying what the battle is, for the setup screen and the chronicle. */
function summarize(req: BattleRequest, kind: BattleKind, factions: FactionSettings[], defender: Nation): string {
  const p = req.province;
  const base = (f: FactionSettings) => BASE_TIERS[f.base ?? 'developed'].label.toLowerCase();
  const armies = (f: FactionSettings) => (f.strength ? `, ${f.strength} ${f.strength === 1 ? 'army' : 'armies'}` : '');
  const attackers = factions.slice(1).map((f) => `${f.name} (${base(f)}${armies(f)})`).join(' and ');
  const memory = p.memory.battles > 0 ? `, its ${ordinal(p.memory.battles + 1)} battle` : '';
  const way = req.border && kind !== 'meeting' ? ` ${BORDERS[req.border].way}` : '';
  return `${KIND_NAMES[kind]} ${p.name}${way}${memory}: ${attackers} against ${defender.name} (${base(factions[0])}${armies(factions[0])}).`;
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[rng.int(0, list.length - 1)];
}

function clampTo(v: number, [lo, hi]: [number, number]): number {
  return Math.max(lo, Math.min(hi, v));
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
