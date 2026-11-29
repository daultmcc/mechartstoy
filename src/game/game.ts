import { EventBus } from '../core/events';
import { World } from '../core/ecs';
import { Rng } from '../core/rng';
import { SpatialGrid } from '../core/spatialGrid';
import { Battlefield, generateBattlefield } from '../world/battlefield';
import { NavGrids } from '../world/navGrid';
import { Prop, scatterProps } from '../world/props';
import { layoutBase, layoutTown } from '../world/settlements';
import { baseTierOf } from './baseTiers';
import { sideMods } from './techs';
import { GameEvents, Outcome, SimContext } from './context';
import { Lanes } from './lanes';
import { defenceSystem, Sides } from './sides';
import { defaultOrders, Stance } from './orders';
import { Offensive, offensiveSystem } from './offensive';
import { scrapSystem } from './scrap';
import { Towns, townSystem } from './towns';
import { buildOutpost, createOutposts, garrisonSystem, outpostSystem, outpostWorksSystem } from './outposts';
import { raiseRelics, traitSystem, TraitState } from './traits';
import { railSystem } from './rail';
import { wildfireOn, wildfireSystem } from './wildfire';
import { BridgeWear, drawbridgeSystem, sinkingSystem } from './bridges';
import { Tide, tideSystem } from './tides';
import { Flood, floodSystem } from './flood';
import { Ice, iceSystem } from './ice';
import { nearRail } from '../world/traits';
import { BattleSettings, battlefieldConfig, defaultSettings, tunedBuildings, tunedUnits } from './settings';
import { BattleStats } from './stats';
import { newSquad, spawnBuilding, spawnUnit } from './spawn';
import * as D from '../core/dmath';
import { aiSystem } from './systems/ai';
import { conquestSystem } from './systems/conquest';
import { rememberGrudges, ruinedLots, spawnRuin } from './scars';
import { Pools, strengthSystem, withdraw } from './pools';
import { createHill, hillSystem } from './hill';
import { constructionSystem } from './systems/construction';
import { deathSystem, wreckSystem } from './systems/death';
import { laneKeepSystem, Traffic, trafficSystem } from './traffic';
import { groundFollowSystem, movementSystem, navObstacleSystem, separationSystem } from './systems/movement';
import { productionSystem } from './systems/production';
import { territorySystem } from './territory';
import { carrierSystem } from './systems/carriers';
import { doctrineOf } from './doctrines';
import { projectileSystem } from './systems/projectiles';
import { reinforcementSystem, spawnWave } from './systems/reinforcements';
import { snapshotSystem } from './systems/snapshot';
import { spatialIndexSystem } from './systems/spatialIndex';
import { targetingSystem } from './systems/targeting';
import { weaponSystem } from './systems/weapons';
import { tiltSystem } from './systems/tilt';
import { escalationSystem, tideForMap } from './tide';
import { UnitId } from './units';
import { Commander, commanderSystem } from './commander/commander';
import { engineerSystem } from './commander/engineers';
import { Divine, godSystem, Power, powerSpot } from './god';
import { FireField, fireSystem } from './fire';
import { Domes, shieldSystem } from './shields';
import { FrostField, frostSystem } from './frost';
import { WreckageField } from './wreckage';
import { SmokeField, smokeSystem } from './smoke';
import { hackSystem } from './hacking';
import { dropPodSystem, Strikes } from './zenith';
import { hiveSystem } from './hive';
import { nomadSystem } from './nomad';
import { toppleSystem, windUpSystem } from './windup';
import { mirageSystem } from './mirage';
import { Groves, TANGLE_RULES } from './verdant';
import { lodestarSystem } from './lodestar';
import { leviathanSystem } from './leviathan';
import { retreatSystem } from './retreat';
import { dashSystem } from './systems/melee';

export type { GameEvents, Outcome } from './context';

export const SIM_HZ = 30;

/** Most units one drop puts down. */
export const MAX_DROP = 50;

/** Something the player does to a battle (see Game.command). */
export type Command =
  /** Drop `count` (default 1) of a unit round a point, whatever the side's caps. */
  | { type: 'spawn'; unit: UnitId; faction: number; x: number; z: number; count?: number }
  | { type: 'power'; power: Power }
  | { type: 'rally'; faction: number; point: { x: number; z: number } | null }
  | { type: 'stance'; faction: number; stance: Stance }
  /** Order a camp's side to withdraw (see pools.ts). */
  | { type: 'withdraw'; faction: number };

