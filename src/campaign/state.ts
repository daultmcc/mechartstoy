import type { DoctrineId } from '../game/doctrines';
import { hashSeed, Rng } from '../core/rng';
import type { MapEdge } from '../game/baseTiers';
import { CAMPAIGN_MAPS } from './maps';
import type { CampaignMap, LinkKind } from './maps/types';
import { BorderKind, fixedBorder, isBorderKind } from './borders';
import { BattleArmy, BattleRequest, Development, freshMemory, Nation, Province, PROVINCE_FEATURES, TERRAIN_BANDS } from './province';

/*
 * A campaign's whole state (campaign plan, PR 2): one plain JSON object, so
 * a save is the state itself. Provinces are the battle generator's
 * Province, so it needs no adapter. Every random choice draws from a stream
 * named by the campaign seed and what it's for (see stream), so a campaign
 * is fully described by its start and every turn's orders: the same seed
 * and orders give the same campaign, battles included.
 */

export const CAMPAIGN_VERSION = 1;

/** How an army reacts to an enemy coming near (the campaign doc's C38 stances). */
export type Stance = 'hold' | 'screen' | 'advance' | 'evade';
export const STANCES: Stance[] = ['hold', 'screen', 'advance', 'evade'];

export interface CampaignProvince extends Province {
  /** Where its middle lies on the map, 0 to 100 each way, y running south. */
  x: number;
  y: number;
  /** The development it rebuilds towards after a battle: what it started the campaign with. */
  home: Development;
  /** The nation it started the campaign in: its home ground stays with the land, whoever holds it. Unset on older saves (then the holder's). */
  homeNation?: string;
}

export interface Link {
  a: string;
  b: string;
  kind: LinkKind;
  /** The country between them, which an attack crosses (see borders.ts); unset on saves from before borders. */
  border?: BorderKind;
}

export interface NationState extends Nation {
  /** Its capital province, or null while it has none (it names a new one after losing it). */
  capital: string | null;
  /** Strength at home, in full armies: what new armies are raised from, and what a province with no army defends with. */
  reserve: number;
  /** Industry stored towards the next army's worth. */
  industry: number;
  /** Research points not yet spent. */
  research: number;
  /** Out of the campaign: no provinces and no armies left. */
  out: boolean;
  /** The turn its capital fell, while it's still without one or recovering (industry is halved), else null. */
  capitalFell: number | null;
}

export interface Army {
  id: string;
  nation: string;
  province: string;
  /** Strength in full armies. */
  strength: number;
  stance: Stance;
  /** Whether it's in supply (traced each turn from its nation's capital). */
  supplied: boolean;
  /** The province it last moved from, where it falls back to after a beaten attack; null if it hasn't moved. */
  cameFrom: string | null;
}

export interface CampaignSettings {
  /** Attacks each nation may launch a turn. */
  attacksPerTurn: number;
  /** Turns before the campaign ends on the win condition's terms. */
  turnLimit: number;
  /** Share of all provinces that wins outright. */
  winShare: number;
  /**
   * A nation gets one more attack a turn for every this many provinces it
   * holds past the first lot (0 for never): an empire fights on more fronts
   * than a nation of four provinces, so the big maps don't stall once a few
   * large nations face each other (campaign sims, PR 6).
   */
  provincesPerAttack: number;
  /** Development levels a province loses when taken (unset: the aftermath's own rule, one or two by how the base fell). */
  captureLoss?: number;
  /**
   * A nation down to this share of the provinces it started with gives up:
   * what land it has left goes to whoever holds its old capital, or if it
   * still holds that, to whoever took the most of its land, and its armies
   * and reserve are lost (unset or 0: nations fight to the last province). Without it the big maps stall: a beaten
   * nation's last few provinces each take a battle against a full garrison
   * and the reserve it has saved (campaign sims, PR 6).
   */
  capitulate?: number;
  /**
   * Development levels a province with no neighbour of its own nation loses
   * each upkeep, down to 1 (unset or 0: none). A pocket left behind the
   * front withers, so it is cheap to mop up later and not a fortress the
   * attacker has to go back for.
   */
  isolationLoss?: number;
  /**
   * Reserve a nation can hold for each province it holds, if that comes to
   * more than RESERVE_CAP (unset or 0: RESERVE_CAP for everyone). With one
   * cap for all, an empire's industry is wasted past the first few
   * provinces and the big maps stall at seven to nine empires of about the
   * same strength (campaign sims, PR 6). At 3 a province the cap is several
   * turns of income, so biding time for a big attack pays.
   */
  reservePerProvince?: number;
  /**
   * Diminishing returns on industry: a nation's industry past INDUSTRY_BASE
   * a turn counts as INDUSTRY_BASE x (industry / INDUSTRY_BASE)^this (unset
   * or 1: a straight line). In a straight line every capture swings both
   * nations' income by a quarter or so, and the early leader usually wins:
   * at 0.85 the Strait's turn-15 leader wins about as often as chance
   * (campaign sims, PR 6). Extra attacks per size and occupation penalties
   * were tried and did not touch the snowball.
   */
  industryPower?: number;
}

