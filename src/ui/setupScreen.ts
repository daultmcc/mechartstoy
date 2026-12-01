import { BASE_TECH_IDS, TECH_IDS, TECHS } from '../game/techs';
import { BASE_TIER_IDS, BASE_TIERS, BaseTier, DEFAULT_BASE_TIER, isBaseTier, isMapEdge, MAP_EDGES } from '../game/baseTiers';
import { AttackTiming, BaseLayout, CityMode, BattleMode, rampMode, SuperGrowth, BattleSettings, cloneSettings, compactTeams, placementsInUse, defaultFaction, defaultSettings, LIMITS, MAP_SIZES, MapSize, MAX_FACTIONS, TOWN_SIZES, TownSize, tunedUnits, UNIT_IDS, UnitTuning } from '../game/settings';
import { weaponsOf } from '../game/arsenal';
import { BIOME_IDS, BIOMES, BiomeId, TOWN_STYLE_IDS, TOWN_STYLES, TownStyle } from '../world/biomes';
import { TERRAIN_STYLE_IDS, TERRAIN_STYLES, TerrainStyle } from '../world/terrainStyles';
import { MAP_OUTLINE_IDS, MAP_OUTLINES, MapOutline } from '../world/outlines';
import { MAP_TRAIT_IDS, MAP_TRAITS } from '../world/traits';
import { OLD_FIELD_HEAT } from '../world/scars';
import { generateBattle } from '../campaign/generator';
import { rollProvince } from '../campaign/roll';
import { OUTPOST_KIND_IDS } from '../world/battlefield';
import { OUTPOST_KINDS } from '../game/outposts';
import { MapPreview } from './mapPreview';
import { RAMP_INTERVAL, RAMP_MAX } from '../game/tide';
import { UNIT_DEFS, UnitDef, UnitId } from '../game/units';
import { DOCTRINE_IDS, DOCTRINES, doctrineUnits, isDoctrine, TEST_DOCTRINE_IDS } from '../game/doctrines';
import { isStyle, STYLE_IDS, STYLES } from '../game/commander/advice';
import { dropdown, el, hex, segmented } from './dom';
import { Rng } from '../core/rng';
import { MAP_STYLES, rollBattle, VARIETY_AFTER, VARIETY_KEYS, VarietyKey, VarietyTeams } from '../game/variety';
import { rollable } from '../game/rollables';

/** The rollable setting (see rollables.ts) behind each slider, by its label... */
const SLIDER_ROLL: Record<string, string> = {
  'Hold to win': 'hold',
  Shape: 'shape',
  Water: 'water',
  'Dense forest': 'forest',
  Wreckage: 'junk',
  'Wreckage lasts': 'junklife',
  Hills: 'hills',
  Mountains: 'mtn',
  Cliffs: 'cliff',
  'Infantry cap': 'icap',
  'Vehicle cap': 'vcap',
  'Aircraft cap': 'acap',
  'Super units': 'scap',
  Production: 'prod',
  'Starting army': 'army',
  'Building HP': 'bhp',
  'Tide swing': 'tide',
  'Tide length': 'tidelen',
  Flanking: 'flank',
  'Build advice': 'advice',
  Engineers: 'eng',
  'Tide ramp': 'rtide',
  'Siege ramp': 'rsiege',
  Bonus: 'obonus',
  Holding: 'ohold',
  'Task forces': 'tforce',
  'Team boost': 'boost',
};
/** ...and behind each other row. */
const ROW_ROLL: Record<string, string> = {
  Mode: 'mode',
  Size: 'size',
  Biome: 'biome',
  'Town style': 'townstyle',
  Terrain: 'terrain',
  Outline: 'outline',
  Traits: 'traits',
  Bases: 'layout',
  Waterways: 'ways',
  Scrap: 'scrap',
  Craters: 'crater',
  Towns: 'towns',
  'Town size': 'tsize',
  City: 'city',
  Townsfolk: 'folk',
  'Super cap grows': 'grow',
  'Super units': 'gate',
  Attacks: 'timing',
  Squads: 'avoid',
  'Gun hunts': 'hunt',
  'Home guard': 'watch',
  Reserve: 'reserve',
  Shortcuts: 'span',
  Outposts: 'outposts',
};

const VARIETY_LABELS: Record<VarietyKey, { label: string; title: string }> = {
  size: { label: 'Map size', title: 'Small, medium or large, sometimes wider or deeper than usual (Huge and Vast only by hand)' },
  biome: { label: 'Biome', title: 'The look of the land: ground and water colours, scenery, and the style of its towns' },
  style: { label: 'Map style', title: 'Terrain, outline, water, hills, mountains, cliffs, dense forest, towns and cities together, from one of the map styles (other styles with towns make the first one a city now and then)' },
  sides: { label: 'Sides', title: 'How many sides, and how they split into teams' },
  doctrines: { label: 'Doctrines', title: 'Which doctrine each side fields, from the ones picked below' },
};

const MODE_HINTS: Record<BattleMode, string> = {
  eternal: 'Ruined buildings are rebuilt and the war goes on forever.',
  conquest: 'No rebuilding. A side loses when its HQ and every production building are destroyed, then a fresh map is generated.',
  hill: 'King of the hill: one outpost on the most contested ground near the middle. Attacks go for the hill, and whoever holds it keeps their army there. The first team to hold it long enough wins (its clock stops while enemies are in the ring). Conquest rules otherwise.',
};

const TIMING_HINTS: Record<AttackTiming, string> = {
  readiness: 'Each side masses at home until its army is strong enough to break the enemy base, attacks, and falls back to regroup once the attack is spent. The longer a side waits, the less sure of winning it needs to be.',
  tide: 'Sides attack on the tide’s clock, taking turns: each attacks while its production surges, whatever shape its army is in.',
};

const GROWTH_HINTS: Record<SuperGrowth, string> = {
  none: 'Super units (Titans) are rare: each side can have this many, and its Mech Bay is slow.',
  tide: 'Super units (Titans) are rare: each side starts with room for this many, and the tide ramp raises it as the battle goes on, up to 3× when the ramp tops out.',
  outposts: 'Super units (Titans) are rare: each side has room for this many, plus one more for every outpost it holds past the first.',
};

const STAT_LABELS: Record<keyof UnitTuning, string> = { hp: 'HP', damage: 'Damage', speed: 'Speed', range: 'Range' };

const RAMP_HINTS: Record<BattleMode, string> = {
  eternal: `Escalation every ${RAMP_INTERVAL / 60} minutes, levelling off at ${RAMP_MAX + 1}×. Tide ramp makes production surges swing harder; siege ramp makes hits on buildings land harder. Off keeps the war at a steady pace.`,
  conquest: `Escalation every ${RAMP_INTERVAL / 60} minutes, levelling off at ${RAMP_MAX + 1}×, so long battles build to a finish. Tide ramp makes production surges swing harder; siege ramp makes hits on buildings land harder. Both off gives the steadier pacing (and longer battles).`,
  hill: 'King of the hill escalates like Conquest (these are the same sliders).',
};

/** Trim to a readable number of digits: 8.6, 45, 520. */
function short(v: number): string {
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
}

/** Damage per second, counting bursts. */
function dps(def: UnitDef): number {
  // Every weapon it carries (see UnitDef.mounts).
  return weaponsOf(def).reduce((sum, w) => sum + (w.damage * w.burst) / w.cooldown, 0);
}

/** What a stat works out to after its multiplier, for the stats table (with a second line for armour and damage per hit). */
const STAT_RESULTS: Record<keyof UnitTuning, (def: UnitDef) => { text: string; sub?: string; title: string }> = {
  hp: (d) => ({ text: short(d.hp), sub: `armour ${d.armor}`, title: `${short(d.hp)} hit points, armour ${d.armor} (taken off every hit)` }),
  damage: (d) => ({
    text: `${short(dps(d))}/s`,
    sub: `${short(d.weapon.damage)} a hit${d.weapon.burst > 1 ? ` ×${d.weapon.burst}` : ''}`,
    title: `${short(dps(d))} damage per second: ${short(d.weapon.damage)} per hit${d.weapon.burst > 1 ? ` × ${d.weapon.burst} a burst` : ''}, every ${d.weapon.cooldown}s`,
  }),
  speed: (d) => ({ text: short(d.speed), title: `${short(d.speed)} metres per second` }),
  range: (d) => ({ text: `${short(d.weapon.range)}m`, title: `Range ${short(d.weapon.range)} metres` }),
};

/** The stats table's groups: the units every side fields, then each doctrine's own. */
function unitGroups(): { name: string; units: UnitId[] }[] {
  const lists = DOCTRINE_IDS.map((d) => doctrineUnits(DOCTRINES[d]));
  // Every side's HQ trains rifle squads and engineers; anything every doctrine builds counts too.
  const core = UNIT_IDS.filter((id) => id === 'trooper' || id === 'atTrooper' || (UNIT_DEFS[id] as UnitDef).builds || lists.every((l) => l.includes(id)));
  const groups = [{ name: 'Every side', units: core }];
  DOCTRINE_IDS.forEach((d, i) => groups.push({ name: DOCTRINES[d].name, units: UNIT_IDS.filter((id) => lists[i].includes(id) && !core.includes(id)) }));
  // Anything no group has yet (so every unit can still be tuned).
  const shown = new Set(groups.flatMap((g) => g.units));
  const rest = UNIT_IDS.filter((id) => !shown.has(id));
  if (rest.length > 0) groups.push({ name: 'Other', units: rest });
  return groups;
}