export interface GameOptions {
  /** Place bases, the town and opening armies. Tests turn this off for controlled scenarios. */
  populate: boolean;
  /** Run production and fallback reinforcements. */
  autoSpawn: boolean;
  /** Map, army and unit tuning. The seed field is ignored here; pass the hashed seed separately. */
  settings: BattleSettings;
  /**
   * A copy to show a battle played elsewhere (in the sim worker, see
   * sim/mirror.ts): the same map and buildings, but no systems and no
   * opening armies (they're rolled on the battle's stream, which the
   * systems already draw on), so stepping it does nothing and its state,
   * units and all, comes from the real one.
   */
  view: boolean;
}

/**
 * Owns the simulation: world state, battlefield, and the ordered list of
 * systems. Has no knowledge of Three.js, so it can run headless in tests.
 */
export class Game {
  readonly world = new World();
  readonly events = new EventBus<GameEvents>();
  readonly field: Battlefield;
  readonly props: Prop[];
  readonly ctx: SimContext;
  readonly settings: BattleSettings;
  /** Running score for the end-of-battle summary. */
  readonly stats: BattleStats;

  constructor(
    readonly seed: number,
    options: Partial<GameOptions> = {},
  ) {
    const { populate = true, autoSpawn = true, settings = defaultSettings(), view = false } = options;
    this.settings = settings;
    // Subscribe before anything spawns, so the opening armies count.
    this.stats = new BattleStats(this.events, settings.factions.length);
    const root = new Rng(seed);
    this.field = generateBattlefield(root.fork(1), battlefieldConfig(settings));
    this.props = scatterProps(this.field, root.fork(2));
    const navs = new NavGrids(this.field);
    const nav = navs.land;
    const tide = tideForMap(settings.armies, this.field.config.cols);
    // Whoever surges first has an edge, so the order of the teams' tides is rolled per map (on its own stream, so nothing else shifts).
    const sides = new Sides(
      settings.factions.map((f) => f.team),
      this.field,
      seed,
      Math.floor(root.fork(6).next() * new Set(settings.factions.map((f) => f.team)).size),
      settings.armies.evenTeams,
      { strengths: settings.factions.map((f) => f.strength), weigh: settings.armies.weigh ?? 0 },
    );
    this.ctx = {
      field: this.field,
      events: this.events,
      grid: new SpatialGrid(6),
      rng: root.fork(3),
      nav,
      navs,
      orders: defaultOrders(settings.factions.length),
      settings,
      units: tunedUnits(settings),
      mods: [],
      pools: new Pools(settings.factions.length),
      buildings: tunedBuildings(settings),
      tide,
      lanes: new Lanes(this.field, nav, seed),
      outposts: createOutposts(this.field.outpostSites),
      hill: null,
      sides,
      offensive: new Offensive(sides, tide, () => settings.armies.attackTiming, this.field.config.cols),
      squads: 0,
      rosters: new Map(),
      escalation: { tide: 0, siege: 0 },
      outcome: null,
      commander: new Commander({ field: this.field, navs }, settings.factions.length),
      god: new Divine(),
      fire: new FireField(this.field),
      domes: new Domes(),
      frost: new FrostField(this.field),
      tangle: new FrostField(this.field, TANGLE_RULES),
      wreckage: new WreckageField(this.field, settings.map.wreckageLife ?? 1),
      smoke: new SmokeField(this.field),
      traits: new TraitState({ field: this.field }, seed),
      strikes: new Strikes(),
      camps: [],
      groves: new Groves(),
      towns: new Towns(this.field.townSites, seed, !!this.field.config.citySprawl),
      bridges: new BridgeWear(!!settings.map.bridgesFall),
      tidal: this.field.traits.flats.length > 0 ? new Tide(this.field.traits.flats) : null,
      ice: this.field.traits.ice ? new Ice(this.field.traits.ice, this.field.config.cols, this.field.config.rows) : null,
      flood: this.field.traits.flood ? new Flood(this.field.traits.flood, this.field.config.cols, this.field.config.rows) : null,
      traffic: new Traffic(nav),
    };

    this.ctx.mods = sideMods(this.ctx.units, settings.factions);
    // What a unit cost is forgotten once it's gone, so a long Eternal war doesn't keep a list of every unit ever built.
    this.world.onDestroy((e) => this.ctx.pools?.forfeit(e));
    // Order matters: snapshot first, then index, decide, move, fight, and clean up.
    const ctx = this.ctx;
    ctx.hill = createHill(ctx, settings.factions.length);
    const navObstacles = navObstacleSystem(ctx);
    // A view builds none: some systems (scrap) listen to events, which a view only replays.
    const systems = view
      ? []
      : [
      snapshotSystem,
      escalationSystem(ctx),
      spatialIndexSystem(ctx),
      defenceSystem(ctx),
      offensiveSystem(ctx),
      navObstacles,
      ...(autoSpawn ? [productionSystem(ctx), dropPodSystem(ctx), engineerSystem(ctx), reinforcementSystem(ctx), garrisonSystem(ctx), outpostWorksSystem(ctx), territorySystem(ctx), carrierSystem(ctx), hiveSystem(ctx), nomadSystem(ctx), mirageSystem(ctx), lodestarSystem(ctx), leviathanSystem(ctx)] : []),
      targetingSystem(ctx),
      retreatSystem(ctx),
      aiSystem(ctx),
      windUpSystem(ctx),
      trafficSystem(ctx),
      dashSystem(ctx),
      movementSystem(ctx),
      separationSystem(ctx),
      laneKeepSystem(ctx),
      groundFollowSystem(this.field, ctx),
      tiltSystem(ctx),
      toppleSystem(),
      shieldSystem(ctx),
      weaponSystem(ctx),
      // Before projectiles, so a bomb let go this tick starts falling at once (and does nothing unless a power was used).
      godSystem(ctx),
      projectileSystem(ctx),
      // Oil fires, geysers and the like, only on a map with traits that do something.
      ...(ctx.traits.active ? [traitSystem(ctx)] : []),
      ...(ctx.field.traits.rail ? [railSystem(ctx)] : []),
      ...(ctx.outposts.some((o) => o.kind.draws) ? [drawbridgeSystem(ctx)] : []),
      ...(ctx.tidal ? [tideSystem(ctx)] : []),
      ...(ctx.flood ? [floodSystem(ctx)] : []),
      ...(ctx.ice ? [iceSystem(ctx)] : []),
      ...(ctx.bridges.on || ctx.tidal || ctx.flood || ctx.ice ? [sinkingSystem(ctx)] : []),
      // Nobody's fire: wildfire in the woods, and everyone keeping clear of it and of burning oil.
      ...(wildfireOn(ctx) || ctx.traits.pools.length > 0 ? [wildfireSystem(ctx, seed)] : []),
      fireSystem(ctx),
      frostSystem(ctx),
      smokeSystem(ctx),
      hackSystem(ctx),
      deathSystem(ctx),
      wreckSystem(ctx),
      scrapSystem(ctx),
      townSystem(ctx),
      outpostSystem(ctx),
      constructionSystem(ctx),
      strengthSystem(ctx),
      conquestSystem(ctx),
      hillSystem(ctx),
      // Last: it only reads the battle (see commander/commander.ts).
      commanderSystem(ctx),
    ];
    for (const system of systems) this.world.addSystem(system);

    if (populate) {
      this.populate(root.fork(5));
      // Mark the new buildings on the nav grid now, so the opening armies form up around them.
      navObstacles.update(this.world, 0);
      if (!view) this.spawnOpeningArmies();
    }
  }

