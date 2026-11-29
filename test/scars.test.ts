import { describe, expect, it } from 'vitest';
import { Building, Rubble, Townsfolk } from '../src/game/components';
import { Game } from '../src/game/game';
import { BattleSettings, defaultSettings } from '../src/game/settings';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';
import { cleanScars, frontAxis, OLD_FIELD_HEAT, Scars } from '../src/world/scars';

function withScars(scars: Scars | undefined, seed = 7, change?: (s: BattleSettings) => void): Game {
  const s = defaultSettings();
  s.mode = 'conquest';
  if (scars) s.map.scars = scars;
  change?.(s);
  return new Game(seed, { settings: s });
}

const earth = (g: Game) => {
  const code = g.field.ground;
  let n = 0;
  for (let k = 0; k < code.length; k++) if (g.field.groundAt(g.field.bounds.minX + ((k % g.field.config.cols) + 0.5) * g.field.config.cellSize, g.field.bounds.minZ + (Math.floor(k / g.field.config.cols) + 0.5) * g.field.config.cellSize).id === 'earth') n++;
  return n;
};
const relics = (g: Game, id: string) => g.field.traits.relics.filter((r) => r.building === id).length;

describe('province memory on the map', () => {
  it('leave a map as it was with nothing to remember', () => {
    const plain = withScars(undefined);
    const quiet = withScars({ heat: 0 });
    expect([...quiet.field.heights]).toEqual([...plain.field.heights]);
    expect(quiet.field.traits.relics).toEqual(plain.field.traits.relics);
  });

  it('scar the front more the hotter it has been, with an old battlefield only when hot', () => {
    const plain = withScars(undefined);
    const low = withScars({ heat: 0.25 });
    const high = withScars({ heat: 0.95 });
    expect(earth(low)).toBeGreaterThan(earth(plain));
    expect(earth(high)).toBeGreaterThan(earth(low));
    expect(relics(low, 'oldHulk')).toBe(relics(plain, 'oldHulk'));
    expect(relics(high, 'oldHulk')).toBeGreaterThan(relics(plain, 'oldHulk') + 2);
    expect(OLD_FIELD_HEAT).toBeGreaterThan(0.25);
    // Along the front: the hulks lie nearer the axis than the bases do.
    const axis = frontAxis(high.field, { heat: 0.95 });
    const off = (x: number, z: number) => Math.abs((x - axis.cx) * -axis.uz + (z - axis.cz) * axis.ux);
    const hulks = high.field.traits.relics.filter((r) => r.building === 'oldHulk');
    const mean = hulks.reduce((s, r) => s + off(r.x, r.z), 0) / hulks.length;
    expect(mean).toBeLessThan(Math.min(...high.field.baseSites.map((b) => off(b.x, b.z))) * 0.6);
  });

  it('put back old forts near where they stood, and named hulks as landmarks', () => {
    const g = withScars({ heat: 0.3, forts: [{ kind: 'pillbox', x: -0.15, z: -0.35 }, { kind: 'wall', x: 0.12, z: 0.45, heading: 90 }], landmarks: [{ name: 'the Kestrel' }] }, 7);
    const b = g.field.bounds;
    const at = (fx: number, fz: number) => ({ x: (b.minX + b.maxX) / 2 + fx * ((b.maxX - b.minX) / 2), z: (b.minZ + b.maxZ) / 2 + fz * ((b.maxZ - b.minZ) / 2) });
    const box = g.field.traits.relics.find((r) => r.building === 'pillbox')!;
    const want = at(-0.15, -0.35);
    // (It stood where a town is now: it's moved to the town's edge.)
    expect(Math.hypot(box.x - want.x, box.z - want.z)).toBeLessThan(27);
    expect(relics(g, 'oldWall')).toBeGreaterThan(0);
    expect(g.field.traits.landmarks.map((m) => m.name)).toEqual(['the Kestrel']);
    expect(relics(g, 'landmarkHulk')).toBe(1);
    // Picked clean: it's not a crashed hulk, so no scrap is kept round it.
    expect(relics(g, 'crashedHulk')).toBe(0);
  });

  it('start a town in its remembered ruins, with its grudges', () => {
    const plain = withScars(undefined);
    const g = withScars({ heat: 0, towns: [{ ruined: 0.5, grudges: [1] }] });
    const ruins = [...g.world.query(Rubble)].length;
    const homes = [...plain.world.query(Building)].length - [...g.world.query(Building)].length;
    expect(ruins).toBeGreaterThan(0);
    expect(homes).toBe(ruins);
    g.step(1 / 30);
    expect(g.ctx.towns.towns[0].grudges).toEqual([1]);
    const folk = [...g.world.query(Townsfolk)].map((e) => g.world.req(e, Townsfolk).role);
    expect(folk).toContain('militia');
    expect(folk).not.toContain('civilian');
  });

  it('keep scars in the link, and make sense of junk', () => {
    const s = defaultSettings();
    expect(settingsToParams(s).has('mem')).toBe(false);
    s.map.scars = { heat: 0.7, front: { angle: 80, offset: 0.1 }, forts: [{ kind: 'trench', x: 0.2, z: -0.1, heading: 45 }], towns: [{ ruined: 0.4, grudges: [0] }], landmarks: [{ name: 'the Kestrel', along: 0.3 }] };
    expect(settingsFromParams(new URLSearchParams(settingsToParams(s).toString())).map.scars).toEqual(s.map.scars);
    expect(settingsFromParams(new URLSearchParams('mem=nonsense')).map.scars).toBeUndefined();
    expect(cleanScars({ heat: 3, forts: [{ kind: 'moat', x: 0, z: 0 }], landmarks: [{ name: '' }] })).toEqual({ heat: 1 });
  });
});
