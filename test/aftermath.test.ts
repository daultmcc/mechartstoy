import { describe, expect, it } from 'vitest';
import { aftermath, BROKEN_ARMY, HEAT_PER_ARMY } from '../src/campaign/aftermath';
import { generateBattle } from '../src/campaign/generator';
import { BattleRequest, freshMemory, Nation } from '../src/campaign/province';
import { BattleReport, fightBattle } from '../src/campaign/report';
import { rollProvince } from '../src/campaign/roll';

const nations: Nation[] = [
  { id: 'a', name: 'Cobalt Accord', color: 0x3060c0, doctrine: 'armour', style: 'balanced', techs: [] },
  { id: 'b', name: 'Crimson Brigade', color: 0xc03030, doctrine: 'raiders', style: 'aggressive', techs: [] },
  { id: 'c', name: 'Ashen Mandate', color: 0x707070, doctrine: 'legion', style: 'cautious', techs: [] },
];

function request(over: Partial<BattleRequest> = {}): BattleRequest {
  return {
    province: { id: 'p1', name: 'Kestmark', seed: 'kestmark', band: 'temperate', features: [], development: 2, owner: 'a', capital: false, memory: freshMemory() },
    nations,
    turn: 7,
    attackers: [{ nation: 'b', strength: 5, committed: 1, from: 'east', supplied: true }],
    defender: { nation: 'a', strength: 4, committed: 1, from: null, supplied: true },
    reserve: 6,
    ...over,
  };
}

function report(over: Partial<BattleReport> = {}): BattleReport {
  return {
    winner: 'defender',
    how: 'withdrawal',
    minutes: 12.4,
    sides: [
      { spent: 3, kept: 1, withdrew: false },
      { spent: 5.5, kept: 1.5, withdrew: true },
    ],
    baseLost: 0.1,
    front: { angle: 90, offset: 0.2 },
    forts: [],
    towns: [{ ruined: 0.3, grudges: [1] }],
    supersLost: [],
    damBroken: false,
    ...over,
  };
}