export const DEFAULT_CAMPAIGN_SETTINGS: CampaignSettings = { attacksPerTurn: 1, turnLimit: 60, winShare: 0.5, provincesPerAttack: 6, captureLoss: 1, isolationLoss: 1, capitulate: 0.25, reservePerProvince: 3, industryPower: 0.85 };

/** How many attacks a nation may launch this turn. */
export function attacksFor(c: Campaign, nation: string): number {
  const per = c.settings.provincesPerAttack ?? 0;
  if (!per) return c.settings.attacksPerTurn;
  const held = c.provinces.filter((p) => p.owner === nation).length;
  return Math.max(c.settings.attacksPerTurn, Math.ceil(held / per));
}

/** What happened in a turn, kept for the turn report and for replaying it. */
export interface TurnRecord {
  turn: number;
  lines: string[];
  /** Each battle fought: where, who attacked and defended, the attackers' chance as quick-resolve saw it, and who held the province after. */
  battles?: { province: string; attackers: string[]; defender: string; chance: number; held: string; meeting: boolean; strike?: boolean }[];
  /** Per nation: its armies that neither moved nor attacked. */
  idle?: Record<string, number>;
  /** Armies there were when orders were given. */
  armies?: number;
}

export interface Campaign {
  version: number;
  seed: string;
  map: string;
  /** The turn about to be played (the first is 1). */
  turn: number;
  settings: CampaignSettings;
  provinces: CampaignProvince[];
  links: Link[];
  nations: NationState[];
  armies: Army[];
  /** The number the next army raised takes (army ids are a0, a1, ...). */
  nextArmy: number;
  log: TurnRecord[];
  /** The winning nation, once there is one. */
  winner: string | null;
}

/** The armies each nation starts with: one at its capital and one at its most exposed province. */
const START_ARMIES = { capital: 4, border: 3 };
/** Each nation's starting reserve, in full armies. */
const START_RESERVE = 5;
/** An army of this strength or more brings a full camp (see campFor in generator.ts). */
export const FULL_CAMP_STRENGTH = 6;

/** Start a campaign on a map. The seed sets every battlefield's look and every random choice after. */
export function newCampaign(mapId: string, seed: string, settings: Partial<CampaignSettings> = {}): Campaign {
  const map: CampaignMap | undefined = CAMPAIGN_MAPS[mapId];
  if (!map) throw new Error(`Unknown campaign map ${mapId}`);
  const provinces: CampaignProvince[] = map.provinces.map((p) => ({
    id: p.id,
    name: p.name,
    seed: `${map.id}:${p.id}:${seed}`,
    band: p.band,
    features: [...p.features],
    development: p.development,
    owner: p.nation,
    capital: !!p.capital,
    memory: freshMemory(),
    x: p.x,
    y: p.y,
    home: p.development,
    homeNation: p.nation,
  }));
  const links: Link[] = map.links.map(([a, b, kind, border]) => {
    const k = border ?? fixedBorder(kind);
    return k ? { a, b, kind, border: k } : { a, b, kind };
  });
  const c: Campaign = {
    version: CAMPAIGN_VERSION,
    seed,
    map: map.id,
    turn: 1,
    settings: { ...DEFAULT_CAMPAIGN_SETTINGS, ...map.settings, ...settings },
    provinces,
    links,
    nations: map.nations.map((n) => ({
      ...n,
      techs: [],
      capital: map.provinces.find((p) => p.nation === n.id && p.capital)?.id ?? null,
      reserve: START_RESERVE,
      industry: 0,
      research: 0,
      out: false,
      capitalFell: null,
    })),
    armies: [],
    nextArmy: 0,
    log: [],
    winner: null,
  };
  for (const n of c.nations) {
    if (n.capital) raiseArmy(c, n.id, n.capital, START_ARMIES.capital);
    // The border province with the most enemy neighbours (ties: the first on the map).
    const border = c.provinces
      .filter((p) => p.owner === n.id && !p.capital)
      .map((p) => ({ p, enemies: neighbours(c, p.id).filter((q) => province(c, q).owner !== n.id).length }))
      .sort((a, b) => b.enemies - a.enemies)[0];
    if (border && border.enemies > 0) raiseArmy(c, n.id, border.p.id, START_ARMIES.border);
  }
  return c;
}

