import { describe, expect, it } from 'vitest';
import { hashSeed, Rng } from '../src/core/rng';
import { CalibrationPoint, calibrationReport, campaignRequest, fitQuick, logLikelihood, slim } from '../src/campaign/calibrate';
import { QUICK, QuickParams, quickResolve, winChance } from '../src/campaign/quick';
import { rollProvince } from '../src/campaign/roll';

/** Battles decided by a known set of numbers, for the fit to find again. */
function synthetic(truth: QuickParams, n: number): CalibrationPoint[] {
  const rng = new Rng(hashSeed('synthetic'));
  return Array.from({ length: n }, (_, k) => {
    const req = rollProvince(`syn${k}`);
    const won = rng.next() < winChance(req, truth);
    const r = quickResolve(req, rng);
    return { scenario: 'province', n: k, req: slim(req), winner: won ? 'attackers' : 'defender', how: r.how, minutes: r.minutes, sides: r.sides };
  });
}

describe('calibration', () => {
  it('takes campaign battles as the Strait campaigns ask for them, the same every time', () => {
    const a = campaignRequest(3);
    const b = campaignRequest(3);
    expect(a).toEqual(b);
    expect(a.attackers.length).toBeGreaterThan(0);
    expect(campaignRequest(4)).not.toEqual(a);
  });

  it('fits numbers that explain the battles better than the ones it started from', () => {
    const truth: QuickParams = { ...structuredClone(QUICK), exponent: 2.4, baseFactor: [0.4, 0.7, 1.4, 1.8, 2.6] };
    const points = synthetic(truth, 300);
    const fit = fitQuick(points);
    expect(fit.after).toBeGreaterThan(fit.before);
    expect(fit.params.exponent).toBeGreaterThan(QUICK.exponent);
    expect(fit.params.baseFactor[4]).toBeGreaterThan(QUICK.baseFactor[4]);
    expect(logLikelihood(points, fit.params)).toBeCloseTo(fit.after, 6);
  });

  it('reports chances and costs', () => {
    const text = calibrationReport(synthetic(QUICK, 40));
    expect(text).toContain('40 battles');
    expect(text).toContain('By development');
    expect(text).toContain('Costs, in full armies');
  });
});
