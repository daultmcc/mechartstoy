import { describe, expect, it } from 'vitest';
import type { Rng } from '../src/core/rng';
import { checkOrders, Order } from '../src/campaign/orders';
import { quickResolve } from '../src/campaign/quick';
import type { BattleReport } from '../src/campaign/report';
import { attacksFor, borderBetween, Campaign, campaignHash, checkCampaign, linkBetween, neighbours, newCampaign, province, raiseArmy } from '../src/campaign/state';
import { DecisionMaker, INDUSTRY_BASE, INDUSTRY_PER_ARMY, passive, playTurn, reach, RESERVE_CAP, reserveCap, Resolver, runCampaign, upkeep } from '../src/campaign/turn';
import { TECH_IDS } from '../src/game/techs';

const army = (c: Campaign, nation: string, where: string) => c.armies.find((a) => a.nation === nation && a.province === where)!;
const scripted = (orders: Record<string, Order[]>): Record<string, DecisionMaker> => Object.fromEntries(['cobalt', 'crimson', 'teal'].map((n) => [n, () => orders[n] ?? []]));
/** A resolver that always gives the same result, for checking what the turn does with it. */
const fixed = (winner: 'attackers' | 'defender', spentShare = 0.5): Resolver => (req) => ({
  winner,
  how: 'razed',
  minutes: 10,
  sides: [
    { spent: (req.defender?.strength ?? 2) * (winner === 'defender' ? spentShare : 1), kept: 0, withdrew: false },
    ...req.attackers.map((a) => ({ spent: a.strength * (winner === 'attackers' ? spentShare : 1), kept: 0, withdrew: false })),
  ],
  baseLost: winner === 'attackers' ? 1 : 0,
  front: null,
  forts: [],
  towns: [],
  supersLost: [],
  damBroken: false,
  quick: true,
});

/** A seat that gives random legal-looking orders (and some illegal ones), to shake the engine. */
const wild: DecisionMaker = ({ nation, campaign: c }, rng: Rng) => {
  const orders: Order[] = [];
  const n = c.nations.find((x) => x.id === nation)!;
  for (const a of c.armies.filter((x) => x.nation === nation)) {
    const next = neighbours(c, a.province);
    const to = next[Math.floor(rng.next() * next.length)];
    const roll = rng.next();
    if (roll < 0.35) orders.push({ type: 'attack', army: a.id, to });
    else if (roll < 0.6) orders.push({ type: 'move', army: a.id, to });
    else if (roll < 0.7) orders.push({ type: 'stance', army: a.id, stance: (['hold', 'screen', 'evade'] as const)[Math.floor(rng.next() * 3)] });
  }
  const home = c.provinces.filter((p) => p.owner === nation);
  if (home.length && n.reserve >= 2) orders.push({ type: 'raise', province: home[Math.floor(rng.next() * home.length)].id, strength: 2 });
  if (n.research >= 3) orders.push({ type: 'research', tech: TECH_IDS[Math.floor(rng.next() * TECH_IDS.length)] });
  return orders;
};

