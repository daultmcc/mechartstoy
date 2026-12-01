import { describe, expect, it } from 'vitest';
import { assignBorders, BORDERS, BORDER_KINDS, groundMix, HOME_GROUNDS, isBorderKind } from '../src/campaign/borders';
import { generateBattle } from '../src/campaign/generator';
import { CAMPAIGN_MAPS } from '../src/campaign/maps';
import { BattleRequest, freshMemory, Nation, Province } from '../src/campaign/province';
import { battleRequest, newCampaign } from '../src/campaign/state';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

const nations: Nation[] = [
  { id: 'teal', name: 'Teal Concord', color: 0x2f9e9a, doctrine: 'tidewater', style: 'cautious', techs: [] },
  { id: 'red', name: 'Crimson Brigade', color: 0x9c2440, doctrine: 'armour', style: 'aggressive', techs: [] },
];

function request(band: Province['band'], border?: BattleRequest['border']): BattleRequest {
  const province: Province = { id: 'p1', name: 'Garstead', seed: 'garstead', band, features: [], development: 2, owner: 'teal', capital: false, memory: freshMemory() };
  return { province, nations, turn: 5, attackers: [{ nation: 'red', strength: 6, committed: 1, from: 'west', supplied: true }], defender: null, reserve: 0, ...(border ? { border } : {}) };
}

describe('campaign borders', () => {
  it('give every link on every map a border, straits for sea links and rivers for river links', () => {
    for (const map of Object.values(CAMPAIGN_MAPS)) {
      for (const [a, b, kind, border] of map.links) {
        expect(isBorderKind(border), `${map.id} ${a}-${b}`).toBe(true);
        if (kind === 'sea') expect(border).toBe('strait');
        if (kind === 'river') expect(border).toBe('river');
      }
    }
  });

  it('spread the big maps over every kind of ground, with wet ground the least of it', () => {
    for (const id of ['marches', 'longCoast']) {
      const mix = groundMix(CAMPAIGN_MAPS[id]);
      expect(mix.wet, id).toBeGreaterThan(0.05);
      expect(mix.wet, id).toBeLessThan(0.2);
      for (const g of ['mixed', 'dry', 'high'] as const) {
        expect(mix[g], `${id} ${g}`).toBeGreaterThan(0.15);
        expect(mix[g], `${id} ${g}`).toBeLessThan(0.45);
      }
    }
  });

  it('keep any nation from starting with mostly its own best ground', () => {
    for (const map of Object.values(CAMPAIGN_MAPS)) {
      const prov = new Map(map.provinces.map((p) => [p.id, p]));
      for (const n of map.nations) {
        const home = HOME_GROUNDS[n.doctrine];
        if (!home) continue;
        const front = map.links.filter(([a, b]) => prov.get(a)!.nation !== prov.get(b)!.nation && (prov.get(a)!.nation === n.id || prov.get(b)!.nation === n.id));
        const own = front.filter(([, , , border]) => BORDERS[border!].ground === home && border !== 'strait');
        expect(own.length / Math.max(1, front.length), `${map.id} ${n.id}`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it('fit the country: no shore or lakes in mountains or desert, and only high ground into a pass', () => {
    for (const id of ['marches', 'longCoast'] as const) {
      const m = CAMPAIGN_MAPS[id];
      const prov = new Map(m.provinces.map((p) => [p.id, p]));
      for (const [a, b, , border] of m.links) {
        if (!border || border === 'strait' || border === 'river') continue;
        const ends = [prov.get(a)!, prov.get(b)!];
        if (ends.some((p) => p.band === 'highland' || p.band === 'desert')) expect(BORDERS[border].ground, `${a}-${b}`).not.toBe('wet');
        if (ends.some((p) => p.features.includes('pass'))) expect(['ridge', 'hills', 'canyon'], `${a}-${b}`).toContain(border);
      }
    }
  });

  it('are the same every time for the same map and seed', () => {
    const map = CAMPAIGN_MAPS.marches;
    const plain = { ...map, links: map.links.map(([a, b, kind]) => [a, b, kind] as [string, string, typeof kind]) };
    expect([...assignBorders(plain, 'marches')]).toEqual([...assignBorders(plain, 'marches')]);
    expect([...assignBorders(plain, 'marches')]).not.toEqual([...assignBorders(plain, 'other')]);
  });

  it('set the lie of the land, inside the water the border allows even on a Tidewater coast', () => {
    for (const border of BORDER_KINDS) {
      const s = generateBattle(request('coast', border)).settings;
      const def = BORDERS[border];
      expect(s.map.water, border).toBeGreaterThanOrEqual(def.water[0]);
      expect(s.map.water, border).toBeLessThanOrEqual(def.water[1]);
      if (def.styles) expect(def.styles, border).toContain(s.map.terrain);
      if (def.mountains) expect(s.map.mountains).toBe(def.mountains);
      // The link carries it exactly.
      expect(settingsFromParams(settingsToParams(s)).map, border).toMatchObject({ water: s.map.water, terrain: s.map.terrain, hills: s.map.hills, mountains: s.map.mountains });
    }
    // A mountain wall on a Tidewater coast: no sea to speak of, the ridge between the sides.
    const ridge = generateBattle(request('coast', 'ridge'));
    expect(ridge.settings.map.water).toBeLessThanOrEqual(0.15);
    expect(ridge.settings.map.terrain).toBe('ridge');
    expect(ridge.settings.map.outline).toBe('full');
    expect(ridge.summary).toContain('over the mountain wall');
    // A strait keeps the coast and Tidewater's home water.
    expect(generateBattle(request('coast', 'strait')).settings.map.water).toBe(0.85);
    // No border: the band alone, as before.
    expect(generateBattle(request('coast')).settings.map.water).toBe(0.95);
  });

  it('leave home ground with the land: a captured province does not flood for Tidewater', () => {
    const c = newCampaign('strait', 'alpha');
    const army = c.armies.find((a) => a.nation === 'cobalt')!;
    const tealHome = c.provinces.find((p) => p.owner === 'teal' && !p.capital)!;
    const inland = c.provinces.find((p) => p.owner === 'crimson' && !p.capital)!;
    const from = (id: string) => c.links.find((l) => (l.a === id || l.b === id) && l.kind !== 'sea')!;
    const ask = (id: string) => {
      const l = from(id);
      return battleRequest(c, id, [{ army, from: l.a === id ? l.b : l.a }]);
    };
    // Tidewater takes a Crimson province: its home ground does not come with it.
    inland.owner = 'teal';
    expect(ask(inland.id).province.homeland).toBe('raiders');
    const taken = generateBattle(ask(inland.id)).settings.map.water;
    inland.owner = 'crimson';
    expect(generateBattle(ask(inland.id)).settings.map.water).toBe(taken);
    // A Tidewater homeland stays Tidewater ground whoever holds it.
    tealHome.owner = 'crimson';
    expect(ask(tealHome.id).province.homeland).toBe('tidewater');
    const lost = generateBattle(ask(tealHome.id)).settings.map.water;
    tealHome.owner = 'teal';
    expect(generateBattle(ask(tealHome.id)).settings.map.water).toBe(lost);
  });

  it('come with the request: the border the first attacker crosses', () => {
    const c = newCampaign('strait', 'alpha');
    const army = c.armies.find((a) => a.nation === 'cobalt')!;
    army.province = 'kestford';
    expect(battleRequest(c, 'norbridge', [{ army, from: 'kestford' }]).border).toBe('ridge');
    expect(battleRequest(c, 'caelwold', [{ army, from: 'kestford' }]).border).toBe('open');
  });
});
