import * as THREE from 'three';
import { markRange } from './upload';
import { RoadTops } from './roadTops';
import { Rng } from '../core/rng';
import { Battlefield, Bridge, Road } from '../world/battlefield';
import { BIOMES } from '../world/biomes';
import { CellArea, GROUND_DEFS, GROUND_IDS } from '../world/ground';

const SOIL = new THREE.Color(0x5a4636);
const BOARD = new THREE.Color(0x2b2622);

/** Depth of the soil cross-section shown at the edge of the board. */
const SKIRT_BOTTOM = -3;

/** A steady per-face jitter in -1..1, so a face keeps its shade when its cell is redrawn. */
function jitter(i: number, j: number, t: number): number {
  let h = (i * 374761393 + j * 668265263 + t * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}

/** Colours for this map's biome, as Three.js colours. */
function palette(field: Battlefield) {
  const g = BIOMES[field.config.biome].ground;
  return { shore: new THREE.Color(g.shore), low: new THREE.Color(g.low), high: new THREE.Color(g.high), rock: new THREE.Color(g.rock), pad: new THREE.Color(g.pad) };
}

function faceColor(field: Battlefield, colors: ReturnType<typeof palette>, cell: number, cx: number, cz: number, avgY: number, slope: number, shade: number): THREE.Color {
  const c = new THREE.Color();
  const sea = field.seaLevel;
  if (avgY < sea + 0.35) c.copy(colors.shore);
  else c.lerpColors(colors.low, colors.high, Math.min(1, (avgY - sea) / (field.config.maxHeight * 0.8)));
  if (slope > 0.55) c.lerp(colors.rock, Math.min(1, (slope - 0.55) * 2.5));
  for (const site of field.baseSites) {
    const d = Math.hypot(cx - site.x, cz - site.z);
    if (d < site.radius * 0.85) c.lerp(colors.pad, 0.55);
  }
  // Scrap and the like show through (roads laid as roads are drawn as strips on top instead).
  const ground = GROUND_DEFS[GROUND_IDS[field.ground[cell]]];
  if (ground.tint > 0 && !field.roadCell[cell]) c.lerp(new THREE.Color(ground.color), ground.tint);
  // Per-face jitter gives the faceted low-poly look.
  c.offsetHSL(0, 0, shade * 0.04);
  return c;
}

/**
 * Builds the ground as a flat-shaded, vertex-coloured mesh, plus a soil
 * "skirt" around the edges so the map looks like a cut-out diorama board,
 * the water, and the bridges. The ground redraws the cells that change when
 * the map changes mid-battle (see Battlefield.onChange); it stops listening
 * when `dispose` (on the returned group's userData) is called.
 */
export function buildTerrain(field: Battlefield, _rng: Rng): THREE.Group {
  const { cols, rows } = field.config;
  // Two triangles per cell, three vertices each, written in cell order so a cell's vertices are easy to find.
  const positions = new Float32Array(cols * rows * 18);
  const colors = new Float32Array(cols * rows * 18);
  // Each facet's own normal on its three corners (what computeVertexNormals gives a mesh like this),
  // written with the cell so a change to the ground redoes only the cells it touched.
  const normals = new Float32Array(cols * rows * 18);
  const colorsOf = palette(field);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();

  const writeCell = (i: number, j: number) => {
    const cell = j * cols + i;
    const corner = (di: number, dj: number, out: THREE.Vector3) => out.set(field.vertexX(i + di), field.vertexHeight(i + di, j + dj), field.vertexZ(j + dj));
    // Alternate the diagonal so the facets don't all line up.
    const flip = (i + j) % 2 === 0;
    const tris: [number, number][][] = flip
      ? [
          [[0, 0], [0, 1], [1, 1]],
          [[0, 0], [1, 1], [1, 0]],
        ]
      : [
          [[0, 0], [0, 1], [1, 0]],
          [[1, 0], [0, 1], [1, 1]],
        ];
    tris.forEach((tri, t) => {
      corner(tri[0][0], tri[0][1], a);
      corner(tri[1][0], tri[1][1], b);
      corner(tri[2][0], tri[2][1], c);
      const normal = ab.subVectors(b, a).cross(ac.subVectors(c, a)).normalize();
      const slope = Math.sqrt(1 - normal.y * normal.y) / Math.max(0.05, normal.y);
      const color = faceColor(field, colorsOf, cell, (a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3, (a.y + b.y + c.y) / 3, slope, jitter(i, j, t));
      const base = cell * 18 + t * 9;
      [a, b, c].forEach((p, v) => {
        positions.set([p.x, p.y, p.z], base + v * 3);
        colors.set([color.r, color.g, color.b], base + v * 3);
        normals.set([normal.x, normal.y, normal.z], base + v * 3);
      });
    });
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) writeCell(i, j);

  const ground = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  ground.setAttribute('position', posAttr);
  ground.setAttribute('color', colAttr);
  ground.setAttribute('normal', normAttr);
  ground.computeBoundingSphere();
  // Room for the ground to rise a little (fills, raised banks) without leaving its bounds, which picking reads.
  ground.boundingSphere!.radius += 4;
  const groundMesh = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  groundMesh.name = 'ground';
  // The ground fills the view whatever the camera does, and its bounds would need working out
  // again over the whole map each time the ground changes: just always draw it.
  groundMesh.frustumCulled = false;
  groundMesh.receiveShadow = true;
  groundMesh.castShadow = true;

  const group = new THREE.Group();
  group.name = 'terrain';
  const bridges = new THREE.Group();
  bridges.name = 'bridges';
  // Drawbridges as they swing (see showBridge), by bridge.
  const leaves = new Map<number, Leaf>();
  const showBridge = (k: number) => {
    const mesh = bridges.children[k];
    const bridge = field.bridges[k];
    if (!mesh) return;
    mesh.visible = !bridge?.gone || bridge.raised === true;
    let leaf = leaves.get(k);
    if (bridge?.raised && !leaf) leaves.set(k, (leaf = drawbridgeLeaf(field, bridge, mesh)));
    if (leaf) leaf.target = bridge?.raised ? DRAWBRIDGE_TILT : 0;
  };
  field.bridges.forEach((bridge, k) => {
    bridges.add(buildBridge(field, bridge));
    showBridge(k);
  });
  const roads = new THREE.Group();
  roads.name = 'roads';
  // Roads are drawn merged, a map square at a time: a city has hundreds of streets, and a mesh
  // each was hundreds of draw calls. Squares off screen are skipped.
  const kerbMaterial = roadMaterial(-2, false);
  const pavingMaterial = roadMaterial(-4, true);
  /** Each road's strip and the square it's drawn in, by its index in field.roads (null where nothing of it is drawn). */
  const roadStrips: ({ kerb: Layer; paving: Layer; tile: number } | null)[] = [];
  const roadTiles = new Map<number, { roads: Set<number>; meshes: THREE.Mesh[] }>();
  const dirtyTiles = new Set<number>();
  /** How high the roads are drawn, for units standing on them and rings lying over them. */
  const tops = new RoadTops();
  const tileOf = (r: Road) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of r.points) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    return Math.floor(((z0 + z1) / 2 - field.bounds.minZ) / ROAD_TILE) * 1000 + Math.floor(((x0 + x1) / 2 - field.bounds.minX) / ROAD_TILE);
  };
  const forget = (k: number) => {
    const old = roadStrips[k];
    if (!old) return;
    roadTiles.get(old.tile)?.roads.delete(k);
    dirtyTiles.add(old.tile);
    roadStrips[k] = null;
  };
  const drawRoad = (k: number) => {
    forget(k);
    const strip = buildRoad(field, field.roads[k]);
    if (!strip) {
      tops.remove(k);
      return;
    }
    const tile = tileOf(field.roads[k]);
    roadStrips[k] = { ...strip, tile };
    let t = roadTiles.get(tile);
    if (!t) roadTiles.set(tile, (t = { roads: new Set(), meshes: [] }));
    t.roads.add(k);
    dirtyTiles.add(tile);
    tops.addTriangles(k, [strip.kerb.positions, strip.paving.positions]);
  };
  /** Merge again each square whose roads changed. */
  const drawTiles = () => {
    for (const key of dirtyTiles) {
      const t = roadTiles.get(key);
      if (!t) continue;
      for (const m of t.meshes) {
        roads.remove(m);
        m.geometry.dispose();
      }
      const list = [...t.roads].sort((a, b) => a - b).map((k) => roadStrips[k]!);
      t.meshes = [];
      if (list.length > 0) {
        t.meshes.push(layerMesh(mergeLayers(list.map((r) => r.kerb)), kerbMaterial, 1), layerMesh(mergeLayers(list.map((r) => r.paving)), pavingMaterial, 2));
        roads.add(...t.meshes);
      } else roadTiles.delete(key);
    }
    dirtyTiles.clear();
  };
  field.roads.forEach((_, k) => drawRoad(k));
  drawTiles();
  group.add(groundMesh, buildSkirt(field), buildWater(field), bridges, roads);
  // A dam's reservoir, standing above the sea until the dam goes.
  const pool = buildPool(field);
  if (pool) group.add(pool.mesh);
  // A rail line's track (see world/traits.ts), redrawn where the ground under it moves.
  const rail = field.traits.rail;
  let track = rail ? buildTrack(field, tops) : null;
  if (track) group.add(track);

  let drawnBridges = field.bridges.length;
  const { cellSize } = field.config;
  const stop = field.onChange((area: CellArea) => {
    const j0 = Math.max(0, area.j0 - 1);
    const j1 = Math.min(rows - 1, area.j1 + 1);
    const i0 = Math.max(0, area.i0 - 1);
    const i1 = Math.min(cols - 1, area.i1 + 1);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) writeCell(i, j);
      // Upload just the cells rewritten, row by row, rather than the whole map's buffers.
      const start = (j * cols + i0) * 18;
      const count = (i1 - i0 + 1) * 18;
      for (const attr of [posAttr, colAttr, normAttr]) markRange(attr, start, count);
    }
    for (; drawnBridges < field.bridges.length; drawnBridges++) bridges.add(buildBridge(field, field.bridges[drawnBridges]));
    // Engineers' bridges come down, map bridges fall (see game/bridges.ts), and drawbridges go up and down again.
    for (let k = 0; k < drawnBridges; k++) showBridge(k);
    pool?.update();
    // Roads follow the ground, so redraw any the ground under moved (and draw new ones).
    field.roads.forEach((r, k) => {
      // (Along the whole road, not just its points: a city avenue is one long straight.)
      const x0 = field.bounds.minX + (area.i0 - 2) * cellSize - r.width;
      const x1 = field.bounds.minX + (area.i1 + 3) * cellSize + r.width;
      const z0 = field.bounds.minZ + (area.j0 - 2) * cellSize - r.width;
      const z1 = field.bounds.minZ + (area.j1 + 3) * cellSize + r.width;
      const touched = k >= roadStrips.length || r.points.some((p, q) => {
        const o = r.points[Math.max(0, q - 1)];
        return Math.max(o.x, p.x) >= x0 && Math.min(o.x, p.x) <= x1 && Math.max(o.z, p.z) >= z0 && Math.min(o.z, p.z) <= z1;
      });
      if (touched) drawRoad(k);
    });
    while (roadStrips.length > field.roads.length) {
      tops.remove(roadStrips.length - 1);
      forget(roadStrips.length - 1);
      roadStrips.pop();
    }
    drawTiles();
    if (rail && track) {
      const x0 = field.bounds.minX + (area.i0 - 2) * cellSize;
      const x1 = field.bounds.minX + (area.i1 + 3) * cellSize;
      const z0 = field.bounds.minZ + (area.j0 - 2) * cellSize;
      const z1 = field.bounds.minZ + (area.j1 + 3) * cellSize;
      if (rail.points.some((p) => p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1)) {
        group.remove(track);
        for (const m of track.children) (m as THREE.InstancedMesh).dispose();
        track = buildTrack(field, tops);
        group.add(track);
      }
    }
  });
  group.userData.dispose = () => {
    stop();
    kerbMaterial.dispose();
    pavingMaterial.dispose();
  };
  group.userData.roadTops = tops;
  /** Swings the drawbridges going up or down; call each frame with the battle seconds gone by. */
  group.userData.update = (dt: number) => {
    for (const leaf of leaves.values()) swingLeaf(leaf, dt);
  };
  return group;
}