describe('orders', () => {
  it('drops the ones that break the rules, and says why', () => {
    const c = newCampaign('strait', 'alpha');
    const border = army(c, 'cobalt', 'kestford');
    const capital = army(c, 'cobalt', 'vellmark');
    const { kept, dropped } = checkOrders(c, 'cobalt', [
      { type: 'attack', army: border.id, to: 'caelwold' },
      { type: 'attack', army: capital.id, to: 'thalgate' }, // not next door
      { type: 'move', army: border.id, to: 'ardreach' }, // already has orders
      { type: 'attack', army: army(c, 'crimson', 'thalgate').id, to: 'vellmark' }, // not our army
      { type: 'raise', province: 'morfen', strength: 2 }, // undeveloped
      { type: 'raise', province: 'vellmark', strength: 9 }, // not that much
      { type: 'raise', province: 'vellmark', strength: 3 },
      { type: 'raise', province: 'vellmark', strength: 2 }, // two armies there already
      { type: 'research', tech: 'frontPlates' }, // no points
      { type: 'stance', army: capital.id, stance: 'screen' },
      { type: 'nonsense' } as unknown as Order,
    ]);
    expect(kept.map((o) => o.type)).toEqual(['attack', 'raise', 'stance']);
    expect(dropped.map((d) => d.why)).toEqual([
      'not a neighbouring province',
      'that army already has orders',
      'no such army of ours',
      'not developed enough to raise an army',
      'not that much in reserve',
      'no room for another army there',
      'not enough research',
      'not an order',
    ]);
    // One attacked province a turn: a second army may join the first attack, not start another.
    raiseArmy(c, 'cobalt', 'ardreach', 2);
    const ard = army(c, 'cobalt', 'ardreach');
    expect(checkOrders(c, 'cobalt', [
      { type: 'attack', army: border.id, to: 'caelwold' },
      { type: 'attack', army: ard.id, to: 'brincrag' },
    ]).dropped.map((d) => d.why)).toEqual(['no attacks left this turn']);
    expect(checkOrders(c, 'cobalt', [{ type: 'move', army: ard.id, to: 'brincrag' }]).dropped.map((d) => d.why)).toEqual(['can only move into our own provinces']);
  });
});

describe('upkeep', () => {
  it('turns industry into reserve, reinforces supplied armies, cuts off the rest, fades heat and rebuilds', () => {
    // Industry in a straight line, to check the sums (industryPower has its own test).
    const c = newCampaign('strait', 'alpha', { industryPower: 1 });
    // Every Cobalt province borders Vellmark, so cut an army off by giving Cobalt Dunmere, across Crimson.
    province(c, 'dunmere').owner = 'cobalt';
    const lost = raiseArmy(c, 'cobalt', 'dunmere', 3);
    const k = province(c, 'kestford');
    k.development = 1;
    c.turn = 5;
    k.memory = { ...k.memory, battles: 1, lastTurn: 1, heat: 0.5 };
    expect([...reach(c, 'cobalt')].sort()).toEqual(['ardreach', 'kestford', 'morfen', 'vellmark']);
    const cobalt = c.nations.find((n) => n.id === 'cobalt')!;
    cobalt.industry = 5;
    upkeep(c, []);
    expect(lost.supplied).toBe(false);
    expect(lost.strength).toBe(3);
    expect(army(c, 'cobalt', 'vellmark').supplied).toBe(true);
    expect(army(c, 'cobalt', 'vellmark').strength).toBe(5);
    expect(army(c, 'cobalt', 'kestford').strength).toBe(4);
    // 5 left over + Vellmark 5 + Ardreach 3 + Kestford (development 1) 2 + rail 1 + Morfen 2 + Dunmere 2 = 20:
    // three armies into the reserve (5 to 8), 2 industry left, two of them sent out as reinforcements.
    expect(cobalt.reserve).toBe(6);
    expect(cobalt.industry).toBe(2);
    expect(k.memory.heat).toBe(0.4);
    expect(k.development).toBe(2);
  });

  it('names a new capital three turns after one falls, at half industry till then', () => {
    const c = newCampaign('strait', 'alpha');
    const cobalt = c.nations.find((n) => n.id === 'cobalt')!;
    province(c, 'vellmark').owner = 'crimson';
    province(c, 'vellmark').capital = false;
    cobalt.capital = null;
    cobalt.capitalFell = 1;
    c.armies = c.armies.filter((a) => a.province !== 'vellmark');
    upkeep(c, []);
    expect(cobalt.capital).toBeNull();
    expect(c.armies.filter((a) => a.nation === 'cobalt').every((a) => !a.supplied)).toBe(true);
    expect(cobalt.industry).toBe(4.5); // (Ardreach 3 + Kestford 3 + rail 1 + Morfen 2) / 2
    c.turn = 4;
    const lines: string[] = [];
    upkeep(c, lines);
    expect(cobalt.capital).not.toBeNull();
    expect(province(c, cobalt.capital!).capital).toBe(true);
    expect(lines.join()).toMatch(/new capital/);
    expect(checkCampaign(c)).toEqual([]);
  });
});

