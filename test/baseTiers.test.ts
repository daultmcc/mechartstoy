import { describe, expect, it } from 'vitest';
import { BASE_TIER_IDS, BASE_TIERS, BaseTier, MapEdge } from '../src/game/baseTiers';
import { Building, Faction, Transform, Unit } from '../src/game/components';
import { BUILDING_DEFS, BuildingDef } from '../src/game/buildings';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

/** A battle where side 0 starts from `tier` (and side 1 from the usual base), before anything moves. */
function withTier(tier: BaseTier | undefined, seed = 7, edge?: MapEdge, opening?: number): Game {
  const s = defaultSettings();
  if (opening !== undefined) s.armies.startingArmy = opening;
  if (tier) s.factions[0].base = tier;
  if (edge) s.factions[1].edge = edge;
  return new Game(seed, { settings: s });
}

function buildingsOf(game: Game, faction: number): string[] {
  return [...game.world.query(Building, Faction)].filter((e) => game.world.req(e, Faction).id === faction).map((e) => game.world.req(e, Building).def.id);
}

const count = (ids: string[], id: string) => ids.filter((b) => b === id).length;
const units = (game: Game, faction: number) => [...game.world.query(Unit, Faction)].filter((e) => game.world.req(e, Faction).id === faction).length;

describe('uneven bases', () => {
  it('leave a battle as it was when every side has the standard base', () => {
    const plain = withTier(undefined);
    const developed = withTier('developed');
    for (let i = 0; i < 300; i++) {
      plain.step(1 / 30);
      developed.step(1 / 30);
    }
    const where = (g: Game) => [...g.world.query(Transform, Faction)].map((e) => [g.world.req(e, Faction).id, g.world.req(e, Transform).x.toFixed(3), g.world.req(e, Transform).z.toFixed(3)].join());
    expect(where(developed)).toEqual(where(plain));
  });

  it('build each tier with the buildings it lists', () => {
    for (const seed of [7, 11, 23]) {
      const usual = buildingsOf(withTier('developed', seed), 0);
      const towers = count(usual, 'tower');
      for (const id of BASE_TIER_IDS) {
        const tier = BASE_TIERS[id];
        const b = buildingsOf(withTier(id, seed), 0);
        expect(count(b, 'hq'), `${id} hq`).toBe(tier.hq ? 1 : 0);
        expect(count(b, 'barracks'), `${id} barracks`).toBe((tier.barracks ? 1 : 0) + (tier.more ?? []).filter((m) => m === 'barracks').length);
        expect(count(b, 'mechbay'), `${id} mech bay`).toBe(tier.mechbay ? 1 : 0);
        expect(count(b, 'factory'), `${id} factories`).toBe(tier.factories);
        expect(count(b, 'tankDepot'), `${id} signature`).toBe(tier.signature === true || (tier.signature === 'producing' && !!(BUILDING_DEFS.tankDepot as BuildingDef).production) ? 1 : 0);
        expect(count(b, 'citadelWall') > 0, `${id} walls`).toBe(tier.walls);
        const t = count(b, 'tower');
        if (tier.towers === null) expect(t, `${id} towers`).toBe(0);
        else if (tier.towers < 0) expect(t, `${id} towers`).toBe(Math.max(0, towers + tier.towers));
        else if (tier.towers > 0) expect(t, `${id} towers`).toBeGreaterThan(towers);
        if (tier.mostTowers !== undefined) expect(t).toBeLessThanOrEqual(tier.mostTowers);
      }
      // A full camp is the standard base.
      expect(buildingsOf(withTier('fullCamp', seed), 0)).toEqual(usual);
    }
  });

  it("scale a side's opening army", () => {
    // A big opening, so the share shows through the random picks.
    const usual = units(withTier('developed', 7, undefined, 20), 0);
    expect(units(withTier('frontier', 7, undefined, 20), 0)).toBeLessThan(usual * 0.6);
    expect(units(withTier('lightCamp', 7, undefined, 20), 0)).toBeLessThan(usual * 0.7);
    expect(units(withTier('fortified', 7, undefined, 20), 0)).toBe(usual);
  });

  it('send a base to the map edge asked for, clear of the others', () => {
    for (const edge of ['west', 'east', 'north', 'south'] as MapEdge[]) {
      const game = withTier(undefined, 7, edge);
      const { bounds } = game.field;
      const b = game.field.baseSites[1];
      const gap = { west: b.x - bounds.minX, east: bounds.maxX - b.x, north: b.z - bounds.minZ, south: bounds.maxZ - b.z }[edge];
      expect(gap, edge).toBeLessThan(b.radius + 10);
      // (Two bases on the west edge of a medium map don't fit: the second goes as far along as it can.)
      if (edge === 'west') continue;
      const other = game.field.baseSites[0];
      expect(Math.hypot(other.x - b.x, other.z - b.z), edge).toBeGreaterThanOrEqual(b.radius * 2 + 12);
    }
  });

  it('round-trip through the link, and leave it alone for the usual base', () => {
    const s = defaultSettings();
    expect([...settingsToParams(s).keys()].some((k) => k.startsWith('base') || k.startsWith('edge'))).toBe(false);
    s.factions[0].base = 'capital';
    s.factions[1].base = 'lightCamp';
    s.factions[1].edge = 'north';
    const p = settingsToParams(s);
    expect(p.get('base1')).toBe('capital');
    expect(p.get('base2')).toBe('lightCamp');
    expect(p.get('edge2')).toBe('north');
    const back = settingsFromParams(new URLSearchParams(p.toString()));
    expect(back.factions[0].base).toBe('capital');
    expect(back.factions[1]).toMatchObject({ base: 'lightCamp', edge: 'north' });
    const junk = settingsFromParams(new URLSearchParams('base1=castle&edge1=up&base2=developed'));
    expect(junk.factions[0].base).toBeUndefined();
    expect(junk.factions[0].edge).toBeUndefined();
    expect(junk.factions[1].base).toBeUndefined();
  });
});