/** Put a new army in the field (its strength comes from wherever the caller says). */
export function raiseArmy(c: Campaign, nation: string, at: string, strength: number): Army {
  const army: Army = { id: `a${c.nextArmy++}`, nation, province: at, strength, stance: 'hold', supplied: true, cameFrom: null };
  c.armies.push(army);
  return army;
}

export function province(c: Campaign, id: string): CampaignProvince {
  const p = c.provinces.find((q) => q.id === id);
  if (!p) throw new Error(`Unknown province ${id}`);
  return p;
}

export function nationOf(c: Campaign, id: string): NationState {
  const n = c.nations.find((q) => q.id === id);
  if (!n) throw new Error(`Unknown nation ${id}`);
  return n;
}

/** The provinces next to one, in link order. */
export function neighbours(c: Campaign, id: string): string[] {
  const out: string[] = [];
  for (const l of c.links) {
    if (l.a === id && !out.includes(l.b)) out.push(l.b);
    else if (l.b === id && !out.includes(l.a)) out.push(l.a);
  }
  return out;
}

/** How two provinces are joined, or null if they aren't neighbours. */
export function linkBetween(c: Campaign, a: string, b: string): LinkKind | null {
  return c.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))?.kind ?? null;
}

/** The border between two provinces, or null if they aren't neighbours or it has none (see borders.ts). */
export function borderBetween(c: Campaign, a: string, b: string): BorderKind | null {
  return c.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))?.border ?? null;
}

/** The armies in a province, in the order they were raised. */
export function armiesIn(c: Campaign, id: string): Army[] {
  return c.armies.filter((a) => a.province === id);
}

/**
 * A random stream for one purpose, named by the campaign seed, the turn and
 * what it's for (e.g. stream(c, 'orders', 'crimson')), so no stream's draws
 * depend on how many another one made.
 */
export function stream(c: Campaign, ...purpose: (string | number)[]): Rng {
  return new Rng(hashSeed(`campaign:${c.seed}:${c.turn}:${purpose.join(':')}`));
}

/** The edge of a province's battlefield that another province lies towards. */
export function edgeToward(from: CampaignProvince, to: CampaignProvince): MapEdge {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'east' : 'west';
  return dy >= 0 ? 'south' : 'north';
}

/** The share of its whole army an attacker commits, which sizes its camp: a full camp from FULL_CAMP_STRENGTH armies up. */
export function commitment(strength: number): number {
  return Math.round(Math.min(1, strength / FULL_CAMP_STRENGTH) * 100) / 100;
}

/**
 * The battle request for an attack on a province: the attacking armies (each
 * from the province it's attacking from), and the armies defending it (by
 * default every army of the owner's stationed there), all together as one
 * army; with none, the owner fights from its reserve.
 */
export function battleRequest(c: Campaign, target: string, attackers: { army: Army; from: string }[], meeting = false, defenders?: Army[]): BattleRequest {
  const p = province(c, target);
  defenders ??= armiesIn(c, target).filter((a) => a.nation === p.owner);
  const owner = nationOf(c, p.owner);
  const toBattle = (army: Army, from: string | null): BattleArmy => ({
    nation: army.nation,
    strength: army.strength,
    committed: commitment(army.strength),
    from: from ? edgeToward(province(c, from), p) : null,
    supplied: army.supplied,
  });
  const defender: BattleArmy | null = defenders.length
    ? { ...toBattle(defenders[0], null), strength: Math.round(defenders.reduce((t, a) => t + a.strength, 0) * 100) / 100, supplied: defenders.every((a) => a.supplied) }
    : null;
  if (defender) defender.committed = commitment(defender.strength);
  const involved = new Set([p.owner, ...attackers.map((a) => a.army.nation)]);
  // The ground is the border the first attacker comes over.
  const border = attackers.length ? borderBetween(c, attackers[0].from, target) : null;
  return {
    province: toProvince(p, p.homeNation ? c.nations.find((n) => n.id === p.homeNation)?.doctrine : undefined),
    nations: c.nations.filter((n) => involved.has(n.id)).map(toNation),
    turn: c.turn,
    attackers: attackers.map((a) => toBattle(a.army, a.from)),
    defender,
    reserve: owner.reserve,
    ...(meeting ? { meeting: true } : {}),
    ...(border ? { border } : {}),
  };
}