const SLEEPER = new THREE.BoxGeometry(0.34, 0.12, 1.9);
const RAIL = new THREE.BoxGeometry(1, 0.1, 0.09);
// Drawn over the roads where the line crosses one: after them, and pulled further toward the camera than their
// paving (see roadMaterial), whose own pull would otherwise win at some zooms and not others.
const TRACK_OFFSET = -6;
const TRACK_ORDER = 3;
const sleeperMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3b2e, flatShading: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: TRACK_OFFSET, polygonOffsetUnits: TRACK_OFFSET });
const railMaterial = new THREE.MeshStandardMaterial({ color: 0x7c8086, flatShading: true, roughness: 0.5, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: TRACK_OFFSET, polygonOffsetUnits: TRACK_OFFSET });
/** Sleepers' spacing along the track, and the rails' gauge (centre to centre). */
const SLEEPER_EVERY = 0.75;
const GAUGE = 1.3;

/** A rail line's sleepers and rails on its graded bed, as two instanced meshes; over the top of any road it crosses. */
function buildTrack(field: Battlefield, tops: RoadTops): THREE.Group {
  const rail = field.traits.rail!;
  const ground = (x: number, z: number) => Math.max(meshHeightAt(field, x, z), tops.at(x, z));
  const pts = rail.points;
  const g = new THREE.Group();
  const length = (pts.length - 1) * rail.step;
  const at = (s: number) => {
    const f = Math.max(0, Math.min(pts.length - 1.001, s / rail.step));
    const k = Math.floor(f);
    const t = f - k;
    const p = pts[k];
    const q = pts[k + 1];
    return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, a: Math.atan2(-(q.z - p.z), q.x - p.x) };
  };
  const sleepers = new THREE.InstancedMesh(SLEEPER, sleeperMaterial, Math.floor(length / SLEEPER_EVERY) + 1);
  const rails = new THREE.InstancedMesh(RAIL, railMaterial, (pts.length - 1) * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  let n = 0;
  for (let s = 0; s <= length; s += SLEEPER_EVERY) {
    const p = at(s);
    q.setFromAxisAngle(up, p.a);
    // Its ends too, so one reaching over a road's edge isn't half buried in it.
    const ex = Math.sin(p.a) * 0.9;
    const ez = Math.cos(p.a) * 0.9;
    pos.set(p.x, Math.max(meshHeightAt(field, p.x, p.z), Math.max(tops.at(p.x, p.z), tops.at(p.x + ex, p.z + ez), tops.at(p.x - ex, p.z - ez)) - 0.02) + 0.07, p.z);
    sleepers.setMatrixAt(n++, m.compose(pos, q, scale));
  }
  sleepers.count = n;
  n = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const p = pts[k];
    const r = pts[k + 1];
    const dx = r.x - p.x;
    const dz = r.z - p.z;
    const len = Math.hypot(dx, dz);
    const a = Math.atan2(-dz, dx);
    for (const side of [-1, 1]) {
      const ox = (-dz / len) * GAUGE * 0.5 * side;
      const oz = (dx / len) * GAUGE * 0.5 * side;
      const x0 = p.x + ox;
      const z0 = p.z + oz;
      const x1 = r.x + ox;
      const z1 = r.z + oz;
      const y0 = ground(x0, z0);
      const y1 = ground(x1, z1);
      // Pitched along the slope, a touch longer than the step so the joins don't gap.
      q.setFromEuler(new THREE.Euler(0, a, Math.atan2(y1 - y0, len), 'YXZ'));
      pos.set((x0 + x1) / 2, Math.max(y0, y1) * 0.5 + Math.min(y0, y1) * 0.5 + 0.18, (z0 + z1) / 2);
      rails.setMatrixAt(n++, m.compose(pos, q, scale.set(len * 1.04, 1, 1)));
      scale.set(1, 1, 1);
    }
  }
  rails.count = n;
  for (const mesh of [sleepers, rails]) {
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = TRACK_ORDER;
    mesh.instanceMatrix.needsUpdate = true;
    g.add(mesh);
  }
  return g;
}