describe('a turn', () => {
  it('leaves the campaign it was given alone, and passive seats change only the upkeep', () => {
    const c = newCampaign('strait', 'alpha');
    const before = campaignHash(c);
    const next = playTurn(c, scripted({}));
    expect(campaignHash(c)).toBe(before);
    expect(next.turn).toBe(2);
    expect(next.provinces.map((p) => p.owner)).toEqual(c.provinces.map((p) => p.owner));
    expect(checkCampaign(next)).toEqual([]);
  });

  it('takes a province when the attack wins: the attacker advances, the defender is broken, the reserve pays', () => {
    // The aftermath's own rule for what a captured province loses (see captureLoss).
    const c = newCampaign('strait', 'alpha', { captureLoss: undefined });
    const crimson = army(c, 'crimson', 'caelwold');
    const next = playTurn(c, scripted({ crimson: [{ type: 'attack', army: crimson.id, to: 'kestford' }] }), fixed('attackers'));
    expect(province(next, 'kestford').owner).toBe('crimson');
    expect(province(next, 'kestford').development).toBe(0); // razed: 2 less 2
    const moved = next.armies.find((a) => a.id === crimson.id)!;
    expect(moved.province).toBe('kestford');
    expect(moved.cameFrom).toBe('caelwold');
    expect(moved.strength).toBe(2); // reinforced to 4 in upkeep, then half spent
    expect(next.armies.some((a) => a.nation === 'cobalt' && a.province === 'kestford')).toBe(false);
    expect(province(next, 'kestford').memory.battles).toBe(1);
    expect(next.log.at(-1)!.lines.join(' ')).toMatch(/Kestford/);
    expect(checkCampaign(next)).toEqual([]);
  });

  it('sends a beaten attacker back where it came from', () => {
    const c = newCampaign('strait', 'alpha');
    const crimson = army(c, 'crimson', 'caelwold');
    const next = playTurn(c, scripted({ crimson: [{ type: 'attack', army: crimson.id, to: 'kestford' }] }), (req, rng) => {
      const r = fixed('defender', 0.25)(req, rng);
      r.sides[1] = { spent: 2, kept: 1, withdrew: true };
      r.how = 'withdrawal';
      return r;
    });
    expect(province(next, 'kestford').owner).toBe('cobalt');
    const back = next.armies.find((a) => a.id === crimson.id)!;
    expect(back.province).toBe('caelwold');
    expect(back.strength).toBe(3); // 4 after upkeep, 2 spent, 1 kept
    expect(army(next, 'cobalt', 'kestford').strength).toBe(3);
  });

  it('turns two attacks on each other into one meeting engagement where the stronger was going', () => {
    const c = newCampaign('strait', 'alpha');
    const cobalt = army(c, 'cobalt', 'kestford');
    const crimson = army(c, 'crimson', 'caelwold');
    crimson.strength = 6;
    let seen: Parameters<Resolver>[0][] = [];
    const next = playTurn(
      c,
      scripted({ cobalt: [{ type: 'attack', army: cobalt.id, to: 'caelwold' }], crimson: [{ type: 'attack', army: crimson.id, to: 'kestford' }] }),
      (req, rng) => (seen.push(req), quickResolve(req, rng)),
    );
    expect(seen).toHaveLength(1);
    expect(seen[0].province.id).toBe('kestford');
    expect(seen[0].meeting).toBe(true);
    expect(seen[0].defender).toMatchObject({ nation: 'cobalt' });
    expect(checkCampaign(next)).toEqual([]);
    seen = [];
  });

  it('lets several attackers fight one battle together', () => {
    const c = newCampaign('strait', 'alpha');
    const crimson = army(c, 'crimson', 'caelwold');
    raiseArmy(c, 'teal', 'norbridge', 3);
    const teal = army(c, 'teal', 'norbridge');
    expect(linkBetween(c, 'norbridge', 'kestford')).toBe('land');
    expect(borderBetween(c, 'norbridge', 'kestford')).toBe('ridge');
    const seen: Parameters<Resolver>[0][] = [];
    playTurn(
      c,
      scripted({ crimson: [{ type: 'attack', army: crimson.id, to: 'kestford' }], teal: [{ type: 'attack', army: teal.id, to: 'kestford' }] }),
      (req, rng) => (seen.push(req), quickResolve(req, rng)),
    );
    expect(seen).toHaveLength(1);
    expect(seen[0].attackers.map((a) => a.nation)).toEqual(['crimson', 'teal']);
    // The ground is the border the first attacker crosses: Crimson's railway over open country, not Teal's mountain wall.
    expect(seen[0].border).toBe('open');
  });

  it('screens strike weaker enemies that move up next door, without taking ground; evaders fall back from a stronger attack', () => {
    const seen: Parameters<Resolver>[0][] = [];
    const watch: Resolver = (req, rng) => {
      seen.push(req);
      const r = fixed('attackers')(req, rng);
      r.sides[0] = { spent: 2, kept: 0, withdrew: false };
      return r;
    };
    // A move next door to nobody's screen: no battle.
    const c = newCampaign('strait', 'alpha');
    raiseArmy(c, 'teal', 'norbridge', 2).stance = 'screen';
    playTurn(c, scripted({ cobalt: [{ type: 'move', army: army(c, 'cobalt', 'vellmark').id, to: 'ardreach' }] }), watch);
    expect(seen).toHaveLength(0);
    // A screen weaker than the army moving up lets it be.
    playTurn(c, scripted({ cobalt: [{ type: 'move', army: army(c, 'cobalt', 'vellmark').id, to: 'kestford' }] }), watch);
    expect(seen).toHaveLength(0);
    // A stronger one strikes it, as a meeting engagement against that army alone, and throws it back the way it came.
    const c2 = newCampaign('strait', 'alpha');
    const screen = raiseArmy(c2, 'teal', 'norbridge', 6);
    screen.stance = 'screen';
    const mover = army(c2, 'cobalt', 'vellmark');
    const after = playTurn(c2, scripted({ cobalt: [{ type: 'move', army: mover.id, to: 'kestford' }] }), watch);
    expect(seen.map((r) => [r.province.id, r.meeting, r.attackers[0].nation, r.defender?.strength])).toEqual([['kestford', true, 'teal', 5]]);
    expect(province(after, 'kestford').owner).toBe('cobalt');
    expect(province(after, 'kestford').development).toBe(2);
    expect(after.armies.find((a) => a.id === mover.id)).toMatchObject({ province: 'vellmark', strength: 3 });
    expect(after.armies.find((a) => a.id === screen.id)?.province).toBe('norbridge');
    expect(after.log.at(-1)!.battles![0].strike).toBe(true);
    expect(checkCampaign(after)).toEqual([]);

    const c3 = newCampaign('strait', 'alpha');
    const k = army(c3, 'cobalt', 'kestford');
    k.stance = 'evade';
    army(c3, 'crimson', 'caelwold').strength = 6;
    const after3 = playTurn(c3, scripted({ crimson: [{ type: 'attack', army: army(c3, 'crimson', 'caelwold').id, to: 'kestford' }] }), fixed('attackers'));
    expect(after3.armies.find((a) => a.id === k.id)?.province).not.toBe('kestford');
    expect(after3.log.at(-1)!.lines.join(' ')).toMatch(/fell back from Kestford/);
  });

  it('merges armies crowded into one province', () => {
    const c = newCampaign('strait', 'alpha');
    raiseArmy(c, 'cobalt', 'vellmark', 2);
    const mover = army(c, 'cobalt', 'kestford');
    const next = playTurn(c, scripted({ cobalt: [{ type: 'move', army: mover.id, to: 'vellmark' }] }));
    const there = next.armies.filter((a) => a.nation === 'cobalt' && a.province === 'vellmark');
    expect(there).toHaveLength(2);
    expect(checkCampaign(next)).toEqual([]);
  });
});

