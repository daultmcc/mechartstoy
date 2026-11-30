import { GOD, NEUTRAL } from '../game/components';
import { FactionDef } from '../game/factions';
import { Game } from '../game/game';
import { GameEvents } from '../game/context';
import { el, textHex } from './dom';
import { voiceLine, VoiceMoment } from './voices';
import { PlanState } from '../game/offensive';

/** Lines shown at once, and seconds (real time) each stays before fading. */
const MOST = 6;
const STAYS = 24;
/** How near a named place something has to happen to be "at" it. */
const AT_BASE = 26;
const AT_OUTPOST = 14;
const AT_BRIDGE = 8;
const AT_TOWN = 16;
/** Seconds of battle a Commander keeps quiet after speaking (see speak). */
const QUIET = 15;

interface Line {
  node: HTMLElement;
  age: number;
}

/**
 * The battle ticker: a quiet feed in a corner of what's happening. Outposts
 * changing hands, super units falling (and where), production buildings
 * razed, attacks setting out, sides knocked out and the end of the battle,
 * in the sides' own colours. It reads the events the page already gets, and
 * the attack plans for when an attack sets out.
 */
export class Ticker {
  readonly root = el('div', { id: 'ticker' });
  private lines: Line[] = [];
  private game: Game | null = null;
  private factions: readonly FactionDef[] = [];
  private attacking: boolean[] = [];
  private enabled = true;
  /** Commander voices: the names of the sides to hear, or 'all'. */
  private heard: 'all' | Set<string> = new Set();
  /** Each side's plan last frame, for its Commander's voice. */
  private plans: (PlanState | 'attacking')[] = [];
  /** Each side's lines so far and when it last spoke (battle time), so it doesn't chatter. */
  private spoke: { n: number; at: number }[] = [];

  constructor() {
    document.body.append(this.root);
  }

  get on(): boolean {
    return this.enabled;
  }

  set on(v: boolean) {
    this.enabled = v;
    this.root.hidden = !v;
  }

  /** Which sides' Commanders speak in the ticker: their names, or 'all'. */
  get voices(): 'all' | string[] {
    return this.heard === 'all' ? 'all' : [...this.heard];
  }

  set voices(v: 'all' | string[]) {
    this.heard = v === 'all' ? 'all' : new Set(v);
  }

  /** Whether side `f`'s Commander speaks. */
  hears(f: number): boolean {
    const d = this.factions[f];
    return d !== undefined && (this.heard === 'all' || this.heard.has(d.name));
  }

