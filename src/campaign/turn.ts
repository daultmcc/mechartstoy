import type { Rng } from '../core/rng';
import { aftermath, Aftermath, BROKEN_ARMY } from './aftermath';
import { checkOrders, MAX_ARMY, NationView, Order, TECH_COST } from './orders';
import type { BattleRequest } from './province';
import { quickResolve, winChance } from './quick';
import { CAMPAIGN_MAPS } from './maps';
import type { BattleReport } from './report';
import { Army, armiesIn, battleRequest, Campaign, TurnRecord, MAX_ARMIES_PER_PROVINCE, nationOf, neighbours, province, raiseArmy, stream } from './state';

/*
 * The turn engine (campaign plan, PR 3). A turn, start to finish:
 *
 * 1. Upkeep: supply traced from each capital, industry into the reserve,
 *    supplied armies reinforced (leaving RESERVE_FLOOR for home defence),
 *    development rebuilding and heat fading,
 *    a new capital named three turns after one falls.
 * 2. Orders: every nation's decision-maker gets its view and gives orders,
 *    all at once; checkOrders drops the ones that break the rules.
 * 3. Stances, research, merges and new armies, then moves (one border, into
 *    a province of one's own).
 * 4. Battles. Every attacked province is one battle, all its attackers on
 *    one team. Two armies attacking each other's provinces meet at the
 *    border instead (a meeting engagement). An army on Evade falls back
 *    from a stronger attack; an army on Screen strikes a weaker enemy army
 *    that has just moved up next to it (a meeting engagement against that
 *    army alone, which throws it back but takes no ground). Each battle goes
 *    to the resolver (quick-resolve, or a real battle) and its aftermath is
 *    applied.
 * 5. The report, and the winner, if there is one.
 *
 * Deterministic: the same campaign, decision-makers and resolver give the
 * same next turn. Everything runs in map or army order and draws from the
 * campaign's named streams.
 */

/** A seat's decision-maker: a view of the campaign in, orders out. */
export type DecisionMaker = (view: NationView, rng: Rng) => Order[];
/** Turns a battle request into its report: quick-resolve, or a real battle (report.ts fightBattle). */
export type Resolver = (req: BattleRequest, rng: Rng) => BattleReport;

/** A decision-maker that gives no orders: its armies hold where they are. */
export const passive: DecisionMaker = () => [];

/** Industry a province yields a turn, by development (frontier to capital); oil and rail add one each. */
export const INDUSTRY = [1, 2, 3, 3, 5];
/** Industry that buys a full army for the reserve. */
export const INDUSTRY_PER_ARMY = 6;
/** Most a reserve can hold, in full armies. */
export const RESERVE_CAP = 10;
/** Strength a supplied army gains from the reserve each turn. */
export const REINFORCE = 1;
/** Reserve that reinforcements leave for home defence. */
export const RESERVE_FLOOR = 2;
/** Turns between a battle and each step of development rebuilt. */
export const REBUILD_EVERY = 4;
/** Share of a province's heat left after a turn. */
export const HEAT_KEPT = 0.8;
/** Turns a nation goes without a capital (at half industry) before it names a new one. */
export const CAPITAL_DELAY = 3;

interface Battle {
  target: string;
  attackers: { army: Army; from: string }[];
  meeting: boolean;
  /** A screen's strike at an army that just moved up: only that army defends, and the province can't change hands. */
  prey?: Army;
}

