import { describe, expect, it } from 'vitest';
import { generateBattle } from '../src/campaign/generator';
import { CampaignSession } from '../src/campaign/session';
import { campaignHash } from '../src/campaign/state';

describe('a watched campaign', () => {
  it('keeps every turn and every battle, and a save of three numbers plays it again', () => {
    const s = new CampaignSession('strait', 'watch');
    expect(s.played).toBe(0);
    s.play(6);
    expect(s.played).toBe(6);
    expect(s.states).toHaveLength(7);
    const turns = [1, 2, 3, 4, 5, 6].filter((t) => s.battles(t).length);
    expect(turns.length).toBeGreaterThan(0);
    for (const t of turns) {
      for (const { record, request } of s.battles(t)) {
        expect(request.province.id).toBe(record.province);
        expect(request.turn).toBe(t);
        // Each can be set up as a real battle.
        expect(generateBattle(request).settings.factions.length).toBeGreaterThanOrEqual(2);
      }
    }
    const again = CampaignSession.load(JSON.parse(JSON.stringify(s.save())));
    expect(campaignHash(again.now)).toBe(campaignHash(s.now));
    expect(again.requests).toEqual(s.requests);
    s.playToEnd();
    expect(s.over).toBe(true);
    s.play(3);
    expect(s.states.at(-1)).toBe(s.now);
  });
});