/** The generator's view of a province (the campaign's extra fields left off). */
function toProvince(p: CampaignProvince, homeland?: DoctrineId): Province {
  return { id: p.id, name: p.name, seed: p.seed, band: p.band, features: [...p.features], development: p.development, owner: p.owner, capital: p.capital, ...(homeland ? { homeland } : {}), memory: structuredClone(p.memory) };
}

function toNation(n: NationState): Nation {
  return { id: n.id, name: n.name, color: n.color, doctrine: n.doctrine, style: n.style, techs: [...n.techs] };
}

/** A save: the state as JSON. */
export function saveCampaign(c: Campaign): string {
  return JSON.stringify(c);
}

/** Load a save, or throw if it isn't one this version can read or it breaks the campaign's rules. */
export function loadCampaign(text: string): Campaign {
  const c = JSON.parse(text) as Campaign;
  if (!c || typeof c !== 'object' || c.version !== CAMPAIGN_VERSION) throw new Error('Not a campaign save this version can read');
  const problems = checkCampaign(c);
  if (problems.length) throw new Error(`Broken campaign save: ${problems.slice(0, 3).join('; ')}`);
  return c;
}

/** A short fingerprint of the whole state: two campaigns with the same hash are the same campaign. */
export function campaignHash(c: Campaign): string {
  return hashSeed(saveCampaign(c)).toString(16).padStart(8, '0');
}

/** The rules a campaign's state must keep; an empty list if it keeps them all. */
export function checkCampaign(c: Campaign): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const nations = new Set(c.nations.map((n) => n.id));
  for (const p of c.provinces) {
    if (ids.has(p.id)) out.push(`province ${p.id} twice`);
    ids.add(p.id);
    if (!nations.has(p.owner)) out.push(`province ${p.id} owned by unknown nation ${p.owner}`);
    if (!TERRAIN_BANDS.includes(p.band)) out.push(`province ${p.id} has unknown band ${p.band}`);
    if (p.features.some((f) => !PROVINCE_FEATURES.includes(f))) out.push(`province ${p.id} has an unknown feature`);
    if (!(p.development >= 0 && p.development <= 4)) out.push(`province ${p.id} development ${p.development}`);
    if (!(p.memory.heat >= 0 && p.memory.heat <= 1)) out.push(`province ${p.id} heat ${p.memory.heat}`);
  }
  for (const l of c.links) {
    if (!ids.has(l.a) || !ids.has(l.b) || l.a === l.b) out.push(`bad link ${l.a}-${l.b}`);
    if (l.border !== undefined && !isBorderKind(l.border)) out.push(`bad border ${l.a}-${l.b}`);
  }
  const armyIds = new Set<string>();
  const perProvince = new Map<string, number>();
  for (const a of c.armies) {
    if (armyIds.has(a.id)) out.push(`army ${a.id} twice`);
    armyIds.add(a.id);
    if (!ids.has(a.province)) out.push(`army ${a.id} in unknown province ${a.province}`);
    if (!nations.has(a.nation)) out.push(`army ${a.id} of unknown nation ${a.nation}`);
    if (!(a.strength > 0)) out.push(`army ${a.id} strength ${a.strength}`);
    if (!STANCES.includes(a.stance)) out.push(`army ${a.id} stance ${a.stance}`);
    const key = `${a.nation}@${a.province}`;
    perProvince.set(key, (perProvince.get(key) ?? 0) + 1);
  }
  for (const [key, n] of perProvince) if (n > MAX_ARMIES_PER_PROVINCE) out.push(`${n} armies at ${key}`);
  for (const n of c.nations) {
    if (!(n.reserve >= 0)) out.push(`nation ${n.id} reserve ${n.reserve}`);
    const cap = n.capital === null ? null : c.provinces.find((p) => p.id === n.capital);
    if (n.capital !== null && (!cap || cap.owner !== n.id || !cap.capital)) out.push(`nation ${n.id}'s capital ${n.capital} isn't its own`);
  }
  return out;
}

/** Armies of one nation that may share a province (more must merge). */
export const MAX_ARMIES_PER_PROVINCE = 2;