/** Play one turn: a new campaign state (the one passed in is untouched). */
export function playTurn(before: Campaign, seats: Record<string, DecisionMaker>, resolve: Resolver = quickResolve): Campaign {
  const c: Campaign = structuredClone(before);
  if (c.winner) return c;
  const lines: string[] = [];
  upkeep(c, lines);

  // Orders, everyone at once, each checked against the same state.
  const given = new Map<string, Order[]>();
  for (const n of c.nations) {
    if (n.out) continue;
    const raw = seats[n.id]?.({ nation: n.id, campaign: structuredClone(c) }, stream(c, 'orders', n.id)) ?? [];
    const { kept, dropped } = checkOrders(c, n.id, Array.isArray(raw) ? raw : []);
    given.set(n.id, kept);
    if (dropped.length) lines.push(`${n.name}: ${dropped.length} order${dropped.length > 1 ? 's' : ''} dropped (${[...new Set(dropped.map((d) => d.why))].join('; ')}).`);
  }
  const all = c.nations.flatMap((n) => (given.get(n.id) ?? []).map((order) => ({ nation: n.id, order })));
  const army = (id: string) => c.armies.find((a) => a.id === id);
  const busy = new Set(all.flatMap(({ order }) => (order.type === 'move' || order.type === 'attack' ? [order.army] : [])));
  const idle: Record<string, number> = {};
  for (const n of c.nations) if (!n.out) idle[n.id] = c.armies.filter((a) => a.nation === n.id && !busy.has(a.id)).length;
  const armyCount = c.armies.length;
  const fought: NonNullable<TurnRecord['battles']> = [];

  for (const { order } of all) if (order.type === 'stance') army(order.army)!.stance = order.stance;
  for (const { nation, order } of all) {
    if (order.type !== 'research') continue;
    const n = nationOf(c, nation);
    n.research -= TECH_COST;
    n.techs.push(order.tech);
    lines.push(`${n.name} researched ${order.tech}.`);
  }
  for (const { order } of all) {
    if (order.type !== 'merge') continue;
    const [into, ...rest] = order.armies.map((id) => army(id)!);
    for (const a of rest) absorb(c, into, a);
  }
  for (const { nation, order } of all) {
    if (order.type !== 'raise') continue;
    const n = nationOf(c, nation);
    n.reserve = r2(n.reserve - order.strength);
    raiseArmy(c, nation, order.province, order.strength);
  }
  const moved = new Set<string>();
  for (const { order } of all) {
    if (order.type !== 'move') continue;
    const a = army(order.army)!;
    a.cameFrom = a.province;
    a.province = order.to;
    moved.add(a.id);
  }
  // Armies crowded in by moves merge once the battles are over, so none of them loses its orders.

  // Attacks, grouped by the province attacked.
  const battles = new Map<string, Battle>();
  const leaving = new Set<string>();
  for (const { order } of all) {
    if (order.type !== 'attack') continue;
    const a = army(order.army)!;
    const b = battles.get(order.to) ?? { target: order.to, attackers: [], meeting: false };
    b.attackers.push({ army: a, from: a.province });
    battles.set(order.to, b);
    leaving.add(a.id);
  }
  // Two attacks on each other's provinces meet at the border: one meeting engagement, where the stronger attack was going.
  for (const b of [...battles.values()]) {
    if (!battles.has(b.target)) continue;
    for (const from of new Set(b.attackers.map((x) => x.from))) {
      if (!battles.has(b.target)) break;
      const back = battles.get(from);
      if (!back || !back.attackers.some((x) => x.from === b.target)) continue;
      const strength = (bb: Battle) => bb.attackers.reduce((t, x) => t + x.army.strength, 0);
      const [won, lost] = strength(b) >= strength(back) ? [b, back] : [back, b];
      // The weaker attack turns to meet the stronger one: its armies stay and fight as the defenders.
      for (const x of lost.attackers.filter((y) => y.from === won.target)) leaving.delete(x.army.id);
      lost.attackers = lost.attackers.filter((y) => y.from !== won.target);
      if (!lost.attackers.length) battles.delete(lost.target);
      won.meeting = true;
    }
  }
  // Screens: an army on Screen strikes a weaker enemy army that has just moved in next door, once a turn.
  for (const s of [...c.armies].filter((a) => a.stance === 'screen' && !leaving.has(a.id)).sort(byId)) {
    const prey = c.armies
      .filter((e) => e.nation !== s.nation && moved.has(e.id) && e.strength <= s.strength && neighbours(c, s.province).includes(e.province))
      .sort(byId)[0];
    if (!prey) continue;
    const b = battles.get(prey.province) ?? { target: prey.province, attackers: [], meeting: true, prey };
    b.attackers.push({ army: s, from: s.province });
    battles.set(prey.province, b);
    leaving.add(s.id);
    if (b.prey && b.attackers.filter((x) => x.army.nation === s.nation).length === 1) lines.push(`${nationOf(c, s.nation).name}'s screen at ${province(c, s.province).name} struck ${nationOf(c, prey.nation).name} moving up to ${province(c, prey.province).name}.`);
  }

  // The battles, in map order.
  for (const p of c.provinces) {
    const b = battles.get(p.id);
    if (!b) continue;
    const attackers = b.attackers.filter((x) => c.armies.includes(x.army) && x.army.nation !== p.owner);
    if (!attackers.length) continue;
    let defenders = b.prey ? [b.prey].filter((a) => c.armies.includes(a) && a.province === p.id) : armiesIn(c, p.id).filter((a) => a.nation === p.owner && !leaving.has(a.id));
    if (b.prey && !defenders.length) continue;
    // Evade: a defender outmatched falls back to a province of its own next door, if there is one.
    const attacking = attackers.reduce((t, x) => t + x.army.strength, 0);
    const held = defenders.reduce((t, a) => t + a.strength, 0);
    if (attacking > held) {
      for (const d of defenders.filter((a) => a.stance === 'evade')) {
        const to = neighbours(c, p.id).find((q) => province(c, q).owner === d.nation && !battles.has(q));
        if (!to) continue;
        d.cameFrom = d.province;
        d.province = to;
        lines.push(`${nationOf(c, d.nation).name} fell back from ${p.name} before the attack.`);
      }
      defenders = defenders.filter((a) => a.province === p.id);
    }
    if (b.prey && !defenders.length) continue;
    const meeting = b.meeting && defenders.length > 0;
    const req = battleRequest(c, p.id, attackers, meeting, defenders);
    const report = resolve(req, stream(c, 'battle', p.id));
    const out = aftermath(req, report);
    apply(c, req, out, attackers, defenders, lines, !!b.prey);
    fought.push({ province: p.id, attackers: [...new Set(attackers.map((x) => x.army.nation))], defender: req.province.owner, chance: r2(winChance(req)), held: p.owner, meeting, ...(b.prey ? { strike: true } : {}) });
    // An attacker that fell back home to find it taken since goes on to the nearest province still its nation's.
    for (const a of [...c.armies]) if (province(c, a.province).owner !== a.nation) fallBack(c, a, a.province);
  }
  capitulations(c, lines);
  crowding(c);
  for (const n of c.nations) if (!n.out && !c.provinces.some((p) => p.owner === n.id) && !c.armies.some((a) => a.nation === n.id)) {
    n.out = true;
    lines.push(`${n.name} is out of the war.`);
  }
  decide(c, lines);
  c.log.push({ turn: c.turn, lines, battles: fought, idle, armies: armyCount });
  c.turn++;
  return c;
}

