import { Rng, hashSeed } from '../core/rng';
import { MAP_EDGES } from '../game/baseTiers';
import { STYLE_IDS } from '../game/commander/advice';
import { DOCTRINE_IDS } from '../game/doctrines';
import { FACTIONS } from '../game/factions';
import { BASE_TECH_IDS } from '../game/techs';
import type { RememberedFort } from '../world/scars';
import { BattleArmy, BattleRequest, Development, freshMemory, Nation, Province, PROVINCE_FEATURES, ProvinceFeature, TERRAIN_BANDS } from './province';

/*
 * Roll a province: a made-up province, the nations fighting over it and
 * what it remembers, as a campaign might hand the generator one, for single
 * battles (the setup screen's "Roll a province") and for testing the
 * generator against every kind of battle before the campaign map exists.
 */

const FIRST = ['Vell', 'Ard', 'Kest', 'Mor', 'Thal', 'Brin', 'Cael', 'Dun', 'Esk', 'Gar', 'Hollow', 'Iron', 'Lark', 'Nor', 'Rook', 'Sall', 'Tarn', 'Wyn'];
const LAST = ['mark', 'reach', 'ford', 'moor', 'vale', 'hold', 'gate', 'fen', 'crag', 'wold', 'march', 'stead', 'mere', 'down'];
const HULK_KINDS = ['Titan', 'Dreadnought', 'Colossus', 'Juggernaut', 'Behemoth'];
const HULK_NAMES = ['Kestrel', 'Anvil', 'Sorrow', 'Old Tom', 'Bellwether', 'Hammerfall', 'Long Patience', 'Saint Iris', 'Graven'];

/** A province name, from the seed. */
export function provinceName(rng: Rng): string {
  return FIRST[rng.int(0, FIRST.length - 1)] + LAST[rng.int(0, LAST.length - 1)];
}

/**
 * A random battle request: a province (band, features, development,
 * memory), two to three nations, and the attack. `seed` is any text; the
 * same seed rolls the same province.
 */
export function rollProvince(seed: string): BattleRequest {
  const rng = new Rng(hashSeed(`province:${seed}`));
  const sides = rng.chance(0.2) ? 3 : 2;
  // Nations wear the usual factions' names and colours, each with a doctrine of its own.
  const slots = shuffle(rng, FACTIONS.slice(0, 8).map((f) => f));
  const doctrines = shuffle(rng, [...DOCTRINE_IDS]);
  const nations: Nation[] = Array.from({ length: sides }, (_, i) => ({
    id: `n${i}`,
    name: slots[i].name,
    color: slots[i].primary,
    doctrine: doctrines[i],
    style: STYLE_IDS[rng.int(0, STYLE_IDS.length - 1)],
    // A couple of common techs at most (the trees are big; the generator is tested with a few).
    techs: BASE_TECH_IDS.filter(() => rng.chance(0.25)),
  }));
  const development = rng.int(0, 4) as Development;
  const features: ProvinceFeature[] = [];
  for (let n = rng.chance(0.6) ? rng.int(1, 2) : 0; n > 0; n--) {
    const f = PROVINCE_FEATURES[rng.int(0, PROVINCE_FEATURES.length - 1)];
    if (!features.includes(f)) features.push(f);
  }
  const memory = freshMemory();
  const battles = rng.chance(0.65) ? rng.int(1, 9) : 0;
  if (battles > 0) {
    memory.battles = battles;
    memory.lastTurn = rng.int(1, 40);
    memory.heat = r2(rng.range(0.1, 1));
    memory.front = { angle: Math.round(rng.range(0, 180)), offset: r2(rng.range(-0.3, 0.3)) };
    const forts = rng.int(0, 3);
    for (let n = 0; n < forts; n++) {
      const kind: RememberedFort['kind'] = (['wall', 'pillbox', 'trench'] as const)[rng.int(0, 2)];
      memory.forts.push({ kind, x: r2(rng.range(-0.6, 0.6)), z: r2(rng.range(-0.6, 0.6)), heading: Math.round(rng.range(0, 180)) });
    }
    memory.towns = [0, 1].map(() => ({ ruined: rng.chance(0.5) ? r2(rng.range(0, 0.6)) : 0, grudges: rng.chance(0.3) ? [`n${rng.int(1, sides - 1)}`] : [] }));
    if (memory.heat > 0.6 && rng.chance(0.5)) memory.landmarks.push({ name: `the ${HULK_KINDS[rng.int(0, HULK_KINDS.length - 1)]} ${HULK_NAMES[rng.int(0, HULK_NAMES.length - 1)]}`, turn: rng.int(1, memory.lastTurn) });
  }
  const province: Province = {
    id: `p-${seed}`,
    name: provinceName(rng),
    seed: `province-${seed}`,
    band: TERRAIN_BANDS[rng.int(0, TERRAIN_BANDS.length - 1)],
    features,
    development,
    owner: 'n0',
    capital: development === 4,
    memory,
  };
  const edges = shuffle(rng, [...MAP_EDGES]);
  const army = (nation: string, i: number): BattleArmy => ({
    nation,
    strength: half(rng.range(2, 7)),
    committed: r2(rng.range(0.3, 1)),
    from: edges[i % edges.length],
    supplied: rng.chance(0.85),
  });
  const attackers = Array.from({ length: sides - 1 }, (_, i) => army(`n${i + 1}`, i));
  const stationed = rng.chance(0.5);
  const meeting = stationed && !province.capital && rng.chance(0.2);
  return {
    province,
    nations,
    turn: Math.max(memory.lastTurn + 1, rng.int(1, 60)),
    attackers,
    defender: stationed ? army('n0', sides) : null,
    reserve: half(rng.range(3, 8)),
    ...(meeting ? { meeting: true } : {}),
  };
}

/** Rounded to hundredths, never -0 (which a link would read back as 0). */
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;
const half = (v: number) => Math.round(v * 2) / 2 || 0;

function shuffle<T>(rng: Rng, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