describe('aftermath', () => {
  it('holds: the defender keeps the province, the attacker falls back, both pay what it cost them', () => {
    const req = request();
    const out = aftermath(req, report());
    expect(out.owner).toBe('a');
    expect(out.province.owner).toBe('a');
    expect(out.province.development).toBe(2);
    expect(out.armies).toEqual([
      { nation: 'b', role: 'attacker', strength: 1, fate: 'retreats' },
      { nation: 'a', role: 'defender', strength: 2, fate: 'holds' },
    ]);
    expect(out.reserveSpent).toBe(0);
    expect(out.research).toEqual({ a: 2, b: 1 });
    expect(out.lines[0]).toBe('Cobalt Accord held Kestmark: Crimson Brigade withdrew (12 min).');
    // The request is untouched.
    expect(req.province.memory.battles).toBe(0);
  });

  it('takes: a razed base changes hands two levels down, and a capital falls', () => {
    const req = request({ province: { ...request().province, development: 4, capital: true } });
    const out = aftermath(req, report({ winner: 'attackers', how: 'razed', sides: [{ spent: 6, kept: 0, withdrew: false }, { spent: 3, kept: 2, withdrew: false }], baseLost: 1 }));
    expect(out.owner).toBe('b');
    expect(out.previousOwner).toBe('a');
    expect(out.province.development).toBe(2);
    expect(out.province.capital).toBe(false);
    expect(out.capitalFell).toBe(true);
    expect(out.armies[0]).toEqual({ nation: 'b', role: 'attacker', strength: 4, fate: 'advances' });
    // The stationed army had 4 and the base spent 6 net: it's broken, and the reserve covers the other 2.
    expect(out.armies[1].fate).toBe('broken');
    expect(out.reserveSpent).toBe(2);
    expect(out.research).toEqual({ a: 1, b: 2 });
    expect(out.lines[0]).toContain('Crimson Brigade took Kestmark from Cobalt Accord (razed its base');
    expect(out.lines[0]).toContain('has lost its capital');
  });

  it('charges a battle with no army stationed to the reserve, overdraft and all', () => {
    const out = aftermath(request({ defender: null }), report({ sides: [{ spent: 9.5, kept: 0.5, withdrew: false }, { spent: 5, kept: 0.1, withdrew: true }] }));
    expect(out.reserveSpent).toBe(9);
    expect(out.armies).toHaveLength(1);
    expect(out.armies[0].fate).toBe('broken');
    expect(out.lines).toContain('Crimson Brigade lost its army there.');
  });

  it('gives a won province to the attacker with the most left, and a held but battered one drops a level', () => {
    const req = request({
      attackers: [
        { nation: 'b', strength: 3, committed: 0.5, from: 'east', supplied: true },
        { nation: 'c', strength: 6, committed: 1, from: 'north', supplied: true },
      ],
    });
    const sides = [{ spent: 5, kept: 0, withdrew: false }, { spent: 2, kept: 1, withdrew: false }, { spent: 3, kept: 2, withdrew: false }];
    const won = aftermath(req, report({ winner: 'attackers', how: 'timeLimit', sides }));
    expect(won.owner).toBe('c');
    expect(won.province.development).toBe(1);
    expect(won.armies.map((a) => a.fate)).toEqual(['advances', 'advances', 'broken']);
    const held = aftermath(req, report({ winner: 'defender', how: 'razed', sides, baseLost: 0.6 }));
    expect(held.owner).toBe('a');
    expect(held.province.development).toBe(1);
    // It held, but its army was spent to nothing: the base built on from the reserve.
    expect(held.armies.map((a) => a.fate)).toEqual(['retreats', 'retreats', 'broken']);
    expect(held.reserveSpent).toBe(1);
    expect(BROKEN_ARMY).toBeGreaterThan(0);
  });

  it('remembers the battle: heat, front, forts, ruined towns and grudges by nation, the first super to fall, a broken dam', () => {
    const req = request();
    req.province.memory.landmarks = [
      { name: 'the Cobalt Accord Titan', turn: 2 },
      { name: 'the Crimson Brigade Land-train', turn: 4 },
    ];
    req.province.memory.towns = [{ ruined: 0.1, grudges: ['c'] }];
    const out = aftermath(req, report({
      forts: Array.from({ length: 10 }, (_, i) => ({ kind: 'pillbox' as const, x: i / 20, z: 0, heading: 0 })),
      supersLost: [{ side: 0, name: 'Colossus', along: 0.3 }, { side: 1, name: 'Juggernaut', along: -0.2 }],
      damBroken: true,
    }));
    const m = out.province.memory;
    expect(m.battles).toBe(1);
    expect(m.lastTurn).toBe(7);
    // 2 + 4 armies lost.
    expect(m.heat).toBeCloseTo(6 * HEAT_PER_ARMY);
    expect(m.front).toEqual({ angle: 90, offset: 0.2 });
    expect(m.forts).toHaveLength(8);
    expect(m.towns).toEqual([{ ruined: 0.3, grudges: ['c', 'b'] }]);
    expect(m.landmarks).toEqual([
      { name: 'the Cobalt Accord Colossus', turn: 7, along: 0.3 },
      { name: 'the Cobalt Accord Titan', turn: 2 },
      { name: 'the Crimson Brigade Land-train', turn: 4 },
    ]);
    expect(m.changed.damBroken).toBe(true);
    expect(out.lines).toContain('The Cobalt Accord Colossus fell at Kestmark.');
    // Heat tops out at 1, and a broken dam is gone from the next battle there.
    const hot = aftermath({ ...req, province: { ...req.province, features: ['dam'], memory: { ...m, heat: 0.95 } } }, report());
    expect(hot.province.memory.heat).toBe(1);
    expect(generateBattle({ ...req, province: hot.province }).settings.map.traits).not.toContain('dam');
  });

  it('plays a real battle through: report, aftermath, and the province fights again with what it remembers', () => {
    const req = rollProvince('1');
    const { battle, report: r } = fightBattle(req);
    expect(r.sides).toHaveLength(battle.settings.factions.length);
    expect(r.winner).not.toBeNull();
    expect(r.sides.every((s) => s.spent > 0)).toBe(true);
    expect(r.towns).toHaveLength(battle.settings.map.towns);
    // The same request fights the same battle.
    expect(fightBattle(req).report).toEqual(r);

    const out = aftermath(req, r);
    expect(out.province.memory.battles).toBe(req.province.memory.battles + 1);
    expect(out.province.memory.heat).toBeGreaterThan(req.province.memory.heat);
    expect(out.lines.length).toBeGreaterThan(0);
    // Next turn's battle there carries the scars.
    const again = generateBattle({ ...req, province: out.province, turn: req.turn + 1 });
    expect(again.settings.map.scars?.heat).toBe(out.province.memory.heat);
    expect(again.settings.seed).toBe(battle.settings.seed);
  }, 120_000);
});
