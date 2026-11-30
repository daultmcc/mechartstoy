import { describe, expect, it } from 'vitest';
import { Mover, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';

describe('escorts for mobile factories', () => {
  it('keep a couple of vehicles round a Nomad crawler on the move, and never make a crawler a guard', () => {
    const s = defaultSettings();
    s.mode = 'conquest';
    s.factions[0].doctrine = 'nomad';
    s.factions[1].doctrine = 'armour';
    const g = new Game(3, { settings: s });
    let guarded = 0;
    while (g.world.time < 12 * 60 && !g.outcome) {
      for (let i = 0; i < 150; i++) g.step(1 / 30);
      for (const e of g.world.query(Unit, Mover)) {
        const job = g.ctx.commander.roles.jobFor(e);
        if (job?.kind !== 'escort') continue;
        expect(g.world.req(e, Unit).def.deploys).toBeUndefined();
        if (job.lead !== null && g.world.isAlive(job.lead) && g.world.req(job.lead, Unit).def.deploys) guarded++;
      }
    }
    expect(guarded).toBeGreaterThan(0);
  }, 300_000);
});
