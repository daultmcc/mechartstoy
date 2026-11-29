import { describe, expect, it } from 'vitest';
import { campFor, generateBattle, SIEGE_MINUTES } from '../src/campaign/generator';
import { BattleRequest, freshMemory, Nation, Province } from '../src/campaign/province';
import { rollProvince } from '../src/campaign/roll';
import { Game } from '../src/game/game';
import { hashSeed } from '../src/core/rng';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

const nations: Nation[] = [
  { id: 'teal', name: 'Teal Concord', color: 0x2f9e9a, doctrine: 'legion', style: 'balanced', techs: [] },
  { id: 'red', name: 'Crimson Brigade', color: 0x9c2440, doctrine: 'armour', style: 'aggressive', techs: ['frontPlates'] },
  { id: 'gold', name: 'Gilded Directorate', color: 0xd2a535, doctrine: 'tidewater', style: 'cautious', techs: [] },
];

function province(change: Partial<Province> = {}): Province {
  return { id: 'p1', name: 'Vellmark', seed: 'vellmark', band: 'temperate', features: [], development: 2, owner: 'teal', capital: false, memory: freshMemory(), ...change };
}

function request(change: Partial<BattleRequest> = {}): BattleRequest {
  return {
    province: province(),
    nations,
    turn: 5,
    attackers: [{ nation: 'red', strength: 6, committed: 1, from: null, supplied: true }],
    defender: null,
    reserve: 0,
    ...change,
  };
}

describe('the battle generator', () => {
  it('makes a full-strength attack on an ordinary province today’s battle: two standard bases', () => {
    const { settings, kind } = generateBattle(request());
    expect(kind).toBe('assault');
    expect(settings.mode).toBe('conquest');
    expect(settings.factions.map((f) => f.base ?? 'developed')).toEqual(['developed', 'fullCamp']);
    expect(settings.factions.map((f) => f.team)).toEqual([0, 1]);
    expect(settings.factions.map((f) => f.doctrine)).toEqual(['legion', 'armour']);
    expect(settings.factions[1].techs).toEqual(['frontPlates']);
    expect(settings.map.traits).toEqual([]);
    expect(settings.map.scars).toBeUndefined();
    expect(settings.factions[0].strength).toBeUndefined();
    expect(settings.factions[1].strength).toBe(6);
  });

  it('is a pure function of the request, and a province always looks like itself', () => {
    const req = request();
    const copy = structuredClone(req);
    expect(generateBattle(req)).toEqual(generateBattle(req));
    expect(req).toEqual(copy);
    const other = generateBattle(request({ attackers: [{ nation: 'gold', strength: 2, committed: 0.3, from: 'north', supplied: true }] })).settings.map;
    const first = generateBattle(req).settings.map;
    expect([other.biome, other.terrain, other.outline, other.towns]).toEqual([first.biome, first.terrain, first.outline, first.towns]);
  });

  it('sizes camps by what an attacker commits, and puts them on the edge they come from', () => {
    expect([0.2, 0.6, 1].map(campFor)).toEqual(['lightCamp', 'camp', 'fullCamp']);
    const { settings } = generateBattle(request({ attackers: [{ nation: 'red', strength: 3, committed: 0.3, from: 'west', supplied: false }] }));
    expect(settings.factions[1]).toMatchObject({ base: 'lightCamp', edge: 'west' });
    expect(settings.factions[0].edge).toBe('east');
    // Cut off from supply: it builds slower.
    expect(settings.factions[1].overrides?.build?.vehicle).toBeLessThan(1);
  });

  it('makes a capital a siege, a pass a hill to hold, and a newly arrived army a meeting engagement', () => {
    const siege = generateBattle(request({ province: province({ development: 4, capital: true }) }));
    expect(siege.kind).toBe('siege');
    expect(siege.settings.factions[0].base).toBe('capital');
    expect(siege.settings.armies.siegeLimit).toBe(SIEGE_MINUTES);
    expect(siege.settings.map.size).toBe('large');
    const pass = generateBattle(request({ province: province({ features: ['pass'] }) }));
    expect([pass.kind, pass.settings.mode]).toEqual(['pass', 'hill']);
    const meeting = generateBattle(request({ meeting: true, defender: { nation: 'teal', strength: 4, committed: 0.5, from: 'south', supplied: true } }));
    expect(meeting.kind).toBe('meeting');
    expect(meeting.settings.factions[0]).toMatchObject({ base: 'camp', edge: 'south', strength: 4 });
  });

  it('spends the home reserve when no army is stationed there', () => {
    const { settings } = generateBattle(request({ reserve: 5 }));
    expect(settings.factions[0].strength).toBe(5);
    expect(settings.factions[0].base).toBeUndefined();
  });

  it('turns features into traits and the province memory into scars', () => {
    const memory = { ...freshMemory(), battles: 3, lastTurn: 4, heat: 0.7, front: { angle: 80, offset: 0.1 }, towns: [{ ruined: 0.4, grudges: ['red', 'gold'] }], landmarks: [{ name: 'the Titan Anvil', turn: 2 }], changed: { damBroken: true } };
    const { settings, summary } = generateBattle(request({ province: province({ features: ['fort', 'dam', 'oil'], memory }) }));
    // The dam was broken in an earlier battle; one or two traits at most.
    expect(settings.map.traits).toEqual(['fortLine', 'oil']);
    expect(settings.map.scars).toEqual({ heat: 0.7, front: { angle: 80, offset: 0.1 }, towns: [{ ruined: 0.4, grudges: [1] }], landmarks: [{ name: 'the Titan Anvil' }] });
    expect(summary).toContain('Vellmark');
    expect(summary).toContain('4th battle');
  });

  it('rolls provinces that make valid battles, which survive the link', () => {
    const kinds = new Set<string>();
    for (let n = 0; n < 60; n++) {
      const gen = generateBattle(rollProvince(String(n)));
      kinds.add(gen.kind);
      const back = settingsFromParams(settingsToParams(gen.settings));
      expect(back.map, `province ${n}`).toEqual(gen.settings.map);
      expect(back.factions.map(({ overrides, ...f }) => (void overrides, f)), `province ${n}`).toEqual(gen.settings.factions.map(({ overrides, ...f }) => (void overrides, f)));
      expect(back.mode).toBe(gen.settings.mode);
    }
    expect([...kinds].sort()).toEqual(['assault', 'meeting', 'pass', 'siege']);
    for (const n of [0, 1, 2, 3]) {
      const s = generateBattle(rollProvince(String(n))).settings;
      const g = new Game(hashSeed(s.seed), { settings: s });
      for (let i = 0; i < 60; i++) g.step(1 / 30);
      expect(g.ctx.pools!.sides.length).toBe(s.factions.length);
    }
  }, 120_000);
});
