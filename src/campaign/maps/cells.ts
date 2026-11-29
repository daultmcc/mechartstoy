import { blobRing } from './generate';
import type { CampaignMap } from './types';

/*
 * Province shapes for maps with a coastline (generated maps): each
 * province is the Voronoi cell of its middle, which the map screen clips to
 * the land. Each edge knows the province on its other side, so the screen
 * can draw fronts where hostile provinces meet.
 */

export interface CellEdge {
  from: [number, number];
  to: [number, number];
  /** The province across this edge, or null at the map's edge. */
  other: string | null;
}

export interface MapShapes {
  width: number;
  height: number;
  /** The coastline as one SVG path (even-odd, so holes are sea). */
  landPath: string;
  cells: Map<string, { points: [number, number][]; edges: CellEdge[] }>;
}

const cache = new Map<string, MapShapes | null>();

export function mapShapes(map: CampaignMap): MapShapes | null {
  if (cache.has(map.id)) return cache.get(map.id)!;
  if (!map.land) {
    cache.set(map.id, null);
    return null;
  }
  const { width, height, blobs } = map.land;
  const landPath = blobs
    .map((b) => blobRing(b, 120))
    .map((ring) => `M${ring.map(([x, y]) => `${r2(x)},${r2(y)}`).join('L')}Z`)
    .join('');
  const cells = new Map<string, { points: [number, number][]; edges: CellEdge[] }>();
  for (const p of map.provinces) {
    let poly: [number, number][] = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ];
    let tags: (string | null)[] = [null, null, null, null];
    for (const o of map.provinces) {
      if (o === p) continue;
      const a = o.x - p.x;
      const b = o.y - p.y;
      // Far provinces can't cut this cell; skip them for speed.
      if (a * a + b * b > 30 * 30) continue;
      const c = (a * (o.x + p.x) + b * (o.y + p.y)) / 2;
      [poly, tags] = clip(poly, tags, a, b, c, o.id);
      if (!poly.length) break;
    }
    const edges = poly.map((pt, k) => ({ from: pt, to: poly[(k + 1) % poly.length], other: tags[k] }));
    cells.set(p.id, { points: poly.map(([x, y]) => [r2(x), r2(y)] as [number, number]), edges });
  }
  const out = { width, height, landPath, cells };
  cache.set(map.id, out);
  return out;
}

/** Cut a polygon by the half-plane a*x + b*y <= c; edges on the new cut are tagged `tag`. */
function clip(poly: [number, number][], tags: (string | null)[], a: number, b: number, c: number, tag: string): [[number, number][], (string | null)[]] {
  const out: [number, number][] = [];
  const ot: (string | null)[] = [];
  const f = (p: [number, number]) => a * p[0] + b * p[1] - c;
  for (let k = 0; k < poly.length; k++) {
    const P = poly[k];
    const Q = poly[(k + 1) % poly.length];
    const fp = f(P);
    const fq = f(Q);
    const cut = (): [number, number] => {
      const t = fp / (fp - fq);
      return [P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])];
    };
    if (fp <= 0) {
      out.push(P);
      ot.push(tags[k]);
      if (fq > 0) {
        out.push(cut());
        ot.push(tag);
      }
    } else if (fq <= 0) {
      out.push(cut());
      ot.push(tags[k]);
    }
  }
  return [out, ot];
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}