describe('a campaign', () => {
  it('plays the same from the same seed, keeps its rules every turn and ends', () => {
    const seats = { cobalt: wild, crimson: wild, teal: wild };
    const play = (seed: string) => {
      let c = newCampaign('strait', seed);
      const hashes: string[] = [];
      while (!c.winner) {
        c = playTurn(c, seats);
        expect(checkCampaign(c)).toEqual([]);
        for (const a of c.armies) expect(province(c, a.province).owner).toBe(a.nation);
        hashes.push(campaignHash(c));
      }
      return { c, hashes };
    };
    for (const seed of ['alpha', 'beta', 'gamma', 'delta']) {
      const a = play(seed);
      expect(play(seed).hashes).toEqual(a.hashes);
      expect(a.c.turn).toBeLessThanOrEqual(a.c.settings.turnLimit + 1);
      expect(a.c.log.some((t) => t.lines.some((l) => /wins the war/.test(l)))).toBe(true);
    }
  });

  it('ends at the turn limit with nobody fighting', () => {
    const c = runCampaign(newCampaign('strait', 'alpha'), { cobalt: passive, crimson: passive, teal: passive });
    expect(c.turn).toBe(c.settings.turnLimit + 1);
    expect(c.winner).not.toBeNull();
    expect(campaignHash(runCampaign(c, {}))).toBe(campaignHash(c));
  });

  it('runs hundreds of quick campaigns in seconds', () => {
    const t0 = performance.now();
    for (let k = 0; k < 100; k++) runCampaign(newCampaign('strait', `s${k}`), { cobalt: wild, crimson: wild, teal: wild });
    expect(performance.now() - t0).toBeLessThan(20000);
  }, 30000);
});

