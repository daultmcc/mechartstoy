import { CampaignSession, SavedSession } from '../campaign/session';
import { CAMPAIGN_MAPS } from '../campaign/maps';
import { mapShapes } from '../campaign/maps/cells';
import { generateBattle } from '../campaign/generator';
import type { BattleRequest } from '../campaign/province';
import { Army, borderBetween, Campaign, CampaignProvince, nationOf, neighbours, province } from '../campaign/state';
import { BorderKind, BORDERS } from '../campaign/borders';
import { DOCTRINES } from '../game/doctrines';
import { STYLES } from '../game/commander/advice';
import type { BattleSettings } from '../game/settings';
import { el, hex, textHex } from './dom';

/*
 * The campaign screen (campaign plan PR 7): its own menu, beside the
 * battle setup. Start a campaign from a map and a seed, play it a turn at a
 * time or to the end, step back through the turns on the map, read each
 * turn's report, and open any battle to watch it.
 *
 * Every turn is quick-resolved for now (campaign/quick.ts). Opening a battle
 * sets it up as the campaign asked for it and plays it for real; what
 * happens there doesn't change the campaign yet (that comes with background
 * real sims, plan PR 8).
 */

export interface CampaignCallbacks {
  /** Go back to the battle setup. */
  battles(): void;
  /** Watch a campaign battle; the screen comes back when it ends. */
  watch(settings: BattleSettings, title: string): void;
}

const SAVE_KEY = 'mbt.campaign';
const SVG = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, text = ''): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text) node.textContent = text;
  return node;
}

const STANCE_WORD: Record<string, string> = { hold: 'holding', screen: 'screening', evade: 'evading' };
const DEVELOPMENT = ['frontier', 'settled', 'developed', 'fortified', 'capital'];

function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

export class CampaignScreen {
  private readonly root = el('div', { id: 'campaign', role: 'dialog', 'aria-label': 'Campaign' });
  private readonly body = el('div', { class: 'body' });
  private session: CampaignSession | null = null;
  /** The turn shown on the map: 0 is the start, `session.played` the latest. */
  private viewing = 0;
  /** The battle picked in the report, highlighted on the map. */
  private picked: string | null = null;

  constructor(private readonly callbacks: CampaignCallbacks) {
    const card = el('div', { class: 'card' });
    const head = el('header');
    const title = el('div', { class: 'title' });
    title.append(el('h1', {}, 'Mech Battle Toy'), el('p', {}, 'Campaign: nations fight over a map of provinces, a turn at a time. Every nation is run by the strategic AI.'));
    const modes = el('div', { class: 'seg modes' });
    const toBattles = el('button', { type: 'button', title: 'Set up a single battle' }, 'Battle');
    toBattles.addEventListener('click', () => this.callbacks.battles());
    modes.append(toBattles, el('button', { type: 'button', class: 'on', 'aria-pressed': 'true' }, 'Campaign'));
    head.append(title, modes);
    card.append(head, this.body);
    this.root.append(card);
    this.root.hidden = true;
    document.body.append(this.root);
    const saved = this.loadSaved();
    if (saved) {
      try {
        this.session = CampaignSession.load(saved);
        this.viewing = this.session.played;
      } catch {
        this.session = null;
      }
    }
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.render();
  }

  hide(): void {
    this.root.hidden = true;
  }

  private loadSaved(): SavedSession | null {
    try {
      const text = localStorage.getItem(SAVE_KEY);
      const saved = text ? (JSON.parse(text) as SavedSession) : null;
      return saved && CAMPAIGN_MAPS[saved.map] && typeof saved.seed === 'string' ? saved : null;
    } catch {
      return null;
    }
  }

  private store(): void {
    try {
      if (this.session) localStorage.setItem(SAVE_KEY, JSON.stringify(this.session.save()));
      else localStorage.removeItem(SAVE_KEY);
    } catch {
      // Storage can be unavailable; the campaign just won't be there after a reload.
    }
  }

  private render(): void {
    this.body.replaceChildren(this.session ? this.campaignView(this.session) : this.startView());
  }

