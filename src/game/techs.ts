import { combineOverrides, isEmptyOverride, SideMods, SideOverrides } from './overrides';
import type { UnitDef, UnitId } from './units';

/**
 * Campaign techs as battle data (battle generator, step 3): each is a named
 * set of per-side overrides (see overrides.ts). Only a few of the common
 * ones from the Campaign Tech Tree page are here, to try the mechanism out;
 * the rest follow once the campaign needs them.
 */
export type BaseTechId = 'vehicleLines1' | 'frontPlates' | 'fasterReload' | 'infantryCap1';
/**
 * A stand-in ladder until the real tree is in (campaign PR 6): four plain
 * stat lines, five tiers each, every tier needing the one before. They are
 * there so research keeps paying off all campaign long (the four common
 * techs alone were all bought by about turn 7-11), which is what lets a
 * nation that fights outgrow one that sits at home.
 */
export type LadderLine = 'hulls' | 'drill' | 'works' | 'muster';
export type LadderTier = 1 | 2 | 3 | 4 | 5;
export type TechId = BaseTechId | `${LadderLine}${LadderTier}`;

export interface TechDef {
  name: string;
  /** The tech tree's branch. */
  branch: string;
  blurb: string;
  overrides: SideOverrides;
  /** A tech that has to be researched first. */
  requires?: TechId;
}

const BASE_TECHS: Record<BaseTechId, TechDef> = {
  vehicleLines1: {
    name: 'Vehicle lines I',
    branch: 'Vehicles',
    blurb: 'Vehicles build 10% faster.',
    overrides: { build: { vehicle: 1.1 } },
  },
  frontPlates: {
    name: 'Front plates',
    branch: 'Vehicles',
    blurb: 'Thicker glacis plates on tanks: one more step of armour on frontline vehicles.',
    overrides: { units: [{ match: { classes: ['vehicle'], roles: ['frontline'] }, armor: 1 }] },
  },
  fasterReload: {
    name: 'Faster reload',
    branch: 'Infantry',
    blurb: 'Rifles and AT rockets reload faster: infantry weapons fire 10% more often.',
    overrides: { units: [{ match: { categories: ['infantry'] }, weapons: [{ cooldown: 0.9 }] }] },
  },
  infantryCap1: {
    name: 'Infantry cap I',
    branch: 'Infantry',
    blurb: 'One more step of infantry cap: 15% more infantry.',
    overrides: { caps: { infantry: 1.15 } },
  },
};

const LADDER: Record<LadderLine, { name: string; branch: string; blurb: string; overrides: SideOverrides }> = {
  hulls: { name: 'Hardened hulls', branch: 'Stand-in', blurb: 'Every unit has 4% more hp.', overrides: { units: [{ hp: 1.04 }] } },
  drill: { name: 'Gunnery drill', branch: 'Stand-in', blurb: 'Every weapon fires 4% more often.', overrides: { units: [{ weapons: [{ cooldown: 0.96 }] }] } },
  works: { name: 'Workshops', branch: 'Stand-in', blurb: 'Infantry, vehicles and aircraft build 5% faster.', overrides: { build: { infantry: 1.05, vehicle: 1.05, air: 1.05 } } },
  muster: { name: 'Muster rolls', branch: 'Stand-in', blurb: '4% more infantry, vehicles and aircraft.', overrides: { caps: { infantry: 1.04, vehicle: 1.04, air: 1.04 } } },
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const LADDER_TIERS = 5;

export const TECHS = { ...BASE_TECHS } as Record<TechId, TechDef>;
for (const line of Object.keys(LADDER) as LadderLine[]) {
  for (let tier = 1; tier <= LADDER_TIERS; tier++) {
    const l = LADDER[line];
    TECHS[`${line}${tier as LadderTier}`] = { ...l, name: `${l.name} ${ROMAN[tier]}`, requires: tier > 1 ? `${line}${(tier - 1) as LadderTier}` : undefined };
  }
}

export const TECH_IDS = Object.keys(TECHS) as TechId[];
/** The four common techs from the Campaign Tech Tree page (the setup screen's ticks, and rolled provinces). */
export const BASE_TECH_IDS = Object.keys(BASE_TECHS) as BaseTechId[];

/** Techs a nation holding `have` could research next. */
export function openTechs(have: readonly string[]): TechId[] {
  const held = new Set(have);
  return TECH_IDS.filter((t) => !held.has(t) && (!TECHS[t].requires || held.has(TECHS[t].requires!)));
}

export function isTech(v: unknown): v is TechId {
  return typeof v === 'string' && v in TECHS;
}

/** Each side's techs and own overrides, worked out for the battle: null for a side with none, which plays as it always has. */
export function sideMods(units: Record<UnitId, UnitDef>, factions: { techs?: TechId[]; overrides?: SideOverrides }[]): (SideMods | null)[] {
  return factions.map((f) => {
    const all = combineOverrides([...(f.techs ?? []).filter(isTech).map((t) => TECHS[t].overrides), f.overrides]);
    return isEmptyOverride(all) ? null : new SideMods(units, all);
  });
}
