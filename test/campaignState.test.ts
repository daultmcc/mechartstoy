import { describe, expect, it } from 'vitest';
import { generateBattle } from '../src/campaign/generator';
import { STRAIT } from '../src/campaign/maps/strait';
import {
  armiesIn,
  battleRequest,
  campaignHash,
  checkCampaign,
  commitment,
  edgeToward,
  linkBetween,
  loadCampaign,
  neighbours,
  newCampaign,
  province,
  raiseArmy,
  saveCampaign,
  stream,
} from '../src/campaign/state';

describe('the Strait', () => {
  it('is twelve provinces, three nations of four, each with one capital, all joined up', () => {
    expect(STRAIT.provinces).toHaveLength(12);
    for (const n of STRAIT.nations) {
      const own = STRAIT.provinces.filter((p) => p.nation === n.id);
      expect(own).toHaveLength(4);
      expect(own.filter((p) => p.capital)).toHaveLength(1);
    }
    const ids = new Set(STRAIT.provinces.map((p) => p.id));
    const seen = new Set<string>();
    for (const [a, b] of STRAIT.links) {
      expect(ids.has(a) && ids.has(b) && a !== b).toBe(true);
      const key = [a, b].sort().join('-');
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    // Every province can reach every other.
    const c = newCampaign('strait', 'test');
    const reached = new Set(['vellmark']);
    const queue = ['vellmark'];
    while (queue.length) for (const q of neighbours(c, queue.shift()!)) if (!reached.has(q)) (reached.add(q), queue.push(q));
    expect(reached.size).toBe(12);
    // Every nation borders both the others.
    for (const n of STRAIT.nations) {
      const across = new Set(c.provinces.filter((p) => p.owner === n.id).flatMap((p) => neighbours(c, p.id).map((q) => province(c, q).owner)));
      expect([...across].filter((o) => o !== n.id).sort()).toEqual(STRAIT.nations.map((m) => m.id).filter((m) => m !== n.id).sort());
    }
    expect(linkBetween(c, 'morfen', 'garstead')).toBe('sea');
    expect(linkBetween(c, 'caelwold', 'kestford')).toBe('rail');
    expect(linkBetween(c, 'vellmark', 'thalgate')).toBeNull();
  });
});

describe('campaign state', () => {
  it('starts every nation with a capital army, a border army and a reserve, and keeps its own rules', () => {
    const c = newCampaign('strait', 'alpha');
    expect(checkCampaign(c)).toEqual([]);
    expect(c.turn).toBe(1);
    for (const n of c.nations) {
      expect(n.capital).not.toBeNull();
      expect(n.reserve).toBe(5);
      const armies = c.armies.filter((a) => a.nation === n.id);
      expect(armies.map((a) => a.strength)).toEqual([4, 3]);
      expect(armies[0].province).toBe(n.capital);
      expect(neighbours(c, armies[1].province).some((q) => province(c, q).owner !== n.id)).toBe(true);
    }
    // Cobalt's most exposed province is Kestford: it borders Crimson and Teal.
    expect(armiesIn(c, 'kestford').map((a) => a.nation)).toEqual(['cobalt']);
    // Each province's battlefield seed is its own for the whole campaign.
    expect(province(c, 'kestford').seed).toBe('strait:kestford:alpha');
  });

  it('is the same campaign from the same seed, and saves and loads exactly', () => {
    const a = newCampaign('strait', 'alpha');
    expect(campaignHash(a)).toBe(campaignHash(newCampaign('strait', 'alpha')));
    expect(campaignHash(a)).not.toBe(campaignHash(newCampaign('strait', 'beta')));
    const text = saveCampaign(a);
    expect(text.length).toBeLessThan(8000);
    const b = loadCampaign(text);
    expect(b).toEqual(a);
    expect(campaignHash(b)).toBe(campaignHash(a));
    // Saves it can't trust are refused.
    expect(() => loadCampaign(JSON.stringify({ ...a, version: 99 }))).toThrow(/version/);
    const broken = JSON.parse(text);
    broken.armies[0].province = 'atlantis';
    expect(() => loadCampaign(JSON.stringify(broken))).toThrow(/atlantis/);
    const crowded = JSON.parse(text);
    crowded.armies.push({ ...crowded.armies[0], id: 'x1' }, { ...crowded.armies[0], id: 'x2' });
    expect(checkCampaign(crowded).join()).toMatch(/3 armies at cobalt@vellmark/);
  });

  it('draws each purpose from its own stream', () => {
    const c = newCampaign('strait', 'alpha');
    expect(stream(c, 'orders', 'cobalt').next()).toBe(stream(c, 'orders', 'cobalt').next());
    expect(stream(c, 'orders', 'cobalt').next()).not.toBe(stream(c, 'orders', 'crimson').next());
    const later = { ...c, turn: 2 };
    expect(stream(later, 'orders', 'cobalt').next()).not.toBe(stream(c, 'orders', 'cobalt').next());
  });

  it('builds the battle request for an attack, which the generator turns into a battle', () => {
    const c = newCampaign('strait', 'alpha');
    const attacker = c.armies.find((a) => a.nation === 'crimson' && a.province === 'caelwold')!;
    const req = battleRequest(c, 'kestford', [{ army: attacker, from: 'caelwold' }]);
    expect(req.province.id).toBe('kestford');
    expect(req.province).not.toHaveProperty('x');
    expect(req.nations.map((n) => n.id).sort()).toEqual(['cobalt', 'crimson']);
    expect(req.turn).toBe(1);
    expect(req.attackers).toEqual([{ nation: 'crimson', strength: 3, committed: 0.5, from: 'east', supplied: true }]);
    expect(req.defender).toMatchObject({ nation: 'cobalt', strength: 3, from: null });
    expect(req.reserve).toBe(5);
    const battle = generateBattle(req);
    expect(battle.kind).toBe('assault');
    expect(battle.settings.factions.map((f) => f.name)).toEqual(['Cobalt Accord', 'Crimson Brigade']);
    expect(battle.summary).toContain('Kestford');
    // The request is a copy: the campaign's own province is untouched by whatever happens to it.
    req.province.memory.battles = 9;
    expect(province(c, 'kestford').memory.battles).toBe(0);
    // A province with no army there defends from the reserve.
    const ardreach = battleRequest(c, 'ardreach', [{ army: raiseArmy(c, 'crimson', 'brincrag', 2), from: 'brincrag' }]);
    expect(ardreach.defender).toBeNull();
    expect(generateBattle(ardreach).kind).toBe('pass');
  });

  it('sizes camps by strength and faces each army the way it came', () => {
    expect(commitment(2)).toBe(0.33);
    expect(commitment(6)).toBe(1);
    expect(commitment(9)).toBe(1);
    const c = newCampaign('strait', 'alpha');
    expect(edgeToward(province(c, 'caelwold'), province(c, 'kestford'))).toBe('east');
    expect(edgeToward(province(c, 'garstead'), province(c, 'morfen'))).toBe('south');
    expect(edgeToward(province(c, 'ardreach'), province(c, 'kestford'))).toBe('north');
  });
});