/** The ground mesh's own height at a point: the plane of the triangle it's in (heightAt blends the four corners, which isn't quite the same). */
export function meshHeightAt(field: Battlefield, x: number, z: number): number {
  const { cellSize, cols, rows } = field.config;
  const gx = Math.max(0, Math.min(cols - 1e-6, (x - field.bounds.minX) / cellSize));
  const gz = Math.max(0, Math.min(rows - 1e-6, (z - field.bounds.minZ) / cellSize));
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const h00 = field.vertexHeight(i, j);
  const h10 = field.vertexHeight(i + 1, j);
  const h01 = field.vertexHeight(i, j + 1);
  const h11 = field.vertexHeight(i + 1, j + 1);
  // Same diagonals as writeCell.
  if ((i + j) % 2 === 0) return fx < fz ? h00 + (h11 - h01) * fx + (h01 - h00) * fz : h00 + (h10 - h00) * fx + (h11 - h10) * fz;
  return fx + fz < 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}

/** The up-facing normal of the ground mesh's facet at (x, z) (the facet meshHeightAt reads). */
function groundNormal(field: Battlefield, x: number, z: number): THREE.Vector3 {
  const { cellSize, cols, rows } = field.config;
  const gx = Math.max(0, Math.min(cols - 1e-6, (x - field.bounds.minX) / cellSize));
  const gz = Math.max(0, Math.min(rows - 1e-6, (z - field.bounds.minZ) / cellSize));
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const h00 = field.vertexHeight(i, j);
  const h10 = field.vertexHeight(i + 1, j);
  const h01 = field.vertexHeight(i, j + 1);
  const h11 = field.vertexHeight(i + 1, j + 1);
  // The facet's rise per cell across x and z, by the same diagonals as meshHeightAt.
  let sx: number;
  let sz: number;
  if ((i + j) % 2 === 0) [sx, sz] = fx < fz ? [h11 - h01, h01 - h00] : [h10 - h00, h11 - h10];
  else [sx, sz] = fx + fz < 1 ? [h10 - h00, h01 - h00] : [h11 - h01, h11 - h10];
  return new THREE.Vector3(-sx / cellSize, 1, -sz / cellSize).normalize();
}

const ROAD_COLOR = 0x77736b;
const ROAD_EDGE = 0x8f8a7e;
/** How far across the road the strip samples the ground (it follows the ground's facets at these points). */
const ROAD_ACROSS = [-1, -0.6, -0.2, 0.2, 0.6, 1];
/** Roads are merged into one mesh per square this wide (by the middle of each road), so off-screen squares are skipped. */
const ROAD_TILE = 32;
/** How far out past each edge the road's embankment reaches at the least, and how far under the ground its foot is. */
const SKIRT_OUT = 0.3;
const SKIRT_DOWN = 0.12;
/** How far out a raised road's embankment reaches for each unit the road stands above the ground. */
const EMBANK_RUN = 1;
/**
 * How much deeper under the ground the foot goes for each unit of rise: a bank that meets the
 * ground at a shallow angle meets it along a ragged line (every little facet of the ground pokes
 * through), so it dives in a little more steeply.
 */
