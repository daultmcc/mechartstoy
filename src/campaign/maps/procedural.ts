import * as D from '../../core/dmath';
import { hashSeed, Rng } from '../../core/rng';
import { STYLE_IDS } from '../../game/commander/advice';
import { DOCTRINE_IDS, DoctrineId } from '../../game/doctrines';
import { FACTIONS } from '../../game/factions';
import type { TerrainBand } from '../province';
import { landTest, MapSpec, NationSpec } from './generate';
import type { LandBlob } from './types';

/*
 * A campaign map from a seed (campaign plan, PR 6): a coastline, nations
 * spread over it with built doctrines only, and provinces cut by
 * generate.ts. The Marches, the medium map, is one of these, committed;
 * later the campaign menu can offer fresh ones.
 */

/** Each built doctrine's home ground (the continent page's table). */
export const HOME_BAND: Record<DoctrineId, TerrainBand> = {
  armour: 'temperate',
  raiders: 'desert',
  legion: 'temperate',
  bastion: 'highland',
  talon: 'highland',
  skyline: 'temperate',
  tidewater: 'coast',
  firestorm: 'city',
  aegis: 'highland',
  rime: 'frost',
  sabre: 'highland',
  cipher: 'city',
  veil: 'forest',
  zenith: 'highland',
  hive: 'scrap',
  nomad: 'desert',
  antiquity: 'ruins',
  tin: 'city',
  mirage: 'desert',
  verdant: 'forest',
  lodestar: 'scrap',
  leviathan: 'scrap',
  bastionSpider: 'highland',
};

export interface ProceduralOptions {
  id?: string;
  name?: string;
  nations: number;
  provinces: number;
}

export function proceduralSpec(seed: string, opts: ProceduralOptions): MapSpec {
  const rng = new Rng(hashSeed(`procedural:${seed}`));
  const width = 100;
  const height = 70;
  const land: LandBlob[] = [{ kind: 'blob', cx: 50 + rng.range(-3, 3), cy: 35 + rng.range(-2, 2), rx: rng.range(40, 46), ry: rng.range(26, 30), p: rng.range(2.2, 3), seed: rng.int(1, 999), amp: rng.range(0.06, 0.1) }];
  // An inland sea or bay now and then, and an island or two.
  if (rng.chance(0.4)) land.push({ kind: 'hole', cx: rng.range(35, 65), cy: rng.range(25, 45), rx: rng.range(6, 10), ry: rng.range(4, 7), p: 2, seed: rng.int(1, 999), amp: 0.12 });
  for (let n = rng.int(0, 2); n > 0; n--) land.push({ kind: 'blob', cx: rng.range(20, 80), cy: rng.chance(0.5) ? rng.range(62, 66) : rng.range(4, 8), rx: rng.range(4, 7), ry: rng.range(2, 3.2), p: 2, seed: rng.int(1, 999), amp: 0.15 });
  const onLand = landTest(land);

  // Nation seats: best-candidate sampling, so they spread out over the land.
  const seats: [number, number][] = [];
  while (seats.length < opts.nations) {
    let best: [number, number] | null = null;
    let bestD = -1;
    for (let k = 0; k < 30; k++) {
      const x = rng.range(6, width - 6);
      const y = rng.range(6, height - 6);
      if (!onLand(x, y)) continue;
      const d = Math.min(Infinity, ...seats.map((s) => D.hypot(s[0] - x, s[1] - y)));
      if (d > bestD) {
        bestD = d;
        best = [x, y];
      }
    }
    if (best) seats.push(best);
  }
  // Doctrines: a shuffled pick of the built ones; cold ones to the west and coastal ones nearest the sea, roughly.
  const doctrines = shuffle(rng, [...DOCTRINE_IDS]).slice(0, opts.nations);
  const coastDist = (s: [number, number]) => {
    for (let r = 1; r < 40; r++) for (let a = 0; a < 12; a++) if (!onLand(s[0] + r * D.cos((a * Math.PI) / 6), s[1] + r * D.sin((a * Math.PI) / 6))) return r;
    return 40;
  };
  const order = [...seats.keys()];
  const placed = new Map<number, DoctrineId>();
  const take = (d: DoctrineId, score: (s: [number, number]) => number) => {
    const free = order.filter((i) => !placed.has(i));
    placed.set(free.sort((a, b) => score(seats[a]) - score(seats[b]))[0], d);
  };
  for (const d of doctrines.filter((d) => HOME_BAND[d] === 'frost')) take(d, (s) => s[0]);
  for (const d of doctrines.filter((d) => HOME_BAND[d] === 'coast')) take(d, coastDist);
  for (const d of doctrines.filter((d) => HOME_BAND[d] === 'desert')) take(d, (s) => -s[0]);
  // The rest anywhere: a draw per seat, made before sorting (a random comparator calls the stream as often as
  // the engine's sort compares, which differs between Node versions, so the map came out different on Windows).
  const lots = new Map(order.map((i) => [i, rng.next()]));
  for (const d of doctrines.filter((d) => !['frost', 'coast', 'desert'].includes(HOME_BAND[d]))) take(d, (s) => lots.get(seats.indexOf(s))!);
  const nations: NationSpec[] = [...placed].map(([i, d]) => {
    const f = FACTIONS[DOCTRINE_IDS.indexOf(d)];
    return { id: d, name: f.name, color: f.primary, doctrine: d, style: STYLE_IDS[rng.int(0, STYLE_IDS.length - 1)], band: HOME_BAND[d], x: seats[i][0], y: seats[i][1] };
  });
  // Two railways between far-apart nations, and a few rivers.
  const far = (a: NationSpec) => nations.reduce((b, n) => (D.hypot(n.x - a.x, n.y - a.y) > D.hypot(b.x - a.x, b.y - a.y) ? n : b), a);
  const west = nations.reduce((a, n) => (n.x < a.x ? n : a));
  const north = nations.reduce((a, n) => (n.y < a.y ? n : a));
  const rail: [string, string][] = [[west.id, far(west).id]];
  if (north.id !== west.id && far(north).id !== west.id) rail.push([north.id, far(north).id]);
  return {
    id: opts.id ?? `gen-${seed}`,
    name: opts.name ?? 'A new land',
    seed,
    width,
    height,
    land,
    nations,
    provinces: opts.provinces,
    rail,
    rivers: Math.round(opts.provinces / 25),
    // About 60 turns to win half of a 50-province map (campaign sims, PR 6): room to finish.
    ...(opts.provinces > 30 ? { settings: { turnLimit: 90 } } : {}),
  };
}

function shuffle<T>(rng: Rng, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