  /** No campaign yet: pick a map and a seed. */
  private startView(): HTMLElement {
    const wrap = el('div', { class: 'start' });
    const map = el('select', { 'aria-label': 'Campaign map' });
    for (const m of Object.values(CAMPAIGN_MAPS)) map.append(el('option', { value: m.id }, `${m.name} (${m.provinces.length} provinces, ${m.nations.length} nations)`));
    const seed = el('input', { type: 'text', placeholder: 'random', maxlength: '40', spellcheck: 'false', 'aria-label': 'Campaign seed' });
    const go = el('button', { type: 'button', class: 'primary' }, 'Start campaign');
    go.addEventListener('click', () => {
      this.session = new CampaignSession(map.value, seed.value.trim() || randomSeed());
      this.viewing = 0;
      this.picked = null;
      this.store();
      this.render();
    });
    const row = (label: string, input: HTMLElement) => {
      const r = el('label', { class: 'row' });
      r.append(el('span', {}, label), input);
      return r;
    };
    wrap.append(
      el('h2', {}, 'New campaign'),
      row('Map', map),
      row('Seed', seed),
      el('p', { class: 'hint' }, 'The same map and seed always play out the same war. Battles are decided quickly for now; any of them can be opened and watched for real.'),
      go,
    );
    return wrap;
  }

  private campaignView(s: CampaignSession): HTMLElement {
    const view = this.viewing;
    const c = s.states[view];
    const wrap = el('div', { class: CAMPAIGN_MAPS[s.map]?.land ? 'layout wide' : 'layout' });
    const left = el('div', { class: 'map-col' });
    const right = el('div', { class: 'side-col' });
    left.append(this.mapSvg(c, s, view));
    left.append(this.legend());
    right.append(this.status(s, c), this.controls(s), this.nations(c), this.report(s, c, view));
    wrap.append(left, right);
    return wrap;
  }

  private status(s: CampaignSession, c: Campaign): HTMLElement {
    const box = el('div', { class: 'status' });
    const map = CAMPAIGN_MAPS[s.map];
    box.append(el('h2', {}, `${map?.name ?? s.map} · seed ${s.seed}`));
    const line = this.viewing === 0 ? 'Before the first turn' : `After turn ${this.viewing} of at most ${c.settings.turnLimit}`;
    box.append(el('p', {}, line + (this.viewing < s.played ? ` (played to turn ${s.played})` : '')));
    if (s.over && this.viewing === s.played) {
      const w = nationOf(s.now, s.now.winner!);
      const banner = el('p', { class: 'winner' });
      banner.style.borderColor = hex(w.color);
      banner.textContent = s.now.log.at(-1)?.lines.find((l) => l.includes('wins the war')) ?? `${w.name} wins.`;
      box.append(banner);
    }
    return box;
  }

  private controls(s: CampaignSession): HTMLElement {
    const box = el('div', { class: 'controls' });
    const button = (label: string, title: string, act: () => void, primary = false, disabled = false) => {
      const b = el('button', { type: 'button', title, ...(primary ? { class: 'primary' } : {}) }, label);
      b.disabled = disabled;
      b.addEventListener('click', () => {
        act();
        this.store();
        this.render();
      });
      return b;
    };
    const play = (n: number) => () => {
      s.play(n);
      this.viewing = s.played;
      this.picked = null;
    };
    const steps = el('div', { class: 'seg' });
    steps.append(
      button('‹', 'The turn before', () => (this.viewing = Math.max(0, this.viewing - 1)), false, this.viewing === 0),
      button('›', 'The turn after', () => (this.viewing = Math.min(s.played, this.viewing + 1)), false, this.viewing >= s.played),
    );
    box.append(
      steps,
      button('Next turn', 'Play one turn', play(1), true, s.over),
      button('5 turns', 'Play five turns', play(5), false, s.over),
      button('To the end', 'Play until someone wins', () => {
        s.playToEnd();
        this.viewing = s.played;
        this.picked = null;
      }, false, s.over),
      button('New campaign', 'Leave this campaign and start another', () => {
        this.session = null;
        this.picked = null;
      }),
    );
    return box;
  }