const EMBANK_DIVE = 0.5;
/** How far above the ground a road's end must stand to get an embankment down it too. */
const CAP_RISE = 0.08;
/** How many samples either side of a road sample set its direction (see buildRoad). */
const TANGENT_SPAN = 4;
/** The farthest apart a road's rows across get, on the straight (see buildRoad). */
const ROW_MAX = 1.5;
/** How far a road may turn (radians) before it gets another row across. */
const ROW_TURN = 0.1;
/** How far a row across may bow from a straight line to follow the ground. */
const ROW_BOW = 0.2;
/** How steeply the lift over a bump may ease off along the road (see liftOverGround). */
const LIFT_GRADE = 0.3;

/**
 * A road as a strip draped over the ground, following its line smoothly
 * rather than the cells under it. Gaps where it crosses water (a bridge
 * deck is road enough). Null if nothing's left to draw.
 */
function buildRoad(field: Battlefield, road: Road): { kerb: Layer; paving: Layer } | null {
  // Points every half unit along the line.
  const at: { x: number; z: number; w: number }[] = [];
  const widthAt = (k: number) => road.widths?.[k] ?? road.width;
  for (let k = 1; k < road.points.length; k++) {
    const a = road.points[k - 1];
    const b = road.points[k];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-6) continue;
    const steps = Math.max(1, Math.ceil(len / 0.5));
    // (A tapering stretch eases from one width to the other.)
    for (let s = at.length === 0 ? 0 : 1; s <= steps; s++) {
      const t = s / steps;
      at.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, w: widthAt(k - 1) + (widthAt(k) - widthAt(k - 1)) * (t * t * (3 - 2 * t)) });
    }
  }
  // Each one's direction is the line's heading over a couple of units round it, so the rows
  // across the road turn smoothly through a bend instead of folding over each other on its inside.
  const dense = at.map((p, k) => {
    const a = at[Math.max(0, k - TANGENT_SPAN)];
    const b = at[Math.min(at.length - 1, k + TANGENT_SPAN)];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x, z: p.z, w: p.w, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len };
  });
  const dry = (p: (typeof dense)[number]) => !field.isWater(p.x, p.z) && field.deckAt(p.x, p.z) === null;
  let keptLast = dense[0];
  // Rows across the road only where they're needed: close together through a bend, so it stays
  // round, and up to ROW_MAX apart on the straight, so on rough ground the road is a few long
  // smooth panels rather than a sawtooth of small ones following every facet. Always where the
  // road meets water or a bridge, so its gaps are where they were.
  const samples = dense.filter((p, k) => {
    const last = keptLast;
    const turn = Math.acos(Math.max(-1, Math.min(1, p.dx * last.dx + p.dz * last.dz)));
    // (The rows one step in from each end too: the end's kerb runs between them and the end.)
    const ends = k <= 1 || k >= dense.length - 2;
    const narrowing = Math.abs(p.w - last.w) > 0.05;
    const shore = !ends && (dry(p) !== dry(dense[k - 1]) || dry(p) !== dry(dense[k + 1]));
    if (!ends && !shore && !narrowing && Math.hypot(p.x - last.x, p.z - last.z) + 1e-6 < ROW_MAX && turn < ROW_TURN) return false;
    keptLast = p;
    return true;
  });
  const fill = new THREE.Color(ROAD_COLOR);
  const edge = new THREE.Color(ROAD_EDGE);
  // A row across follows the ground loosely: the straight line that best fits the ground under
  // it, bowing towards the ground by at most ROW_BOW (the lift below then clears any bump left).
  const row = (p: (typeof samples)[number]) => {
    const half = p.w / 2;
    const pts = ROAD_ACROSS.map((f) => {
      const x = p.x - p.dz * half * f;
      const z = p.z + p.dx * half * f;
      return new THREE.Vector3(x, meshHeightAt(field, x, z) + 0.04, z);
    });
    const n = pts.length;
    const mf = ROAD_ACROSS.reduce((a, f) => a + f, 0) / n;
    const my = pts.reduce((a, v) => a + v.y, 0) / n;
    let sxy = 0;
    let sxx = 0;
    ROAD_ACROSS.forEach((f, q) => {
      sxy += (f - mf) * (pts[q].y - my);
      sxx += (f - mf) * (f - mf);
    });
    const slope = sxy / sxx;
    pts.forEach((v, q) => {
      const line = my + slope * (ROAD_ACROSS[q] - mf);
      v.y = line + Math.max(-ROW_BOW, Math.min(ROW_BOW, v.y - line));
    });
    return pts;
  };
  const lifted = samples.map(row);
  // On the inside of a bend tighter than the road is wide, the rows across would cross over each
  // other and fold the strip (a sawtooth of dark, back-facing triangles). Hold a point that would
  // go backwards where the row before left it instead.
  for (let k = 1; k < lifted.length; k++) {
    const { dx, dz } = samples[k];
    lifted[k].forEach((p, q) => {
      const prev = lifted[k - 1][q];
      if ((p.x - prev.x) * dx + (p.z - prev.z) * dz < 0) p.copy(prev);
    });
  }
  liftOverGround(field, lifted);
  // Two layers: the kerb, the whole width in the edge colour, and the paving down the middle,
  // drawn after every kerb (see layerMesh). Every road's paving then covers every road's kerb, so
  // where roads fork, cross or overlap they read as one road, with kerb only round the outside.
  const kerb: Layer = { positions: [], colors: [], normals: [] };
  const paving: Layer = { positions: [], colors: [], normals: [] };
  const last = ROAD_ACROSS.length - 1;
  /**
   * A quad from row a (earlier) to row b (later), 0 the left-hand corner and 1 the right.
   * Wound anticlockwise seen from above, so only its top is drawn: where the strip tips away past
   * the line of sight (the far side of a crest, an embankment dropping off it) its underside is
   * culled rather than drawn dark.
   * Each triangle is lit as the ground facet under its middle is, flat: the road takes the light
   * and shade of the ground it lies on, facet for facet, so it reads as part of the low-poly
   * ground rather than a smooth ribbon laid over it (smoothed normals, or the strip's own, gave
   * raised roads and their banks a rounded look with a shaded edge of their own).
   */
  const quad = (a0: THREE.Vector3, a1: THREE.Vector3, b0: THREE.Vector3, b1: THREE.Vector3, paved: boolean) => {
    for (const t of [
      [a0, b1, b0],
      [a0, a1, b1],
    ]) {
      const own = new THREE.Vector3().subVectors(t[1], t[0]).cross(new THREE.Vector3().subVectors(t[2], t[0])).normalize();
      const nv = groundNormal(field, (t[0].x + t[1].x + t[2].x) / 3, (t[0].z + t[1].z + t[2].z) / 3).add(own).normalize();
      for (const v of t) {
        kerb.positions.push(v.x, v.y, v.z);
        kerb.colors.push(edge.r, edge.g, edge.b);
        kerb.normals.push(nv.x, nv.y, nv.z);
        if (!paved) continue;
        paving.positions.push(v.x, v.y, v.z);
        paving.colors.push(fill.r, fill.g, fill.b);
        paving.normals.push(nv.x, nv.y, nv.z);
      }
    }
  };
  /**
   * The foot of the embankment below a point on the road's edge, out along (ox, oz): on the
   * ground just past the road, tucked a little under it, and farther out the more the road stands
   * over the ground (`rise`), so a raised road sits on a sloped bank (a trapezoid in section)
   * rather than on nothing.
   */
  const foot = (v: THREE.Vector3, ox: number, oz: number, rise = Math.max(0, v.y - meshHeightAt(field, v.x, v.z))) => {
    const w = SKIRT_OUT + rise * EMBANK_RUN;
    const x = v.x + ox * w;
    const z = v.z + oz * w;
    return new THREE.Vector3(x, Math.min(v.y, meshHeightAt(field, x, z)) - SKIRT_DOWN - rise * EMBANK_DIVE, z);
  };
  // How high each row's edges stand over the ground. The embankments' width runs smoothly between
  // rows from these (measured at every step, it jumped about with the ground's facets and gave the
  // bank a ragged foot).
  const rises = lifted.map((r) => [r[0], r[last]].map((v) => Math.max(0, v.y - meshHeightAt(field, v.x, v.z))));
  const drawn = (k: number) => k >= 1 && k < samples.length && dry(samples[k - 1]) && dry(samples[k]);
  for (let k = 1; k < samples.length; k++) {
    if (!drawn(k)) continue;
    const r0 = lifted[k - 1];
    const r1 = lifted[k];
    // The first and last stretch are kerb right across, so a road's bare end has an edge like its sides.
    const endKerb = k === 1 || k === samples.length - 1;
    for (let q = 1; q <= last; q++) {
      quad(r0[q - 1], r0[q], r1[q - 1], r1[q], q > 1 && q < last && !endKerb);
    }
    // An embankment down each side, its foot following the ground every half unit or so (between
    // rows up to ROW_MAX apart the ground can dip away under the road's straight edge, and a foot
    // only at the rows left a gap under the road there, seen from low down).
    const a = samples[k - 1];
    const b = samples[k];
    for (const side of [-1, 1]) {
      const e = side < 0 ? 0 : last;
      const steps = Math.max(1, Math.ceil(r0[e].distanceTo(r1[e]) / 0.5));
      let prevTop = r0[e];
      let prevFoot: THREE.Vector3 | null = null;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const top = new THREE.Vector3().lerpVectors(r0[e], r1[e], t);
        const dx = a.dx + (b.dx - a.dx) * t;
        const dz = a.dz + (b.dz - a.dz) * t;
        const len = Math.hypot(dx, dz) || 1;
        const ri = side < 0 ? 0 : 1;
        const f = foot(top, (-dz / len) * side, (dx / len) * side, rises[k - 1][ri] + (rises[k][ri] - rises[k - 1][ri]) * t);
        if (prevFoot) {
          if (side < 0) quad(prevFoot, prevTop, f, top, false);
          else quad(prevTop, prevFoot, top, f, false);
        }
        prevTop = top;
        prevFoot = f;
      }
    }
  }
  // Where a raised road stops (at the ends of its run, and either side of water or a bridge), an
  // embankment down its end too, so from along the road there's no open underside to see.
  for (let k = 0; k < samples.length; k++) {
    const start = drawn(k + 1) && !drawn(k);
    const end = drawn(k) && !drawn(k + 1);
    if (!start && !end) continue;
    const r = lifted[k];
    if (Math.max(...r.map((v) => v.y - meshHeightAt(field, v.x, v.z))) < CAP_RISE) continue;
    const { dx, dz } = samples[k];
    const sign = start ? -1 : 1;
    // The end's own row with the side feet at its corners, and the feet out beyond it.
    const row = [foot(r[0], dz, -dx), ...r, foot(r[last], -dz, dx)];
    const toe = row.map((v, c) => (c === 0 || c === row.length - 1 ? v : foot(v, dx * sign, dz * sign)));
    for (let q = 1; q < row.length; q++) {
      const [a0, a1, b0, b1] = start ? [toe[q - 1], toe[q], row[q - 1], row[q]] : [row[q - 1], row[q], toe[q - 1], toe[q]];
      quad(a0, a1, b0, b1, false);
    }
  }
  if (kerb.positions.length === 0) return null;
  return { kerb, paving };
}

