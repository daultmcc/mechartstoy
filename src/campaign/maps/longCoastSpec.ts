import { FACTIONS } from '../../game/factions';
import type { DoctrineId } from '../../game/doctrines';
import type { Style } from '../../game/commander/advice';
import type { TerrainBand } from '../province';
import type { MapSpec, NationSpec } from './generate';

/*
 * The Long Coast, as the continent page drew it (2026-11-24): a long
 * continent that warms from west to east (frost, forest, the industrial
 * heartland, the scrap belt, desert), the energy nations on a plateau along
 * the north and the navies on the south coast. Forty-two nations, with
 * Corsair beside Tidewater (the page's first fork).
 *
 * Nations whose doctrine isn't in the game yet borrow the closest built one
 * (a stand-in) under their own name and colour; `standIn` keeps the real
 * one, so the map needn't change when it ships. Bosses and vassals are
 * ordinary nations here until bosses and diplomacy come (plan: later work).
 *
 * scripts/genmap.mjs turns this into maps/longCoast.ts, which is committed.
 */

const colour = (name: string, fallback: number): number => FACTIONS.find((f) => f.name === name)?.primary ?? fallback;

/** [id, nation name, doctrine it fights as, the real doctrine if a stand-in, band, x, y (page pixels), style, colour for new factions] */
type Row = [string, string, DoctrineId, string | null, TerrainBand, number, number, Style, number?];

const ROWS: Row[] = [
  // Industry and the regular army.
  ['armour', 'Cobalt Accord', 'armour', null, 'temperate', 440, 320, 'balanced'],
  ['raiders', 'Crimson Brigade', 'raiders', null, 'desert', 905, 440, 'aggressive'],
  ['legion', 'Ashen Mandate', 'legion', null, 'temperate', 430, 435, 'balanced'],
  ['bastion', 'Gilded Directorate', 'bastion', null, 'highland', 525, 180, 'cautious'],
  ['skyline', 'Ivory Compact', 'skyline', null, 'temperate', 600, 300, 'balanced'],
  ['tidewater', 'Teal Concord', 'tidewater', null, 'coast', 430, 572, 'cautious'],
  ['quartermaster', 'Khaki Commissariat', 'armour', 'Quartermaster', 'temperate', 520, 375, 'cautious', 0xa39463],
  ['railhead', 'Copper Combine', 'armour', 'Railhead', 'temperate', 535, 490, 'balanced', 0xb87333],
  ['sapper', 'Ochre Corps', 'legion', 'Sapper', 'temperate', 615, 520, 'cautious', 0xc49a3a],
  ['salvo', 'Vermilion Command', 'skyline', 'Salvo', 'desert', 950, 370, 'aggressive', 0xe0442e],
  ['buckshot', 'Slate Constabulary', 'sabre', 'Breacher', 'city', 340, 545, 'balanced', 0x6a7a88],
  ['corsair', 'Indigo Brethren', 'tidewater', 'Corsair', 'coast', 585, 600, 'raider', 0x3f3f9e],
  ['bulwark', 'Granite Charter', 'bastion', 'Bulwark', 'highland', 440, 175, 'cautious', 0x8c8c84],
  ['ironclad', 'The Last Foundry', 'armour', 'Ironclad Sovereign (boss)', 'temperate', 525, 255, 'aggressive', 0x4a4038],
  // Energy, signals and the orders.
  ['aegis', 'Mint Protectorate', 'aegis', null, 'highland', 640, 195, 'cautious'],
  ['cipher', 'Magenta Directive', 'cipher', null, 'city', 715, 245, 'balanced'],
  ['lumen', 'Argent Synod', 'aegis', 'Lumen', 'highland', 730, 140, 'balanced', 0xc0c6cc],
  ['mirage', 'Opaline Court', 'mirage', null, 'desert', 880, 310, 'raider'],
  ['zenith', 'Olive Ascendancy', 'zenith', null, 'highland', 860, 190, 'aggressive'],
  ['howl', 'Pewter Assembly', 'legion', 'Howl', 'city', 495, 575, 'balanced', 0x7c8288],
  ['pivot', 'Cyan Republic', 'talon', 'Pivot', 'highland', 800, 250, 'raider', 0x22b8c8],
  ['armsmaster', 'Platinum Imperium', 'sabre', 'Armsmaster', 'highland', 500, 105, 'aggressive', 0xd8dade],
  ['sabre', 'Onyx Order', 'sabre', null, 'highland', 580, 125, 'aggressive'],
  ['overwatch', 'Azure Vigil', 'zenith', 'Overwatch', 'highland', 912, 268, 'cautious', 0x2f7fd8],
  ['horologe', 'Brass Chronarchy', 'tin', 'Horologe', 'city', 355, 170, 'balanced', 0xb5933a],
  ['antiquity', 'Imperial Senate', 'antiquity', null, 'ruins', 660, 95, 'balanced'],
  ['tin', 'Tinplate Regiment', 'tin', null, 'city', 275, 115, 'balanced'],
  ['overseer', 'The Silent Archive', 'cipher', 'Overseer (boss)', 'highland', 790, 142, 'cautious', 0xe8e8e0],
  // The elements and living things.
  ['firestorm', 'Ember Syndicate', 'firestorm', null, 'city', 355, 290, 'aggressive'],
  ['rime', 'Celeste Dominion', 'rime', null, 'frost', 165, 235, 'cautious'],
  ['tempest', 'Electrum League', 'rime', 'Tempest', 'frost', 165, 455, 'balanced', 0xd8c860],
  ['verdant', 'Moss Wardens', 'verdant', null, 'forest', 265, 245, 'cautious'],
  ['veil', 'Obsidian Choir', 'veil', null, 'forest', 265, 355, 'raider'],
  ['maelstrom', 'The Unbound', 'rime', 'Maelstrom (boss)', 'frost', 80, 340, 'aggressive', 0x5a6a8a],
  // Scrap, beasts and monsters.
  ['hive', 'Chartreuse Collective', 'hive', null, 'scrap', 680, 330, 'aggressive'],
  ['lodestar', 'Ferrous Union', 'lodestar', null, 'scrap', 800, 335, 'balanced'],
  ['patchwork', 'Rust Commune', 'lodestar', 'Patchwork', 'scrap', 655, 445, 'raider', 0xa0461e],
  ['myriad', 'Umber Hegemony', 'hive', 'Myriad', 'highland', 795, 480, 'aggressive', 0x6b4a2e],
  ['talon', 'Violet Covenant', 'talon', null, 'highland', 695, 535, 'balanced'],
  ['bio', 'Carnelian Menagerie', 'hive', 'Serum', 'forest', 250, 470, 'aggressive', 0xb0302a],
  ['nomad', 'Sienna Caravan', 'nomad', null, 'desert', 855, 560, 'raider'],
  ['leviathan', 'Abyssal Cult', 'leviathan', null, 'scrap', 725, 420, 'aggressive'],
];

