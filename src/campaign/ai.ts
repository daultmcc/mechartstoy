import type { Rng } from '../core/rng';
import type { Style } from '../game/commander/advice';
import { openTechs, TechId } from '../game/techs';
import { groundOf } from './borders';
import { MAX_ARMY, Order, RAISE_DEVELOPMENT, techCost } from './orders';
import { matchupFactor, QUICK, winChance } from './quick';
import { Army, armiesIn, attacksFor, battleRequest, borderBetween, Campaign, CampaignProvince, MAX_ARMIES_PER_PROVINCE, nationOf, neighbours, province, Stance } from './state';
import type { DecisionMaker } from './turn';
import { reach, reserveCap } from './turn';

/*
 * The strategic AI, first version (campaign plan, PR 4): a scorer, not a
 * planner, in the spirit of the battle Commander. Each turn it:
 *
 * 1. Sizes up every province of its own: what's next door (enemy strength,
 *    by doctrine matchup on that ground) against what holds it.
 * 2. Scores every attack it could make: the province's worth, the chance of
 *    taking it as quick-resolve sees it (matchups.ts included, so a
 *    Tidewater nation doesn't like pushing inland), what a loss costs, and
 *    what leaving home open risks. It takes the best one it likes enough,
 *    with as few armies as gets it there.
 * 3. Sends the rest towards the provinces that need them most, one border a
 *    turn, keeping a guard on a threatened capital.
 * 4. Sets stances: Screen on a border it can hold, Evade where it can't (not
 *    the capital), Hold elsewhere.
 * 5. Raises an army where one is needed, keeping some reserve for home
 *    defence, and spends research.
 *
 * The style colours the weights: aggressive attacks at worse odds, cautious
 * keeps more at home, raiders go for weak and far provinces.
 */

interface Weights {
  /** The least chance of winning it attacks at. */
  attackAt: number;
  /** How much an exposed home province counts against an attack. */
  keepHome: number;
  /** Extra worth of a province with nobody in it. */
  emptyBonus: number;
  /** Extra worth per border the province is from the attacker's capital. */
  farBonus: number;
  /** Reserve it keeps for home defence instead of raising armies. */
  keepReserve: number;
}

const STYLE: Record<Style, Weights> = {
  balanced: { attackAt: 0.5, keepHome: 1, emptyBonus: 0.3, farBonus: 0, keepReserve: 2 },
  cautious: { attackAt: 0.55, keepHome: 1.2, emptyBonus: 0.2, farBonus: 0, keepReserve: 3 },
  aggressive: { attackAt: 0.4, keepHome: 0.7, emptyBonus: 0.3, farBonus: 0, keepReserve: 1 },
  raider: { attackAt: 0.45, keepHome: 0.8, emptyBonus: 0.8, farBonus: 0.15, keepReserve: 2 },
};

/** Worth of a province to take, by development; capitals count extra. */
const WORTH = [1, 1.2, 1.5, 1.8, 2.2];
const CAPITAL_WORTH = 1.5;
/** A province taken pays for itself over the campaign, so its worth counts this much against the armies risked for it. */
const GAIN = 2;
/** The chance an open province is the one an enemy hits next (it may well strike elsewhere). */
const EXPOSED_RISK = 0.5;
/** How much each full army lost in a failed attack counts against it. */
const LOSS_COST = 0.15;
/** Each turn without an attack lowers the odds it attacks at by this much, up to PATIENCE_MAX (like the battle Commander's patience). */
const PATIENCE = 0.02;
const PATIENCE_MAX = 0.2;
/** How much more restless each tech behind the most advanced rival makes it. */
const BEHIND = 0.04;
/** Strength a raised army starts with, at most. */
const RAISE_TO = 5;

export const strategicAI: DecisionMaker = ({ nation, campaign: c }, rng) => decide(c, nation, rng);