  step(dt: number): void {
    this.world.step(dt);
  }

  /** Conquest result, once decided. Always null in Eternal mode. */
  get outcome(): Outcome | null {
    return this.ctx.outcome;
  }

  // Player commands. The UI calls these; they're the only way it changes the sim.

  /**
   * Where a view sends its commands (to the worker playing the real battle,
   * see sim/mirror.ts) instead of applying them itself. Null applies them here.
   */
  forward: ((command: Command) => void) | null = null;

  /** Drop `count` of a unit round a point (caps don't apply). Returns false if there's nowhere there it can stand. */
  spawnUnitAt(unit: UnitId, faction: number, x: number, z: number, count = 1): boolean {
    return this.command({ type: 'spawn', unit, faction, x, z, count });
  }

  /** Use a god power (see god.ts). Returns false if it can't be used there. */
  usePower(power: Power): boolean {
    return this.command({ type: 'power', power });
  }

  /** Move a faction's rally point; null restores the default. */
  setRally(faction: number, point: { x: number; z: number } | null): void {
    this.command({ type: 'rally', faction, point });
  }

  setStance(faction: number, stance: Stance): void {
    this.command({ type: 'stance', faction, stance });
  }

  /** Order a camp's side to withdraw from the battle (see pools.ts). */
  withdraw(faction: number): void {
    this.command({ type: 'withdraw', faction });
  }

  /** Apply a player command (or forward it, see `forward`). For a drop, whether it worked. */
  command(c: Command): boolean {
    if (!this.forward) return this.apply(c);
    // A drop that can't work here can't work in the real battle either, so say so now.
    if (c.type === 'spawn' && this.dropSpots(c.unit, c.x, c.z, c.count ?? 1).length === 0) return false;
    if (c.type === 'power' && !Divine.possible(this.ctx, c.power)) return false;
    this.forward(c);
    return true;
  }