/** One layer of a road's strip (see buildRoad). */
interface Layer {
  positions: number[];
  colors: number[];
  normals: number[];
}

/** Several roads' layers as one. */
function mergeLayers(layers: Layer[]): Layer {
  return { positions: layers.flatMap((l) => l.positions), colors: layers.flatMap((l) => l.colors), normals: layers.flatMap((l) => l.normals) };
}

/**
 * The material for one layer of the roads' strips (see buildRoad). Kerbs
 * are drawn after the ground and write no depth, and pavings after them, so
 * any road's paving covers any road's kerb wherever they overlap, even where
 * the two strips sit at slightly different heights.
 */
function roadMaterial(offset: number, depthWrite: boolean): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset, depthWrite });
}

/** A layer as a mesh, drawn in `order` (kerbs 1, pavings 2: see roadMaterial). */
function layerMesh(layer: Layer, material: THREE.Material, order: number): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(layer.positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(layer.colors, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(layer.normals, 3));
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = order;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * The road strip's corners sit on the ground, but between them the ground
 * can bulge up through it: over a hilltop, or a ridge between two of the
 * ground's triangles. Raise each quad of the strip by however far the ground
 * comes up inside it, raising the corners nearest the bulge most (a few
 * passes, as raising one quad's corners moves its neighbours').
 * Each quad is drawn as two triangles split from r0[q-1] to r1[q], as below.
 */
function liftOverGround(field: Battlefield, rows: THREE.Vector3[][]): void {
  for (let pass = 0; pass < 3; pass++) {
    const lift = rows.map((r) => r.map(() => 0));
    for (let k = 1; k < rows.length; k++) {
      for (let q = 1; q < rows[k].length; q++) {
        const a = rows[k - 1][q - 1];
        const b = rows[k][q - 1];
        const c = rows[k][q];
        const d = rows[k - 1][q];
        // Checked at least every 0.4 or so either way, however long the panel.
        const n = Math.max(4, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(d)) / 0.4));
        for (let su = 0; su <= n; su++) {
          for (let sv = 0; sv <= n; sv++) {
            // u across (a to d), v along (a to b).
            const u = su / n;
            const v = sv / n;
            const x = (a.x * (1 - u) + d.x * u) * (1 - v) + (b.x * (1 - u) + c.x * u) * v;
            const z = (a.z * (1 - u) + d.z * u) * (1 - v) + (b.z * (1 - u) + c.z * u) * v;
            // Which triangle, and how much each of its corners counts here.
            const upper = v >= u;
            const wa = upper ? 1 - v : 1 - u;
            const wm = upper ? v - u : u - v;
            const wc = upper ? u : v;
            const mid = upper ? b : d;
            const y = a.y * wa + mid.y * wm + c.y * wc;
            const poke = meshHeightAt(field, x, z) + 0.03 - y;
            if (poke <= 0) continue;
            // Raise the corners in proportion to their weight here, the least that covers the ground.
            const per = poke / (wa * wa + wm * wm + wc * wc);
            const raise = (kk: number, qq: number, w: number) => (lift[kk][qq] = Math.max(lift[kk][qq], per * w));
            raise(k - 1, q - 1, wa);
            raise(k, q, wc);
            if (upper) raise(k, q - 1, wm);
            else raise(k - 1, q, wm);
          }
        }
      }
    }
    // Each row rises as one, by the most any of its points needs: raising single corners
    // crumpled the strip into a sawtooth of facets on rough ground.
    // and the lift eases in and out along the road (rising at most LIFT_GRADE per unit), so a
    // panel lifted over a bump doesn't stand as a step above the next.
    const most = lift.map((l) => Math.max(...l));
    const gap = (k: number) => rows[k][0].distanceTo(rows[k - 1][0]) + rows[k][rows[k].length - 1].distanceTo(rows[k - 1][rows[k].length - 1]);
    for (let k = 1; k < rows.length; k++) most[k] = Math.max(most[k], most[k - 1] - (LIFT_GRADE * gap(k)) / 2);
    for (let k = rows.length - 2; k >= 0; k--) most[k] = Math.max(most[k], most[k + 1] - (LIFT_GRADE * gap(k + 1)) / 2);
    rows.forEach((r, k) => {
      for (const p of r) p.y += most[k];
    });
  }
}