/** Nations broken past the capitulate share give up to whoever holds their old capital (see CampaignSettings.capitulate). */
function capitulations(c: Campaign, lines: string[]): void {
  const share = c.settings.capitulate ?? 0;
  if (!share) return;
  const start = CAMPAIGN_MAPS[c.map]?.provinces ?? [];
  for (const n of c.nations) {
    if (n.out || (n.capital !== null && !c.settings.surrender)) continue;
    const began = start.filter((p) => p.nation === n.id);
    const held = c.provinces.filter((p) => p.owner === n.id);
    const oldCapital = began.find((p) => p.capital);
    let victor = oldCapital ? province(c, oldCapital.id).owner : null;
    if (victor === n.id) {
      const took = new Map<string, number>();
      for (const q of began) if (province(c, q.id).owner !== n.id) took.set(province(c, q.id).owner, (took.get(province(c, q.id).owner) ?? 0) + 1);
      victor = [...took].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
    }
    let gives = !!victor && victor !== n.id && began.length > 0 && held.length <= share * began.length;
    // EXPERIMENT: a nation that has lost ground submits to a neighbour this many times its size and might.
    const submit = c.settings.submit ?? 0;
    if (!gives && submit && held.length < began.length) {
      const might = (id: string) => c.armies.filter((a) => a.nation === id).reduce((t, a) => t + a.strength, 0) + nationOf(c, id).reserve;
      const size = (id: string) => c.provinces.filter((p) => p.owner === id).length;
      const next = [...new Set(held.flatMap((p) => neighbours(c, p.id).map((q) => province(c, q).owner)))].filter((o) => o !== n.id);
      const big = next.filter((o) => size(o) >= submit * held.length && might(o) >= submit * might(n.id)).sort((a, b) => size(b) - size(a) || (a < b ? -1 : 1))[0];
      if (big) [victor, gives] = [big, true];
    }
    if (!gives || !victor) continue;
    const winner = nationOf(c, victor);
    for (const p of held) {
      p.owner = victor;
      p.capital = false;
    }
    n.capital = null;
    for (const a of c.armies) if (a.nation === n.id) a.nation = victor;
    winner.reserve = Math.min(RESERVE_CAP, winner.reserve + n.reserve);
    n.reserve = 0;
    lines.push(`${n.name} capitulated to ${winner.name}${held.length ? `, giving up ${held.map((p) => p.name).join(', ')}` : ''}.`);
  }
}

/** Play turns until someone wins or the turn limit, at most `turns` of them. */
export function runCampaign(c: Campaign, seats: Record<string, DecisionMaker>, resolve: Resolver = quickResolve, turns = Infinity): Campaign {
  let now = c;
  for (let t = 0; t < turns && !now.winner; t++) now = playTurn(now, seats, resolve);
  return now;
}

