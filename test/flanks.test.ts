import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';

describe('the reserve and the flank ping', () => {
  it('holds back a share of the attack and sends it round the side of the fight once the push meets the enemy', () => {
    const s = defaultSettings();
    s.mode = 'conquest';
    const g = new Game(7, { settings: s });
    const pings: { faction: number; raid: boolean }[] = [];
    g.ctx.events.on('flank', (e) => pings.push(e));
    let held = 0;
    while (g.world.time < 8 * 60 && !g.outcome) {
      for (let i = 0; i < 60; i++) g.step(1 / 30);
      for (const f of g.ctx.commander.flanks.flanks) {
        held++;
        // A reserve, not the attack: only some of the side's squads.
        const squads = new Set(g.ctx.commander.flanks.flanks.filter((x) => x.side === f.side).flatMap((x) => x.squads));
        expect(squads.size).toBeLessThan(8);
        expect(g.ctx.offensive.attacking(f.side, g.world.time)).toBe(true);
      }
    }
    expect(held).toBeGreaterThan(0);
    expect(pings.length).toBeGreaterThan(0);
  }, 300_000);

  it('holds nothing back with the setting off', () => {
    const s = defaultSettings();
    s.mode = 'conquest';
    s.armies.reserve = false;
    const g = new Game(7, { settings: s });
    while (g.world.time < 4 * 60 && !g.outcome) {
      for (let i = 0; i < 60; i++) g.step(1 / 30);
      expect(g.ctx.commander.flanks.flanks).toEqual([]);
    }
  }, 300_000);
});
