import { describe, expect, it } from 'vitest';
import { strategicAI } from '../src/campaign/ai';
import { checkOrders, TECH_COST, techCost } from '../src/campaign/orders';
import { newCampaign } from '../src/campaign/state';
import { playTurn } from '../src/campaign/turn';
import { BASE_TECH_IDS, openTechs, sideMods, TECH_IDS, TECHS } from '../src/game/techs';
import { UNIT_DEFS } from '../src/game/units';

describe('the stand-in tech ladder', () => {
  it('has four common techs and four lines of five tiers, each tier after the last', () => {
    expect(TECH_IDS).toHaveLength(24);
    expect(BASE_TECH_IDS).toEqual(['vehicleLines1', 'frontPlates', 'fasterReload', 'infantryCap1']);
    expect(TECHS.hulls3.requires).toBe('hulls2');
    expect(TECHS.hulls1.requires).toBeUndefined();
    expect(openTechs([])).toEqual([...BASE_TECH_IDS, 'hulls1', 'drill1', 'works1', 'muster1']);
    expect(openTechs(['hulls1', 'hulls2'])).toContain('hulls3');
    expect(openTechs(['hulls1', 'hulls2'])).not.toContain('hulls4');
  });

  it('stacks in battle: two tiers of hulls is two steps of hp', () => {
    const [mods] = sideMods(UNIT_DEFS, [{ techs: ['hulls1', 'hulls2'] }]);
    // Each patch rounds hp to whole points.
    const hp = UNIT_DEFS.trooper.hp;
    expect(mods!.units.trooper.hp).toBe(Math.round(Math.round(hp * 1.04) * 1.04));
    expect(mods!.units.trooper.hp).toBeGreaterThan(hp);
  });

  it('costs more for each tech held, and wants the tier before', () => {
    expect(techCost(0)).toBe(TECH_COST);
    expect(techCost(5)).toBeGreaterThan(techCost(4));
    const c = newCampaign('strait', 'ladder');
    const n = c.nations.find((x) => x.id === 'cobalt')!;
    n.research = techCost(0) + techCost(1);
    const { kept, dropped } = checkOrders(c, 'cobalt', [
      { type: 'research', tech: 'drill2' },
      { type: 'research', tech: 'drill1' },
      { type: 'research', tech: 'drill2' },
      { type: 'research', tech: 'hulls1' },
    ]);
    expect(kept.map((o) => (o.type === 'research' ? o.tech : ''))).toEqual(['drill1', 'drill2']);
    expect(dropped.map((d) => d.why)).toEqual(['needs Gunnery drill I first', 'not enough research']);
  });

  it('keeps research paying off: nobody has the whole ladder ten turns in', () => {
    let c = newCampaign('strait', 'ladder');
    const seats = Object.fromEntries(c.nations.map((x) => [x.id, strategicAI]));
    for (let t = 0; t < 10 && !c.winner; t++) c = playTurn(c, seats);
    for (const n of c.nations) {
      expect(n.techs.length).toBeLessThan(TECH_IDS.length);
      for (const t of n.techs) if (TECHS[t].requires) expect(n.techs).toContain(TECHS[t].requires);
    }
  });
});
