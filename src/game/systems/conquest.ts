import { System } from '../../core/ecs';
import { Building, Faction, Producer } from '../components';
import { SimContext } from '../context';

/** Seconds between checks; losing a building doesn't need to register on the exact tick. */
const CHECK_INTERVAL = 0.5;

/**
 * Conquest rules: a side is knocked out once its last production building
 * (the HQ counts, ones its engineers built don't) is destroyed, and the battle is over when every side still
 * standing is on one team. The winners are that whole team, including allies
 * knocked out along the way. Records the outcome once; the battle keeps
 * running afterwards so the survivors can mop up while the result is shown.
 * A side withdrawing (see pools.ts) stays in until it's gone from the field.
 */
export function conquestSystem(ctx: SimContext): System {
  let nextCheck = 0;
  return {
    name: 'conquest',
    update(world) {
      if (ctx.settings.mode === 'eternal' || ctx.outcome || world.time < nextCheck) return;
      nextCheck = world.time + CHECK_INTERVAL;
      const { sides } = ctx;
      const producers = new Array<number>(sides.count).fill(0);
      for (const e of world.query(Producer, Faction)) {
        const f = world.req(e, Faction).id;
        // A dock or hover pad engineers put up mid-battle doesn't keep a side in (see BuildingDef.field).
        if (f >= 0 && !world.get(e, Building)?.def.field) producers[f]++;
      }
      // A side withdrawing blows up its own camp as it goes, but it's in the battle till it's gone (see pools.ts).
      const pools = ctx.pools;
      let last: number | null = null;
      for (let f = 0; f < sides.count; f++) {
        const state = pools?.sides[f]?.state;
        if (sides.eliminated[f] || state === 'withdrawing' || (producers[f] > 0 && state !== 'gone')) continue;
        sides.eliminate(f, world.time);
        ctx.events.emit('sideEliminated', { faction: f, time: world.time });
        last = f;
      }
      const standing = sides.standing();
      const teams = new Set(standing.map((f) => sides.teams[f]));
      if (teams.size > 1) return;
      const team = standing.length > 0 ? sides.teams[standing[0]] : null;
      // How it ended goes by the side knocked out last: razed, or gone of its own accord.
      const why = last !== null ? pools?.sides[last]?.why : null;
      ctx.outcome = {
        team,
        winners: team === null ? [] : sides.teams.flatMap((t, f) => (t === team ? [f] : [])),
        time: world.time,
        how: why === 'siege' ? 'held' : why ? 'withdrawal' : 'razed',
      };
      ctx.events.emit('battleOver', ctx.outcome);
    },
  };
}