  private nations(c: Campaign): HTMLElement {
    const table = el('table', { class: 'nations' });
    const head = el('tr');
    for (const h of ['Nation', 'Provinces', 'Armies', 'Reserve', 'Techs']) head.append(el('th', {}, h));
    table.append(head);
    // On a big map, the nations still in it, most provinces first, and the fallen in one line at the end.
    const big = c.nations.length > 12;
    const held = (id: string) => c.provinces.filter((p) => p.owner === id).length;
    const shown = big ? c.nations.filter((n) => !n.out).sort((a, b) => held(b.id) - held(a.id)) : c.nations;
    for (const n of shown) {
      const tr = el('tr');
      if (n.out) tr.classList.add('out');
      const name = el('td');
      const sw = el('span', { class: 'swatch' });
      sw.style.background = hex(n.color);
      const label = el('span', {}, n.name);
      label.style.color = textHex(n.color);
      name.append(sw, label, el('small', {}, ` ${DOCTRINES[n.doctrine]?.name ?? n.doctrine}, ${STYLES[n.style]?.name ?? n.style}`));
      const armies = c.armies.filter((a) => a.nation === n.id);
      const strength = armies.reduce((t, a) => t + a.strength, 0);
      tr.append(
        name,
        el('td', {}, String(c.provinces.filter((p) => p.owner === n.id).length)),
        el('td', {}, `${armies.length} (${strength.toFixed(1)})`),
        el('td', {}, n.reserve.toFixed(1)),
        el('td', {}, String(n.techs.length)),
      );
      table.append(tr);
    }
    const fallen = c.nations.filter((n) => n.out);
    if (big && fallen.length) {
      const tr = el('tr', { class: 'out' });
      const td = el('td', { colspan: '5' }, `Out of the war (${fallen.length}): ${fallen.map((n) => n.name).join(', ')}`);
      tr.append(td);
      table.append(tr);
    }
    return table;
  }

  private report(s: CampaignSession, c: Campaign, view: number): HTMLElement {
    const box = el('div', { class: 'report' });
    if (view === 0) {
      box.append(el('h2', {}, 'Turn report'), el('p', { class: 'hint' }, 'Nothing has happened yet. Play a turn.'));
      return box;
    }
    const record = c.log.find((t) => t.turn === view);
    box.append(el('h2', {}, `Turn ${view}`));
    const battles = s.battles(view);
    if (battles.length) {
      const list = el('ul', { class: 'battles' });
      for (const { record: b, request } of battles) {
        const li = el('li');
        if (this.picked === b.province) li.classList.add('picked');
        const p = c.provinces.find((q) => q.id === b.province)!;
        const who = b.attackers.map((a) => nationOf(c, a).name).join(' and ');
        const outcome = b.held === b.defender ? `${nationOf(c, b.defender).name} held` : `${nationOf(c, b.held).name} took it`;
        const kind = b.strike ? 'screen strike' : b.meeting ? 'meeting' : p.capital || request.province.capital ? 'siege' : 'assault';
        const text = el('span', {}, `${p.name}: ${who} against ${nationOf(c, b.defender).name}, ${kind}. ${outcome} (attackers' chance ${Math.round(b.chance * 100)}%).`);
        text.addEventListener('click', () => {
          this.picked = this.picked === b.province ? null : b.province;
          this.render();
        });
        const watch = el('button', { type: 'button', title: 'Set this battle up as the campaign asked for it and watch it for real' }, 'Watch');
        watch.addEventListener('click', () => this.watch(request, `Turn ${view}, ${p.name}`));
        li.append(text, watch);
        list.append(li);
      }
      box.append(list);
    } else box.append(el('p', { class: 'hint' }, 'No battles this turn.'));
    const lines = (record?.lines ?? []).filter((l) => !/ (took|held) /.test(l) || !battles.length);
    if (lines.length) {
      const ul = el('ul', { class: 'lines' });
      for (const l of lines) ul.append(el('li', {}, l));
      box.append(ul);
    }
    return box;
  }

  private watch(request: BattleRequest, title: string): void {
    const gen = generateBattle(request);
    this.callbacks.watch(gen.settings, `${title}: ${gen.summary}`);
  }

  private legend(): HTMLElement {
    const p = el('p', { class: 'hint legend' });
    p.textContent = 'Lines: land, rail (dashed), river (blue), sea (dotted). Borders: mountain wall (thick brown), hills (thin brown), gorge (rust), dry plain (sand dots), forest (green), lakes (light blue dashes), shore (blue dots); the border an attack crosses sets the battlefield. Pips: development. ★ capital. Badges: armies (strength; S screening, E evading). Crossed swords: a battle this turn (orange where the province changed hands); click one in the report to pick it out. Hover a province or army for more.';
    return p;
  }

