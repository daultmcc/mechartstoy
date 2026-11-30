import * as D from '../../core/dmath';
import { hashSeed, Rng } from '../../core/rng';
import type { DoctrineId } from '../../game/doctrines';
import type { Style } from '../../game/commander/advice';
import type { Development, ProvinceFeature, TerrainBand } from '../province';
import type { CampaignMap, LandBlob, LinkKind, MapProvince } from './types';
import { assignBorders, BorderKind } from '../borders';

/*
 * Campaign maps from a description (campaign plan, PR 6): a coastline,
 * where each nation sits, and how many provinces to cut. The Long Coast is
 * made this way once and committed (maps/longCoast.ts), so it stays fixed
 * between runs; procedural maps (procedural.ts) are made the same way from a
 * seed.
 *
 * 1. The land is a few smooth blobs (the continent page's shapes).
 * 2. A fine grid of points on land goes to the nearest nation's seed: that
 *    is the nation's territory.
 * 3. Each nation's points are split into provinces by k-means (Lloyd
 *    relaxation), so provinces come out even and compact. Then every point
 *    goes to its nearest province centre, so provinces are exactly the
 *    Voronoi cells of their centres, clipped to the land (which is how the
 *    map screen draws them).
 * 4. Provinces whose points touch are joined over land; coastal provinces
 *    across a narrow stretch of water are joined by sea.
 * 5. Capitals, development, terrain bands (bleeding over borders), rail
 *    corridors, rivers, passes and features by band.
 */

export interface NationSpec {
  id: string;
  name: string;
  color: number;
  doctrine: DoctrineId;
  style: Style;
  /** The nation's home ground. */
  band: TerrainBand;
  /** Where its heartland lies, in map units. */
  x: number;
  y: number;
  /** Provinces to cut its land into (by default, its share of the land). */
  provinces?: number;
  /** The doctrine it really has, if it isn't in the game yet and borrows `doctrine` meanwhile. */
  standIn?: string;
}

export interface MapSpec {
  id: string;
  name: string;
  seed: string;
  width: number;
  height: number;
  land: LandBlob[];
  nations: NationSpec[];
  /** Provinces in all, shared out by land area (nations that set their own count keep it). */
  provinces: number;
  /** Railways: each runs between two nations' capitals. */
  rail?: [string, string][];
  /** How many rivers to run down to the sea. */
  rivers?: number;
  settings?: CampaignMap['settings'];
}

/** Grid spacing, in map units. */
const STEP = 0.5;
/** Fewest and most provinces per nation, when shared out by area. */
const MIN_PROVINCES = 3;
const MAX_PROVINCES = 6;
/** How far a sea link may reach, in map units, and how much of the way must be water. */
const SEA_REACH = 11;
const SEA_SHARE = 0.3;
/** Grid points two provinces must share along their border to count as neighbours (no corner touches). */
const MIN_BORDER = 3;
/** Chance a border province takes a neighbouring nation's band. */
const BLEED = 0.3;

const BAND_FEATURES: Partial<Record<TerrainBand, [ProvinceFeature, number][]>> = {
  frost: [['frozen', 0.35]],
  forest: [['grove', 0.3]],
  temperate: [['dam', 0.06], ['fort', 0.06]],
  desert: [['oil', 0.22], ['ruins', 0.12]],
  coast: [['tidal', 0.2], ['landing', 0.2]],
  highland: [['geysers', 0.1], ['dam', 0.08], ['fort', 0.08]],
  scrap: [['hulk', 0.4], ['oil', 0.1]],
  city: [['fort', 0.1]],
  ruins: [['ruins', 0.5]],
};

const FIRST = ['Vell', 'Ard', 'Kest', 'Mor', 'Thal', 'Brin', 'Cael', 'Dun', 'Esk', 'Gar', 'Hollow', 'Iron', 'Lark', 'Nor', 'Rook', 'Sall', 'Tarn', 'Wyn', 'Ash', 'Bram', 'Cor', 'Dray', 'Elm', 'Fal', 'Glen', 'Hart', 'Ives', 'Kil', 'Lin', 'Mar', 'Oak', 'Pen', 'Quarr', 'Raven', 'Stan', 'Tor', 'Ul', 'Vey', 'Wold', 'Yar'];
const LAST = ['mark', 'reach', 'ford', 'moor', 'vale', 'hold', 'gate', 'fen', 'crag', 'wold', 'march', 'stead', 'mere', 'down', 'by', 'wick', 'ton', 'haven', 'combe', 'ridge', 'well', 'ness'];

