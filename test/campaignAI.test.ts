import { describe, expect, it } from 'vitest';
import { strategicAI } from '../src/campaign/ai';
import { edge, edgeFactor } from '../src/campaign/matchups';
import { checkOrders, techCost } from '../src/campaign/orders';
import { winChance } from '../src/campaign/quick';
import { playCampaign, runCampaigns, summarize } from '../src/campaign/sims';
import { battleRequest, Campaign, newCampaign, province, raiseArmy, stream } from '../src/campaign/state';
import { passive, playTurn } from '../src/campaign/turn';

const seats = { cobalt: strategicAI, crimson: strategicAI, teal: strategicAI };
const ordersFor = (c: Campaign, nation: string) => strategicAI({ nation, campaign: structuredClone(c) }, stream(c, 'orders', nation));
const army = (c: Campaign, nation: string, where: string) => c.armies.find((a) => a.nation === nation && a.province === where)!;

describe('matchups', () => {
  it('are even in a mirror, opposite each way round, and Tidewater likes the coast', () => {
    expect(edge('armour', 'armour', 'coast')).toBe(0);
    expect(edge('tidewater', 'armour', 'coast')).toBeGreaterThan(0);
    expect(edge('armour', 'tidewater', 'coast')).toBe(-edge('tidewater', 'armour', 'coast'));
    expect(edge('tidewater', 'raiders', 'desert')).toBeLessThan(0);
    expect(edgeFactor('armour', 'raiders', 'temperate')).toBe(1);
  });

  it('feed quick-resolve, along with techs', () => {
    const c = newCampaign('strait', 'alpha');
    const teal = raiseArmy(c, 'teal', 'garstead', 4);
    const vsCoast = winChance(battleRequest(c, 'norbridge', [{ army: army(c, 'cobalt', 'kestford'), from: 'kestford' }]));
    c.nations.find((n) => n.id === 'cobalt')!.techs.push('frontPlates', 'fasterReload');
    expect(winChance(battleRequest(c, 'norbridge', [{ army: army(c, 'cobalt', 'kestford'), from: 'kestford' }]))).toBeGreaterThan(vsCoast);
    // Teal does better attacking on the coast than inland.
    province(c, 'morfen').band = 'coast';
    const coast = winChance(battleRequest(c, 'morfen', [{ army: teal, from: 'garstead' }]));
    province(c, 'morfen').band = 'highland';
    expect(winChance(battleRequest(c, 'morfen', [{ army: teal, from: 'garstead' }]))).toBeLessThan(coast);
  });
});

describe('the strategic AI', () => {
  it('only ever gives legal orders', () => {
    let c = newCampaign('strait', 'legal');
    for (let t = 0; t < 25 && !c.winner; t++) {
      for (const n of c.nations.filter((x) => !x.out)) expect(checkOrders(c, n.id, ordersFor(c, n.id)).dropped).toEqual([]);
      c = playTurn(c, seats);
    }
  });

  it('takes a weakly held neighbour, and leaves a fortress it can only lose to', () => {
    const c = newCampaign('strait', 'alpha');
    // Caelwold's border army is gone and Crimson's reserve is spent: Caelwold is there for the taking from Kestford by a full army (about 70% against its base alone, as calibrated).
    c.armies = c.armies.filter((a) => !(a.nation === 'crimson' && a.province === 'caelwold'));
    c.nations.find((n) => n.id === 'crimson')!.reserve = 0;
    army(c, 'cobalt', 'kestford').strength = 8;
    expect(ordersFor(c, 'cobalt')).toContainEqual({ type: 'attack', army: army(c, 'cobalt', 'kestford').id, to: 'caelwold' });
    // Against a full Thalgate next door, with nothing else in reach, a small army holds.
    const d = newCampaign('strait', 'alpha');
    province(d, 'caelwold').owner = 'cobalt';
    d.armies = d.armies.filter((a) => a.province !== 'caelwold');
    const small = raiseArmy(d, 'cobalt', 'caelwold', 2);
    army(d, 'crimson', 'thalgate').strength = 8;
    expect(ordersFor(d, 'cobalt').some((o) => o.type === 'attack' && o.army === small.id && o.to === 'thalgate')).toBe(false);
  });

  it('keeps a guard on its capital when an enemy is next door', () => {
    const c = newCampaign('strait', 'alpha');
    province(c, 'ardreach').owner = 'crimson';
    raiseArmy(c, 'crimson', 'ardreach', 6);
    c.armies = c.armies.filter((a) => !(a.nation === 'cobalt' && a.province === 'ardreach'));
    const guard = army(c, 'cobalt', 'vellmark');
    expect(ordersFor(c, 'cobalt').some((o) => (o.type === 'move' || o.type === 'attack') && o.army === guard.id)).toBe(false);
  });

  it('raises armies and spends research', () => {
    const c = newCampaign('strait', 'alpha');
    // Enough for the first two techs, which cost more each.
    c.nations.find((n) => n.id === 'cobalt')!.research = techCost(0) + techCost(1);
    const orders = ordersFor(c, 'cobalt');
    expect(orders.filter((o) => o.type === 'research')).toHaveLength(2);
    expect(orders.some((o) => o.type === 'raise')).toBe(true);
  });
});

describe('all-AI campaigns', () => {
  it('end, keep the rules, replay exactly, and get past their starting borders', () => {
    const results = runCampaigns({ count: 30, rotate: true });
    for (const r of results) expect(r.broken).toEqual([]);
    expect(results.filter((r) => r.how === 'limit').length).toBeLessThan(5);
    expect(playCampaign('c1', { rotation: 1 }).hash).toBe(results[1].hash);
    const turns = results.map((r) => r.turns).sort((a, b) => a - b);
    expect(turns[15]).toBeGreaterThan(5);
    expect(turns[15]).toBeLessThan(30);
    expect(results.reduce((t, r) => t + r.captures, 0)).toBeGreaterThan(30 * 6);
    expect(summarize(results)).toMatch(/kept the rules/);
    // Two nations alone fight over their border. (As calibrated, a developed base mostly holds against one full army, so Armour and Raiders alone rarely break through; the pacing rules of the bigger maps, PR 6, are what end such wars.)
    const duel = runCampaigns({ count: 10, prefix: 'd', seats: () => ({ cobalt: strategicAI, crimson: strategicAI, teal: passive }) });
    expect(duel.reduce((t, r) => t + r.captures, 0)).toBeGreaterThan(10 * 10);
  }, 30000);
});
