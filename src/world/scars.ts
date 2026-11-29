import { Rng } from '../core/rng';
import type { Battlefield } from './battlefield';
import { dent, dry, free, level, RELIC_RADIUS, scatter } from './traits';
import * as D from '../core/dmath';

/*
 * Province memory on the map (battle generator, step 7). A campaign
 * province doesn't keep its battlefield: it keeps a few hundred bytes of
 * what happened there (see game/memory.ts), and the generator turns that
 * back into scars on a fresh map of the same land:
 *
 * - Craters along the front axis, the line the fighting centred on, as many
 *   and as big as the heat says, with churned earth in them like the ones
 *   super units leave (see game/craters.ts).
 * - Above OLD_FIELD_HEAT, an old battlefield along it as well: burnt-out
 *   hulks and junk, picked clean (scenery only, no salvage, so the scrap
 *   doctrines get no head start from them).
 * - Fortifications put back near where they stood, snapped to ground they
 *   can stand on: runs of old wall, pillboxes, trenches.
 * - Landmark hulks: the wrecks of named super units, along the front axis.
 *
 * (Towns' ruins and grudges are the battle's to put back: see game/scars.ts.)
 * Placed on a random stream of their own, after the traits, so a map with no
 * scars is untouched, and the same scars on the same province come out the same.
 */

/** A fortification a province remembers: where (fractions of the map's half-width and half-depth, -1 to 1) and which way it ran. */
export interface RememberedFort {
  kind: 'wall' | 'pillbox' | 'trench';
  x: number;
  z: number;
  /** Degrees, the way a wall or trench runs (0 is along x). */
  heading?: number;
}

/** A named wreck left standing as a landmark. */
export interface Landmark {
  name: string;
  /** Where along the front axis, -1 to 1 (0 is the middle); spread out if missing. */
  along?: number;
}

/** What a battlefield remembers of the fighting there (see the notes at the top). */
export interface Scars {
  /** How much was destroyed here lately, 0 (quiet) to 1 (a great siege). */
  heat: number;
  /**
   * The line the fighting centred on: the way it runs, in degrees (0 is
   * along x, 90 along z), and how far off the middle it lies, square to
   * itself, as a fraction of the map's half-size that way. Missing: square
   * across the way between the first two bases, through the middle.
   */
  front?: { angle: number; offset: number };
  /** Up to MAX_FORTS fortifications to put back. */
  forts?: RememberedFort[];
  /** Per town (in the map's order): the share of its buildings in ruins, and the sides its people bear a grudge against. */
  towns?: { ruined: number; grudges?: number[] }[];
  /** Up to MAX_LANDMARKS named hulks. */
  landmarks?: Landmark[];
}

export const MAX_FORTS = 8;
export const MAX_LANDMARKS = 3;
/** Heat from which the front gets an old battlefield's hulks and junk too. */
export const OLD_FIELD_HEAT = 0.5;
/** How far round a remembered spot a fortification looks first for ground it can stand on (up to three times as far, if a town has grown over it, say). */
const SNAP = 9;
/** How far either side of the front axis its craters and hulks fall, as a share of the map's half-depth across it. */
const SPREAD = 0.14;

/** Where a landmark ended up, for the ticker and (later) the chronicle. */
export interface PlacedLandmark {
  name: string;
  x: number;
  z: number;
}

/** The front axis on this map: a point on it and the way it runs (a unit vector), and how far it reaches each way. */
export function frontAxis(field: Battlefield, scars: Scars): { cx: number; cz: number; ux: number; uz: number; reach: number; across: number } {
  const b = field.bounds;
  const hw = (b.maxX - b.minX) / 2;
  const hd = (b.maxZ - b.minZ) / 2;
  let ux: number;
  let uz: number;
  let offset = 0;
  if (scars.front) {
    const a = (scars.front.angle * Math.PI) / 180;
    ux = D.cos(a);
    uz = D.sin(a);
    offset = Math.max(-1, Math.min(1, scars.front.offset));
  } else {
    const [s0, s1] = field.baseSites;
    const dx = s1 ? s1.x - s0.x : 1;
    const dz = s1 ? s1.z - s0.z : 0;
    const len = D.hypot(dx, dz) || 1;
    // Square across the way between them.
    ux = -dz / len;
    uz = dx / len;
  }
  // Off the middle, square to the line, by a share of the half-size that way.
  const nx = -uz;
  const nz = ux;
  const half = Math.abs(nx) * hw + Math.abs(nz) * hd;
  const cx = (b.minX + b.maxX) / 2 + nx * offset * half;
  const cz = (b.minZ + b.maxZ) / 2 + nz * offset * half;
  // As far as it runs inside the map, either way.
  const reach = Math.min(Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : Infinity, Math.abs(uz) > 1e-6 ? hd / Math.abs(uz) : Infinity);
  return { cx, cz, ux, uz, reach, across: half };
}