/**
 * A bridge deck's thickness, and how far its ends' aprons reach out to meet
 * the ground ahead: as far as it takes to come down to it no steeper than
 * APRON_GRADE, between APRON_MIN and APRON.
 */
const SLAB = 0.35;
const APRON = 1.2;
const APRON_MIN = 0.3;
const APRON_GRADE = 0.5;

type P3 = [number, number, number];

/**
 * A bridge: a concrete deck from bank to bank, with railings, on piers over
 * the water and on solid walls down to the ground over land (so nothing looks
 * like it's slipping under it). Its open ramps (see Battlefield.openRamps)
 * have wings sloping down to the ground at the sides, wide at the foot and
 * narrowing to nothing where the railing starts, and an apron at each end.
 */
/** How far a raised drawbridge tips up from flat (radians), and how fast it swings (radians a second). */
const DRAWBRIDGE_TILT = 1.25;
const DRAWBRIDGE_SWING = 0.45;

/** A drawbridge's deck as one leaf, hinged at the end by its drawbridge house: how far it's tipped up, and how far it's going. */
interface Leaf {
  mesh: THREE.Object3D;
  /** The hinge, and the axis it turns about (across the deck, so the far end goes up). */
  hinge: THREE.Vector3;
  axis: THREE.Vector3;
  angle: number;
  target: number;
}

/** A drawbridge's leaf, hinged at its end nearer the drawbridge house (the outpost that works it). */
function drawbridgeLeaf(field: Battlefield, bridge: Bridge, mesh: THREE.Object3D): Leaf {
  const houses = field.outpostSites.filter((o) => o.kind === 'drawbridge');
  const near = (x: number, z: number) => Math.min(Infinity, ...houses.map((o) => Math.hypot(o.x - x, o.z - z)));
  const fromA = near(bridge.ax, bridge.az) <= near(bridge.bx, bridge.bz);
  const [hx, hz, fx, fz] = fromA ? [bridge.ax, bridge.az, bridge.bx, bridge.bz] : [bridge.bx, bridge.bz, bridge.ax, bridge.az];
  const len = Math.hypot(fx - hx, fz - hz);
  // Along the deck toward its far end, crossed with up: turning about it lifts the far end.
  const axis = new THREE.Vector3(-(fz - hz) / len, 0, (fx - hx) / len);
  return { mesh, hinge: new THREE.Vector3(hx, bridge.level, hz), axis, angle: 0, target: 0 };
}

const turn = new THREE.Vector3();

/** Swing a drawbridge's leaf on toward up or down. */
function swingLeaf(leaf: Leaf, dt: number): void {
  if (leaf.angle === leaf.target) return;
  const step = DRAWBRIDGE_SWING * dt;
  leaf.angle = leaf.angle < leaf.target ? Math.min(leaf.target, leaf.angle + step) : Math.max(leaf.target, leaf.angle - step);
  // The mesh is built in map coordinates: turn it about the hinge.
  leaf.mesh.quaternion.setFromAxisAngle(leaf.axis, leaf.angle);
  turn.copy(leaf.hinge).applyQuaternion(leaf.mesh.quaternion);
  leaf.mesh.position.copy(leaf.hinge).sub(turn);
}