  /** Follow a new battle (the old one's lines go). */
  attach(game: Game, factions: readonly FactionDef[]): void {
    this.game = game;
    this.factions = factions;
    this.attacking = factions.map(() => false);
    this.plans = factions.map(() => 'massing');
    this.spoke = factions.map(() => ({ n: 0, at: -Infinity }));
    this.lines = [];
    this.strokes.clear();
    this.root.replaceChildren();
    const { events } = game;
    // A province's landmarks: the wrecks of named machines from earlier battles here (see world/scars.ts).
    for (const m of game.field.traits.landmarks) this.say([`The wreck of ${m.name} still lies${this.direction(m.x, m.z, ' in the ') || ' in the middle'}`]);
    // Events from a battle that's since been replaced are ignored.
    events.on('outpostCaptured', (e) => this.game === game && this.captured(e.outpost, e.faction, e.previous));
    events.on('unitDestroyed', (e) => {
      if (this.game !== game || e.def.category !== 'super') return;
      if (this.speak(e.faction, 'lost', { unit: e.def.name })) return;
      this.say([this.side(e.faction), `'s ${e.def.name} fell ${this.where(e.x, e.z, e.faction)}`, ...this.by(e.killer)]);
    });
    events.on('buildingDestroyed', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction === NEUTRAL || (!e.def.production && e.def.id !== 'hq')) return;
      const by = e.killer && e.killer.faction >= 0 ? [this.side(e.killer.faction), ' razed '] : ['Down went '];
      this.say([...by, this.side(e.faction), `'s ${e.def.name.toLowerCase()}`]);
    });
    events.on('godUsed', (e) => this.game === game && this.god(e));
    events.on('hunt', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction >= this.factions.length) return;
      const name = ((game.ctx.units as Record<string, { name: string }>)[e.unit]?.name ?? 'gun').toLowerCase();
      if (!e.done && this.speak(e.faction, 'hunt', { unit: name })) return;
      this.say([this.side(e.faction), e.done ? ` hunted down a ${name}` : ` sends squads to hunt a ${name}`, this.direction(e.x, e.z, ' in the ')]);
    });
    events.on('intercept', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction >= this.factions.length) return;
      this.say([this.side(e.faction), e.water ? ' sends guns to the shore against boats' : ' sends squads to cut off raiders', this.direction(e.x, e.z, ' in the ')]);
    });
    events.on('flank', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction >= this.factions.length) return;
      if (e.raid && e.target >= 0 && e.target < this.factions.length) this.say([this.side(e.faction), `'s reserve slips round the fight to hit `, this.side(e.target), `'s base`]);
      else this.say([this.side(e.faction), ' sends its reserve round the flank', this.direction(e.x, e.z, ' in the ')]);
    });
    events.on('span', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction >= this.factions.length || !e.down) return;
      this.say([this.side(e.faction), `'s bridge came down`, this.direction(e.x, e.z, ' in the ')]);
    });
    events.on('bridgeFell', (e) => this.game === game && this.say([`A bridge${this.direction(e.x, e.z, ' in the ')} came down under the fire, and everything on it went into the water`]));
    events.on('drawbridge', (e) => {
      if (this.game !== game || !e.up || e.faction < 0 || e.faction >= this.factions.length) return;
      this.say([this.side(e.faction), ' raised the drawbridge', this.direction(e.x, e.z, ' in the ')]);
    });
    events.on('tide', (e) => {
      if (this.game !== game) return;
      this.say([e.phase === 'ebbing' ? `The tide's going out over the flats${this.direction(e.x, e.z, ' in the ')}: a way across` : `The tide's turning over the flats${this.direction(e.x, e.z, ' in the ')}: everyone off`]);
    });
    events.on('flood', (e) => {
      if (this.game !== game) return;
      const where = this.direction(e.x, e.z, ' in the ');
      if (e.faction >= 0 && e.faction < this.factions.length) this.say([this.side(e.faction), ` opened the sluices of the dam${where}: the valley's flooding`]);
      else this.say([`The dam${where} has burst: the valley's flooding`]);
    });
    events.on('iceBroke', (e) => {
      if (this.game !== game) return;
      this.say([`The ice on the lake${this.direction(e.x, e.z, ' in the ')} gave way`, e.drowned > 1 ? `: ${e.drowned} went through` : ': one went through']);
    });
    events.on('militia', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction >= this.factions.length) return;
      this.say([`The townsfolk${this.direction(e.x, e.z, ' in the ')} take up arms against `, this.side(e.faction)]);
    });
    events.on('hillClock', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction >= this.factions.length) return;
      this.say([this.side(e.faction), e.left >= 60 ? ` is a minute from holding the hill` : ` is ${e.left} seconds from holding the hill`]);
    });
    events.on('hillAllIn', (e) => this.game === game && e.faction >= 0 && e.faction < this.factions.length && this.say([this.side(e.faction), ' throws everything at the hill']));
    events.on('hillHeld', (e) => this.game === game && e.faction >= 0 && e.faction < this.factions.length && this.say([this.side(e.faction), ' held the hill']));
    events.on('withdrawal', (e) => {
      if (this.game !== game || e.faction < 0 || e.faction >= this.factions.length) return;
      const why = e.why === 'spent' ? ', its strength spent' : e.why === 'siege' ? ': the siege has run out of time' : '';
      this.say([this.side(e.faction), ` withdraws${why}. A rearguard holds while the rest fall back`]);
    });
    events.on('sideEliminated', (e) => {
      if (this.game !== game) return;
      const pool = game.ctx.pools?.sides[e.faction];
      this.say([this.side(e.faction), pool && pool.state === 'gone' ? ' has left the field' : ' is out of the war']);
    });
    events.on('battleOver', (o) => {
      if (this.game !== game) return;
      if (o.winners.length === 0) return this.say(['Nobody is left standing']);
      const parts: (string | HTMLElement)[] = [];
      o.winners.forEach((f, i) => parts.push(...(i > 0 ? [i === o.winners.length - 1 ? ' and ' : ', '] : []), this.side(f)));
      const how = o.how === 'withdrawal' ? ': the attack was called off' : o.how === 'held' ? ': the line held' : o.how === 'timeLimit' ? ' on time, with the stronger army' : '';
      this.say([...parts, o.winners.length === 1 ? ' wins the battle' : ' win the battle', how]);
    });
  }

  /** Each frame: attacks setting out, and old lines fading. */
  update(frameSeconds: number): void {
    const game = this.game;
    if (!game) return;
    const { offensive, sides } = game.ctx;
    const time = game.world.time;
    for (let f = 0; f < this.factions.length; f++) {
      const now = !sides.eliminated[f] && !game.ctx.pools?.halted(f) && offensive.attacking(f, time);
      if (now && !this.attacking[f]) {
        const target = sides.target(f, offensive.attack(f, time));
        const hill = game.ctx.hill ? game.ctx.outposts[game.ctx.hill.outpost] : null;
        // King of the hill: attacks go for the hill (from whoever holds it), and a team already on it just stays.
        if (hill) {
          const holder = hill.owner >= 0 && hill.owner < this.factions.length ? hill.owner : null;
          if (!sides.allied(hill.owner, f) && !this.speak(f, 'attack', { enemy: holder !== null ? this.factions[holder]?.name : 'the hill', where: 'the hill' })) {
            this.say([this.side(f), holder !== null ? ' sets out to take the hill from ' : ' sets out to take the hill', ...(holder !== null ? [this.side(holder)] : [])]);
          }
        } else if (target !== null && !this.speak(f, 'attack', { enemy: this.factions[target]?.name })) this.say([this.side(f), ' sets out to attack ', this.side(target)]);
      }
      this.attacking[f] = now;
      // The Commander's voice on the rest of its plan: falling back, and staying home to defend.
      const plan = sides.eliminated[f] ? this.plans[f] : now ? 'attacking' : offensive.plan(f).state;
      if (plan !== this.plans[f]) {
        if (plan === 'regrouping' && this.plans[f] === 'attacking') this.speak(f, 'regroup', {});
        else if (plan === 'defending') this.speak(f, 'defend', {});
        this.plans[f] = plan;
      }
    }
    for (const line of this.lines) {
      line.age += frameSeconds;
      line.node.style.opacity = String(Math.max(0, Math.min(1, (STAYS - line.age) / 4)));
    }
    const gone = this.lines.filter((l) => l.age >= STAYS);
    for (const l of gone) l.node.remove();
    if (gone.length) this.lines = this.lines.filter((l) => l.age < STAYS);
  }

  private captured(index: number, faction: number, previous: number): void {
    const game = this.game!;
    const o = game.ctx.outposts[index];
    if (!o || faction < 0 || faction >= this.factions.length) return;
    const what = o.kind.id === 'hill' ? 'the hill' : `the ${o.kind.name.toLowerCase()}${this.direction(o.x, o.z, ' in the ')}`;
    const from = previous >= 0 && previous < this.factions.length ? [' from ', this.side(previous)] : [];
    if (this.speak(faction, 'took', { where: what })) return;
    this.say([this.side(faction), ` took ${what}`, ...from]);
  }

  /** " to Crimson Brigade's Lancer", from the killing blow, if a side landed it. */
  private by(killer: { source: string; faction: number } | null): (string | HTMLElement)[] {
    if (killer?.faction === GOD) return [killer.source === 'airstrike' ? ' to an airstrike' : killer.source === 'earthquake' ? ' in the earthquake' : ' to a curse'];
    if (!killer || killer.faction < 0 || killer.faction >= this.factions.length) return [];
    const ctx = this.game!.ctx;
    const def = (ctx.units as Record<string, { name: string }>)[killer.source] ?? (ctx.buildings as Record<string, { name: string }>)[killer.source];
    return [' to ', this.side(killer.faction), def ? `'s ${def.name.toLowerCase()}` : ''];
  }

  /** Where something happened, by the nearest named place: "outside Crimson Brigade's base", "at the supply depot in the north", "on a bridge", "in the east". */
  private where(x: number, z: number, faction: number): string {
    const game = this.game!;
    const { field, ctx } = game;
    let best = '';
    let bestD = Infinity;
    const consider = (d: number, reach: number, text: string) => {
      if (d <= reach && d / reach < bestD) {
        bestD = d / reach;
        best = text;
      }
    };
    field.baseSites.forEach((b, f) => {
      if (f >= this.factions.length) return;
      consider(Math.hypot(b.x - x, b.z - z), AT_BASE, f === faction ? 'at its own base' : `outside ${this.factions[f].name}'s base`);
    });
    for (const o of ctx.outposts) consider(Math.hypot(o.x - x, o.z - z), AT_OUTPOST, `at the ${o.kind.name.toLowerCase()}${this.direction(o.x, o.z, ' in the ')}`);
    for (const p of ctx.commander.places) {
      if (p.kind === 'bridge') consider(Math.hypot(p.x - x, p.z - z), AT_BRIDGE, 'on a bridge');
      else if (p.kind === 'town') consider(Math.hypot(p.x - x, p.z - z), AT_TOWN, 'in the town');
    }
    return best || this.direction(x, z, 'in the ') || 'in the middle of the map';
  }

  /** "north", "south-west"..., prefixed, or '' near the middle of the map. North is away from the camera's first view (-z). */
  private direction(x: number, z: number, prefix: string): string {
    const { bounds } = this.game!.field;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;
    const dx = (x - cx) / ((bounds.maxX - bounds.minX) / 2);
    const dz = (z - cz) / ((bounds.maxZ - bounds.minZ) / 2);
    if (Math.hypot(dx, dz) < 0.25) return '';
    const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
    const k = Math.round(Math.atan2(dz, dx) / (Math.PI / 4));
    return prefix + names[(k + 8) % 8];
  }

  private side(f: number): HTMLElement {
    const d = this.factions[f];
    const span = el('span', { class: 'side' }, d ? d.name : 'Someone');
    if (d) span.style.color = textHex(d.primary);
    return span;
  }

  /** The last stroke of each brush, so a stroke of many dabs is one line. */
  private strokes = new Map<string, { time: number; x: number; z: number }>();

  /** A god power, in words: "A heavy airstrike hit outside Crimson Brigade's base". */
  private god(e: GameEvents['godUsed']): void {
    const p = e.power;
    const where = () => this.where(e.x, e.z, -1);
    switch (p.kind) {
      case 'drop': {
        const def = this.game!.ctx.units[p.unit];
        const what = p.count === 1 ? `A ${def.name}` : `${p.count} ${def.name}s`;
        return this.say([`✦ ${what} dropped from the sky for `, this.side(p.faction), ` ${where()}`]);
      }
      case 'airstrike': {
        const words = { light: 'A light airstrike hit', heavy: 'A heavy airstrike hit', carpet: 'Carpet bombing rained down', big: 'The big one fell' };
        return this.say([`✦ ${words[p.strike]} ${where()}`]);
      }
      case 'quake': {
        const words = { tremor: 'A tremor shook the ground', quake: 'An earthquake struck', cataclysm: 'A cataclysm tore the land apart' };
        return this.say([`✦ ${words[p.quake]} ${where()}`]);
      }
      case 'terrain':
      case 'forest': {
        // A stroke is many dabs: one line for each, unless it's the same brush near the last line's spot.
        const key = `${p.kind}:${p.brush}`;
        const now = this.game!.world.time;
        const last = this.strokes.get(key);
        this.strokes.set(key, { time: now, x: e.x, z: e.z });
        if (last && now - last.time < 6 && Math.hypot(last.x - e.x, last.z - e.z) < 25) return;
        const words = { raise: 'The land rose', lower: 'The ground sank', flatten: 'The ground was levelled', plant: 'A forest sprang up', clear: 'The trees were felled' };
        return this.say([`✦ ${words[p.brush]} ${where()}`]);
      }
      case 'bridge':
        return this.say([`✦ A bridge appeared ${where()}`]);
      case 'wall':
        return this.say([`✦ A wall rose ${where()}`]);
      case 'bless': {
        const words = { production: ' was blessed with faster production', healing: ' was blessed with healing', curse: ' was cursed' };
        return this.say(['✦ ', this.side(p.faction), words[p.blessing]]);
      }
      case 'unbless':
        return this.say(['✦ ', this.side(p.faction), '’s blessings and curses were lifted']);
    }
  }

  /**
   * A line from side `f`'s Commander, if the player listens to it: its
   * name, then the line in quotes. Returns whether it spoke (a Commander
   * that spoke in the last QUIET seconds keeps quiet, except when its base
   * is attacked or its super unit falls).
   */
  private speak(f: number, moment: VoiceMoment, fill: { enemy?: string; where?: string; unit?: string }): boolean {
    if (!this.enabled || !this.hears(f)) return false;
    const game = this.game!;
    const doctrine = game.settings.factions[f]?.doctrine;
    const spoke = this.spoke[f];
    if (!doctrine || !spoke) return false;
    const urgent = moment === 'defend' || moment === 'lost';
    if (!urgent && game.world.time - spoke.at < QUIET) return false;
    spoke.at = game.world.time;
    const line = voiceLine(doctrine, moment, spoke.n++ + f, fill);
    this.say([this.side(f), ': ', el('q', { class: 'voice' }, line)]);
    return true;
  }

  private say(parts: (string | HTMLElement)[]): void {
    if (!this.enabled) return;
    const game = this.game!;
    const t = Math.floor(game.world.time);
    const node = el('div', { class: 'line' });
    node.append(el('span', { class: 'time' }, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`), ' ');
    for (const p of parts) node.append(p);
    this.root.append(node);
    this.lines.push({ node, age: 0 });
    while (this.lines.length > MOST) this.lines.shift()!.node.remove();
  }
}