function decide(c: Campaign, nation: string, rng: Rng): Order[] {
  const me = nationOf(c, nation);
  const w = STYLE[me.style] ?? STYLE.balanced;
  const orders: Order[] = [];
  const mine = c.armies.filter((a) => a.nation === nation);
  const own = c.provinces.filter((p) => p.owner === nation);
  const doctrineOf = (id: string) => nationOf(c, id).doctrine;

  // 1. What threatens each province of ours, and what holds it.
  const threat = new Map<string, number>();
  const holding = new Map<string, number>();
  for (const p of own) {
    // Enemies next door, and half of those a border further (they can be next door by next turn).
    let t = 0;
    for (const [q, far] of hops(c, p.id)) {
      if (far < 1 || far > 2) continue;
      // On the ground of the border they'd come over (or, a border further, the province's own).
      const ground = groundOf(p.band, far === 1 ? borderBetween(c, q, p.id) : null);
      for (const e of armiesIn(c, q)) if (e.nation !== nation) t += e.strength * matchupFactor(doctrineOf(e.nation), me.doctrine, ground) * (far === 1 ? 1 : 0.5);
    }
    threat.set(p.id, t);
    const here = mine.filter((a) => a.province === p.id).reduce((s, a) => s + a.strength, 0);
    holding.set(p.id, (here || Math.min(me.reserve, QUICK.reserveDefence)) + QUICK.garrison[p.development]);
  }
  const worthOf = (p: CampaignProvince) => WORTH[p.development] + (p.capital ? CAPITAL_WORTH : 0);
  /** How much a province of ours wants more armies: its threat beyond what holds it, more for the capital. */
  const need = (id: string, holds = holding.get(id) ?? 0) => {
    const p = province(c, id);
    const short = Math.max(0, (threat.get(id) ?? 0) * 1.1 - holds);
    const border = neighbours(c, id).some((q) => province(c, q).owner !== nation) ? 0.5 : 0;
    return (short + border) * (p.capital ? 1.5 : 1);
  };
  const home = me.capital ? hops(c, me.capital) : new Map<string, number>();
  // Patience: the longer since it last attacked, the worse the odds it takes. A full reserve makes losses cheap.
  const lastAttack = [...c.log].reverse().find((t) => t.battles?.some((b) => !b.strike && b.attackers.includes(nation)))?.turn ?? 0;
  // Falling behind in research (which only fighting earns) makes it more restless still.
  const behind = Math.max(0, ...c.nations.filter((n) => !n.out && n.id !== nation).map((n) => n.techs.length)) - me.techs.length;
  const restless = Math.min(PATIENCE_MAX, PATIENCE * (c.turn - 1 - lastAttack)) + BEHIND * Math.max(0, behind);
  const lossCost = LOSS_COST * (1 - 0.8 * Math.min(1, me.reserve / reserveCap(c, nation)));

  // 2. The best attack.
  const used = new Set<string>();
  const targets = new Set<string>();
  for (let n = 0; n < attacksFor(c, nation); n++) {
    let best: { score: number; target: string; armies: Army[] } | null = null;
    const enemy = new Set(mine.filter((a) => !used.has(a.id)).flatMap((a) => neighbours(c, a.province).filter((q) => province(c, q).owner !== nation && !targets.has(q))));
    for (const t of [...enemy].sort()) {
      const tp = province(c, t);
      const ready = mine.filter((a) => !used.has(a.id) && neighbours(c, a.province).includes(t)).sort((a, b) => b.strength - a.strength || byId(a, b));
      const guarded = armiesIn(c, t).some((a) => a.nation === tp.owner);
      const worth = worthOf(tp) + (guarded ? 0 : w.emptyBonus) + w.farBonus * (home.get(t) ?? 0);
      for (let k = 1; k <= ready.length; k++) {
        const group = ready.slice(0, k);
        const chance = winChance(battleRequest(c, t, group.map((a) => ({ army: a, from: a.province }))));
        if (chance < w.attackAt - restless) continue;
        const strength = group.reduce((s, a) => s + a.strength, 0);
        // Leaving home: what each province left behind would be short of.
        let exposure = 0;
        for (const p of new Set(group.map((a) => a.province))) {
          const stays = mine.filter((a) => a.province === p && !group.includes(a)).reduce((s, a) => s + a.strength, 0);
          const left = (stays || Math.min(me.reserve, QUICK.reserveDefence)) + QUICK.garrison[province(c, p).development];
          exposure += Math.max(0, (threat.get(p) ?? 0) - left) / Math.max(1, threat.get(p) ?? 1) * worthOf(province(c, p)) * w.keepHome;
        }
        // A full reserve refills an emptied province at once: leaving home counts for less.
        if (me.reserve >= reserveCap(c, nation) - 1) exposure *= 0.5;
        exposure *= EXPOSED_RISK;
        const score = chance * worth * GAIN - (1 - chance) * strength * lossCost - exposure + restless + rng.range(0, 0.1);
        if (score > 0 && (!best || score > best.score)) best = { score, target: t, armies: group };
        // Another army only if it lifts the odds a good deal.
        if (chance > 0.85) break;
      }
    }
    if (!best) break;
    targets.add(best.target);
    for (const a of best.armies) {
      used.add(a.id);
      orders.push({ type: 'attack', army: a.id, to: best.target });
    }
  }

  // 3. Everyone else goes where they're needed, one border a turn.
  const coming = new Map<string, number>();
  const leaving = new Map<string, number>();
  for (const a of mine.filter((x) => used.has(x.id))) leaving.set(a.province, (leaving.get(a.province) ?? 0) + a.strength);
  const supplied = reach(c, nation);
  for (const a of mine.filter((x) => !used.has(x.id)).sort(byId)) {
    const holdsAfter = (id: string) => (holding.get(id) ?? 0) - (leaving.get(id) ?? 0) + (coming.get(id) ?? 0);
    const stayNeed = need(a.province, holdsAfter(a.province));
    // The capital keeps its guard while anything threatens it.
    if (a.province === me.capital && (threat.get(a.province) ?? 0) > 0 && holdsAfter(a.province) - a.strength < (threat.get(a.province) ?? 0)) continue;
    let goal: string | null = null;
    let goalNeed = stayNeed + 0.25;
    for (const p of own) {
      if (p.id === a.province) continue;
      const room = mine.filter((x) => x.province === p.id).length + (coming.has(p.id) ? 1 : 0) < MAX_ARMIES_PER_PROVINCE;
      if (!room) continue;
      const far = hops(c, a.province, nation).get(p.id);
      if (far === undefined) continue;
      const n = need(p.id, holdsAfter(p.id)) / (1 + 0.3 * (far - 1)) + rng.range(0, 0.05);
      if (n > goalNeed) [goal, goalNeed] = [p.id, n];
    }
    if (!goal) continue;
    const step = stepToward(c, nation, a.province, goal);
    if (!step) continue;
    // Not up next to an enemy screen strong enough to strike it on the way.
    if (neighbours(c, step).some((q) => armiesIn(c, q).some((e) => e.nation !== nation && e.stance === 'screen' && e.strength >= a.strength))) continue;
    orders.push({ type: 'move', army: a.id, to: step });
    coming.set(step, (coming.get(step) ?? 0) + a.strength);
    leaving.set(a.province, (leaving.get(a.province) ?? 0) + a.strength);
  }

  // 4. Stances, for armies staying put.
  for (const a of mine.filter((x) => !used.has(x.id))) {
    const moving = orders.some((o) => o.type === 'move' && o.army === a.id);
    const at = moving ? (orders.find((o) => o.type === 'move' && o.army === a.id) as { to: string }).to : a.province;
    const strongest = Math.max(0, ...neighbours(c, at).flatMap((q) => armiesIn(c, q).filter((e) => e.nation !== nation).map((e) => e.strength)));
    let stance: Stance = 'hold';
    if (strongest > 0 && province(c, at).capital === false) stance = a.strength >= strongest * 0.8 ? 'screen' : a.strength < strongest * 0.5 ? 'evade' : 'hold';
    if (stance !== a.stance) orders.push({ type: 'stance', army: a.id, stance });
  }

  // 5. A new army where one is most needed, and research.
  // As many as it may attack with a turn: an empire raises on every front.
  let spare = me.reserve - w.keepReserve;
  const raised = new Map<string, number>();
  for (let r = 0; r < attacksFor(c, nation) && spare >= 2; r++) {
    const places = own
      .filter((p) => p.development >= RAISE_DEVELOPMENT && supplied.has(p.id) && mine.filter((a) => a.province === p.id).length + (raised.get(p.id) ?? 0) < MAX_ARMIES_PER_PROVINCE)
      // A little noise, so ties don't always go the same way (alphabetically).
      .map((p) => ({ id: p.id, n: need(p.id, (holding.get(p.id) ?? 0) + (coming.get(p.id) ?? 0) - (leaving.get(p.id) ?? 0) + (raised.get(p.id) ?? 0) * RAISE_TO) + rng.range(0, 0.05) }))
      .sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1));
    if (!(places[0] && (places[0].n > 0.5 || (mine.length < 2 && r === 0)))) break;
    const strength = Math.min(RAISE_TO, MAX_ARMY, Math.floor(spare));
    orders.push({ type: 'raise', province: places[0].id, strength });
    raised.set(places[0].id, (raised.get(places[0].id) ?? 0) + 1);
    spare -= strength;
  }
  let research = me.research;
  const held: TechId[] = [...me.techs];
  for (let open = openTechs(held); open.length && research >= techCost(held.length); open = openTechs(held)) {
    const tech = open[Math.floor(rng.next() * open.length)];
    orders.push({ type: 'research', tech });
    research -= techCost(held.length);
    held.push(tech);
  }
  return orders;
}

/** Borders from `from` to every province (through anyone's, or only one nation's if given). */
function hops(c: Campaign, from: string, only?: string): Map<string, number> {
  const out = new Map([[from, 0]]);
  const queue = [from];
  while (queue.length) {
    const p = queue.shift()!;
    for (const q of neighbours(c, p)) {
      if (out.has(q) || (only && province(c, q).owner !== only)) continue;
      out.set(q, out.get(p)! + 1);
      queue.push(q);
    }
  }
  return out;
}

/** The next province on the way from `from` to `to` through the nation's own. */
function stepToward(c: Campaign, nation: string, from: string, to: string): string | null {
  const back = hops(c, to, nation);
  const options = neighbours(c, from).filter((q) => province(c, q).owner === nation && back.has(q));
  options.sort((a, b) => back.get(a)! - back.get(b)! || (a < b ? -1 : 1));
  return options[0] ?? null;
}

function byId(a: Army, b: Army): number {
  return Number(a.id.slice(1)) - Number(b.id.slice(1));
}