function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

export interface SetupCallbacks {
  /** Start a battle with these settings. */
  start(settings: BattleSettings): void;
  /** Settings changed (used to keep the URL up to date). */
  change(settings: BattleSettings): void;
  /** Open the campaign screen instead. */
  campaign?(): void;
}

/**
 * The pre-battle screen: an overlay that edits a BattleSettings object. The
 * battle behind it keeps running as a backdrop.
 */
export class SetupScreen {
  private settings: BattleSettings;
  private readonly root = el('div', { id: 'setup', role: 'dialog', 'aria-label': 'Battle setup' });
  private readonly sync: (() => void)[] = [];
  /** The per-side rows, rebuilt when sides are added or removed. */
  private sideList!: HTMLElement;
  private sideSync: (() => void)[] = [];

  constructor(
    initial: BattleSettings,
    private readonly callbacks: SetupCallbacks,
  ) {
    this.settings = cloneSettings(initial);
    this.build();
    document.body.append(this.root);
    this.refresh();
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(settings?: BattleSettings): void {
    if (settings) this.settings = cloneSettings(settings);
    this.root.hidden = false;
    this.refresh();
  }

  hide(): void {
    this.root.hidden = true;
  }

  private changed(): void {
    this.refresh();
    this.callbacks.change(cloneSettings(this.settings));
  }

  private refresh(): void {
    if (this.sideList && this.sideSync.length !== this.settings.factions.length) this.rebuildSides();
    for (const s of this.sync) s();
    for (const s of this.sideSync) s();
  }

  /** One row per side: colour, name, team, remove. */
  private rebuildSides(): void {
    this.sideList.replaceChildren();
    this.sideSync = this.settings.factions.map((_, i) => {
      const row = el('div', { class: 'side' });
      const color = el('input', { type: 'color', 'aria-label': `Side ${i + 1} colour` });
      const name = el('input', { type: 'text', maxlength: '32', 'aria-label': `Side ${i + 1} name` });
      const team = el('select', { 'aria-label': `Side ${i + 1} team` });
      const doctrine = el('select', { 'aria-label': `Side ${i + 1} doctrine` });
      // Variants to try out go at the bottom, under their own heading (see DoctrineDef.testOf).
      const tests = el('optgroup', { label: 'Test' });
      tests.append(...TEST_DOCTRINE_IDS.map((d) => el('option', { value: d, title: DOCTRINES[d].blurb }, DOCTRINES[d].name)));
      doctrine.append(...DOCTRINE_IDS.map((d) => el('option', { value: d, title: DOCTRINES[d].blurb }, DOCTRINES[d].name)), tests);
      const style = el('select', { 'aria-label': `Side ${i + 1} Commander style`, title: 'How its Commander plays' });
      style.append(...STYLE_IDS.map((k) => el('option', { value: k, title: STYLES[k].blurb }, STYLES[k].name)));
      style.addEventListener('change', () => {
        if (isStyle(style.value)) this.settings.factions[i].style = style.value;
        this.changed();
      });
      // What it starts from: a defender's base by tier, or an attacker's camp (see baseTiers.ts), and where.
      const base = el('select', { class: 'base', 'aria-label': `Side ${i + 1} base` });
      const tiers = BASE_TIER_IDS.filter((t) => !BASE_TIERS[t].camp);
      const camps = BASE_TIER_IDS.filter((t) => BASE_TIERS[t].camp);
      const option = (t: BaseTier) => el('option', { value: t, title: BASE_TIERS[t].blurb }, BASE_TIERS[t].label);
      const group = (label: string, ids: BaseTier[]) => {
        const g = el('optgroup', { label });
        g.append(...ids.map(option));
        return g;
      };
      base.append(group('Base', tiers), group('Forward camp', camps));
      base.addEventListener('change', () => {
        const f = this.settings.factions[i];
        if (isBaseTier(base.value) && base.value !== DEFAULT_BASE_TIER) f.base = base.value;
        else delete f.base;
        this.changed();
      });
      const edge = el('select', { class: 'edge', 'aria-label': `Side ${i + 1} map edge`, title: 'Which edge of the map its base or camp sits at' });
      edge.append(el('option', { value: '', title: 'Its usual seat round the map' }, 'Usual'), ...MAP_EDGES.map((m) => el('option', { value: m, title: `The middle of the ${m} edge` }, `${m[0].toUpperCase()}${m.slice(1)}`)));
      edge.addEventListener('change', () => {
        const f = this.settings.factions[i];
        if (isMapEdge(edge.value)) f.edge = edge.value;
        else delete f.edge;
        this.changed();
      });
      // The strength it brings, in full armies (see pools.ts); empty is no limit.
      const pool = el('input', {
        type: 'number',
        class: 'pool',
        min: '0',
        max: String(LIMITS.strength.max),
        step: '0.5',
        placeholder: 'No pool',
        'aria-label': `Side ${i + 1} strength pool`,
        title: 'Strength it brings, in full armies (1 fills its caps once; an ordinary battle uses 4 to 8). Every unit it builds is charged to it, and a forward camp withdraws once it is spent. Empty is no limit.',
      });
      pool.addEventListener('change', () => {
        const f = this.settings.factions[i];
        const v = Number(pool.value);
        if (pool.value.trim() !== '' && Number.isFinite(v) && v > 0) f.strength = Math.min(LIMITS.strength.max, v);
        else delete f.strength;
        this.changed();
      });
      // Campaign techs it brings (see techs.ts): a few common ones for now.
      const techs = el('details', { class: 'techs' });
      const techSummary = el('summary', { title: 'Campaign techs this side has researched' });
      const techList = el('div');
      const ticks = BASE_TECH_IDS.map((t) => {
        const box = el('input', { type: 'checkbox', 'aria-label': `Side ${i + 1}: ${TECHS[t].name}` });
        box.addEventListener('change', () => {
          const f = this.settings.factions[i];
          const now = new Set(f.techs ?? []);
          if (box.checked) now.add(t);
          else now.delete(t);
          // The order the techs are listed in, keeping any stand-in ladder techs a campaign battle brought.
          const list = TECH_IDS.filter((id) => now.has(id));
          if (list.length) f.techs = list;
          else delete f.techs;
          this.changed();
        });
        const label = el('label', { title: TECHS[t].blurb });
        label.append(box, el('span', {}, `${TECHS[t].name} (${TECHS[t].branch})`));
        techList.append(label);
        return { t, box };
      });
      techs.append(techSummary, techList);
      const remove = el('button', { type: 'button', class: 'remove', title: 'Remove this side', 'aria-label': `Remove side ${i + 1}` }, '×');
      const lock = el('button', { type: 'button', class: 'lock', 'aria-label': `Lock side ${i + 1} through re-rolls` }, '🔒');
      lock.addEventListener('click', () => {
        const f = this.settings.factions[i];
        if (f.locked) delete f.locked;
        else f.locked = true;
        this.changed();
      });
      color.addEventListener('input', () => {
        this.settings.factions[i].color = parseInt(color.value.slice(1), 16);
        this.callbacks.change(cloneSettings(this.settings));
      });
      name.addEventListener('input', () => {
        this.settings.factions[i].name = name.value;
        this.callbacks.change(cloneSettings(this.settings));
      });
      team.addEventListener('change', () => {
        this.settings.factions[i].team = Number(team.value);
        this.changed();
      });
      doctrine.addEventListener('change', () => {
        if (isDoctrine(doctrine.value)) this.settings.factions[i].doctrine = doctrine.value;
        this.changed();
      });
      remove.addEventListener('click', () => {
        if (this.settings.factions.length <= 2) return;
        this.settings.factions.splice(i, 1);
        this.settings.map.placed.bases = null;
        compactTeams(this.settings);
        this.rebuildSides();
        this.changed();
      });
      row.append(color, name, doctrine, style, team, lock, remove, base, edge, pool, techs);
      this.sideList.append(row);
      return () => {
        const n = this.settings.factions.length;
        const f = this.settings.factions[i];
        color.value = hex(f.color);
        if (document.activeElement !== name) name.value = f.name;
        if (team.options.length !== n) team.replaceChildren(...Array.from({ length: n }, (_, t) => el('option', { value: String(t) }, `Team ${t + 1}`)));
        team.value = String(f.team);
        doctrine.value = f.doctrine;
        doctrine.title = DOCTRINES[f.doctrine].blurb;
        base.value = f.base ?? DEFAULT_BASE_TIER;
        base.title = BASE_TIERS[f.base ?? DEFAULT_BASE_TIER].blurb;
        edge.value = f.edge ?? '';
        if (document.activeElement !== pool) pool.value = f.strength !== undefined ? String(f.strength) : '';
        const has = new Set(f.techs ?? []);
        for (const { t, box } of ticks) box.checked = has.has(t);
        techSummary.textContent = has.size ? `Techs: ${[...has].map((t) => TECHS[t].name).join(', ')}` : 'Techs: none';
        style.value = f.style;
        style.title = `${STYLES[f.style].name}: ${STYLES[f.style].blurb}`;
        remove.disabled = n <= 2;
        const rolling = this.settings.variety.roll.doctrines || this.settings.variety.roll.sides;
        lock.setAttribute('aria-pressed', String(!!f.locked));
        lock.classList.toggle('idle', !rolling);
        lock.title = f.locked
          ? 'Locked: re-rolls between battles keep this side, with its doctrine, name and colour. Click to unlock.'
          : rolling
            ? 'Lock this side: re-rolls between battles keep it, with its doctrine, name and colour, and roll the others round it.'
            : 'Lock this side through re-rolls (it matters once Between battles re-rolls sides or doctrines).';
      };
    });
  }

  private build(): void {
    const card = el('div', { class: 'card' });
    const head = el('header');
    const title = el('div', { class: 'title' });
    title.append(el('h1', {}, 'Mech Battle Toy'), el('p', {}, 'Set up a battle. Everything here is saved in the page link, so you can share a setup.'));
    head.append(title);
    // Battle or campaign: the campaign has its own screen (ui/campaignScreen.ts).
    if (this.callbacks.campaign) {
      const modes = el('div', { class: 'seg modes' });
      const toCampaign = el('button', { type: 'button', title: 'Nations fighting over a map of provinces, a turn at a time' }, 'Campaign');
      toCampaign.addEventListener('click', () => this.callbacks.campaign?.());
      modes.append(el('button', { type: 'button', class: 'on', 'aria-pressed': 'true' }, 'Battle'), toCampaign);
      head.append(modes);
    }
    const body = el('div', { class: 'body' });
    card.append(head, body);
    this.root.append(card);

    // Each section folds away; which ones are open is remembered on this device.
    const section = (title: string, open: boolean) => {
      const s = el('details', { class: 'section' });
      const key = `mbt.setup.open.${title}`;
      try {
        const saved = localStorage.getItem(key);
        if (saved !== null) open = saved === '1';
      } catch {
        // Storage can be unavailable (private windows, blocked site data); the default is fine.
      }
      s.open = open;
      s.addEventListener('toggle', () => {
        try {
          localStorage.setItem(key, s.open ? '1' : '0');
        } catch {
          // As above.
        }
      });
      const summary = el('summary');
      summary.append(el('h2', {}, title));
      s.append(summary);
      body.append(s);
      return s;
    };
    // A die and (for settings a preset re-rolls) a lock, at the end of a setting's row: see rollables.ts.
    const rollControl = (id: string) => {
      const r = rollable(id)!;
      const box = el('span', { class: 'roll' });
      const die = el('button', { type: 'button', class: 'die', 'aria-label': `Roll ${r.label} every battle` }, '🎲');
      const lock = el('button', { type: 'button', class: 'lock', 'aria-label': `Lock ${r.label} through re-rolls` }, '🔒');
      die.addEventListener('click', () => {
        const v = this.settings.variety;
        if (v.dice[id] !== undefined) delete v.dice[id];
        else {
          v.dice[id] = r.kind === 'range' ? [LIMITS[r.limit].min, LIMITS[r.limit].max] : true;
          v.locks = v.locks.filter((x) => x !== id);
        }
        this.changed();
      });
      lock.addEventListener('click', () => {
        const v = this.settings.variety;
        if (v.locks.includes(id)) v.locks = v.locks.filter((x) => x !== id);
        else {
          v.locks = [...v.locks, id];
          delete v.dice[id];
        }
        this.changed();
      });
      box.append(die, lock);
      if (!r.preset) lock.classList.add('none');
      this.sync.push(() => {
        const v = this.settings.variety;
        const diced = v.dice[id] !== undefined;
        const locked = v.locks.includes(id);
        const preset = r.preset ? VARIETY_LABELS[r.preset].label : '';
        const byPreset = !!r.preset && v.roll[r.preset] && !locked && !diced;
        die.setAttribute('aria-pressed', String(diced));
        die.classList.toggle('preset', byPreset);
        die.title = diced
          ? `Rolled every battle${r.kind === 'range' ? ', between the low and high below' : ''}. Click to stop.`
          : byPreset
            ? `Re-rolled with ${preset} (Between battles). Click to roll it on its own instead${r.kind === 'range' ? ', between a low and a high' : ''}.`
            : `Roll ${r.label} every battle after the first${r.kind === 'range' ? ', between a low and a high' : ''}.`;
        lock.setAttribute('aria-pressed', String(locked));
        lock.classList.toggle('idle', !!r.preset && !v.roll[r.preset]);
        lock.title = locked ? `Locked: ${preset} re-rolls leave ${r.label} as it is. Click to unlock.` : `Lock ${r.label}: ${preset} re-rolls (Between battles) leave it as it is.`;
      });
      return box;
    };
    const row = (parent: HTMLElement, label: string, control: HTMLElement, value?: HTMLElement, rollId?: string) => {
      const r = el('div', { class: 'field' });
      const id = rollId ?? ROW_ROLL[label];
      r.append(el('span', { class: 'label' }, label), control);
      if (value) r.append(value);
      else control.classList.add('wide');
      r.append(id ? rollControl(id) : el('span', { class: 'roll' }));
      parent.append(r);
      return r;
    };
    const slider = (
      parent: HTMLElement,
      label: string,
      limit: keyof typeof LIMITS,
      step: number,
      get: (s: BattleSettings) => number,
      set: (s: BattleSettings, v: number) => void,
      format: (v: number) => string,
    ) => {
      const { min, max } = LIMITS[limit];
      const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
      const value = el('span', { class: 'value' });
      input.addEventListener('input', () => {
        set(this.settings, Number(input.value));
        this.changed();
      });
      const id = SLIDER_ROLL[label];
      row(parent, label, input, value, id);
      this.sync.push(() => {
        input.value = String(get(this.settings));
        value.textContent = format(get(this.settings));
      });
      if (!id) return;
      // With a die on it: the low and high it rolls between.
      const span = el('div', { class: 'field dice-range' });
      const lo = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': `${label}: lowest roll` });
      const hi = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': `${label}: highest roll` });
      const both = el('div', { class: 'inline' });
      both.append(lo, hi);
      const text = el('span', { class: 'value' });
      span.append(el('span', { class: 'label' }, 'rolls'), both, text, el('span', { class: 'roll' }));
      const move = (which: 0 | 1) => {
        const d = this.settings.variety.dice[id];
        if (!Array.isArray(d)) return;
        const a = Number(lo.value);
        const b = Number(hi.value);
        // Dragging one past the other pushes it along.
        this.settings.variety.dice[id] = which === 0 ? [a, Math.max(a, b)] : [Math.min(a, b), b];
        this.changed();
      };
      lo.addEventListener('input', () => move(0));
      hi.addEventListener('input', () => move(1));
      parent.append(span);
      this.sync.push(() => {
        const d = this.settings.variety.dice[id];
        span.hidden = !Array.isArray(d);
        if (!Array.isArray(d)) return;
        lo.value = String(d[0]);
        hi.value = String(d[1]);
        text.textContent = d[0] === d[1] ? format(d[0]) : `${format(d[0])} – ${format(d[1])}`;
      });
    };
    const times = (v: number) => `${Math.round(v * 100) / 100}×`;
    const percent = (v: number) => `${Math.round(v * 100)}%`;

    // Battle
    const battle = section('Battle', true);
    const mode = segmented<BattleMode>(
      [
        { label: 'Eternal', value: 'eternal' },
        { label: 'Conquest', value: 'conquest' },
        { label: 'King of the hill', value: 'hill' },
      ],
      (v) => {
        this.settings.mode = v;
        this.changed();
      },
    );
    row(battle, 'Mode', mode.row);
    const modeHint = el('p', { class: 'hint' });
    battle.append(modeHint);
    const holdRow = el('div');
    battle.append(holdRow);
    slider(holdRow, 'Hold to win', 'hillHold', 15, (s) => s.armies.hillHold, (s, v) => (s.armies.hillHold = v), (v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`);
    this.sync.push(() => (holdRow.hidden = this.settings.mode !== 'hill'));
    // Time limits (see pools.ts), for battles that end.
    const limitRow = el('div');
    battle.append(limitRow);
    const minutes = (v: number) => (v === 0 ? 'None' : `${v} min`);
    slider(limitRow, 'Siege limit', 'siegeLimit', 5, (s) => s.armies.siegeLimit ?? 0, (s, v) => (s.armies.siegeLimit = Math.round(v)), minutes);
    slider(limitRow, 'Time limit', 'timeLimit', 5, (s) => s.armies.timeLimit ?? 0, (s, v) => (s.armies.timeLimit = Math.round(v)), minutes);
    limitRow.append(el('p', { class: 'hint' }, 'At the siege limit, every forward camp still besieging a home base withdraws, and the defenders have held. At the time limit, the stronger army by the battle picture wins.'));
    this.sync.push(() => (limitRow.hidden = this.settings.mode === 'eternal'));
    // Roll a province (see campaign/roll.ts and generator.ts): a made-up campaign battle, for a single battle.
    const provinceRow = el('div', { class: 'inline' });
    const rollProvinceButton = el('button', { type: 'button', title: 'Make up a campaign province, the nations fighting over it and what it remembers, and set up its battle the way the campaign will' }, 'Roll a province');
    const provinceLine = el('p', { class: 'hint keep' });
    provinceLine.hidden = true;
    rollProvinceButton.addEventListener('click', () => {
      const gen = generateBattle(rollProvince(Math.floor(Math.random() * 36 ** 6).toString(36)));
      const next = gen.settings;
      // The province decides the map, the sides and the limits; the rest of what's set here stays.
      next.units = this.settings.units;
      next.variety = this.settings.variety;
      next.armies = { ...this.settings.armies, siegeLimit: next.armies.siegeLimit, timeLimit: next.armies.timeLimit };
      this.settings = next;
      provinceLine.textContent = gen.summary;
      provinceLine.hidden = false;
      this.changed();
    });
    provinceRow.append(rollProvinceButton);
    battle.append(provinceRow, provinceLine);
    this.sync.push(() => {
      mode.set(this.settings.mode);
      modeHint.textContent = MODE_HINTS[this.settings.mode];
    });

    // The seed box, used here and again under the placement map.
    const seedControl = (parent: HTMLElement) => {
      const wrap = el('div', { class: 'inline' });
      const seed = el('input', { type: 'text', placeholder: 'random', maxlength: '40', spellcheck: 'false', 'aria-label': 'Seed' });
      seed.addEventListener('input', () => {
        this.settings.seed = seed.value.trim();
        // Not a full refresh, which would rewrite this box while it's typed in, but the other seed box and the map follow.
        this.refresh();
        this.callbacks.change(cloneSettings(this.settings));
      });
      const reroll = el('button', { type: 'button', title: 'Roll a new seed' }, 'Roll');
      reroll.addEventListener('click', () => {
        this.settings.seed = randomSeed();
        this.changed();
      });
      const clear = el('button', { type: 'button', title: 'A new map every time' }, 'Clear');
      clear.addEventListener('click', () => {
        this.settings.seed = '';
        this.changed();
      });
      wrap.append(seed, reroll, clear);
      row(parent, 'Seed', wrap);
      this.sync.push(() => {
        if (document.activeElement !== seed) seed.value = this.settings.seed;
        clear.disabled = this.settings.seed === '';
      });
    };
    seedControl(battle);
    battle.append(el('p', { class: 'hint' }, 'The same seed and settings always make the same map. Leave it empty for a new map every time.'));

    // Between battles: what to re-roll for every battle after the first.
    const variety = section('Between battles', false);
    // A row of toggle chips; `min` keeps at least that many on.
    const chips = <T extends string>(parent: HTMLElement, label: string, items: { id: T; label: string; title: string }[], get: () => T[], set: (on: T[]) => void, min: number) => {
      const box = el('div', { class: 'inline kinds' });
      const buttons = items.map((item) => {
        const b = el('button', { type: 'button', class: 'chip', title: item.title, 'aria-pressed': 'false' }, item.label);
        b.addEventListener('click', () => {
          const on = get();
          const next = on.includes(item.id) ? on.filter((x) => x !== item.id) : items.map((x) => x.id).filter((x) => x === item.id || on.includes(x));
          if (next.length < min) return;
          set(next);
          this.changed();
        });
        box.append(b);
        return b;
      });
      row(parent, label, box);
      this.sync.push(() =>
        buttons.forEach((b, i) => {
          const on = get().includes(items[i].id);
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        }),
      );
    };
    chips(
      variety,
      'Re-roll',
      VARIETY_KEYS.map((k) => ({ id: k, ...VARIETY_LABELS[k] })),
      () => VARIETY_KEYS.filter((k) => this.settings.variety.roll[k]),
      (on) => VARIETY_KEYS.forEach((k) => (this.settings.variety.roll[k] = on.includes(k))),
      0,
    );
    variety.append(
      el(
        'p',
        { class: 'hint' },
        `The battle you start uses the settings as they are here. Every battle after it re-rolls what’s picked, and keeps the rest. These are presets over the settings further down: each lights up the die on the settings it rolls. A lock (🔒) on one of those keeps it as it is while the preset rolls the rest (a map style, but always large and wet); a die (🎲) on any setting rolls it on its own every battle, a slider between a low and a high you set. Map styles: ${MAP_STYLES.map((m) => m.label).join(', ')}.`,
      ),
    );
    const sideCounts = Array.from({ length: MAX_FACTIONS - 1 }, (_, i) => ({ label: String(i + 2), value: i + 2 }));
    const fewest = dropdown(sideCounts, (v) => {
      this.settings.variety.sidesMin = v;
      this.settings.variety.sidesMax = Math.max(v, this.settings.variety.sidesMax);
      this.changed();
    }, 'Fewest sides');
    const most = dropdown(sideCounts, (v) => {
      this.settings.variety.sidesMax = v;
      this.settings.variety.sidesMin = Math.min(v, this.settings.variety.sidesMin);
      this.changed();
    }, 'Most sides');
    const range = el('div', { class: 'inline range' });
    range.append(fewest.row, el('span', {}, 'to'), most.row);
    row(variety, 'Sides', range);
    const teams = segmented<VarietyTeams>(
      [
        { label: 'Free-for-all', value: 'ffa', title: 'Every side for itself' },
        { label: 'Two teams', value: 'two', title: 'Sides dealt alternately into two teams' },
        { label: 'Uneven', value: 'uneven', title: 'Two teams of different sizes: 1v2, 1v3, 2v4... (the smaller team gets bigger armies)' },
        { label: 'Any', value: 'either', title: 'Free-for-all, two teams or uneven teams, at random' },
      ],
      (v) => {
        this.settings.variety.teams = v;
        this.changed();
      },
    );
    row(variety, 'Teams', teams.row);
    this.sync.push(() => {
      const v = this.settings.variety;
      fewest.set(v.sidesMin);
      most.set(v.sidesMax);
      teams.set(v.teams);
      for (const c of [fewest.row, most.row, ...teams.row.querySelectorAll('button')]) (c as HTMLButtonElement | HTMLSelectElement).disabled = !v.roll.sides;
    });
    chips(
      variety,
      'Doctrine pool',
      DOCTRINE_IDS.map((d) => ({ id: d, label: DOCTRINES[d].name, title: DOCTRINES[d].blurb })),
      () => this.settings.variety.doctrines,
      (on) => (this.settings.variety.doctrines = on),
      1,
    );
    const repeats = el('input', { type: 'checkbox', 'aria-label': 'Repeat doctrines' });
    repeats.addEventListener('change', () => {
      this.settings.variety.repeats = repeats.checked;
      this.changed();
    });
    const repeatsLabel = el('label', { class: 'check' });
    repeatsLabel.append(repeats, document.createTextNode(' The same doctrine can come up for more than one side'));
    row(variety, 'Repeats', repeatsLabel);
    const generated = el('input', { type: 'checkbox', 'aria-label': 'Generate every side' });
    generated.addEventListener('change', () => {
      this.settings.variety.identities = generated.checked ? 'all' : 'repeats';
      this.changed();
    });
    const generatedLabel = el('label', { class: 'check' });
    generatedLabel.append(generated, document.createTextNode(' Every side gets a made-up name and colour, not only repeats'));
    row(variety, 'Names', generatedLabel);
    this.sync.push(() => {
      const v = this.settings.variety;
      repeats.checked = v.repeats;
      repeats.disabled = !v.roll.doctrines;
      generated.checked = v.identities === 'all';
      generated.disabled = !v.roll.doctrines && !v.roll.sides;
    });
    variety.append(
      el(
        'p',
        { class: 'hint' },
        'Re-rolled doctrines are drawn from the pool: with repeats, any for any side; without, each once before any comes up twice. A side with a standard name takes the faction that goes with its doctrine (Cobalt Accord for Armour...), and a second side of the same doctrine gets a made-up name and a colour that stands apart from the others and from the map, like Rust Cohort. Hand-named or hand-coloured sides keep theirs.',
      ),
    );
    const tourney = el('input', { type: 'checkbox', 'aria-label': 'Tournament' });
    tourney.addEventListener('change', () => {
      this.settings.variety.tournament = tourney.checked;
      this.changed();
    });
    const tourneyLabel = el('label', { class: 'check' });
    tourneyLabel.append(tourney, document.createTextNode(' Run a knockout tournament'));
    row(variety, 'Tournament', tourneyLabel);
    slider(variety, 'Entrants', 'entrants', 1, (s) => s.variety.entrants, (s, v) => (s.variety.entrants = Math.round(v)), (v) => String(Math.round(v)));
    variety.append(
      el(
        'p',
        { class: 'hint' },
        'Entrants doctrines from the pool meet 1v1, knockout, under each doctrine’s own name and colour; the bracket shows between battles, and a new one is drawn after the final. If the pool has fewer doctrines than entrants, some are drawn twice, the second as a made-up side of the same doctrine; a field that isn’t 2, 4, 8 or 16 gives some a bye through the first round. The other re-rolls (map style, biome, size) still apply; sides and doctrines come from the bracket. A match that runs past Move on goes to the stronger army.',
      ),
    );
    this.sync.push(() => (tourney.checked = this.settings.variety.tournament));
    const after = dropdown(
      VARIETY_AFTER.map((m) => ({ label: m === 0 ? 'Never (play to the end)' : `After ${m} minutes`, value: m })),
      (v) => {
        this.settings.variety.after = v;
        this.changed();
      },
      'Move on to a new battle',
    );
    row(variety, 'Move on', after.row);
    this.sync.push(() => after.set(this.settings.variety.after));
    const rollNow = el('button', { type: 'button', title: 'Re-roll what’s picked into the settings here now, to see or start one' }, 'Roll now');
    rollNow.addEventListener('click', () => {
      this.settings = rollBattle(this.settings, new Rng(Math.floor(Math.random() * 2 ** 32))).settings;
      this.changed();
    });
    const unroll = el('button', { type: 'button', title: 'Take every die and lock off the settings (the presets stay as they are)' }, 'Clear dice and locks');
    unroll.addEventListener('click', () => {
      this.settings.variety.dice = {};
      this.settings.variety.locks = [];
      this.changed();
    });
    const rollRow = el('div', { class: 'inline' });
    rollRow.append(rollNow, unroll);
    variety.append(rollRow, el('p', { class: 'hint' }, 'Move on ends a battle that’s still going after that long (an Eternal war never ends by itself), so the toy can be left running. Roll now re-rolls what’s picked into the settings here, to look at or start.'));
    this.sync.push(() => {
      const v = this.settings.variety;
      const dice = Object.keys(v.dice).length;
      rollNow.disabled = !VARIETY_KEYS.some((k) => v.roll[k]) && dice === 0;
      unroll.hidden = dice === 0 && v.locks.length === 0;
      unroll.textContent = `Clear ${[dice && `${dice} ${dice === 1 ? 'die' : 'dice'}`, v.locks.length && `${v.locks.length} ${v.locks.length === 1 ? 'lock' : 'locks'}`].filter(Boolean).join(' and ')}`;
    });

    // Map
    const map = section('Map', false);
    const size = segmented<MapSize>(
      (Object.keys(MAP_SIZES) as MapSize[]).map((k) => ({ label: MAP_SIZES[k].label, value: k })),
      (v) => {
        this.settings.map.size = v;
        this.changed();
      },
    );
    row(map, 'Size', size.row);
    this.sync.push(() => size.set(this.settings.map.size));
    slider(map, 'Shape', 'shape', 0.05, (s) => s.map.shape, (s, v) => (s.map.shape = v), (v) => (Math.abs(v - 1) < 0.01 ? 'Standard' : v > 1 ? `Wider ${times(v)}` : `Deeper ${times(1 / v)}`));
    const biome = segmented<BiomeId>(
      BIOME_IDS.map((b) => ({ label: BIOMES[b].label, value: b })),
      (v) => {
        this.settings.map.biome = v;
        this.changed();
      },
    );
    row(map, 'Biome', biome.row);
    this.sync.push(() => biome.set(this.settings.map.biome));
    const townStyle = segmented<TownStyle | 'biome'>(
      [{ label: 'Biome’s own', value: 'biome' as const, title: 'The style that goes with the biome' }, ...TOWN_STYLE_IDS.map((t) => ({ label: TOWN_STYLES[t].label, value: t, title: TOWN_STYLES[t].blurb }))],
      (v) => {
        this.settings.map.townStyle = v;
        this.changed();
      },
    );
    row(map, 'Town style', townStyle.row);
    this.sync.push(() => townStyle.set(this.settings.map.townStyle));
    map.append(el('p', { class: 'hint' }, 'The look of the land, its trees and its towns. It doesn’t change how anything moves.'));
    const terrain = segmented<TerrainStyle>(
      TERRAIN_STYLE_IDS.map((t) => ({ label: TERRAIN_STYLES[t].label, value: t, title: TERRAIN_STYLES[t].blurb })),
      (v) => {
        this.settings.map.terrain = v;
        this.changed();
      },
    );
    row(map, 'Terrain', terrain.row);
    this.sync.push(() => terrain.set(this.settings.map.terrain));
    const outline = segmented<MapOutline>(
      MAP_OUTLINE_IDS.map((t) => ({ label: MAP_OUTLINES[t].label, value: t, title: MAP_OUTLINES[t].blurb })),
      (v) => {
        this.settings.map.outline = v;
        this.changed();
      },
    );
    row(map, 'Outline', outline.row);
    this.sync.push(() => outline.set(this.settings.map.outline));
    // Map traits: a toggle each, any number on (none is the usual map).
    const traitBox = el('div', { class: 'inline kinds' });
    const traitButtons = MAP_TRAIT_IDS.map((k) => {
      const b = el('button', { type: 'button', class: 'chip', title: MAP_TRAITS[k].blurb, 'aria-pressed': 'false' }, MAP_TRAITS[k].label);
      b.addEventListener('click', () => {
        const on = this.settings.map.traits.includes(k);
        this.settings.map.traits = MAP_TRAIT_IDS.filter((x) => (x === k ? !on : this.settings.map.traits.includes(x)));
        this.changed();
      });
      traitBox.append(b);
      return b;
    });
    row(map, 'Traits', traitBox);
    this.sync.push(() =>
      traitButtons.forEach((b, i) => {
        const on = this.settings.map.traits.includes(MAP_TRAIT_IDS[i]);
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }),
    );
    // A province's memory of earlier fighting (see world/scars.ts): how hot it's been, for a look at it in a single battle.
    slider(
      map,
      'Old scars',
      'heat',
      0.05,
      (s) => s.map.scars?.heat ?? 0,
      (s, v) => {
        if (v > 0) s.map.scars = { ...(s.map.scars ?? {}), heat: v };
        else if (s.map.scars && (s.map.scars.forts?.length || s.map.scars.towns?.length || s.map.scars.landmarks?.length)) s.map.scars.heat = 0;
        else delete s.map.scars;
      },
      (v) => (v === 0 ? 'None' : v < OLD_FIELD_HEAT ? `Craters ${Math.round(v * 100)}%` : `Old battlefield ${Math.round(v * 100)}%`),
    );
    map.append(el('p', { class: 'hint' }, 'How much fighting this ground has seen before, as a campaign province remembers it: craters along the line the fighting centred on, and from halfway up an old battlefield’s burnt-out hulks and junk, picked clean (no salvage for the scrap doctrines). A campaign also puts back old forts, ruined towns and the wrecks of named machines.'));
    const layout = segmented<BaseLayout>(
      [
        { label: 'Ring', value: 'ring', title: 'Round the edge of the map, allies side by side' },
        { label: 'Allies apart', value: 'apart', title: 'Round the edge of the map, allies spread out between their enemies' },
        { label: 'Lines', value: 'lines', title: 'Teams face each other from opposite ends of the map' },
      ],
      (v) => {
        this.settings.map.layout = v;
        this.settings.map.placed.bases = null;
        this.changed();
      },
    );
    row(map, 'Bases', layout.row);
    this.sync.push(() => layout.set(this.settings.map.layout));
    slider(map, 'Water', 'water', 0.05, (s) => s.map.water, (s, v) => (s.map.water = v), (v) => (v === 0 ? 'None' : percent(v)));
    const ways = el('input', { type: 'checkbox', 'aria-label': 'Waterways' });
    ways.addEventListener('change', () => {
      this.settings.map.waterways = ways.checked;
      this.changed();
    });
    const waysLabel = el('label', { class: 'check' });
    waysLabel.append(ways, document.createTextNode(' Join the bases’ water with channels and bridges'));
    row(map, 'Waterways', waysLabel);
    this.sync.push(() => (ways.checked = this.settings.map.waterways));
    map.append(el('p', { class: 'hint' }, 'Channels link the water near the bases so boats can reach each other, and from 60% water every base gets a harbour. Bridges carry the roads over.'));
    slider(map, 'Dense forest', 'forest', 0.05, (s) => s.map.forest, (s, v) => (s.map.forest = v), (v) => (v === 0 ? 'None' : percent(v)));
    slider(map, 'Wildfire', 'wildfire', 0.05, (s) => s.map.wildfire ?? 0, (s, v) => (s.map.wildfire = v), (v) => (v === 0 ? 'Off' : percent(v)));
    const scrap = el('input', { type: 'checkbox', 'aria-label': 'Scrap' });
    scrap.addEventListener('change', () => {
      this.settings.map.scrap = scrap.checked;
      this.changed();
    });
    const scrapLabel = el('label', { class: 'check' });
    scrapLabel.append(scrap, document.createTextNode(' Wrecks pile up into scrap'));
    row(map, 'Scrap', scrapLabel);
    this.sync.push(() => (scrap.checked = this.settings.map.scrap));
    slider(map, 'Wreckage', 'wreckage', 0.1, (s) => s.map.wreckage, (s, v) => (s.map.wreckage = v), (v) => (v === 0 ? 'None' : percent(v)));
    slider(map, 'Wreckage lasts', 'wreckageLife', 0.25, (s) => s.map.wreckageLife, (s, v) => (s.map.wreckageLife = v), times);
    const craters = el('input', { type: 'checkbox', 'aria-label': 'Craters' });
    craters.addEventListener('change', () => {
      this.settings.map.craters = craters.checked;
      this.changed();
    });
    const cratersLabel = el('label', { class: 'check' });
    cratersLabel.append(craters, document.createTextNode(' Super units leave craters'));
    row(map, 'Craters', cratersLabel);
    this.sync.push(() => (craters.checked = this.settings.map.craters));
    const bfall = el('input', { type: 'checkbox', 'aria-label': 'Bridges fall' });
    bfall.addEventListener('change', () => {
      this.settings.map.bridgesFall = bfall.checked;
      this.changed();
    });
    const bfallLabel = el('label', { class: 'check' });
    bfallLabel.append(bfall, document.createTextNode(' Bridges come down under heavy fire'));
    row(map, 'Bridges fall', bfallLabel);
    this.sync.push(() => (bfall.checked = this.settings.map.bridgesFall ?? false));
    map.append(
      el(
        'p',
        { class: 'hint' },
        'Dense forest is big trees that stop shots, so infantry find cover in it, and slow vehicles down until they knock the trees flat; fighting clears it. Where enough vehicles are wrecked, the ground turns to scrap, which slows tracks and hovers until it’s cleared away a few minutes later. Wrecks also leave junk on the ground that piles up where the fighting was heaviest: Wreckage sets how much, and Wreckage lasts how long (a lone wreck’s junk always clears up sooner than a big heap’s). Hulks fall apart the same either way. With Wildfire on, fire that gets going in the woods (a flamer’s, a burning wreck’s) creeps on through them, slowly, faster in dry country, burning everyone in it under a pall of smoke and leaving burnt ground; everyone routes round it and gets out of it. A super unit blowing up leaves a small crater; on low ground it fills with water, and engineers fill in or bridge any that cut the way across.',
      ),
    );
    slider(map, 'Hills', 'hills', 0.05, (s) => s.map.hills, (s, v) => (s.map.hills = v), (v) => (v === 0 ? 'Flat' : times(v)));
    slider(map, 'Mountains', 'mountains', 0.05, (s) => s.map.mountains, (s, v) => (s.map.mountains = v), (v) => (v === 0 ? 'None' : percent(v)));
    slider(map, 'Cliffs', 'cliffs', 0.05, (s) => s.map.cliffs, (s, v) => (s.map.cliffs = v), (v) => (v === 0 ? 'None' : percent(v)));
    map.append(
      el(
        'p',
        { class: 'hint' },
        'Mountains are tall massifs with sheer crags near the top; cliffs are flat-topped mesas with sheer sides and a ramp or two up. Only spider walkers climb a sheer face (aircraft fly over); everything else goes round, so high ground makes chokepoints and perches for guns. Bases always stay reachable.',
      ),
    );
    const towns = segmented<number>(
      Array.from({ length: LIMITS.towns.max + 1 }, (_, i) => ({ label: i === 0 ? 'None' : String(i), value: i })),
      (v) => {
        this.settings.map.towns = v;
        this.settings.map.placed.towns = null;
        this.changed();
      },
    );
    row(map, 'Towns', towns.row);
    this.sync.push(() => towns.set(this.settings.map.towns));
    const townSize = segmented<TownSize>(
      (Object.keys(TOWN_SIZES) as TownSize[]).map((k) => ({ label: TOWN_SIZES[k].label, value: k })),
      (v) => {
        this.settings.map.townSize = v;
        this.changed();
      },
    );
    row(map, 'Town size', townSize.row);
    this.sync.push(() => townSize.set(this.settings.map.townSize));
    const city = segmented<CityMode>(
      [
        { label: 'None', value: 'off' },
        { label: 'One town', value: 'district' },
        { label: 'Whole map', value: 'sprawl' },
      ],
      (v) => {
        this.settings.map.city = v;
        this.changed();
      },
    );
    row(map, 'City', city.row);
    this.sync.push(() => city.set(this.settings.map.city));
    const folk = el('input', { type: 'checkbox', 'aria-label': 'Townsfolk' });
    folk.addEventListener('change', () => {
      this.settings.map.townLife = folk.checked;
      this.changed();
    });
    const folkLabel = el('label', { class: 'check' });
    folkLabel.append(folk, document.createTextNode(' People in the towns'));
    row(map, 'Townsfolk', folkLabel);
    this.sync.push(() => (folk.checked = this.settings.map.townLife));
    map.append(el('p', { class: 'hint' }, 'A few townsfolk walk each town’s streets and scatter from the fighting, and the town’s engineer puts up a new building every four minutes. A side that razes three of a town’s buildings turns its people into a militia that guards the town’s edge and shoots that side’s units that come close. A city is a big town of blocks with alleys between the buildings that only infantry and the smallest vehicles fit down, so vehicles keep to its avenues, single file; an outpost takes its square, and some blocks are parks or ponds. One town makes the first town a city (as big as fits between the bases; it needs a town); Whole map covers the map in one, round the bases, instead of towns.'));

    // Armies
    const armies = section('Armies', false);
    slider(armies, 'Infantry cap', 'infantryCap', 5, (s) => s.armies.caps.infantry, (s, v) => (s.armies.caps.infantry = v), (v) => `${v} each`);
    slider(armies, 'Vehicle cap', 'vehicleCap', 1, (s) => s.armies.caps.vehicle, (s, v) => (s.armies.caps.vehicle = v), (v) => (v === 0 ? 'None' : `${v} each`));
    slider(armies, 'Aircraft cap', 'airCap', 1, (s) => s.armies.caps.air, (s, v) => (s.armies.caps.air = v), (v) => (v === 0 ? 'None' : `${v} each`));
    slider(armies, 'Super units', 'superCap', 1, (s) => s.armies.caps.super, (s, v) => (s.armies.caps.super = v), (v) => (v === 0 ? 'None' : `${v} each`));
    const growth = segmented<SuperGrowth>(
      [
        { label: 'Fixed', value: 'none' },
        { label: 'Tide ramp', value: 'tide' },
        { label: 'Outposts', value: 'outposts' },
      ],
      (v) => {
        this.settings.armies.superGrowth = v;
        this.changed();
      },
    );
    row(armies, 'Super cap grows', growth.row);
    const growthHint = el('p', { class: 'hint' });
    armies.append(growthHint);
    this.sync.push(() => {
      growth.set(this.settings.armies.superGrowth);
      growthHint.textContent = GROWTH_HINTS[this.settings.armies.superGrowth];
    });
    const gate = el('input', { type: 'checkbox', 'aria-label': 'Super units need an outpost' });
    gate.addEventListener('change', () => {
      this.settings.armies.superGate = gate.checked;
      this.changed();
    });
    const gateLabel = el('label', { class: 'check' });
    gateLabel.append(gate, document.createTextNode(' Only while holding an outpost'));
    row(armies, 'Super units', gateLabel);
    armies.append(el('p', { class: 'hint' }, 'With outposts on the map, a side can only build super units while it holds one. Off by default: the first side to attack tends to take the outposts, and with them every Titan.'));
    this.sync.push(() => (gate.checked = this.settings.armies.superGate));
    slider(armies, 'Production', 'production', 0.05, (s) => s.armies.production, (s, v) => (s.armies.production = v), times);
    slider(armies, 'Starting army', 'startingArmy', 1, (s) => s.armies.startingArmy, (s, v) => (s.armies.startingArmy = v), (v) => (v === 0 ? 'None' : `${v} groups`));
    slider(armies, 'Building HP', 'buildingHp', 0.05, (s) => s.armies.buildingHp, (s, v) => (s.armies.buildingHp = v), times);
    const timing = segmented<AttackTiming>(
      [
        { label: 'When ready', value: 'readiness' },
        { label: 'On the tide', value: 'tide' },
      ],
      (v) => {
        this.settings.armies.attackTiming = v;
        this.changed();
      },
    );
    row(armies, 'Attacks', timing.row);
    const timingHint = el('p', { class: 'hint' });
    armies.append(timingHint);
    this.sync.push(() => {
      timing.set(this.settings.armies.attackTiming);
      timingHint.textContent = TIMING_HINTS[this.settings.armies.attackTiming];
    });
    slider(armies, 'Tide swing', 'tideStrength', 0.05, (s) => s.armies.tideStrength, (s, v) => (s.armies.tideStrength = v), (v) => (v === 0 ? 'Steady' : percent(v)));
    slider(armies, 'Tide length', 'tidePeriod', 10, (s) => s.armies.tidePeriod, (s, v) => (s.armies.tidePeriod = v), (v) => `${v}s`);
    armies.append(el('p', { class: 'hint' }, 'The tide swings each side’s production up and down in turn. Swing is how far; length is one full cycle.'));
    slider(armies, 'Flanking', 'flanking', 0.05, (s) => s.armies.flanking, (s, v) => (s.armies.flanking = v), (v) => (v === 0 ? 'None' : percent(v)));
    armies.append(el('p', { class: 'hint' }, 'Share of squads sent down the other lanes instead of straight down the middle: through outposts and towns, or swinging wide where there are none.'));
    slider(armies, 'Build advice', 'advice', 0.05, (s) => s.armies.advice, (s, v) => (s.armies.advice = v), (v) => (v === 0 ? 'Off' : `±${percent(v)}`));
    armies.append(el('p', { class: 'hint' }, 'How far each side’s Commander leans production toward what the battle needs, within its doctrine: more flak against aircraft (fewer with none about), harder hitters against armour, more that sprays against infantry. Each side’s style (next to its doctrine under Sides) sets how it plays: cautious keeps together and waits for a clear edge, aggressive attacks sooner, a raider sends small forces far afield and builds fast units.'));
    slider(armies, 'Engineers', 'engineers', 1, (s) => s.armies.engineers, (s, v) => (s.armies.engineers = v), (v) => (v === 0 ? 'Off' : `${v} per side`));
    armies.append(el('p', { class: 'hint' }, 'Each side’s HQ trains up to this many engineers, who put up short walls in front of where its army masses, with a field tower behind them (two at most). Walls stop shots like any building; walls crumble after ten minutes and towers after fifteen.'));
    const avoid = el('input', { type: 'checkbox', 'aria-label': 'Units avoid danger' });
    avoid.addEventListener('change', () => {
      this.settings.armies.avoidance = avoid.checked;
      this.changed();
    });
    const avoidLabel = el('label', { class: 'check' });
    avoidLabel.append(avoid, document.createTextNode(' Keep out of where they’re weak'));
    row(armies, 'Squads', avoidLabel);
    armies.append(el('p', { class: 'hint' }, 'Each Commander maps how dangerous the field is to infantry, vehicles and aircraft. Squads take the lane least dangerous to them, and on the march swing round ground they’d be outgunned on: infantry round artillery, aircraft round flak.'));
    this.sync.push(() => (avoid.checked = this.settings.armies.avoidance));
    const hunt = el('input', { type: 'checkbox', 'aria-label': 'Hunt long-range guns' });
    hunt.addEventListener('change', () => {
      this.settings.armies.hunts = hunt.checked;
      this.changed();
    });
    const huntLabel = el('label', { class: 'check' });
    huntLabel.append(hunt, document.createTextNode(' Hunt long-range guns'));
    row(armies, 'Gun hunts', huntLabel);
    armies.append(el('p', { class: 'hint' }, 'A howitzer or rocket truck shelling a side from far behind the enemy’s lines gets hunted: the Commander sends its fastest squads to kill it, swinging round a flank first if the enemy’s army is in the way.'));
    this.sync.push(() => (hunt.checked = this.settings.armies.hunts));
    const watch = el('input', { type: 'checkbox', 'aria-label': 'Guard against raiders' });
    watch.addEventListener('change', () => {
      this.settings.armies.watch = watch.checked;
      this.changed();
    });
    const watchLabel = el('label', { class: 'check' });
    watchLabel.append(watch, document.createTextNode(' Guard against raiders'));
    row(armies, 'Home guard', watchLabel);
    armies.append(el('p', { class: 'hint' }, 'Each Commander remembers which way raids have come at its base from and keeps a small guard posted there, even while the rest attacks, with a picket further out. Raiders it sees heading for its base, outposts, engineers or crawlers get cut off by the nearest squads, sized to beat them. On a shore, the guard is made of guns that can hit boats.'));
    this.sync.push(() => (watch.checked = this.settings.armies.watch));
    const reserve = el('input', { type: 'checkbox', 'aria-label': 'Hold a reserve to flank with' });
    reserve.addEventListener('change', () => {
      this.settings.armies.reserve = reserve.checked;
      this.changed();
    });
    const reserveLabel = el('label', { class: 'check' });
    reserveLabel.append(reserve, document.createTextNode(' Hold a reserve to flank with'));
    row(armies, 'Reserve', reserveLabel);
    armies.append(el('p', { class: 'hint' }, 'An attacking Commander holds its quickest squads back behind the push. Once the push meets the enemy and stalls, or draws in most of the enemy’s army, the reserve swings round the side of the fight with less of the enemy on it and comes in on its flank, or slips past to hit the enemy’s base if it’s been left thin.'));
    this.sync.push(() => (reserve.checked = this.settings.armies.reserve));
    const span = el('input', { type: 'checkbox', 'aria-label': 'Bridge shortcuts' });
    span.addEventListener('change', () => {
      this.settings.armies.shortcuts = span.checked;
      this.changed();
    });
    const spanLabel = el('label', { class: 'check' });
    spanLabel.append(span, document.createTextNode(' Bridge shortcuts over water'));
    row(armies, 'Shortcuts', spanLabel);
    armies.append(el('p', { class: 'hint' }, 'Land armies’ Commanders look along the shores for narrow water where a bridge would make the way to the enemy, or to an outpost on the next island, much shorter, and send an engineer to throw one across, even out past the front.'));
    this.sync.push(() => (span.checked = this.settings.armies.shortcuts));
    // Each mode keeps its own ramps: Conquest ramps by default, Eternal doesn't.
    const ramped = (v: number) => (v === 0 ? 'Off' : `+${percent(v)}`);
    slider(armies, 'Tide ramp', 'ramp', 0.05, (s) => s.armies.ramp[rampMode(s.mode)].tide, (s, v) => (s.armies.ramp[rampMode(s.mode)].tide = v), ramped);
    slider(armies, 'Siege ramp', 'ramp', 0.05, (s) => s.armies.ramp[rampMode(s.mode)].siege, (s, v) => (s.armies.ramp[rampMode(s.mode)].siege = v), ramped);
    const rampHint = el('p', { class: 'hint' });
    armies.append(rampHint);
    this.sync.push(() => (rampHint.textContent = RAMP_HINTS[this.settings.mode]));

    // Outposts
    const outposts = section('Outposts', false);
    const counts: { label: string; value: number | 'auto' }[] = [
      { label: 'Auto (one per side)', value: 'auto' },
      { label: 'None', value: 0 },
      ...Array.from({ length: LIMITS.outposts.max }, (_, i) => ({ label: String(i + 1), value: i + 1 })),
    ];
    const count = dropdown(
      counts,
      (v) => {
        this.settings.map.outposts = v;
        this.settings.map.placed.outposts = null;
        this.changed();
      },
      'Number of outposts',
    );
    row(outposts, 'Outposts', count.row);
    this.sync.push(() => count.set(this.settings.map.outposts));
    // Which kinds of outpost the map deals out: a toggle per kind, at least one on.
    const kindBox = el('div', { class: 'inline kinds' });
    const kindButtons = OUTPOST_KIND_IDS.map((k) => {
      const b = el('button', { type: 'button', class: 'chip', title: OUTPOST_KINDS[k].blurb, 'aria-pressed': 'false' }, OUTPOST_KINDS[k].name);
      b.addEventListener('click', () => {
        const on = this.settings.map.outpostKinds.includes(k);
        const next = on ? this.settings.map.outpostKinds.filter((x) => x !== k) : OUTPOST_KIND_IDS.filter((x) => x === k || this.settings.map.outpostKinds.includes(x));
        if (next.length === 0) return;
        this.settings.map.outpostKinds = next;
        this.changed();
      });
      kindBox.append(b);
      return b;
    });
    row(outposts, 'Kinds', kindBox);
    this.sync.push(() =>
      kindButtons.forEach((b, i) => {
        const on = this.settings.map.outpostKinds.includes(OUTPOST_KIND_IDS[i]);
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }),
    );
    slider(outposts, 'Bonus', 'outpostBonus', 0.05, (s) => s.armies.outpostBonus, (s, v) => (s.armies.outpostBonus = v), (v) => (v === 0 ? 'None' : times(v)));
    slider(outposts, 'Holding', 'outpostHold', 0.05, (s) => s.armies.outpostHold, (s, v) => (s.armies.outpostHold = v), (v) => (v === 0 ? 'Off' : percent(v)));
    slider(outposts, 'Task forces', 'taskForces', 0.05, (s) => s.armies.taskForces, (s, v) => (s.armies.taskForces = v), (v) => (v === 0 ? 'Off' : `up to ${percent(v)}`));
    outposts.append(
      el(
        'p',
        { class: 'hint' },
        'Small forts in no-man’s land with their own towers and guards, who fight everyone. A side takes one by getting units into it while nobody defends it, and it counts as the holder’s territory, where resting units heal and squads refill. Each kind gives its holder something more: a supply depot and a fuel depot speed up production (+10% at 1×), an airstrip makes room for 2 more aircraft, a comms relay (off by default) makes attacks set out sooner and spots for the guns, a hilltop gun shells the holder’s enemies, and a ruined factory turns out the odd vehicle. Off by default: a shipyard launches a missile boat now and then, a sensor station picks out stealthy units, a repair yard mends vehicles by it, a signal fire calls in a relief column every couple of minutes, and a drawbridge raises the bridge by it when its holder’s enemies come. The map deals out the kinds that are on, the gun going to the highest outpost, a shipyard to one by water and a drawbridge to one by a bridge. The Citadel, Landing field and Rail line traits add outposts of their own (a rail station puts an armoured train on the line for its holder). Attacks take the outposts on their way. Holding keeps that share of the squads on an outpost’s lane there between attacks, which leaves bases thinner and battles shorter. Task forces let each side’s Commander send up to that share of its army, between attacks, to take outposts it can beat the defence at, or to save its own outposts from capture.',
      ),
    );

    // Placement: a map to drag the bases, towns and outposts round.
    const placement = section('Placement', false);
    const preview = new MapPreview((kind, spots) => {
      this.settings.map.placed[kind] = spots;
      this.changed();
    });
    const auto = el('button', { type: 'button' }, 'Place everything automatically');
    auto.addEventListener('click', () => {
      this.settings.map.placed = { bases: null, towns: null, outposts: null };
      this.changed();
    });
    const placedNote = el('span', { class: 'value' });
    const autoRow = el('div', { class: 'inline' });
    autoRow.append(auto, placedNote);
    placement.append(preview.root);
    seedControl(placement);
    placement.append(autoRow);
    placement.addEventListener('toggle', () => preview.update(cloneSettings(this.settings)));
    this.sync.push(() => {
      preview.update(cloneSettings(this.settings));
      const p = placementsInUse(this.settings);
      const by = [p.bases && 'bases', p.towns && 'towns', p.outposts && 'outposts'].filter(Boolean);
      placedNote.textContent = by.length ? `Placed by hand: ${by.join(', ')}` : 'All placed automatically';
      auto.disabled = by.length === 0;
    });

    // Factions
    // The start button lives in the footer (built below); it's disabled while nobody has an enemy.
    let start: HTMLButtonElement;
    const factions = section('Sides', true);
    const list = el('div', { class: 'sides' });
    const presets = el('div', { class: 'inline presets' });
    const add = el('button', { type: 'button', title: `Up to ${MAX_FACTIONS} sides` }, '+ Add side');
    add.addEventListener('click', () => {
      const n = this.settings.factions.length;
      if (n >= MAX_FACTIONS) return;
      this.settings.factions.push(defaultFaction(n));
      this.settings.map.placed.bases = null;
      this.rebuildSides();
      this.changed();
    });
    const ffa = el('button', { type: 'button', title: 'Every side for itself' }, 'Free-for-all');
    ffa.addEventListener('click', () => {
      this.settings.factions.forEach((f, i) => (f.team = i));
      this.changed();
    });
    const halves = el('button', { type: 'button', title: 'First half of the list against the second half' }, 'Two teams');
    halves.addEventListener('click', () => {
      const n = this.settings.factions.length;
      this.settings.factions.forEach((f, i) => (f.team = i < Math.ceil(n / 2) ? 0 : 1));
      this.changed();
    });
    presets.append(add, ffa, halves);
    const sidesHint = el('p', { class: 'hint warn keep' });
    factions.append(
      list,
      presets,
      el('p', { class: 'hint' }, 'Sides on the same team are allies and start next to each other. More sides make a bigger map. Each side picks a doctrine, the kind of army it fields (hover over one for what it brings), and a Commander style, how it plays. Under it, what it starts from: a base, from a frontier post to a capital (developed is the usual), or an attacking forward camp, the map edge it sits at, the strength it brings (in full armies: every unit it builds is charged to it, and a camp withdraws once it is spent), and any campaign techs it brings. A locked side (🔒) keeps its doctrine, name and colour through re-rolls.'),
      sidesHint,
    );
    slider(factions, 'Team boost', 'evenTeams', 0.05, (s) => s.armies.evenTeams, (s, v) => (s.armies.evenTeams = v), (v) =>
      v === 0 ? 'Off' : `1 vs 3: ${Math.round(3 ** v * 10) / 10}×`,
    );
    factions.append(
      el(
        'p',
        { class: 'hint' },
        'Evens out uneven teams: a side on a smaller team gets more production and a bigger unit cap. The value shows how much a side alone against three gets. Uneven battles are never quite fair, so tune this if one side keeps winning.',
      ),
    );
    this.sideList = list;
    this.rebuildSides();
    this.sync.push(() => {
      const n = this.settings.factions.length;
      add.disabled = n >= MAX_FACTIONS;
      const teams = new Set(this.settings.factions.map((f) => f.team)).size;
      sidesHint.hidden = teams >= 2;
      sidesHint.textContent = 'Everyone is on the same team, so there is nobody to fight. Put at least one side on another team.';
      start.disabled = teams < 2;
    });

    // Unit stats
    const units = section('Unit stats', false);
    const { min, max } = LIMITS.unitStat;
    let tuned = tunedUnits(this.settings);
    this.sync.push(() => (tuned = tunedUnits(this.settings)));
    // A collapsible group per doctrine, after the units every side has.
    const groups: HTMLElement[] = [];
    for (const g of unitGroups()) {
      const group = el('details', { class: 'units' });
      group.append(el('summary', {}, `${g.name} (${g.units.length})`));
      const table = el('table', { class: 'stats' });
      const headRow = el('tr');
      headRow.append(el('th'));
      for (const k of Object.keys(STAT_LABELS) as (keyof UnitTuning)[]) headRow.append(el('th', {}, STAT_LABELS[k]));
      table.append(headRow);
      for (const id of g.units) {
        const tr = el('tr');
        tr.append(el('th', {}, UNIT_DEFS[id].name));
        for (const k of Object.keys(STAT_LABELS) as (keyof UnitTuning)[]) {
          const td = el('td');
          const input = el('input', { type: 'number', min: String(min), max: String(max), step: '0.05', 'aria-label': `${UNIT_DEFS[id].name} ${STAT_LABELS[k]} multiplier` });
          input.addEventListener('change', () => {
            const v = Math.round(Number(input.value) * 100) / 100;
            this.settings.units[id][k] = Number.isFinite(v) && v > 0 ? Math.max(min, Math.min(max, v)) : 1;
            this.changed();
          });
          const result = el('span', { class: 'result' });
          const second = el('span', { class: 'result sub' });
          td.append(input, result, second);
          tr.append(td);
          this.sync.push(() => {
            input.value = String(this.settings.units[id][k]);
            input.classList.toggle('changed', this.settings.units[id][k] !== 1);
            const r = STAT_RESULTS[k](tuned[id]);
            result.textContent = r.text;
            result.title = r.title;
            result.classList.toggle('changed', this.settings.units[id][k] !== 1);
            second.textContent = r.sub ?? '';
            second.title = r.title;
          });
        }
        table.append(tr);
      }
      group.append(table);
      groups.push(group);
    }
    const resetUnits = el('button', { type: 'button' }, 'Reset unit stats');
    resetUnits.addEventListener('click', () => {
      this.settings.units = defaultSettings().units;
      this.changed();
    });
    units.append(el('p', { class: 'hint' }, 'Multipliers on each unit’s normal stats, in steps of 0.05. 1 is as designed. Under each box is what the stat works out to: health and armour (taken off every hit), damage per second and per hit. A unit several doctrines share shows under each.'), ...groups, resetUnits);

    // Footer
    const foot = el('footer');
    const resetAll = el('button', { type: 'button' }, 'Reset all');
    resetAll.addEventListener('click', () => {
      this.settings = defaultSettings();
      this.changed();
    });
    start = el('button', { type: 'button', class: 'primary' }, 'Start battle');
    start.addEventListener('click', () => this.callbacks.start(cloneSettings(this.settings)));
    foot.append(resetAll, start);
    card.append(foot);
    this.tuckHints(body);
  }

  /**
   * Fold each setting's explanation into a ? after its row's name (or its
   * section's heading), shown on hover or tap, so the screen is the settings
   * themselves. A hint that changes with the setting (the mode's, say) keeps
   * changing: the tooltip shows its words as they are when it opens.
   */
  private tuckHints(body: HTMLElement): void {
    const pop = el('div', { class: 'tip-pop', role: 'tooltip' });
    pop.hidden = true;
    this.root.append(pop);
    const show = (icon: HTMLElement, hints: HTMLElement[]) => {
      pop.replaceChildren(...hints.map((h) => el('p', {}, h.textContent ?? '')));
      pop.hidden = false;
      const r = icon.getBoundingClientRect();
      const w = Math.min(360, window.innerWidth - 16);
      pop.style.width = `${w}px`;
      pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left - 12))}px`;
      // Below the icon, or above it when there's no room.
      const h = pop.offsetHeight;
      pop.style.top = `${r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - 6 - h) : r.bottom + 6}px`;
    };
    const hide = () => (pop.hidden = true);
    const groups = new Map<HTMLElement, HTMLElement[]>();
    for (const hint of [...body.querySelectorAll<HTMLElement>('p.hint')]) {
      if (hint.classList.contains('keep')) continue;
      // The row it explains: the nearest setting above it, else the section's heading.
      let at: Element | null = hint.previousElementSibling;
      while (at && !(at.classList.contains('field') && !at.classList.contains('dice-range'))) at = at.previousElementSibling;
      const label = (at?.querySelector(':scope > .label') ?? hint.closest('details')?.querySelector(':scope > summary h2')) as HTMLElement | null;
      if (!label) continue;
      hint.remove();
      const list = groups.get(label) ?? [];
      list.push(hint);
      groups.set(label, list);
    }
    for (const [label, hints] of groups) {
      const icon = el('button', { type: 'button', class: 'tip', 'aria-label': 'What this does' }, '?');
      icon.addEventListener('mouseenter', () => show(icon, hints));
      icon.addEventListener('mouseleave', hide);
      icon.addEventListener('focus', () => show(icon, hints));
      icon.addEventListener('blur', hide);
      // A tap on a summary's ? shouldn't fold the section.
      icon.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        icon.focus();
        show(icon, hints);
      });
      label.append(icon);
    }
    body.addEventListener('scroll', hide, { passive: true });
  }
}