// Kept so the report type stays in step with what the fixed resolver returns.
export type _R = BattleReport;

describe('pacing rules', () => {
  it('give a nation another attack a turn for every provincesPerAttack it holds', () => {
    const c = newCampaign('strait', 'alpha', { provincesPerAttack: 3 });
    expect(attacksFor(c, 'cobalt')).toBe(2); // 4 provinces
    for (const id of ['caelwold', 'dunmere']) province(c, id).owner = 'cobalt';
    expect(attacksFor(c, 'cobalt')).toBe(2);
    province(c, 'brincrag').owner = 'cobalt';
    expect(attacksFor(c, 'cobalt')).toBe(3);
    expect(attacksFor(newCampaign('strait', 'alpha', { provincesPerAttack: 0 }), 'cobalt')).toBe(1);
  });

  it('take captureLoss development from a province that changes hands', () => {
    const c = newCampaign('strait', 'alpha', { captureLoss: 1 });
    const crimson = army(c, 'crimson', 'caelwold');
    const next = playTurn(c, scripted({ crimson: [{ type: 'attack', army: crimson.id, to: 'kestford' }] }), fixed('attackers'));
    expect(province(next, 'kestford').owner).toBe('crimson');
    expect(province(next, 'kestford').development).toBe(1); // 2 less 1, however the base fell
  });

  it('wear down a besieged province, one with no neighbour of its own nation, to development 1', () => {
    for (const isolationLoss of [1, 0]) {
      const c = newCampaign('strait', 'alpha', { isolationLoss });
      const d = province(c, 'dunmere');
      d.owner = 'cobalt';
      d.development = 3;
      d.home = 3;
      upkeep(c, []);
      expect(d.development).toBe(isolationLoss ? 2 : 3);
      upkeep(c, []);
      upkeep(c, []);
      expect(d.development).toBe(isolationLoss ? 1 : 3);
      // Kestford has Cobalt neighbours: never besieged.
      expect(province(c, 'kestford').development).toBe(2);
    }
  });

  it('make a nation down to its capitulate share give up what it has left', () => {
    const c = newCampaign('strait', 'alpha', { capitulate: 0.5 });
    for (const id of ['vellmark', 'ardreach']) province(c, id).owner = 'crimson';
    province(c, 'vellmark').capital = false;
    c.armies = c.armies.filter((a) => !['vellmark', 'ardreach'].includes(a.province));
    const next = playTurn(c, Object.fromEntries(c.nations.map((n) => [n.id, passive])), fixed('defender'));
    const cobalt = next.nations.find((n) => n.id === 'cobalt')!;
    // Kestford and Morfen, half of what it began with, go to Crimson, which holds the old capital; its armies there disband.
    const crimsonArmies = c.armies.filter((a) => a.nation === 'crimson').length;
    expect(next.provinces.filter((p) => p.owner === 'cobalt')).toEqual([]);
    expect(province(next, 'kestford').owner).toBe('crimson');
    expect(next.armies.filter((a) => a.nation === 'cobalt')).toEqual([]);
    expect(next.armies.filter((a) => a.nation === 'crimson')).toHaveLength(crimsonArmies);
    expect(cobalt.reserve).toBe(0);
    expect(cobalt.out).toBe(true);
    expect(next.log.at(-1)!.lines.join(' ')).toMatch(/Cobalt Accord capitulated to Crimson Brigade, giving up Kestford, Morfen/);
    expect(checkCampaign(next)).toEqual([]);
    // Holding three of four, it fights on.
    const d = newCampaign('strait', 'alpha', { capitulate: 0.5 });
    province(d, 'ardreach').owner = 'crimson';
    d.armies = d.armies.filter((a) => a.province !== 'ardreach');
    expect(playTurn(d, Object.fromEntries(d.nations.map((n) => [n.id, passive])), fixed('defender')).provinces.filter((p) => p.owner === 'cobalt')).toHaveLength(3);
  });

  it('let an empire bank more reserve, one army per province past RESERVE_CAP', () => {
    const c = newCampaign('strait', 'alpha', { reservePerProvince: 1 });
    expect(reserveCap(c, 'cobalt')).toBe(RESERVE_CAP);
    for (const p of c.provinces) p.owner = 'cobalt';
    expect(reserveCap(c, 'cobalt')).toBe(12);
    const cobalt = c.nations.find((n) => n.id === 'cobalt')!;
    cobalt.reserve = 10;
    cobalt.industry = 30;
    c.armies = []; // nothing to reinforce, so the reserve shows the cap
    upkeep(c, []);
    expect(cobalt.reserve).toBe(12);
    expect(reserveCap(newCampaign('strait', 'alpha', { reservePerProvince: 0 }), 'cobalt')).toBe(RESERVE_CAP);
  });

  it('bend industry past INDUSTRY_BASE with industryPower, leaving a small nation alone', () => {
    const turnOf = (industryPower: number, provinces: string[]) => {
      const c = newCampaign('strait', 'alpha', { industryPower, reservePerProvince: 10 });
      for (const id of provinces) province(c, id).owner = 'cobalt';
      c.armies = [];
      const cobalt = c.nations.find((n) => n.id === 'cobalt')!;
      cobalt.reserve = 0;
      upkeep(c, []);
      return cobalt.reserve * INDUSTRY_PER_ARMY + cobalt.industry;
    };
    const bent = (raw: number) => (raw <= INDUSTRY_BASE ? raw : INDUSTRY_BASE * Math.pow(raw / INDUSTRY_BASE, 0.85));
    // A nation's own four provinces: Vellmark 5, Ardreach 3, Kestford 3 + rail 1, Morfen 2.
    expect(turnOf(1, [])).toBeCloseTo(14, 1);
    expect(turnOf(0.85, [])).toBeCloseTo(bent(14), 1);
    // With Crimson's land too (Thalgate 5, Brincrag 3, Caelwold 3 + rail + oil, Dunmere 2): 29 in a straight line, about 25 bent.
    const crimson = ['thalgate', 'brincrag', 'caelwold', 'dunmere'];
    expect(turnOf(1, crimson)).toBeCloseTo(29, 1);
    expect(turnOf(0.85, crimson)).toBeCloseTo(bent(29), 1);
    // Past the base, each extra point of industry counts for less than one.
    expect(bent(30) - bent(29)).toBeLessThan(0.9);
  });
});