// ---- Land ------------------------------------------------------------------

function blobRng(seed: number) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/** A blob's outline: a superellipse with a few waves on it (the continent page's shapes, point for point). */
export function blobRing(b: LandBlob, points = 180): [number, number][] {
  const r = blobRng(b.seed);
  const waves: [number, number, number][] = [];
  for (let k = 2; k <= 7; k++) waves.push([k, r() * Math.PI * 2, (b.amp * (0.4 + r())) / (k * 0.45)]);
  const out: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    const t = (i / points) * Math.PI * 2;
    const c = D.cos(t);
    const s = D.sin(t);
    const base = D.pow(D.pow(Math.abs(c), b.p) + D.pow(Math.abs(s), b.p), -1 / b.p);
    let m = 1;
    for (const [k, ph, a] of waves) m += a * D.sin(k * t + ph);
    out.push([b.cx + b.rx * base * m * c, b.cy + b.ry * base * m * s]);
  }
  return out;
}

function inPoly(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Whether a point is on land: inside an odd number of the blobs' outlines (so a hole cuts a lake or a sea). */
export function landTest(land: LandBlob[]): (x: number, y: number) => boolean {
  const rings = land.map((b) => blobRing(b));
  return (x, y) => rings.reduce((n, r) => n + (inPoly(x, y, r) ? 1 : 0), 0) % 2 === 1;
}

// ---- The map -----------------------------------------------------------------

export function generateMap(spec: MapSpec): CampaignMap {
  const rng = new Rng(hashSeed(`map:${spec.id}:${spec.seed}`));
  const onLand = landTest(spec.land);
  const cols = Math.floor(spec.width / STEP);
  const rows = Math.floor(spec.height / STEP);
  const idx = (i: number, j: number) => j * cols + i;
  const px = (i: number) => (i + 0.5) * STEP;
  const py = (j: number) => (j + 0.5) * STEP;
  const land = new Uint8Array(cols * rows);
  const cells: number[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      if (onLand(px(i), py(j))) {
        land[idx(i, j)] = 1;
        cells.push(idx(i, j));
      }

  // 2. Territory: nearest nation seed.
  const nations = spec.nations;
  const owner = new Int16Array(cols * rows).fill(-1);
  const terr: number[][] = nations.map(() => []);
  for (const k of cells) {
    const x = px(k % cols);
    const y = py(Math.floor(k / cols));
    let best = 0;
    let bestD = Infinity;
    nations.forEach((n, i) => {
      const d = sq(n.x - x) + sq(n.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    owner[k] = best;
    terr[best].push(k);
  }

  // 3. Provinces per nation, by k-means.
  const fixed = nations.reduce((t, n) => t + (n.provinces ?? 0), 0);
  const freeArea = terr.reduce((t, c, i) => t + (nations[i].provinces ? 0 : c.length), 0);
  const counts = nations.map((n, i) => n.provinces ?? Math.max(MIN_PROVINCES, Math.min(MAX_PROVINCES, Math.round(((spec.provinces - fixed) * terr[i].length) / Math.max(1, freeArea)))));
  const centres: { x: number; y: number; nation: number }[] = [];
  nations.forEach((n, ni) => {
    const pts = terr[ni].map((k) => [px(k % cols), py(Math.floor(k / cols))] as [number, number]);
    if (!pts.length) throw new Error(`${n.name} has no land: move its seed onto the map`);
    const k = Math.min(counts[ni], pts.length);
    // Farthest-point start from the heartland, then Lloyd steps.
    const cs: [number, number][] = [nearest(pts, n.x, n.y)];
    while (cs.length < k) {
      let far = pts[0];
      let farD = -1;
      for (const p of pts) {
        const d = Math.min(...cs.map((c) => sq(c[0] - p[0]) + sq(c[1] - p[1]))) * (1 + 0.05 * rng.next());
        if (d > farD) {
          farD = d;
          far = p;
        }
      }
      cs.push(far);
    }
    for (let it = 0; it < 12; it++) {
      const sx = cs.map(() => 0);
      const sy = cs.map(() => 0);
      const sn = cs.map(() => 0);
      for (const p of pts) {
        const c = nearestIndex(cs, p[0], p[1]);
        sx[c] += p[0];
        sy[c] += p[1];
        sn[c]++;
      }
      cs.forEach((c, i) => {
        if (sn[i]) {
          c[0] = sx[i] / sn[i];
          c[1] = sy[i] / sn[i];
        }
      });
    }
    for (const c of cs) centres.push({ x: c[0], y: c[1], nation: ni });
  });

  // Every point to its nearest centre.
  const prov = new Int16Array(cols * rows).fill(-1);
  const members: number[][] = centres.map(() => []);
  for (const k of cells) {
    const c = nearestIndex(
      centres.map((c) => [c.x, c.y]),
      px(k % cols),
      py(Math.floor(k / cols)),
    );
    prov[k] = c;
    members[c].push(k);
  }
  const keep = centres.map((_, i) => members[i].length > 0);
  // A province wrapped round a bay can have its middle out at sea: snap it to the nearest of its own land.
  centres.forEach((c, i) => {
    if (!members[i].length || onLand(c.x, c.y)) return;
    [c.x, c.y] = nearest(
      members[i].map((k) => [px(k % cols), py(Math.floor(k / cols))] as [number, number]),
      c.x,
      c.y,
    );
  });
  // 4. Neighbours over land, and coasts.
  const border = new Map<string, number>();
  const coastal = centres.map(() => false);
  for (const k of cells) {
    const i = k % cols;
    const j = Math.floor(k / cols);
    const a = prov[k];
    for (const [di, dj] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const ii = i + di;
      const jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= cols || jj >= rows || !land[idx(ii, jj)]) {
        coastal[a] = true;
        continue;
      }
      const b = prov[idx(ii, jj)];
      if (b !== a && (di > 0 || dj > 0)) {
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        border.set(key, (border.get(key) ?? 0) + 1);
      }
    }
  }
  const linkSet = new Map<string, LinkKind>();
  for (const [key, n] of border) if (n >= MIN_BORDER) linkSet.set(key, 'land');
  // Sea links: coastal provinces whose way runs over enough water, nearest few each.
  const live = centres.map((_, i) => i).filter((i) => keep[i]);
  const waterShare = (a: number, b: number) => {
    let wet = 0;
    for (let s = 1; s < 20; s++) if (!onLand(centres[a].x + ((centres[b].x - centres[a].x) * s) / 20, centres[a].y + ((centres[b].y - centres[a].y) * s) / 20)) wet++;
    return wet / 19;
  };
  const dist = (a: number, b: number) => D.hypot(centres[a].x - centres[b].x, centres[a].y - centres[b].y);
  for (const a of live) {
    if (!coastal[a]) continue;
    const near = live
      .filter((b) => b !== a && coastal[b] && !linkSet.has(key2(a, b)) && dist(a, b) < SEA_REACH && waterShare(a, b) >= SEA_SHARE)
      .sort((x, y) => dist(a, x) - dist(a, y))
      .slice(0, 2);
    for (const b of near) linkSet.set(key2(a, b), 'sea');
  }
  // Islands: join any piece the links don't reach to the rest, by its shortest crossing.
  for (;;) {
    const parts = components(live, linkSet);
    if (parts.length < 2) break;
    const [small] = parts.sort((x, y) => x.length - y.length);
    let best: [number, number] | null = null;
    for (const a of small) for (const b of live) if (!small.includes(b) && (!best || dist(a, b) < dist(...best))) best = [a, b];
    linkSet.set(key2(...best!), 'sea');
  }

  // Names and ids.
  const used = new Set<string>();
  const names = centres.map(() => {
    for (;;) {
      const n = FIRST[rng.int(0, FIRST.length - 1)] + LAST[rng.int(0, LAST.length - 1)];
      if (!used.has(n)) {
        used.add(n);
        return n;
      }
    }
  });
  const ids = names.map((n) => n.toLowerCase());
  const neighbours = (a: number) => live.filter((b) => linkSet.has(key2(a, b)));

  // 5. Capitals and development: by steps from the capital, borders a step lower.
  const capital = nations.map((n, ni) => {
    const own = live.filter((i) => centres[i].nation === ni);
    return own.sort((a, b) => sq(centres[a].x - n.x) + sq(centres[a].y - n.y) - (sq(centres[b].x - n.x) + sq(centres[b].y - n.y)))[0];
  });
  const development = new Map<number, Development>();
  nations.forEach((_, ni) => {
    const steps = bfs(capital[ni], (a) => neighbours(a).filter((b) => centres[b].nation === ni));
    for (const [i, d] of steps) {
      const onBorder = neighbours(i).some((b) => centres[b].nation !== ni);
      let dev = i === capital[ni] ? 4 : d === 1 ? 3 : d === 2 ? 2 : 1;
      if (i !== capital[ni] && onBorder) dev = Math.max(1, dev - 1);
      if (i !== capital[ni] && dev > 1 && rng.chance(0.15)) dev--;
      development.set(i, dev as Development);
    }
  });
  // Pieces of a nation cut off from its capital (across water) start as frontier.
  for (const i of live) if (!development.has(i)) development.set(i, 1);

  // Bands, bleeding over borders, and a few coastal provinces that live off the sea.
  const band = new Map<number, TerrainBand>();
  for (const i of live) {
    const home = nations[centres[i].nation].band;
    const foreign = neighbours(i).filter((b) => centres[b].nation !== centres[i].nation && nations[centres[b].nation].band !== home);
    let b = home;
    if (foreign.length && i !== capital[centres[i].nation] && rng.chance(BLEED)) b = nations[centres[foreign[rng.int(0, foreign.length - 1)]].nation].band;
    else if (coastal[i] && (home === 'temperate' || home === 'forest' || home === 'desert') && rng.chance(0.25)) b = 'coast';
    band.set(i, b);
  }

  const features = new Map<number, Set<ProvinceFeature>>(live.map((i) => [i, new Set()]));
  nations.forEach((_, ni) => features.get(capital[ni])!.add('citadel'));
  // Railways: shortest ways over land between capitals.
  for (const [from, to] of spec.rail ?? []) {
    const a = capital[nations.findIndex((n) => n.id === from)];
    const b = capital[nations.findIndex((n) => n.id === to)];
    const path = shortestPath(a, b, (x) => neighbours(x).filter((y) => linkSet.get(key2(x, y)) !== 'sea'), dist);
    for (let s = 0; s + 1 < (path?.length ?? 0); s++) {
      linkSet.set(key2(path![s], path![s + 1]), 'rail');
      features.get(path![s])!.add('rail');
      features.get(path![s + 1])!.add('rail');
    }
  }
  // Rivers: from high inland ground down towards the coast.
  const coastSteps = multiBfs(
    live.filter((i) => coastal[i]),
    (a) => neighbours(a).filter((b) => linkSet.get(key2(a, b)) !== 'sea'),
  );
  for (let r = 0; r < (spec.rivers ?? 0); r++) {
    const inland = live.filter((i) => (coastSteps.get(i) ?? 0) >= 3 && ![...features.get(i)!].includes('rail'));
    if (!inland.length) break;
    let at = inland[rng.int(0, inland.length - 1)];
    while ((coastSteps.get(at) ?? 0) > 0) {
      const down = neighbours(at).filter((b) => (coastSteps.get(b) ?? 99) < (coastSteps.get(at) ?? 0) && linkSet.get(key2(at, b)) === 'land');
      if (!down.length) break;
      const next = down[rng.int(0, down.length - 1)];
      linkSet.set(key2(at, next), 'river');
      if (rng.chance(0.5)) features.get(next)!.add('bridge');
      at = next;
    }
  }
  // Passes where high ground meets low, and features by band.
  for (const i of live) {
    const f = features.get(i)!;
    if (band.get(i) === 'highland' && neighbours(i).some((b) => band.get(b) !== 'highland' && linkSet.get(key2(i, b)) !== 'sea') && rng.chance(0.4)) f.add('pass');
    for (const [feat, p] of BAND_FEATURES[band.get(i)!] ?? []) if (f.size < 2 && rng.chance(p)) f.add(feat);
    if (coastal[i] && f.size < 2 && rng.chance(0.08)) f.add('landing');
  }

  const provinces: MapProvince[] = live.map((i) => ({
    id: ids[i],
    name: names[i],
    x: round1(centres[i].x),
    y: round1(centres[i].y),
    band: band.get(i)!,
    features: [...features.get(i)!],
    development: development.get(i)!,
    nation: nations[centres[i].nation].id,
    ...(capital[centres[i].nation] === i ? { capital: true } : {}),
  }));
  const plain: [string, string, LinkKind][] = [...linkSet].map(([key, kind]) => {
    const [a, b] = key.split('|').map(Number);
    return [ids[a], ids[b], kind];
  });
  const mapNations = nations.map(({ id, name, color, doctrine, style, standIn }) => ({ id, name, color, doctrine, style, ...(standIn ? { standIn } : {}) }));
  // 6. Borders: the country each link crosses (see borders.ts).
  const borders = assignBorders({ provinces, links: plain, nations: mapNations }, spec.id);
  const links: [string, string, LinkKind, BorderKind][] = plain.map(([a, b, kind]) => [a, b, kind, borders.get(a < b ? `${a}|${b}` : `${b}|${a}`)!]);
  return {
    id: spec.id,
    name: spec.name,
    nations: mapNations,
    provinces,
    links,
    land: { width: spec.width, height: spec.height, blobs: spec.land },
    ...(spec.settings ? { settings: spec.settings } : {}),
  };
}

// ---- Helpers -------------------------------------------------------------------

function key2(a: number, b: number): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function nearest(pts: [number, number][], x: number, y: number): [number, number] {
  return [...pts[nearestIndex(pts, x, y)]] as [number, number];
}

function nearestIndex(pts: [number, number][] | number[][], x: number, y: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = sq(pts[i][0] - x) + sq(pts[i][1] - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function bfs(start: number, next: (a: number) => number[]): Map<number, number> {
  return multiBfs([start], next);
}

function multiBfs(starts: number[], next: (a: number) => number[]): Map<number, number> {
  const seen = new Map<number, number>(starts.map((s) => [s, 0]));
  const queue = [...starts];
  while (queue.length) {
    const a = queue.shift()!;
    for (const b of next(a))
      if (!seen.has(b)) {
        seen.set(b, seen.get(a)! + 1);
        queue.push(b);
      }
  }
  return seen;
}

function components(nodes: number[], links: Map<string, LinkKind>): number[][] {
  const adj = new Map<number, number[]>(nodes.map((n) => [n, []]));
  for (const key of links.keys()) {
    const [a, b] = key.split('|').map(Number);
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }
  const seen = new Set<number>();
  const out: number[][] = [];
  for (const n of nodes) {
    if (seen.has(n)) continue;
    const part = [...bfs(n, (a) => adj.get(a) ?? []).keys()];
    part.forEach((p) => seen.add(p));
    out.push(part);
  }
  return out;
}

function shortestPath(a: number, b: number, next: (x: number) => number[], dist: (x: number, y: number) => number): number[] | null {
  const best = new Map<number, number>([[a, 0]]);
  const prev = new Map<number, number>();
  const open = new Set([a]);
  while (open.size) {
    let at = -1;
    for (const o of open) if (at < 0 || best.get(o)! < best.get(at)!) at = o;
    open.delete(at);
    if (at === b) break;
    for (const n of next(at)) {
      const d = best.get(at)! + dist(at, n);
      if (d < (best.get(n) ?? Infinity)) {
        best.set(n, d);
        prev.set(n, at);
        open.add(n);
      }
    }
  }
  if (!best.has(b)) return null;
  const path = [b];
  while (path[0] !== a) path.unshift(prev.get(path[0])!);
  return path;
}

function sq(x: number): number {
  return x * x;
}