/** Lay a province's scars on the map (see the notes at the top). */
export function placeScars(field: Battlefield, scars: Scars, rng: Rng): void {
  const out = field.traits;
  const heat = Math.max(0, Math.min(1, scars.heat));
  const axis = frontAxis(field, scars);
  const scale = Math.max(0.8, Math.min(1.7, Math.sqrt((field.config.cols * field.config.rows) / (84 * 64))));
  // A point near the front: anywhere along it, a little either side.
  const near = (along = rng.range(-0.9, 0.9), spread = SPREAD) => {
    const t = along * axis.reach;
    const off = (rng.next() + rng.next() + rng.next() - 1.5) * 2 * spread * axis.across;
    return { x: axis.cx + axis.ux * t - axis.uz * off, z: axis.cz + axis.uz * t + axis.ux * off };
  };

  // Landmarks first, so the rest keep clear of them.
  const marks = (scars.landmarks ?? []).slice(0, MAX_LANDMARKS);
  marks.forEach((m, k) => {
    const along = m.along ?? (marks.length === 1 ? 0 : -0.5 + k / (marks.length - 1));
    // Where it's remembered along the front, or as near as there's room (a town or an outpost may be in the way).
    let tries = 0;
    const at = snap(field, () => {
      const wander = (tries++ / 40) * 0.6;
      return near(Math.max(-0.85, Math.min(0.85, along + rng.range(-wander, wander))), SPREAD * (0.4 + wander));
    }, RELIC_RADIUS.landmarkHulk);
    if (!at) return;
    const heading = rng.range(-Math.PI, Math.PI);
    level(field, at.x, at.z, 5.5, field.heightAt(at.x, at.z) - 0.4, 0.8);
    out.relics.push({ building: 'landmarkHulk', x: at.x, z: at.z, heading });
    out.landmarks.push({ name: m.name, x: at.x, z: at.z });
    scatter(field, out, rng, at.x, at.z, 8, 8, 'junk', 0.7, 1.2);
  });

  // Fortifications, back where they stood or as near as they'll go.
  const hw = (field.bounds.maxX - field.bounds.minX) / 2;
  const hd = (field.bounds.maxZ - field.bounds.minZ) / 2;
  const mx = (field.bounds.minX + field.bounds.maxX) / 2;
  const mz = (field.bounds.minZ + field.bounds.maxZ) / 2;
  for (const f of (scars.forts ?? []).slice(0, MAX_FORTS)) {
    const x = mx + Math.max(-1, Math.min(1, f.x)) * hw;
    const z = mz + Math.max(-1, Math.min(1, f.z)) * hd;
    const h = ((f.heading ?? 0) * Math.PI) / 180;
    const ux = D.cos(h);
    const uz = D.sin(h);
    if (f.kind === 'pillbox') {
      let tries = 0;
      const at = snap(field, () => ringAround(rng, x, z, SNAP * (1 + tries++ / 20)), RELIC_RADIUS.pillbox, { x, z });
      if (at) out.relics.push({ building: 'pillbox', x: at.x, z: at.z, heading: -h });
      continue;
    }
    // A run of wall or a stretch of trench: a few pieces along its line, each snapped on its own.
    const pieces = f.kind === 'wall' ? 4 : 5;
    const step = f.kind === 'wall' ? 2.7 : 2;
    for (let n = 0; n < pieces; n++) {
      const t = (n - (pieces - 1) / 2) * step;
      const px = x + ux * t;
      const pz = z + uz * t;
      if (f.kind === 'wall') {
        if (free(field, out, px, pz, RELIC_RADIUS.oldWall, 0.1)) out.relics.push({ building: 'oldWall', x: px, z: pz, heading: -h });
      } else if (free(field, out, px, pz, 1.2)) {
        field.paint(px, pz, 1.2, 'trench', (g, cx, cz) => g === 'plain' && dry(field, cx, cz));
      }
    }
  }

  // Craters along the front, more and bigger the hotter it's been.
  if (heat > 0) {
    const craters = Math.round(heat * 40 * scale);
    for (let n = 0, tries = 0; n < craters && tries < craters * 4; tries++) {
      const p = near();
      const r = rng.range(1.3, 2.3) + heat * rng.range(0, 1.4);
      if (!free(field, out, p.x, p.z, r * 1.3, 0)) continue;
      n++;
      dent(field, p.x, p.z, r, r * rng.range(0.25, 0.4));
      // Churned earth in the bowl, as a crater blown in the battle has (see game/craters.ts).
      field.paint(p.x, p.z, r * 0.8, 'earth', (g, cx, cz) => g === 'plain' && dry(field, cx, cz));
    }
  }
  // Hot enough, and it's an old battlefield: burnt-out hulks and junk, picked clean.
  if (heat >= OLD_FIELD_HEAT) {
    const hulks = Math.round((heat - OLD_FIELD_HEAT + 0.15) * 14 * scale);
    for (let n = 0, tries = 0; n < hulks && tries < hulks * 12; tries++) {
      const p = near();
      if (!free(field, out, p.x, p.z, 2, 1.5)) continue;
      out.relics.push({ building: 'oldHulk', x: p.x, z: p.z, heading: rng.range(-Math.PI, Math.PI) });
      field.paint(p.x, p.z, 1.8, 'scrap', (g) => g === 'plain');
      n++;
    }
    for (let n = Math.round(heat * 30 * scale); n > 0; n--) {
      const p = near();
      scatter(field, out, rng, p.x, p.z, 2, 1, 'junk', 0.6, 1.1);
    }
  }
}