  private mapSvg(c: Campaign, s: CampaignSession, view: number): SVGSVGElement {
    const map = CAMPAIGN_MAPS[s.map];
    const shapes = map ? mapShapes(map) : null;
    const at = new Map(c.provinces.map((p) => [p.id, p]));
    const before = view > 0 ? s.states[view - 1] : null;
    const owned = (id: string) => at.get(id)!.owner;
    // How big markers are drawn: full size on the Strait, smaller as provinces crowd closer.
    const k = shapes ? Math.min(1, Math.max(0.3, Math.sqrt((shapes.width * shapes.height * 0.7) / c.provinces.length) / 14)) : 1;
    const root = svg('svg', { viewBox: shapes ? `-1 -1 ${shapes.width + 2} ${shapes.height + 2}` : '-4 0 108 100', class: `campaign-map${shapes ? ' shaped' : ''}`, role: 'img', 'aria-label': 'The campaign map' });
    if (shapes) {
      // The land, and the provinces on it, clipped to the coastline.
      const defs = svg('defs');
      const clip = svg('clipPath', { id: 'campaign-land' });
      clip.append(svg('path', { d: shapes.landPath, 'clip-rule': 'evenodd' }));
      defs.append(clip);
      root.append(defs, svg('path', { d: shapes.landPath, class: 'land', 'fill-rule': 'evenodd' }));
      const cells = svg('g', { 'clip-path': 'url(#campaign-land)' });
      for (const p of c.provinces) {
        const cell = shapes.cells.get(p.id);
        if (!cell) continue;
        const was = before?.provinces.find((q) => q.id === p.id);
        const poly = svg('polygon', { points: cell.points.map((q) => q.join(',')).join(' '), class: `cell${was && was.owner !== p.owner ? ' taken' : ''}${this.picked === p.id ? ' picked' : ''}` });
        poly.style.fill = hex(nationOf(c, p.owner).color);
        poly.append(this.provinceTip(c, p));
        cells.append(poly);
      }
      // Fronts: wherever two nations' provinces meet.
      let front = '';
      for (const [id, cell] of shapes.cells)
        for (const e of cell.edges) if (e.other && id < e.other && at.has(e.other) && owned(id) !== owned(e.other)) front += `M${e.from[0]},${e.from[1]}L${e.to[0]},${e.to[1]}`;
      cells.append(svg('path', { d: front, class: 'front' }));
      // Borders worth drawing (open country isn't; straits are the sea links), one path per kind.
      const borderOf = new Map(c.links.map((l) => [l.a < l.b ? `${l.a}|${l.b}` : `${l.b}|${l.a}`, l.border]));
      const drawn = new Map<BorderKind, string>();
      for (const [id, cell] of shapes.cells)
        for (const e of cell.edges) {
          if (!e.other || id >= e.other) continue;
          const b = borderOf.get(`${id}|${e.other}`);
          if (!b || b === 'open' || b === 'strait') continue;
          drawn.set(b, `${drawn.get(b) ?? ''}M${e.from[0]},${e.from[1]}L${e.to[0]},${e.to[1]}`);
        }
      for (const [b, d] of drawn) cells.append(svg('path', { d, class: `border ${b}` }));
      root.append(cells);
    }
    // Links, under the markers (on a shaped map, borders show the land links).
    for (const l of c.links) {
      // (Rivers are drawn along the border they run down.)
      if (shapes && (l.kind === 'land' || l.kind === 'river')) continue;
      const a = at.get(l.a)!;
      const b = at.get(l.b)!;
      const line = svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `link ${l.kind}${l.border ? ` b-${l.border}` : ''}` });
      if (l.border) {
        const tip = svg('title');
        tip.textContent = `${a.name} to ${b.name}: ${BORDERS[l.border].label.toLowerCase()} (${BORDERS[l.border].blurb.toLowerCase()})`;
        line.append(tip);
      }
      root.append(line);
    }
    const fought = new Map((s.battles(view) ?? []).map((b) => [b.record.province, b.record]));
    const names = !shapes || c.provinces.length <= 60;
    for (const p of c.provinces) root.append(this.provinceNode(c, p, before?.provinces.find((q) => q.id === p.id) ?? null, fought.get(p.id) ?? null, k, !!shapes, names));
    // Armies on top.
    const byProvince = new Map<string, Army[]>();
    for (const a of c.armies) byProvince.set(a.province, [...(byProvince.get(a.province) ?? []), a]);
    for (const [id, armies] of byProvince) {
      const p = at.get(id)!;
      armies.forEach((a, i) => root.append(this.armyBadge(c, a, p, i, armies.length, k)));
    }
    return root;
  }

  /** A province's marker, drawn round its middle at scale `k`: the round token on the Strait, or just the star and battle mark on a shaped map. */
  private provinceNode(c: Campaign, p: CampaignProvince, before: CampaignProvince | null, battle: { held: string; defender: string; strike?: boolean } | null, k: number, shaped: boolean, names: boolean): SVGGElement {
    const g = svg('g', { class: 'province', transform: `translate(${p.x} ${p.y}) scale(${k})` });
    const owner = nationOf(c, p.owner);
    if (!shaped) {
      const changed = before && before.owner !== p.owner;
      const circle = svg('circle', { cx: 0, cy: 0, r: 6.5, class: changed ? 'taken' : '' });
      circle.style.fill = hex(owner.color);
      g.append(circle);
      if (this.picked === p.id) g.append(svg('circle', { cx: 0, cy: 0, r: 8.2, class: 'picked-ring' }));
      // Development pips, under the name.
      for (let i = 0; i < 4; i++) g.append(svg('circle', { cx: -3 + i * 2, cy: 9.6, r: 0.6, class: i < p.development ? 'pip on' : 'pip' }));
    }
    if (p.capital) g.append(svg('text', { x: 0, y: 1.6, class: 'capital' }, '★'));
    if (names) g.append(svg('text', { x: 0, y: shaped ? 5.2 : 8.4, class: 'name' }, p.name));
    if (battle) {
      // Crossed swords, drawn: orange where the province changed hands, white where it held.
      const mark = svg('g', { class: battle.held === battle.defender ? 'battle held' : 'battle taken' });
      const bx = 5.4;
      const by = -4.6;
      mark.append(svg('circle', { cx: bx, cy: by, r: 2.1 }), svg('line', { x1: bx - 1.1, y1: by + 1.1, x2: bx + 1.1, y2: by - 1.1 }), svg('line', { x1: bx - 1.1, y1: by - 1.1, x2: bx + 1.1, y2: by + 1.1 }));
      g.append(mark);
    }
    g.append(this.provinceTip(c, p));
    return g;
  }

  private provinceTip(c: Campaign, p: CampaignProvince): SVGTitleElement {
    const owner = nationOf(c, p.owner);
    const tip = svg('title');
    const m = p.memory;
    tip.textContent = [
      `${p.name}: ${owner.name}${p.capital ? ', capital' : ''}`,
      `${p.band}${p.features.length ? `, ${p.features.join(', ')}` : ''}`,
      `borders: ${neighbours(c, p.id)
        .map((q) => {
          const b = borderBetween(c, p.id, q);
          return `${province(c, q).name} (${b ? BORDERS[b].label.toLowerCase() : 'open'})`;
        })
        .join(', ')}`,
      `development ${p.development} (${DEVELOPMENT[p.development]}), home ${p.home}`,
      `${m.battles} battle${m.battles === 1 ? '' : 's'} here${m.lastTurn >= 0 ? `, last on turn ${m.lastTurn}` : ''}${m.heat > 0 ? `, heat ${m.heat.toFixed(2)}` : ''}`,
      ...m.landmarks.map((l) => `wreck: ${l.name} (turn ${l.turn})`),
    ].join('\n');
    return tip;
  }

  private armyBadge(c: Campaign, a: Army, p: CampaignProvince, i: number, of: number, k: number): SVGGElement {
    const n = nationOf(c, a.nation);
    const x = of > 1 ? (i - (of - 1) / 2) * 6.6 : 0;
    const y = -8.4;
    const g = svg('g', { class: 'army', transform: `translate(${p.x} ${p.y}) scale(${k})` });
    const rect = svg('rect', { x: x - 3.1, y: y - 1.8, width: 6.2, height: 3.6, rx: 0.9 });
    rect.style.fill = hex(n.color);
    const strength = a.strength >= 9.95 ? String(Math.round(a.strength)) : a.strength.toFixed(1).replace(/\.0$/, '');
    const stance = a.stance === 'screen' ? 'S' : a.stance === 'evade' ? 'E' : '';
    g.append(rect, svg('text', { x, y: y + 0.85 }, strength + stance));
    const tip = svg('title');
    tip.textContent = `${n.name} army, strength ${a.strength}, ${STANCE_WORD[a.stance] ?? a.stance}${a.supplied ? '' : ', cut off from supply'}`;
    g.append(tip);
    return g;
  }
}
