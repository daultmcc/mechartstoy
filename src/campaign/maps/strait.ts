import { FACTIONS } from '../../game/factions';
import type { CampaignMap } from './types';

/*
 * The Strait: the campaign's test map (campaign plan, PR 2). Twelve
 * provinces, three nations of four: Armour's farmland in the west, Raiders'
 * desert in the east, and Tidewater's coast to the south across a strait,
 * tied to the mainland by one land bridge. Small enough that a whole
 * campaign runs in seconds with quick-resolve, and every kind of border
 * shows up: open farmland, a mountain pass, a railway, the land bridge and
 * two sea crossings.
 *
 *          Ardreach (pass) ---- Brincrag (pass)
 *         /        \            /        \
 *   Vellmark ---- Kestford ==rail== Caelwold ---- Thalgate
 *         \        /    \          /    \        /
 *          Morfen        Norbridge        Dunmere
 *            :          /        \           :
 *          Garstead -- Eskhold -- Larkmere  (: sea)
 */

const colour = (name: string): number => FACTIONS.find((f) => f.name === name)?.primary ?? 0x888888;

export const STRAIT: CampaignMap = {
  id: 'strait',
  name: 'The Strait',
  nations: [
    { id: 'cobalt', name: 'Cobalt Accord', color: colour('Cobalt Accord'), doctrine: 'armour', style: 'balanced' },
    { id: 'crimson', name: 'Crimson Brigade', color: colour('Crimson Brigade'), doctrine: 'raiders', style: 'aggressive' },
    { id: 'teal', name: 'Teal Concord', color: colour('Teal Concord'), doctrine: 'tidewater', style: 'cautious' },
  ],
  provinces: [
    // Cobalt Accord, the west.
    { id: 'vellmark', name: 'Vellmark', x: 10, y: 32, band: 'temperate', features: ['citadel'], development: 4, nation: 'cobalt', capital: true },
    { id: 'ardreach', name: 'Ardreach', x: 28, y: 14, band: 'highland', features: ['pass'], development: 2, nation: 'cobalt' },
    { id: 'kestford', name: 'Kestford', x: 30, y: 38, band: 'temperate', features: ['rail'], development: 2, nation: 'cobalt' },
    { id: 'morfen', name: 'Morfen', x: 16, y: 58, band: 'forest', features: ['grove'], development: 1, nation: 'cobalt' },
    // Crimson Brigade, the east.
    { id: 'thalgate', name: 'Thalgate', x: 90, y: 32, band: 'desert', features: ['citadel'], development: 4, nation: 'crimson', capital: true },
    { id: 'brincrag', name: 'Brincrag', x: 72, y: 14, band: 'highland', features: ['pass'], development: 2, nation: 'crimson' },
    { id: 'caelwold', name: 'Caelwold', x: 70, y: 38, band: 'desert', features: ['rail', 'oil'], development: 2, nation: 'crimson' },
    { id: 'dunmere', name: 'Dunmere', x: 84, y: 58, band: 'desert', features: ['ruins'], development: 1, nation: 'crimson' },
    // Teal Concord, the south coast.
    { id: 'eskhold', name: 'Eskhold', x: 50, y: 90, band: 'coast', features: ['citadel'], development: 4, nation: 'teal', capital: true },
    { id: 'norbridge', name: 'Norbridge', x: 50, y: 62, band: 'coast', features: ['bridge'], development: 1, nation: 'teal' },
    { id: 'garstead', name: 'Garstead', x: 28, y: 82, band: 'coast', features: ['landing'], development: 2, nation: 'teal' },
    { id: 'larkmere', name: 'Larkmere', x: 72, y: 82, band: 'coast', features: ['tidal'], development: 2, nation: 'teal' },
  ],
  // Half of 12 provinces is only two taken from the others: too small a win with three nations (campaign sims, PR 4).
  // Nations of four don't capitulate: two provinces lost would hand the winner the map (median 13 turns, PR 6).
  settings: { winShare: 2 / 3, capitulate: 0 },
  links: [
    // Inside each nation.
    ['vellmark', 'ardreach', 'land'],
    ['vellmark', 'kestford', 'land'],
    ['vellmark', 'morfen', 'land'],
    ['ardreach', 'kestford', 'land'],
    ['kestford', 'morfen', 'land'],
    ['thalgate', 'brincrag', 'land'],
    ['thalgate', 'caelwold', 'land'],
    ['thalgate', 'dunmere', 'land'],
    ['brincrag', 'caelwold', 'land'],
    ['caelwold', 'dunmere', 'land'],
    ['eskhold', 'garstead', 'land'],
    ['eskhold', 'larkmere', 'land'],
    ['eskhold', 'norbridge', 'land'],
    ['garstead', 'norbridge', 'land'],
    ['larkmere', 'norbridge', 'land'],
    // Borders: the pass, the railway, the land bridge and the strait.
    ['ardreach', 'brincrag', 'land'],
    ['kestford', 'caelwold', 'rail'],
    ['kestford', 'norbridge', 'river'],
    ['caelwold', 'norbridge', 'river'],
    ['morfen', 'garstead', 'sea'],
    ['dunmere', 'larkmere', 'sea'],
  ],
};