/** A point round (x, z), nearer first: for snapping a fortification to ground it can stand on. */
function ringAround(rng: Rng, x: number, z: number, reach: number): { x: number; z: number } {
  const a = rng.range(-Math.PI, Math.PI);
  const d = reach * Math.sqrt(rng.next());
  return { x: x + D.cos(a) * d, z: z + D.sin(a) * d };
}

/** The first of a few tries (the spot itself first, if given) where something of radius `r` can stand. */
function snap(field: Battlefield, pick: () => { x: number; z: number }, r: number, first?: { x: number; z: number }): { x: number; z: number } | null {
  if (first && free(field, field.traits, first.x, first.z, r)) return first;
  for (let tries = 0; tries < 40; tries++) {
    const p = pick();
    if (free(field, field.traits, p.x, p.z, r)) return p;
  }
  return null;
}

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);

/** Scars from untrusted data (a link): what makes sense of it, or null if nothing does. */
export function cleanScars(raw: unknown): Scars | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const heat = num(r.heat, 0, 1);
  if (heat === null) return null;
  const out: Scars = { heat };
  const front = r.front as Record<string, unknown> | undefined;
  if (front && typeof front === 'object') {
    const angle = num(front.angle, -360, 360);
    const offset = num(front.offset, -1, 1);
    if (angle !== null && offset !== null) out.front = { angle, offset };
  }
  if (Array.isArray(r.forts)) {
    const forts = r.forts.slice(0, MAX_FORTS).flatMap((f: Record<string, unknown>) => {
      const x = num(f?.x, -1, 1);
      const z = num(f?.z, -1, 1);
      if (!f || (f.kind !== 'wall' && f.kind !== 'pillbox' && f.kind !== 'trench') || x === null || z === null) return [];
      const heading = num(f.heading, -360, 360);
      return [{ kind: f.kind, x, z, ...(heading !== null ? { heading } : {}) } as RememberedFort];
    });
    if (forts.length) out.forts = forts;
  }
  if (Array.isArray(r.towns)) {
    out.towns = r.towns.slice(0, 8).map((t: Record<string, unknown>) => {
      const grudges = Array.isArray(t?.grudges) ? t.grudges.filter((g: unknown): g is number => Number.isInteger(g) && (g as number) >= 0 && (g as number) < 16) : [];
      return { ruined: num(t?.ruined, 0, 1) ?? 0, ...(grudges.length ? { grudges } : {}) };
    });
  }
  if (Array.isArray(r.landmarks)) {
    const marks = r.landmarks.slice(0, MAX_LANDMARKS).flatMap((m: Record<string, unknown>) => {
      if (!m || typeof m.name !== 'string' || !m.name.trim()) return [];
      const along = num(m.along, -1, 1);
      return [{ name: m.name.trim().slice(0, 48), ...(along !== null ? { along } : {}) }];
    });
    if (marks.length) out.landmarks = marks;
  }
  return out;
}