  private apply(c: Command): boolean {
    switch (c.type) {
      case 'spawn': {
        const spots = this.dropSpots(c.unit, c.x, c.z, c.count ?? 1);
        if (spots.length === 0 || c.faction < 0 || c.faction >= this.ctx.sides.count) return false;
        // Dropped together, they move together.
        const squad = newSquad(this.ctx);
        for (const p of spots) spawnUnit(this.world, this.ctx, this.ctx.units[c.unit], c.faction, p.x, p.z, squad, true);
        this.events.emit('godUsed', { power: { kind: 'drop', unit: c.unit, count: spots.length, faction: c.faction }, x: c.x, z: c.z });
        return true;
      }
      case 'power': {
        if (!this.ctx.god.use(this.world, this.ctx, c.power)) return false;
        this.events.emit('godUsed', { power: c.power, ...powerSpot(this.ctx, c.power) });
        return true;
      }
      case 'rally':
        this.ctx.orders[c.faction].rally = c.point && { x: this.field.clampX(c.point.x, 2), z: this.field.clampZ(c.point.z, 2) };
        return true;
      case 'stance':
        this.ctx.orders[c.faction].stance = c.stance;
        return true;
      case 'withdraw':
        return withdraw(this.world, this.ctx, c.faction, 'ordered');
    }
  }

  /**
   * Where `count` of a unit dropped round a point go: the point, then rings
   * round it, each spot somewhere the unit can be (boats only on water, land
   * units only where they can go, hovers on either). Empty if none is.
   * Caps don't apply: dropping a dozen Titans is the player's call.
   */
  dropSpots(unit: UnitId, x: number, z: number, count: number): { x: number; z: number }[] {
    const def = this.ctx.units[unit];
    const nav = this.ctx.navs.for(def.move);
    const ok = (px: number, pz: number) => this.field.contains(px, pz, 1) && nav.terrainAllowsAt(px, pz);
    const out: { x: number; z: number }[] = [];
    const want = Math.max(1, Math.min(MAX_DROP, Math.floor(count)));
    // The point itself has to suit the unit (no tanks dropped by clicking the sea).
    if (!ok(x, z)) return out;
    out.push({ x, z });
    // Infantry stand close; big units need room.
    const gap = Math.max(1.2, def.radius * 2.3);
    for (let ring = 1; out.length < want && ring <= 8; ring++) {
      const r = ring * gap;
      const n = Math.max(6, Math.floor((2 * Math.PI * r) / gap));
      for (let k = 0; k < n && out.length < want; k++) {
        const a = (k / n) * Math.PI * 2 + ring * 0.5;
        const px = x + D.cos(a) * r;
        const pz = z + D.sin(a) * r;
        if (ok(px, pz)) out.push({ x: px, z: pz });
      }
    }
    return out;
  }

  private populate(rng: Rng): void {
    const bases = this.field.baseSites.flatMap((site) => layoutBase(this.field, site, rng, doctrineOf(this.ctx, site.faction), baseTierOf(this.settings, site.faction)));
    const towns = this.field.townSites.map((site) => layoutTown(this.field, site, rng));
    // A province that remembers its towns half ruined starts them that way (see scars.ts).
    const ruins = towns.map((lots, k) => ruinedLots(this.ctx, k, lots.length, this.seed));
    const placements = [...bases.map((p) => ({ p, ruin: false })), ...towns.flatMap((lots, k) => lots.map((p, i) => ({ p, ruin: ruins[k].has(i) })))];
    for (const { p, ruin } of placements) {
      // A rail line runs through a town: nothing's built on the track.
      if (this.field.traits.rail && nearRail(this.field, p.x, p.z, this.ctx.buildings[p.building].radius + 1.5)) continue;
      if (ruin) spawnRuin(this.world, this.ctx.buildings[p.building], p.faction, p.x, this.field.heightAt(p.x, p.z), p.z, p.heading);
      else spawnBuilding(this.world, this.ctx, this.ctx.buildings[p.building], p.faction, p.x, p.z, p.heading);
    }
    rememberGrudges(this.ctx);
    // Outposts on their own stream, so adding them doesn't reshuffle the bases and town.
    const outpostRng = new Rng(this.seed ^ 0x6f7574);
    for (const outpost of this.ctx.outposts) buildOutpost(this.world, this.ctx, outpost, outpostRng);
    // Map traits' relics (old walls, hulks, columns), nobody's.
    raiseRelics(this.world, this.ctx);
  }

  /** Opening armies form up where they'll mass for the first attack, so the first clash comes quickly. */
  private spawnOpeningArmies(): void {
    const picks = this.settings.armies.startingArmy;
    if (picks <= 0) return;
    for (const site of this.field.baseSites) spawnWave(this.world, this.ctx, site.faction, Math.round(picks * this.ctx.sides.strength[site.faction] * baseTierOf(this.settings, site.faction).opening), 1);
  }
}