/** The start of a turn: supply, capitals, industry, reinforcements, rebuilding. */
export function upkeep(c: Campaign, lines: string[]): void {
  for (const n of c.nations) {
    if (n.out) continue;
    // A capital lost: a new one, CAPITAL_DELAY turns on.
    if (n.capital === null && (n.capitalFell === null || c.turn - n.capitalFell >= CAPITAL_DELAY)) {
      const best = c.provinces.filter((p) => p.owner === n.id).sort((a, b) => b.development - a.development)[0];
      if (best) {
        best.capital = true;
        n.capital = best.id;
        n.capitalFell = null;
        lines.push(`${n.name} named ${best.name} its new capital.`);
      }
    }
  }
  const supplied = new Set<string>();
  for (const n of c.nations) for (const id of reach(c, n.id)) supplied.add(`${n.id}@${id}`);
  for (const a of c.armies) a.supplied = supplied.has(`${a.nation}@${a.province}`);
  for (const n of c.nations) {
    if (n.out) continue;
    let industry = 0;
    for (const p of c.provinces) if (p.owner === n.id) industry += INDUSTRY[p.development] + (p.features.includes('oil') ? 1 : 0) + (p.features.includes('rail') ? 1 : 0);
    if (n.capital === null) industry /= 2;
    n.industry += industry;
    const per = c.settings.industryPerArmy ?? INDUSTRY_PER_ARMY;
    while (n.industry >= per && n.reserve < RESERVE_CAP) {
      n.industry -= per;
      n.reserve = Math.min(RESERVE_CAP, n.reserve + 1);
    }
    n.industry = r2(Math.min(n.industry, per));
    for (const a of c.armies.filter((x) => x.nation === n.id && x.supplied).sort(byId)) {
      const add = Math.min(REINFORCE, MAX_ARMY - a.strength, n.reserve - RESERVE_FLOOR);
      if (add <= 0) continue;
      a.strength = r2(a.strength + add);
      n.reserve = r2(n.reserve - add);
    }
  }
  if (c.settings.siege) for (const p of c.provinces) if (p.development > 1 && !neighbours(c, p.id).some((q) => province(c, q).owner === p.owner)) p.development = (p.development - 1) as typeof p.development;
  for (const p of c.provinces) {
    const m = p.memory;
    if (m.lastTurn >= 0 && c.turn > m.lastTurn + 1) m.heat = r2(m.heat * HEAT_KEPT);
    const since = c.turn - m.lastTurn;
    if (p.development < p.home && m.lastTurn >= 0 && since > 0 && since % REBUILD_EVERY === 0) p.development = (p.development + 1) as typeof p.development;
  }
}

/** The provinces a nation can supply: its own, joined to its capital through its own. */
export function reach(c: Campaign, nation: string): Set<string> {
  const n = nationOf(c, nation);
  const out = new Set<string>();
  if (!n.capital) return out;
  const queue = [n.capital];
  out.add(n.capital);
  while (queue.length) {
    for (const q of neighbours(c, queue.shift()!)) {
      if (out.has(q) || province(c, q).owner !== nation) continue;
      out.add(q);
      queue.push(q);
    }
  }
  return out;
}

/** Apply a battle's aftermath to the campaign. */
function apply(c: Campaign, req: BattleRequest, out: Aftermath, attackers: { army: Army; from: string }[], defenders: Army[], lines: string[], strike = false): void {
  const p = province(c, req.province.id);
  p.memory = out.province.memory;
  if (strike) {
    // A screen's strike: the province stays as it was; a beaten army goes back the way it came.
    out = { ...out, capitalFell: false, reserveSpent: 0, armies: out.armies.map((a) => (a.fate === 'advances' ? { ...a, fate: 'retreats' } : a)), lines: [] };
  } else {
    const taken = out.province.owner !== p.owner;
    p.owner = out.province.owner;
    p.development = taken && c.settings.captureLoss !== undefined ? (Math.max(0, p.development - c.settings.captureLoss) as typeof p.development) : out.province.development;
    p.capital = out.province.capital;
  }
  if (out.capitalFell) {
    const fallen = nationOf(c, out.previousOwner);
    fallen.capital = null;
    fallen.capitalFell = c.turn;
  }
  attackers.forEach(({ army, from }, k) => {
    const after = out.armies[k];
    if (after.fate === 'broken') return disband(c, army);
    army.strength = after.strength;
    // Only the nation that took the province moves in; an ally in the attack goes home.
    if (after.fate === 'advances' && p.owner === army.nation) {
      army.cameFrom = from;
      army.province = p.id;
    } else fallBack(c, army, from);
  });
  if (defenders.length) {
    const after = out.armies[attackers.length];
    const before = defenders.reduce((t, a) => t + a.strength, 0);
    for (const d of defenders) {
      const share = before > 0 ? (after.strength * d.strength) / before : 0;
      if (after.fate === 'broken' || share < BROKEN_ARMY) {
        disband(c, d);
        continue;
      }
      d.strength = r2(share);
      if (after.fate === 'retreats') fallBack(c, d, strike && d.cameFrom ? d.cameFrom : p.id);
    }
  }
  const owner = nationOf(c, out.previousOwner);
  owner.reserve = r2(Math.max(0, owner.reserve - out.reserveSpent));
  for (const [id, points] of Object.entries(out.research)) {
    const n = c.nations.find((x) => x.id === id);
    if (n) n.research += points;
  }
  if (strike) {
    const won = out.armies[attackers.length]?.fate !== 'holds';
    lines.push(`${won ? 'The screen threw back' : 'The screen was beaten off by'} ${nationOf(c, out.previousOwner).name} at ${p.name}.`);
  } else lines.push(...out.lines);
}