function buildBridge(field: Battlefield, bridge: Bridge): THREE.Group {
  const g = new THREE.Group();
  const dx = bridge.bx - bridge.ax;
  const dz = bridge.bz - bridge.az;
  const length = Math.hypot(dx, dz);
  const ux = dx / length;
  const uz = dz / length;
  // Across the deck (the side Battlefield.wingAt measures as positive).
  const nx = uz;
  const nz = -ux;
  const half = bridge.width / 2;
  const heading = Math.atan2(-dz, dx);
  // Engineers' bridges are timber on trestles; the map's are concrete.
  const timber = bridge.builtBy !== undefined;
  // Rime's are ice: pale, glassy blue.
  const ice = bridge.ice === true;
  // Drawn a touch in front of the ground: the deck's ends, aprons and wings come down onto ground cut to just under them, and would flicker with it.
  const deck = new THREE.MeshStandardMaterial({ color: ice ? 0xd6eef8 : timber ? 0x8a6a46 : 0x9c978c, flatShading: true, roughness: ice ? 0.3 : 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const dark = new THREE.MeshStandardMaterial({ color: ice ? 0x8fbcd4 : timber ? 0x5a4630 : 0x5f5b55, flatShading: true, roughness: ice ? 0.3 : 0.9 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x6c7278, flatShading: true, roughness: 0.6, metalness: 0.3 });
  const top: number[] = [];
  const under: number[] = [];
  // Each face wound to face `facing` (one-sided, so the shadow pass draws only the far side and the deck doesn't shadow itself into a moire).
  const quad = (out: number[], a: P3, b: P3, c: P3, d: P3, facing: P3) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] >= 0) out.push(...a, ...b, ...c, ...a, ...c, ...d);
    else out.push(...a, ...d, ...c, ...a, ...c, ...b);
  };
  const UP: P3 = [0, 1, 0];
  const DOWN: P3 = [0, -1, 0];
  const across = (s: number): P3 => [nx * (s === 0 ? -1 : 1), 0, nz * (s === 0 ? -1 : 1)];
  // A skirt down from an outer edge into the ground, so nothing shows under it from any side.
  const sink = (p: P3): P3 => [p[0], Math.min(p[1], field.heightAt(p[0], p[2])) - 0.5, p[2]];
  const skirt = (a: P3, b: P3, facing: P3) => quad(under, a, b, sink(b), sink(a), facing);
  const sea = field.seaLevel;
  const groundAt = (x: number, z: number) => Math.max(field.heightAt(x, z), sea) + 0.03;

  // Stations along the deck: about every 0.75 m, and exactly where each open ramp ends.
  const [ea, eb] = field.openRamps(bridge);
  const steps = Math.max(2, Math.ceil(length / 0.75));
  const ts = new Set<number>();
  for (let s = 0; s <= steps; s++) ts.add(s / steps);
  ts.add(Math.min(1, ea / length));
  ts.add(Math.max(0, 1 - eb / length));
  const stations = [...ts].sort((a, b) => a - b).filter((t, k, all) => k === 0 || t - all[k - 1] > 0.02 / length);
  const [fa, fb] = field.rampFlares(bridge);
  const flareAt = (t: number, k: 0 | 1) => {
    const sa = t * length;
    const sb = (1 - t) * length;
    if (sa < ea) return fa[k] * (1 - sa / ea);
    if (sb < eb) return fb[k] * (1 - sb / eb);
    return 0;
  };
  interface Station {
    t: number;
    x: number;
    z: number;
    y: number;
    wet: boolean;
    /** Per side (-1, +1): the deck's edge on top, the foot of the wall or fascia under it, and the wing's outer edge on the ground. */
    edge: [P3, P3];
    foot: [P3, P3];
    wing: [P3, P3];
  }
  const at = (t: number): Station => {
    const x = bridge.ax + dx * t;
    const z = bridge.az + dz * t;
    const y = field.deckAlong(bridge, t);
    const wet = field.isWater(x, z);
    const edge: P3[] = [];
    const foot: P3[] = [];
    const wing: P3[] = [];
    for (const side of [-1, 1]) {
      const flare = flareAt(t, side < 0 ? 0 : 1);
      const ex = x + nx * side * half;
      const ez = z + nz * side * half;
      edge.push([ex, y, ez]);
      // Over water (under the deck's edge, even where its middle's on land), a fascia; over land, a wall down into it.
      foot.push([ex, wet || field.isWater(ex, ez) ? y - SLAB : Math.min(y - SLAB, field.heightAt(ex, ez) - 0.3), ez]);
      const wx = x + nx * side * (half + flare);
      const wz = z + nz * side * (half + flare);
      wing.push(flare > 0.01 ? [wx, Math.min(y, groundAt(wx, wz)), wz] : edge[edge.length - 1]);
    }
    return { t, x, z, y, wet, edge: edge as [P3, P3], foot: foot as [P3, P3], wing: wing as [P3, P3] };
  };
  const all = stations.map(at);
  const low = (p: P3): P3 => [p[0], p[1] - SLAB, p[2]];

  for (let k = 0; k + 1 < all.length; k++) {
    const a = all[k];
    const b = all[k + 1];
    quad(top, a.edge[0], b.edge[0], b.edge[1], a.edge[1], UP);
    quad(under, low(a.edge[0]), low(b.edge[0]), low(b.edge[1]), low(a.edge[1]), DOWN);
    for (const s of [0, 1]) {
      // The side: a fascia over the water, a solid wall down into the ground over land.
      quad(under, a.edge[s], b.edge[s], b.foot[s], a.foot[s], across(s));
      // A ramp's wing, sloping from the deck's edge to the ground, skirted down into it at its outer edge.
      if (a.wing[s] !== a.edge[s] || b.wing[s] !== b.edge[s]) {
        quad(top, a.edge[s], b.edge[s], b.wing[s], a.wing[s], UP);
        skirt(a.wing[s], b.wing[s], across(s));
      }
    }
    // Railings along the railed stretch.
    const tm = (a.t + b.t) / 2;
    if (field.railedAt(bridge, tm)) {
      const seg = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y);
      const pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
      for (const side of [-1, 1]) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(seg + 0.05, 0.3, 0.12), rail);
        r.position.set((a.x + b.x) / 2 + nx * side * (half - 0.06), (a.y + b.y) / 2 + 0.15, (a.z + b.z) / 2 + nz * side * (half - 0.06));
        r.rotation.set(0, heading, pitch, 'YXZ');
        g.add(r);
      }
    }
    // Piers where the deck is over water.
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    if (k % 4 === 2 && field.isWater(mx, mz)) {
      const bottom = field.heightAt(mx, mz) - 0.3;
      const ceiling = (a.y + b.y) / 2 - SLAB;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.7, ceiling - bottom, bridge.width * 0.8), dark);
      pier.position.set(mx, (ceiling + bottom) / 2, mz);
      pier.rotation.y = heading;
      g.add(pier);
    }
  }
  // Each end: its face, and an apron running on out to the ground ahead, so a bank that slopes across the bridge never leaves the deck's end standing proud.
  for (const [end, out] of [
    [all[0], -1],
    [all[all.length - 1], 1],
  ] as const) {
    const forward: P3 = [ux * out, 0, uz * out];
    quad(under, end.edge[0], end.edge[1], end.foot[1], end.foot[0], forward);
    const line: P3[] = [end.wing[0], end.edge[0], end.edge[1], end.wing[1]];
    const step = Math.max(...line.map((p) => p[1] - groundAt(p[0] + ux * out * APRON, p[2] + uz * out * APRON)));
    const reach = Math.min(APRON, Math.max(APRON_MIN, step / APRON_GRADE));
    const ahead = line.map((p): P3 => {
      const x = p[0] + ux * out * reach;
      const z = p[2] + uz * out * reach;
      return [x, Math.min(p[1], groundAt(x, z)), z];
    });
    for (let k = 0; k + 1 < line.length; k++) {
      quad(top, line[k], line[k + 1], ahead[k + 1], ahead[k], UP);
      skirt(ahead[k], ahead[k + 1], forward);
    }
    skirt(line[0], ahead[0], across(0));
    skirt(line[3], ahead[3], across(1));
  }
  for (const [positions, material] of [
    [top, deck],
    [under, dark],
  ] as const) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, material));
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

