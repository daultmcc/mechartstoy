import { describe, expect, it } from 'vitest';
import { capFor } from '../src/game/caps';
import { Building, Faction, Health, Producer, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { combineOverrides, patchUnit, SideOverrides } from '../src/game/overrides';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { TechId, TECHS } from '../src/game/techs';
import { UNIT_DEFS } from '../src/game/units';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

function game(techs?: TechId[], overrides?: SideOverrides, seed = 7): Game {
  const s = defaultSettings();
  if (techs) s.factions[0].techs = techs;
  if (overrides) s.factions[0].overrides = overrides;
  return new Game(seed, { settings: s });
}

const where = (g: Game) =>
  [...g.world.query(Transform, Faction)].map((e) => [g.world.req(e, Faction).id, g.world.req(e, Transform).x.toFixed(3), g.world.req(e, Transform).z.toFixed(3)].join());

describe('per-side overrides', () => {
  it('leave a battle as it was when a side has none', () => {
    const plain = game();
    const empty = game([], { units: [], build: {}, caps: {}, produce: [] });
    for (let i = 0; i < 600; i++) {
      plain.step(1 / 30);
      empty.step(1 / 30);
    }
    expect(where(empty)).toEqual(where(plain));
    expect(empty.ctx.mods).toEqual([null, null]);
  });

  it('patch the units they match, and only those', () => {
    const tank = patchUnit(UNIT_DEFS.tank, TECHS.frontPlates.overrides.units);
    expect(tank.armor).toBe(UNIT_DEFS.tank.armor + 1);
    // Not a frontline vehicle: left as it is, the very same object.
    expect(patchUnit(UNIT_DEFS.howitzer, TECHS.frontPlates.overrides.units)).toBe(UNIT_DEFS.howitzer);
    const trooper = patchUnit(UNIT_DEFS.trooper, TECHS.fasterReload.overrides.units);
    expect(trooper.weapon.cooldown).toBeCloseTo(UNIT_DEFS.trooper.weapon.cooldown * 0.9);
    expect(UNIT_DEFS.trooper.weapon.cooldown).not.toBe(trooper.weapon.cooldown);
    const patched = patchUnit(UNIT_DEFS.tank, [
      { match: { units: ['tank'] }, hp: 1.5, weapons: [{ match: { projectiles: ['shell'] }, damage: 2, pierce: 0.2 }], addMount: { weapon: UNIT_DEFS.trooper.weapon }, set: { retreats: { below: 0.3, back: 0.8 } as never } },
    ]);
    expect(patched.hp).toBe(Math.round(UNIT_DEFS.tank.hp * 1.5));
    expect(patched.weapon.damage).toBe(UNIT_DEFS.tank.weapon.projectile === 'shell' ? UNIT_DEFS.tank.weapon.damage * 2 : UNIT_DEFS.tank.weapon.damage);
    expect(patched.mounts?.at(-1)?.weapon).toBe(UNIT_DEFS.trooper.weapon);
    expect(patched.retreats).toEqual({ below: 0.3, back: 0.8 });
  });

  it("give a side's own units its techs, not the other side's", () => {
    const g = game(['frontPlates']);
    const ours = spawnUnit(g.world, g.ctx, g.ctx.units.tank, 0, 0, 0);
    const theirs = spawnUnit(g.world, g.ctx, g.ctx.units.tank, 1, 4, 0);
    expect(g.world.req(ours, Health).armor).toBe(g.ctx.units.tank.armor + 1);
    expect(g.world.req(ours, Unit).def.armor).toBe(g.ctx.units.tank.armor + 1);
    expect(g.world.req(theirs, Health).armor).toBe(g.ctx.units.tank.armor);
  });

  it('raise caps and build speed, and add to production tables', () => {
    const g = game(['infantryCap1', 'vehicleLines1'], { produce: [{ building: 'factory', entry: { unit: 'lancer', weight: 1, count: 1 } }] });
    const plain = game();
    expect(capFor(g.ctx, 0, 'infantry')).toBe(Math.round(capFor(plain.ctx, 0, 'infantry') * 1.15));
    expect(capFor(g.ctx, 0, 'vehicle')).toBe(capFor(plain.ctx, 0, 'vehicle'));
    expect(g.ctx.mods?.[0]?.build('vehicle')).toBeCloseTo(1.1);
    expect(g.ctx.mods?.[0]?.build('infantry')).toBe(1);
    const factories = (f: number) =>
      [...g.world.query(Producer, Building, Faction)].filter((e) => g.world.req(e, Faction).id === f && g.world.req(e, Building).def.id === 'factory').map((e) => g.world.req(e, Producer).table.map((t) => t.unit));
    expect(factories(0)[0]).toContain('lancer');
    expect(factories(1)[0]).not.toContain('lancer');
  });

  it('multiply when combined', () => {
    const both = combineOverrides([TECHS.vehicleLines1.overrides, { build: { vehicle: 1.1 } }, TECHS.frontPlates.overrides]);
    expect(both.build?.vehicle).toBeCloseTo(1.21);
    expect(both.units).toHaveLength(1);
  });

  it('keep techs in the link', () => {
    const s = defaultSettings();
    expect([...settingsToParams(s).keys()].some((k) => k.startsWith('tech'))).toBe(false);
    s.factions[1].techs = ['frontPlates', 'fasterReload'];
    const p = settingsToParams(s);
    expect(p.get('tech2')).toBe('frontPlates,fasterReload');
    expect(settingsFromParams(new URLSearchParams(p.toString())).factions[1].techs).toEqual(['frontPlates', 'fasterReload']);
    expect(settingsFromParams(new URLSearchParams('tech1=nonsense,frontPlates,frontPlates')).factions[0].techs).toEqual(['frontPlates']);
  });
});
