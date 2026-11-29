import type { BattleReport } from './report';
import type { BattleRequest, Development, Province, ProvinceMemory } from './province';

/*
 * The aftermath of a battle (campaign plan, PR 1): what a finished battle
 * changes in the campaign. A pure function of the request and the battle's
 * report, the generator run backwards:
 *
 * - The winner holds or takes the province. A taken province drops a
 *   development level, two if its base was razed, and stops being a
 *   capital. A held one drops a level if half its base was destroyed.
 * - Each army keeps what it brought less what the battle cost it (spent
 *   less kept). Beaten attackers fall back, a beaten defender's army
 *   retreats, and an army left with almost nothing is gone.
 * - A home base keeps building after its pool runs dry. What it spends past
 *   its army comes out of the nation's reserve, so a costly hold drains the
 *   nation (Jbt, 2026-11-29).
 * - The province remembers: one more battle, heat from what was lost, the
 *   front, the forts still up, ruined towns and their grudges, the first
 *   super to fall as a landmark, a broken dam.
 * - Research: a point for every nation that fought, two for the winners.
 *
 * Moving armies, merging them and clamping a reserve at zero are the turn
 * engine's (PR 3); this only says what happened.
 */

/** An army left with less than this, in full armies, is broken up. */
export const BROKEN_ARMY = 0.25;
/** Heat a province gains for each full army lost in a battle there (both sides together). */
export const HEAT_PER_ARMY = 0.05;
/** A held province drops a development level when this share of its base was destroyed. */
export const BATTERED_BASE = 0.5;
/** Fortifications and landmarks a province remembers at most (as world/scars.ts draws them). */
const MAX_FORTS = 8;
const MAX_LANDMARKS = 3;

/** What became of one army. */
export interface ArmyAfter {
  nation: string;
  role: 'attacker' | 'defender';
  /** Strength left, in full armies. */
  strength: number;
  /** holds: stays in the province it defended. advances: moves in (a winning attacker). retreats: falls back. broken: gone. */
  fate: 'holds' | 'advances' | 'retreats' | 'broken';
}

export interface Aftermath {
  /** The province as it is now (a new object; the request's is untouched). */
  province: Province;
  /** The nation holding it now, and the one that held it before. */
  owner: string;
  previousOwner: string;
  /** Whether a capital fell. */
  capitalFell: boolean;
  /** The attackers' armies in the request's order, then the defender's stationed army (if any). */
  armies: ArmyAfter[];
  /** What the defending nation's reserve paid, in full armies: the whole cost of a battle fought from it, or what a stationed army couldn't cover. */
  reserveSpent: number;
  /** Research points earned, by nation. */
  research: Record<string, number>;
  /** Lines for the turn report. */
  lines: string[];
}

/** What a battle changed (see the notes at the top). Pure: the same request and report give the same aftermath. */
export function aftermath(req: BattleRequest, report: BattleReport): Aftermath {
  const province = req.province;
  const nation = (id: string): string => req.nations.find((n) => n.id === id)?.name ?? id;
  const defenderId = req.defender?.nation ?? province.owner;
  const attackersWon = report.winner === 'attackers';
  // Side i of the battle: 0 the defender, then the attackers.
  const cost = (i: number) => Math.max(0, (report.sides[i]?.spent ?? 0) - (report.sides[i]?.kept ?? 0));

  const armies: ArmyAfter[] = [];
  req.attackers.forEach((a, k) => {
    const strength = r2(Math.max(0, a.strength - cost(k + 1)));
    const fate: ArmyAfter['fate'] = strength < BROKEN_ARMY ? 'broken' : attackersWon && !report.sides[k + 1]?.withdrew ? 'advances' : 'retreats';
    armies.push({ nation: a.nation, role: 'attacker', strength: fate === 'broken' ? 0 : strength, fate });
  });
  let reserveSpent = 0;
  if (req.defender) {
    const left = req.defender.strength - cost(0);
    if (left < 0) reserveSpent = -left;
    const strength = r2(Math.max(0, left));
    const fate: ArmyAfter['fate'] = strength < BROKEN_ARMY ? 'broken' : attackersWon ? 'retreats' : 'holds';
    armies.push({ nation: req.defender.nation, role: 'defender', strength: fate === 'broken' ? 0 : strength, fate });
  } else {
    reserveSpent = cost(0);
  }
  reserveSpent = r2(reserveSpent);

  // A winning attack goes to the attacker with the most left that stayed to the end.
  let owner = province.owner;
  if (attackersWon) {
    const best = armies.filter((a) => a.role === 'attacker' && a.fate === 'advances').sort((a, b) => b.strength - a.strength)[0];
    owner = best?.nation ?? armies.find((a) => a.role === 'attacker')?.nation ?? owner;
  }
  const taken = owner !== province.owner;
  const capitalFell = taken && province.capital;
  let development = province.development as number;
  if (taken) development -= report.how === 'razed' ? 2 : 1;
  else if (report.baseLost >= BATTERED_BASE) development -= 1;
  development = Math.max(0, Math.min(4, development));

  const sideNation = [defenderId, ...req.attackers.map((a) => a.nation)];
  const memory = remember(province.memory, req, report, sideNation, nation);
  const next: Province = { ...province, owner, development: development as Development, capital: province.capital && !taken, memory };

  const research: Record<string, number> = {};
  const winners = new Set(report.winner === 'attackers' ? req.attackers.map((a) => a.nation) : [defenderId]);
  for (const id of new Set(sideNation)) research[id] = (research[id] ?? 0) + (winners.has(id) ? 2 : 1);

  return { province: next, owner, previousOwner: province.owner, capitalFell, armies, reserveSpent, research, lines: reportLines(req, report, next, armies, nation, capitalFell) };
}