function buildSkirt(field: Battlefield): THREE.Mesh {
  const { cols, rows } = field.config;
  const positions: number[] = [];
  // Walk the perimeter counter-clockwise (seen from above) so faces point outward.
  const ring: [number, number][] = [];
  for (let i = 0; i < cols; i++) ring.push([i, 0]);
  for (let j = 0; j < rows; j++) ring.push([cols, j]);
  for (let i = cols; i > 0; i--) ring.push([i, rows]);
  for (let j = rows; j > 0; j--) ring.push([0, j]);
  ring.push(ring[0]);

  for (let k = 0; k < ring.length - 1; k++) {
    const [i0, j0] = ring[k];
    const [i1, j1] = ring[k + 1];
    const x0 = field.vertexX(i0);
    const z0 = field.vertexZ(j0);
    const x1 = field.vertexX(i1);
    const z1 = field.vertexZ(j1);
    const y0 = field.vertexHeight(i0, j0);
    const y1 = field.vertexHeight(i1, j1);
    positions.push(x0, y0, z0, x0, SKIRT_BOTTOM, z0, x1, SKIRT_BOTTOM, z1);
    positions.push(x0, y0, z0, x1, SKIRT_BOTTOM, z1, x1, y1, z1);
  }
  const b = field.bounds;
  // Board underside, so nothing is see-through from a low angle.
  positions.push(b.minX, SKIRT_BOTTOM, b.minZ, b.maxX, SKIRT_BOTTOM, b.minZ, b.maxX, SKIRT_BOTTOM, b.maxZ);
  positions.push(b.minX, SKIRT_BOTTOM, b.minZ, b.maxX, SKIRT_BOTTOM, b.maxZ, b.minX, SKIRT_BOTTOM, b.maxZ);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const colors = new Float32Array(positions.length);
  for (let k = 0; k < positions.length; k += 3) {
    // Darken toward the bottom for a layered soil look.
    const t = Math.max(0, Math.min(1, (positions[k + 1] - SKIRT_BOTTOM) / 4));
    const c = new THREE.Color().lerpColors(BOARD, SOIL, t);
    colors.set([c.r, c.g, c.b], k);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide }),
  );
}

/**
 * A dam's reservoir (see world/traits.ts, Reservoir): its water as a flat
 * round sheet cut off along the dam's water face, tucked into the banks at
 * its edge, standing at the reservoir's level while the dam holds. Once the
 * dam goes it drains down to the sea as the valley floods (`update`, when
 * the ground changes), and then it's just more of the sea.
 */
function buildPool(field: Battlefield): { mesh: THREE.Mesh; update(): void } | null {
  const plain = field.traits.flood;
  const pool = plain?.pool;
  if (!plain || !pool) return null;
  const sea = field.seaLevel;
  const r = pool.radius + 0.6;
  const n = 48;
  const ring: [number, number][] = [];
  for (let a = 0; a < n; a++) {
    const ang = (a / n) * Math.PI * 2;
    let x = Math.cos(ang) * r;
    let z = Math.sin(ang) * r;
    // Onto the dam's water face, where the round would reach past it.
    const d = x * pool.ux + z * pool.uz;
    if (d < -pool.cut) {
      x -= pool.ux * (d + pool.cut);
      z -= pool.uz * (d + pool.cut);
    }
    ring.push([pool.x + x, pool.z + z]);
  }
  const pos: number[] = [];
  for (let a = 0; a < n; a++) {
    const [x1, z1] = ring[a];
    const [x2, z2] = ring[(a + 1) % n];
    pos.push(pool.x, 0, pool.z, x2, 0, z2, x1, 0, z1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: BIOMES[field.config.biome].water, transparent: true, opacity: 0.78, roughness: 0.25, metalness: 0.1 }),
  );
  mesh.name = 'reservoir';
  mesh.receiveShadow = true;
  const update = () => {
    // Drained as far as the valley's flooded.
    let under = 0;
    for (const k of plain.verts) if (field.heights[k] < sea) under++;
    const level = sea + (pool.level - sea) * (1 - under / Math.max(1, plain.verts.length));
    mesh.position.y = level;
    mesh.visible = level > sea + 0.03;
  };
  update();
  return { mesh, update };
}

function buildWater(field: Battlefield): THREE.Mesh {
  const b = field.bounds;
  const geo = new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ);
  geo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: BIOMES[field.config.biome].water,
      transparent: true,
      opacity: 0.78,
      roughness: 0.25,
      metalness: 0.1,
    }),
  );
  water.position.y = field.seaLevel;
  water.receiveShadow = true;
  water.name = 'water';
  return water;
}
