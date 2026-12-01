import { isTech, TechId, TECHS } from '../game/techs';
import { armiesIn, attacksFor, Campaign, linkBetween, MAX_ARMIES_PER_PROVINCE, nationOf, province, Stance, STANCES } from './state';

/*
 * Orders (campaign plan, PR 3): the only way anything changes a campaign.
 * Plain JSON, the same from an AI or a person, so a seat can change hands
 * without the engine noticing. The engine checks every order against the
 * state at the start of the turn and drops the ones that break the rules
 * (checkOrders), so a buggy AI can't cheat by accident.
 */

export type Order =
  /** Move an army one border into a province its nation holds. */
  | { type: 'move'; army: string; to: string }
  /** Attack a neighbouring province held by another nation. Several armies attacking the same province fight one battle together. */
  | { type: 'attack'; army: string; to: string }
  | { type: 'stance'; army: string; stance: Stance }
  /** Raise a new army from the reserve, in a supplied province of development 2 or more. */
  | { type: 'raise'; province: string; strength: number }
  /** Merge armies in the same province into the first. */
  | { type: 'merge'; armies: string[] }
  /** Spend research points on a tech. */
  | { type: 'research'; tech: TechId };

/** Research points a tech costs. */
export const TECH_COST = 3;
/** Each tech costs more than the last: TECH_COST for the first, then TECH_STEP more for each one already held. */
export const TECH_STEP = 2;
export function techCost(held: number): number {
  return TECH_COST + TECH_STEP * held;
}
/** Development a province needs before armies can be raised there. */
export const RAISE_DEVELOPMENT = 2;
/** Most an army can hold, in full armies. */
export const MAX_ARMY = 8;

/** A view of the campaign for one nation's decision-maker: everything, for now (perfect information); fog later is a different filter. */
export interface NationView {
  nation: string;
  campaign: Campaign;
}

/**
 * The orders a nation may give this turn, in the order given: each checked
 * against the campaign as it stands, with the ones that break the rules
 * dropped (and why, for the report). An army takes one order a turn besides
 * a stance; attacks on more provinces than the settings allow are dropped.
 */
export function checkOrders(c: Campaign, nation: string, orders: Order[]): { kept: Order[]; dropped: { order: Order; why: string }[] } {
  const kept: Order[] = [];
  const dropped: { order: Order; why: string }[] = [];
  const n = nationOf(c, nation);
  const busy = new Set<string>();
  const targets = new Set<string>();
  let reserve = n.reserve;
  let research = n.research;
  const techs = new Set(n.techs);
  const raised = new Map<string, number>();
  const own = (id: string) => c.armies.find((a) => a.id === id && a.nation === nation);
  for (const order of orders) {
    const why = reason();
    if (why) dropped.push({ order, why });
    else kept.push(order);

    function reason(): string | null {
      if (!order || typeof order !== 'object') return 'not an order';
      switch (order.type) {
        case 'move':
        case 'attack': {
          const army = own(order.army);
          if (!army) return 'no such army of ours';
          if (busy.has(army.id)) return 'that army already has orders';
          if (!c.provinces.some((p) => p.id === order.to)) return 'no such province';
          if (!linkBetween(c, army.province, order.to)) return 'not a neighbouring province';
          const owner = province(c, order.to).owner;
          if (order.type === 'move' && owner !== nation) return 'can only move into our own provinces';
          if (order.type === 'attack' && owner === nation) return 'can only attack another nation';
          if (order.type === 'attack' && !targets.has(order.to)) {
            if (targets.size >= attacksFor(c, nation)) return 'no attacks left this turn';
            targets.add(order.to);
          }
          busy.add(army.id);
          return null;
        }
        case 'stance': {
          if (!own(order.army)) return 'no such army of ours';
          if (!STANCES.includes(order.stance)) return 'no such stance';
          return null;
        }
        case 'raise': {
          const p = c.provinces.find((q) => q.id === order.province);
          if (!p || p.owner !== nation) return 'not our province';
          if (p.development < RAISE_DEVELOPMENT) return 'not developed enough to raise an army';
          if (!(order.strength >= 1 && order.strength <= Math.min(reserve, MAX_ARMY))) return 'not that much in reserve';
          const there = armiesIn(c, p.id).filter((a) => a.nation === nation).length + (raised.get(p.id) ?? 0);
          if (there >= MAX_ARMIES_PER_PROVINCE) return 'no room for another army there';
          reserve -= order.strength;
          raised.set(p.id, (raised.get(p.id) ?? 0) + 1);
          return null;
        }
        case 'merge': {
          if (!Array.isArray(order.armies) || order.armies.length < 2) return 'nothing to merge';
          const armies = order.armies.map(own);
          if (armies.some((a) => !a)) return 'no such army of ours';
          if (new Set(order.armies).size !== order.armies.length) return 'the same army twice';
          if (armies.some((a) => a!.province !== armies[0]!.province)) return 'not in the same province';
          if (armies.some((a) => busy.has(a!.id))) return 'that army already has orders';
          for (const a of armies) busy.add(a!.id);
          return null;
        }
        case 'research': {
          if (!isTech(order.tech)) return 'no such tech';
          if (techs.has(order.tech)) return 'already researched';
          const needs = TECHS[order.tech].requires;
          if (needs && !techs.has(needs)) return `needs ${TECHS[needs].name} first`;
          if (research < techCost(techs.size)) return 'not enough research';
          research -= techCost(techs.size);
          techs.add(order.tech);
          return null;
        }
        default:
          return 'not an order';
      }
    }
  }
  return { kept, dropped };
}
