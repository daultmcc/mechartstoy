import { describe, expect, it } from 'vitest';
import { DOCTRINE_IDS } from '../src/game/doctrines';
import { mapShapes } from '../src/campaign/maps/cells';
import { generateMap, landTest } from '../src/campaign/maps/generate';
import { CAMPAIGN_MAPS } from '../src/campaign/maps';
import { LONG_COAST } from '../src/campaign/maps/longCoast';
import { LONG_COAST_SPEC } from '../src/campaign/maps/longCoastSpec';
import { MARCHES } from '../src/campaign/maps/marches';
import { proceduralSpec } from '../src/campaign/maps/procedural';
import type { CampaignMap } from '../src/campaign/maps/types';
import { newCampaign } from '../src/campaign/state';

/** Everything a playable map needs, as a list of what's wrong (empty when it's sound). */
function problems(m: CampaignMap): string[] {
  const out: string[] = [];
  const ids = new Set(m.provinces.map((p) => p.id));
  if (ids.size !== m.provinces.length) out.push('duplicate province ids');
  if (new Set(m.provinces.map((p) => p.name)).size !== m.provinces.length) out.push('duplicate province names');
  const next = new Map<string, Set<string>>([...ids].map((id) => [id, new Set()]));
  for (const [a, b] of m.links) {
    if (!ids.has(a) || !ids.has(b) || a === b) out.push(`bad link ${a}-${b}`);
    next.get(a)?.add(b);
    next.get(b)?.add(a);
  }
  // One map: every province reachable from every other.
  const seen = new Set([m.provinces[0].id]);
  const queue = [m.provinces[0].id];
  while (queue.length) for (const q of next.get(queue.shift()!) ?? []) if (!seen.has(q)) (seen.add(q), queue.push(q));
  if (seen.size !== ids.size) out.push(`${ids.size - seen.size} provinces cut off`);
  for (const n of m.nations) {
    const own = m.provinces.filter((p) => p.nation === n.id);
    if (own.filter((p) => p.capital).length !== 1) out.push(`${n.id} has ${own.filter((p) => p.capital).length} capitals`);
    if (own.length < 3 || own.length > 6) out.push(`${n.id} has ${own.length} provinces`);
    if (!DOCTRINE_IDS.includes(n.doctrine)) out.push(`${n.id} fights as unbuilt ${n.doctrine}`);
  }
  for (const p of m.provinces) if (!m.nations.some((n) => n.id === p.nation)) out.push(`${p.id} belongs to no nation`);
  if (m.land) {
    const onLand = landTest(m.land.blobs);
    for (const p of m.provinces) if (!onLand(p.x, p.y)) out.push(`${p.id} lies in the sea`);
  }
  return out;
}

describe('campaign maps', () => {
  it('every committed map is sound', () => {
    for (const m of Object.values(CAMPAIGN_MAPS)) expect(problems(m), m.id).toEqual([]);
  });

  it('the committed Long Coast and Marches are what the generator makes (run npm run genmap after changing it)', () => {
    expect(generateMap(LONG_COAST_SPEC)).toEqual(JSON.parse(JSON.stringify(LONG_COAST)));
    expect(generateMap(proceduralSpec('marches-1', { id: 'marches', name: 'The Marches', nations: 10, provinces: 50 }))).toEqual(JSON.parse(JSON.stringify(MARCHES)));
  });

  it('procedural maps are sound, the same for a seed and different between seeds', () => {
    const make = (seed: string) => generateMap(proceduralSpec(seed, { nations: 8, provinces: 40 }));
    for (const seed of ['a', 'b', 'c']) expect(problems(make(seed)), seed).toEqual([]);
    expect(make('a')).toEqual(make('a'));
    expect(make('a').provinces.map((p) => [p.x, p.y])).not.toEqual(make('b').provinces.map((p) => [p.x, p.y]));
  });

  it('starts a campaign on each map', () => {
    for (const id of Object.keys(CAMPAIGN_MAPS)) {
      const c = newCampaign(id, 'maps');
      expect(c.provinces.length).toBe(CAMPAIGN_MAPS[id].provinces.length);
      expect(c.nations.every((n) => n.capital)).toBe(true);
    }
  });

  it('shapes a province cell round each middle, edged by the provinces next to it', () => {
    expect(mapShapes(CAMPAIGN_MAPS.strait)).toBeNull();
    const s = mapShapes(MARCHES)!;
    expect(s.landPath.startsWith('M')).toBe(true);
    const linked = new Set(MARCHES.links.filter((l) => l[2] === 'land').flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
    for (const p of MARCHES.provinces) {
      const cell = s.cells.get(p.id)!;
      expect(cell.points.length).toBeGreaterThanOrEqual(3);
      const xs = cell.points.map((q) => q[0]);
      const ys = cell.points.map((q) => q[1]);
      expect(p.x).toBeGreaterThanOrEqual(Math.min(...xs));
      expect(p.x).toBeLessThanOrEqual(Math.max(...xs));
      expect(p.y).toBeGreaterThanOrEqual(Math.min(...ys));
      expect(p.y).toBeLessThanOrEqual(Math.max(...ys));
    }
    // Every land link is between provinces whose cells touch.
    const touching = new Set([...s.cells].flatMap(([id, cell]) => cell.edges.filter((e) => e.other).map((e) => `${id}|${e.other}`)));
    for (const key of linked) expect(touching.has(key), key).toBe(true);
  });
});