/** An army falls back: to where it came from if that's still its nation's, else it stays if it's on its own ground, else to the nearest province that is; with none, it's gone. */
function fallBack(c: Campaign, army: Army, from: string): void {
  if (province(c, from).owner === army.nation) {
    army.province = from;
    return;
  }
  if (province(c, army.province).owner === army.nation) return;
  const seen = new Set([army.province]);
  const queue = [army.province];
  while (queue.length) {
    for (const q of neighbours(c, queue.shift()!)) {
      if (seen.has(q)) continue;
      seen.add(q);
      if (province(c, q).owner === army.nation) {
        army.cameFrom = army.province;
        army.province = q;
        return;
      }
      queue.push(q);
    }
  }
  disband(c, army);
}

function disband(c: Campaign, army: Army): void {
  c.armies = c.armies.filter((a) => a !== army);
}

/** Merge one army into another; what's over the most an army holds goes back to the reserve. */
function absorb(c: Campaign, into: Army, from: Army): void {
  const total = into.strength + from.strength;
  into.strength = r2(Math.min(MAX_ARMY, total));
  if (total > MAX_ARMY) {
    const n = nationOf(c, into.nation);
    n.reserve = r2(Math.min(RESERVE_CAP, n.reserve + total - MAX_ARMY));
  }
  disband(c, from);
}

/** More of one nation's armies in a province than may share it: the extra ones merge into the first. */
function crowding(c: Campaign): void {
  const groups = new Map<string, Army[]>();
  for (const a of [...c.armies].sort(byId)) {
    const key = `${a.nation}@${a.province}`;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  for (const list of groups.values()) for (const extra of list.slice(MAX_ARMIES_PER_PROVINCE)) absorb(c, list[0], extra);
}

/** The winner, if there is one: the last nation standing, one holding the winning share or every starting capital, or the biggest at the turn limit. */
function decide(c: Campaign, lines: string[]): void {
  const alive = c.nations.filter((n) => !n.out);
  const held = (id: string) => c.provinces.filter((p) => p.owner === id).length;
  const might = (id: string) => c.armies.filter((a) => a.nation === id).reduce((t, a) => t + a.strength, 0) + nationOf(c, id).reserve;
  const ranked = [...alive].sort((a, b) => held(b.id) - held(a.id) || might(b.id) - might(a.id));
  const capitals = (CAMPAIGN_MAPS[c.map]?.provinces ?? []).filter((p) => p.capital).map((p) => p.id);
  const holdsCapitals = alive.find((n) => capitals.length > 1 && capitals.every((id) => province(c, id).owner === n.id));
  let winner: string | null = null;
  let why = '';
  if (alive.length === 1) [winner, why] = [alive[0].id, 'the last nation standing'];
  else if (ranked[0] && held(ranked[0].id) >= c.settings.winShare * c.provinces.length) [winner, why] = [ranked[0].id, `holding ${held(ranked[0].id)} of ${c.provinces.length} provinces`];
  else if (holdsCapitals) [winner, why] = [holdsCapitals.id, 'holding every capital'];
  else if (c.turn >= c.settings.turnLimit && ranked[0]) [winner, why] = [ranked[0].id, `holding the most provinces at the turn limit (${held(ranked[0].id)})`];
  if (!winner) return;
  c.winner = winner;
  lines.push(`${nationOf(c, winner).name} wins the war, ${why}.`);
}

function byId(a: Army, b: Army): number {
  return Number(a.id.slice(1)) - Number(b.id.slice(1));
}

function r2(v: number): number {
  return Math.round(v * 100) / 100 || 0;
}
