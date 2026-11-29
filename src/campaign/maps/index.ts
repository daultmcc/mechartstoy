import { LONG_COAST } from './longCoast';
import { MARCHES } from './marches';
import { STRAIT } from './strait';
import type { CampaignMap } from './types';

/** Every campaign map, by id, smallest first. */
export const CAMPAIGN_MAPS: Record<string, CampaignMap> = { strait: STRAIT, marches: MARCHES, longCoast: LONG_COAST };
