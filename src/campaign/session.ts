import { strategicAI } from './ai';
import type { BattleRequest } from './province';
import { quickResolve } from './quick';
import { Campaign, newCampaign } from './state';
import { DecisionMaker, playTurn } from './turn';

/*
 * A campaign being watched (the map screen, campaign plan PR 7): every
 * turn's state kept, so the screen can step back through them, and every
 * battle's request, so any of them can be opened and watched. An all-AI
 * campaign is a pure function of its map and seed, so a save is just those
 * and how many turns have been played: loading plays them again.
 */

export interface SavedSession {
  map: string;
  seed: string;
  turns: number;
}

export class CampaignSession {
  /** The campaign before turn 1, then after each turn played. */
  readonly states: Campaign[];
  /** Each turn's battles as they were asked for, in the order fought (index 0 is turn 1). */
  readonly requests: BattleRequest[][] = [];
  private readonly seats: Record<string, DecisionMaker>;

  constructor(
    readonly map: string,
    readonly seed: string,
  ) {
    const start = newCampaign(map, seed);
    this.states = [start];
    this.seats = Object.fromEntries(start.nations.map((n) => [n.id, strategicAI]));
  }

  /** The campaign as it stands now. */
  get now(): Campaign {
    return this.states[this.states.length - 1];
  }

  /** Turns played so far. */
  get played(): number {
    return this.states.length - 1;
  }

  get over(): boolean {
    return this.now.winner !== null;
  }

  /** Play up to `n` more turns (fewer if someone wins). */
  play(n = 1): void {
    for (let i = 0; i < n && !this.over; i++) {
      const asked: BattleRequest[] = [];
      this.states.push(playTurn(this.now, this.seats, (req, rng) => (asked.push(structuredClone(req)), quickResolve(req, rng))));
      this.requests.push(asked);
    }
  }

  /** Play until someone wins (or the turn limit). */
  playToEnd(): void {
    this.play(Infinity);
  }

  /** Turn `turn`'s battles: what the log says of each, and the request to set it up again. */
  battles(turn: number): { record: NonNullable<Campaign['log'][number]['battles']>[number]; request: BattleRequest }[] {
    const record = this.states[turn]?.log.find((t) => t.turn === turn)?.battles ?? [];
    const asked = this.requests[turn - 1] ?? [];
    return record.map((r, k) => ({ record: r, request: asked[k] })).filter((b) => b.request);
  }

  save(): SavedSession {
    return { map: this.map, seed: this.seed, turns: this.played };
  }

  static load(saved: SavedSession): CampaignSession {
    const s = new CampaignSession(saved.map, saved.seed);
    s.play(Math.max(0, Math.floor(saved.turns)));
    return s;
  }
}
