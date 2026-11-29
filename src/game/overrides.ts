import type { BuildingId, ProductionEntry } from './buildings';
import type { ProjectileKind, Role, UnitCategory, UnitClass, UnitDef, UnitId, WeaponDef, WeaponMountDef } from './units';

/**
 * Per-side overrides (battle generator, step 3): what one side changes about
 * its own army on top of its doctrine, as plain data. Campaign techs,
 * attachments and garage designs all come down to these (see techs.ts for
 * the techs). A side with none plays exactly as before.
 */

/** Which of a side's units a patch applies to. Every listed field has to match; an empty match is every unit. */
export interface UnitMatch {
  units?: UnitId[];
  categories?: UnitCategory[];
  classes?: UnitClass[];
  roles?: Role[];
}

/** Which of a unit's weapons a weapon patch applies to (all of them if empty). */
export interface WeaponMatch {
  projectiles?: ProjectileKind[];
  /** Weapon names, e.g. 'Tower AP shell'. */
  names?: string[];
}

export interface WeaponPatch {
  match?: WeaponMatch;
  /** Multipliers. */
  damage?: number;
  /** Below 1 fires faster. */
  cooldown?: number;
  range?: number;
  /** Added to the share of armour a hit goes through (see WeaponDef.pierce), up to 1. */
  pierce?: number;
}

export interface UnitPatch {
  match?: UnitMatch;
  /** Multipliers. */
  hp?: number;
  speed?: number;
  sight?: number;
  /** Added to armour. */
  armor?: number;
  weapons?: WeaponPatch[];
  /** A weapon on a mount of its own, added to the unit's (see UnitDef.mounts). */
  addMount?: WeaponMountDef;
  /** Any other UnitDef fields set outright: behaviour flags such as `retreats`. */
  set?: Partial<UnitDef>;
}

/** A unit added to what one of the side's production buildings turns out. */
export interface ProductionAdd {
  building: BuildingId;
  entry: ProductionEntry;
}

export interface SideOverrides {
  units?: UnitPatch[];
  /** Production speed per category of what a batch is (multipliers: 1.1 builds 10% faster). */
  build?: Partial<Record<UnitCategory, number>>;
  /** Unit cap per category (multipliers). */
  caps?: Partial<Record<UnitCategory, number>>;
  produce?: ProductionAdd[];
}

/** Whether an override changes anything at all. */
export function isEmptyOverride(o: SideOverrides | undefined): boolean {
  return !o || ((o.units?.length ?? 0) === 0 && !hasKeys(o.build) && !hasKeys(o.caps) && (o.produce?.length ?? 0) === 0);
}

function hasKeys(r: object | undefined): boolean {
  return !!r && Object.keys(r).length > 0;
}

/** Several overrides as one: patches and additions in order, multipliers multiplied. */
export function combineOverrides(list: (SideOverrides | undefined)[]): SideOverrides {
  const out: SideOverrides = {};
  for (const o of list) {
    if (!o) continue;
    if (o.units?.length) out.units = [...(out.units ?? []), ...o.units];
    if (o.produce?.length) out.produce = [...(out.produce ?? []), ...o.produce];
    for (const key of ['build', 'caps'] as const) {
      const add = o[key];
      if (!add) continue;
      const into = (out[key] ??= {});
      for (const [c, v] of Object.entries(add) as [UnitCategory, number][]) into[c] = (into[c] ?? 1) * v;
    }
  }
  return out;
}

function matches(def: UnitDef, m: UnitMatch | undefined): boolean {
  if (!m) return true;
  return (
    (!m.units || m.units.includes(def.id as UnitId)) &&
    (!m.categories || m.categories.includes(def.category)) &&
    (!m.classes || m.classes.includes(def.class)) &&
    (!m.roles || m.roles.includes(def.role))
  );
}

function patchWeapon(w: WeaponDef, patches: WeaponPatch[]): WeaponDef {
  let out = w;
  for (const p of patches) {
    const m = p.match;
    if (m && ((m.projectiles && !m.projectiles.includes(w.projectile)) || (m.names && !m.names.includes(w.name)))) continue;
    out = {
      ...out,
      damage: out.damage * (p.damage ?? 1),
      cooldown: out.cooldown * (p.cooldown ?? 1),
      range: out.range * (p.range ?? 1),
      minRange: out.minRange * (p.range ?? 1),
      ...(p.pierce ? { pierce: Math.min(1, (out.pierce ?? 0) + p.pierce) } : {}),
    };
  }
  return out;
}

/** A unit as a side's overrides leave it: `def` itself if none apply. */
export function patchUnit(def: UnitDef, patches: UnitPatch[] | undefined): UnitDef {
  let out = def;
  for (const p of patches ?? []) {
    if (!matches(def, p.match)) continue;
    const weapons = p.weapons ?? [];
    const range = Math.max(1, ...weapons.filter((w) => !w.match).map((w) => w.range ?? 1));
    out = {
      ...out,
      hp: Math.round(out.hp * (p.hp ?? 1)),
      speed: out.speed * (p.speed ?? 1),
      // Units have to see far enough to use their range (as in tunedUnits).
      sight: out.sight * (p.sight ?? 1) * range,
      armor: out.armor + (p.armor ?? 0),
      weapon: weapons.length ? patchWeapon(out.weapon, weapons) : out.weapon,
      mounts: weapons.length && out.mounts ? out.mounts.map((m) => ({ ...m, weapon: patchWeapon(m.weapon, weapons) })) : out.mounts,
      ...p.set,
    };
    if (p.addMount) out = { ...out, mounts: [...(out.mounts ?? []), p.addMount] };
  }
  return out;
}

/**
 * One side's overrides, worked out once per battle: its patched unit
 * definitions (the very objects in `units` where nothing applies), and the
 * rest as lookups.
 */
export class SideMods {
  readonly units: Record<UnitId, UnitDef>;
  constructor(
    base: Record<UnitId, UnitDef>,
    readonly overrides: SideOverrides,
  ) {
    this.units = base;
    if (overrides.units?.length) {
      this.units = { ...base };
      for (const id of Object.keys(base) as UnitId[]) this.units[id] = patchUnit(base[id], overrides.units);
    }
  }

  /** Production speed multiplier for a batch of this category. */
  build(category: UnitCategory): number {
    return this.overrides.build?.[category] ?? 1;
  }

  /** Unit cap multiplier for this category. */
  cap(category: UnitCategory): number {
    return this.overrides.caps?.[category] ?? 1;
  }

  /** The production entries this side adds to a building's table. */
  produce(building: string): ProductionEntry[] {
    return (this.overrides.produce ?? []).filter((p) => p.building === building).map((p) => p.entry);
  }
}
