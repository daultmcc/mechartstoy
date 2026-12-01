import { describe, expect, it } from 'vitest';
import { Faction, Health, Leaving, Rearguard, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { unitCost, withdraw } from '../src/game/pools';
import { stakeWeights, WEIGH_MOST } from '../src/game/sides';
import { capFor } from '../src/game/caps';
import { BattleSettings, defaultSettings } from '../src/game/settings';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

function settings(change?: (s: BattleSettings) => void): BattleSettings {
  const s = defaultSettings();
  s.mode = 'conquest';
  change?.(s);
  return s;
}

const where = (g: Game) =>
  [...g.world.query(Transform, Faction)].map((e) => [g.world.req(e, Faction).id, g.world.req(e, Transform).x.toFixed(3), g.world.req(e, Transform).z.toFixed(3)].join());

const unitsOf = (g: Game, f: number) => [...g.world.query(Unit, Faction)].filter((e) => g.world.req(e, Faction).id === f);

/** Step until `done` or `minutes` run out. */
function run(g: Game, minutes: number, done: () => boolean = () => g.outcome !== null): void {
  while (!done() && g.world.time < minutes * 60) g.step(1 / 30);
}

describe('strength and withdrawal', () => {
  it('leave a battle as it was with no pools or time limits', () => {
    const plain = new Game(7, { settings: settings() });
    const untracked = new Game(7, { settings: settings() });
    untracked.ctx.pools = undefined;
    for (let i = 0; i < 900; i++) {
      plain.step(1 / 30);
      untracked.step(1 / 30);
    }
    expect(where(plain)).toEqual(where(untracked));
  }, 60_000);

  it('charge what a side builds, not what it is given, and count back what survives', () => {
    const g = new Game(7, { settings: settings() });
    const pools = g.ctx.pools!;
    const opening = unitsOf(g, 0).reduce((s, e) => s + unitCost(g.ctx.units[g.world.req(e, Unit).def.id as never]), 0);
    expect(pools.sides[0].spent).toBeCloseTo(opening);
    // A drop is the player's gift.
    const base = g.field.baseSites[0];
    expect(g.spawnUnitAt('tank', 0, base.x, base.z, 3)).toBe(true);
    expect(pools.sides[0].spent).toBeCloseTo(opening);
    // Everyone fresh: all of it comes back (the drop doesn't count either way).
    expect(pools.report(g.world)[0].kept).toBeCloseTo(opening);
    const hurt = unitsOf(g, 0).find((e) => g.world.req(e, Unit).def.id !== 'tank' || pools.worth(g.world, e) > 0)!;
    const h = g.world.req(hurt, Health);
    h.hp = h.max / 2;
    expect(pools.report(g.world)[0].kept).toBeCloseTo(opening - unitCost(g.world.req(hurt, Unit).def) / 2);
    expect(unitCost(g.ctx.units.titan)).toBeGreaterThan(unitCost(g.ctx.units.trooper) * 8);
  });

  it('pull a camp out once its pool runs dry: a rearguard holds, the rest leave by the edge and come back', () => {
    const g = new Game(7, { settings: settings((s) => {
      s.factions[0].base = 'camp';
      s.factions[0].strength = 1;
    }) });
    let why: string | null = null;
    g.events.on('withdrawal', (e) => (why = e.why));
    run(g, 15, () => why !== null);
    expect(why).toBe('spent');
    expect(unitsOf(g, 0).some((e) => g.world.has(e, Rearguard))).toBe(true);
    expect(unitsOf(g, 0).some((e) => g.world.has(e, Leaving))).toBe(true);
    const pool = g.ctx.pools!.sides[0];
    expect(pool.spent).toBeGreaterThan(pool.size! * 1.1);
    run(g, 25);
    expect(g.outcome).toMatchObject({ winners: [1], how: 'withdrawal' });
    expect(pool.escaped).toBeGreaterThan(0);
    expect(pool.state).toBe('gone');
    // Its camp went up behind it.
    expect(unitsOf(g, 0).every((e) => g.world.has(e, Leaving))).toBe(true);
  }, 60_000);

  it('withdraw on orders, but only from a camp', () => {
    const g = new Game(7, { settings: settings((s) => (s.factions[1].base = 'lightCamp')) });
    g.step(1 / 30);
    expect(withdraw(g.world, g.ctx, 0, 'ordered')).toBe(false);
    g.withdraw(1);
    expect(g.ctx.pools!.sides[1].state).toBe('withdrawing');
    expect(g.ctx.pools!.sides[1].why).toBe('ordered');
    run(g, 10);
    expect(g.outcome).toMatchObject({ winners: [0], how: 'withdrawal' });
  }, 60_000);

  it('end a siege at its limit with the defenders holding, and any battle at the time limit with the stronger army', () => {
    const siege = new Game(7, { settings: settings((s) => {
      s.factions[0].base = 'camp';
      s.armies.siegeLimit = 2;
    }) });
    run(siege, 12);
    expect(siege.outcome).toMatchObject({ winners: [1], how: 'held' });
    expect(siege.ctx.pools!.sides[0].why).toBe('siege');

    const timed = new Game(7, { settings: settings((s) => (s.armies.timeLimit = 1)) });
    run(timed, 3);
    expect(timed.outcome?.how).toBe('timeLimit');
    expect(timed.outcome!.time).toBeCloseTo(60, 0);
  }, 60_000);

  it('keep pools and limits in the link', () => {
    const s = defaultSettings();
    expect([...settingsToParams(s).keys()].some((k) => k.startsWith('pool') || k === 'siegelen' || k === 'maxlen')).toBe(false);
    s.factions[1].strength = 2.5;
    s.armies.siegeLimit = 40;
    s.armies.timeLimit = 60;
    const back = settingsFromParams(new URLSearchParams(settingsToParams(s).toString()));
    expect(back.factions[1].strength).toBe(2.5);
    expect(back.factions[0].strength).toBeUndefined();
    expect(back.armies.siegeLimit).toBe(40);
    expect(back.armies.timeLimit).toBe(60);
    s.armies.weigh = 0.75;
    expect(settingsFromParams(new URLSearchParams(settingsToParams(s).toString())).armies.weigh).toBe(0.75);
    expect(settingsFromParams(new URLSearchParams('pool1=-3&pool2=junk')).factions.every((f) => f.strength === undefined)).toBe(true);
  });

  it("weigh each side's army by the strength it brings, within bounds, in place of the team boost", () => {
    expect(stakeWeights([3, 3], 1)).toEqual([1, 1]);
    expect(stakeWeights([3, undefined], 1)).toBeNull();
    expect(stakeWeights([3, 6], 0)).toBeNull();
    const [a, b] = stakeWeights([6, 3], 1)!;
    expect(a / b).toBeCloseTo(2, 5);
    expect(a * b).toBeCloseTo(1, 5);
    const [d, x, y] = stakeWeights([4, 3, 3], 1)!;
    expect((x + y) / d).toBeCloseTo(6 / 4, 5);
    const [big, small] = stakeWeights([20, 1], 1)!;
    expect(big).toBe(WEIGH_MOST);
    expect(small).toBe(1 / WEIGH_MOST);

    // On the field: bigger caps and opening for the bigger army, its pool still counted in ordinary armies.
    const stakes = (weigh: number) => settings((s) => ((s.factions[0].strength = 6), (s.factions[1].strength = 3), (s.armies.weigh = weigh)));
    const weighed = new Game(7, { settings: stakes(1) });
    const plain = new Game(7, { settings: stakes(0) });
    expect(capFor(weighed.ctx, 0, 'infantry')).toBeGreaterThan(capFor(plain.ctx, 0, 'infantry'));
    expect(capFor(weighed.ctx, 1, 'infantry')).toBeLessThan(capFor(plain.ctx, 1, 'infantry'));
    weighed.step(1 / 30);
    plain.step(1 / 30);
    const army = (g: Game, f: number) => g.ctx.pools!.armies[f];
    expect(army(weighed, 0) / army(plain, 0)).toBeCloseTo(1, 1);
    expect(unitsOf(weighed, 0).length).toBeGreaterThan(unitsOf(weighed, 1).length);
  }, 60_000);
});