export const LONG_COAST_NATIONS: NationSpec[] = ROWS.map(([id, name, doctrine, standIn, band, x, y, style, hex]) => ({
  id,
  name,
  color: colour(name, hex ?? 0x888888),
  doctrine,
  style,
  band,
  x: x / 10,
  y: y / 10,
  ...(standIn ? { standIn } : {}),
}));

export const LONG_COAST_SPEC: MapSpec = {
  id: 'longCoast',
  name: 'The Long Coast',
  seed: 'long-coast-1',
  width: 100,
  height: 70,
  land: [
    { kind: 'blob', cx: 50, cy: 34.5, rx: 48, ry: 28.5, p: 2.8, seed: 11, amp: 0.07 },
    { kind: 'blob', cx: 47, cy: 65, rx: 7, ry: 3, p: 2, seed: 5, amp: 0.15 },
    { kind: 'blob', cx: 70, cy: 65.5, rx: 5.5, ry: 2.6, p: 2, seed: 8, amp: 0.15 },
  ],
  nations: LONG_COAST_NATIONS,
  provinces: 170,
  // Forty-two nations take longer to sort out than ten: median 113 turns to half the map with even doctrines (campaign sims, PR 6).
  settings: { turnLimit: 150 },
  rail: [
    ['veil', 'raiders'],
    ['bastion', 'railhead'],
    ['rime', 'firestorm'],
    ['cipher', 'zenith'],
    ['buckshot', 'quartermaster'],
  ],
  rivers: 6,
};