/** The province's memory after the battle. */
function remember(old: ProvinceMemory, req: BattleRequest, report: BattleReport, sideNation: string[], nation: (id: string) => string): ProvinceMemory {
  const lost = report.sides.reduce((t, s) => t + Math.max(0, s.spent - s.kept), 0);
  // Grudges by nation: old ones kept, new ones from this battle's sides.
  const towns = report.towns.map((t, k) => {
    const grudges = new Set(old.towns[k]?.grudges ?? []);
    for (const side of t.grudges) if (sideNation[side]) grudges.add(sideNation[side]);
    return { ruined: r2(t.ruined), grudges: [...grudges] };
  });
  // The first super to fall becomes the battle's named wreck (one a battle, so a few battles' worth are remembered), newest first.
  const fallen = report.supersLost.slice(0, 1).map((s) => ({ name: `the ${nation(sideNation[s.side] ?? '')} ${s.name}`, turn: req.turn, along: s.along }));
  return {
    battles: old.battles + 1,
    lastTurn: req.turn,
    heat: r2(Math.min(1, old.heat + lost * HEAT_PER_ARMY)),
    front: report.front ?? old.front,
    forts: report.quick ? old.forts : report.forts.slice(0, MAX_FORTS),
    towns: towns.length ? towns : old.towns,
    changed: report.damBroken ? { ...old.changed, damBroken: true } : { ...old.changed },
    landmarks: [...fallen, ...old.landmarks].slice(0, MAX_LANDMARKS),
  };
}

/** A line or two for the turn report. */
function reportLines(req: BattleRequest, report: BattleReport, province: Province, armies: ArmyAfter[], nation: (id: string) => string, capitalFell: boolean): string[] {
  const where = req.province.name;
  const defender = nation(req.defender?.nation ?? req.province.owner);
  const attackers = joinNames(req.attackers.map((a) => nation(a.nation)));
  const minutes = `${Math.round(report.minutes)} min`;
  const lines: string[] = [];
  if (report.winner === 'attackers') {
    const how = report.how === 'razed' ? 'razed its base' : report.how === 'timeLimit' ? 'outlasted it' : 'drove it out';
    lines.push(`${nation(province.owner)} took ${where} from ${defender} (${how}, ${minutes}).${capitalFell ? ` ${defender} has lost its capital.` : ''}`);
  } else {
    const how = report.how === 'withdrawal' ? `${attackers} withdrew` : report.how === 'held' ? `held out the siege against ${attackers}` : report.how === 'razed' ? `razed ${req.attackers.length > 1 ? `the camps of ${attackers}` : `${attackers}'s camp`}` : `beat off ${attackers}`;
    lines.push(`${defender} held ${where}: ${how} (${minutes}).`);
  }
  const broken = armies.filter((a) => a.fate === 'broken').map((a) => nation(a.nation));
  if (broken.length) lines.push(`${joinNames(broken)} lost ${broken.length > 1 ? 'their armies' : 'its army'} there.`);
  for (const l of province.memory.landmarks.filter((m) => m.turn === req.turn)) lines.push(`${capitalize(l.name)} fell at ${where}.`);
  return lines;
}

function joinNames(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function r2(v: number): number {
  return Math.round(v * 100) / 100 || 0;
}

