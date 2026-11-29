import { combineOverrides, isEmptyOverride, SideMods, SideOverrides } from './overrides';
import type { UnitDef, UnitId } from './units';

/**
 * Campaign techs as battle data (battle generator, step 3): each is a named
 * set of per-side overrides (see overrides.ts). Only a few of the common
 * ones from the Campaign Tech Tree page are here, to try the mechanism out;
 * the rest follow once the campaign needs them.
 */
export type TechId = 'vehicleLines1' | 'frontPlates' | 'fasterReload' | 'infantryCap1';

export interface TechDef {
  name: string;
  /** The tech tree's branch. */
  branch: string;
  blurb: string;
  overrides: SideOverrides;
}

export const TECHS: Record<TechId, TechDef> = {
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

export const TECH_IDS = Object.keys(TECHS) as TechId[];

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
