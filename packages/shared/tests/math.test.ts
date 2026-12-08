import { describe, expect, it } from 'vitest';
import {
  calculateEffectiveHourlyIncome,
  calculateNetIncome,
  calculateWeightedJobScore,
  haversineDistanceKm,
  normalizeDailyWage,
} from '../src/index.js';

describe('RouteMind Shared Value & Scoring Math (README §4)', () => {
  it('calculates Net Income = Wage - Round-Trip Travel Cost (§4.1: 400 - 60 = 340)', () => {
    expect(calculateNetIncome(400, 60)).toBe(340);
    expect(calculateNetIncome(450, 0)).toBe(450);
    expect(calculateNetIncome(null, 60)).toBeNull();
  });

  it('calculates Effective Hourly Income = Net Income / (Working Hours + Travel Hours) (§4.2: 340 / (8 + 1) = 37.78)', () => {
    expect(calculateEffectiveHourlyIncome(340, 8, 60)).toBe(37.78);
    expect(calculateEffectiveHourlyIncome(null, 8, 60)).toBeNull();
    expect(calculateEffectiveHourlyIncome(400, null, 60)).toBeNull();
  });

  it('normalizes daily, hourly, and monthly wages without fabricating missing values', () => {
    expect(normalizeDailyWage(450, 'day', 8)).toBe(450);
    expect(normalizeDailyWage(60, 'hour', 8)).toBe(480);
    expect(normalizeDailyWage(60, 'hour', null)).toBeNull();
    expect(normalizeDailyWage(15400, 'month', 8)).toBe(700);
    expect(normalizeDailyWage(null, null, 8)).toBeNull();
  });

  it('computes exact Weighted Job Score (§4.4: 35% income, 20% travel time, 20% match, 10% distance, 15% reliability)', () => {
    const score = calculateWeightedJobScore({
      incomeNorm: 80,
      travelTimeNorm: 70,
      jobMatchNorm: 90,
      distanceNorm: 60,
      reliabilityNorm: 85,
    });
    // (80 * 0.35) + (70 * 0.20) + (90 * 0.20) + (60 * 0.10) + (85 * 0.15) = 28 + 14 + 18 + 6 + 12.75 = 78.75
    expect(score).toBe(78.75);
  });

  it('ranks Job C above Job A and Job B in README §4.3 comparison scenario', () => {
    // Job A: Wage 400, Travel 40, Net 360, RoundTripTime 40m
    // Job B: Wage 500, Travel 120, Net 380, RoundTripTime 100m
    // Job C: Wage 450, Travel 30, Net 420, RoundTripTime 30m
    const netA = calculateNetIncome(400, 40)!;
    const netB = calculateNetIncome(500, 120)!;
    const netC = calculateNetIncome(450, 30)!;
    expect(netA).toBe(360);
    expect(netB).toBe(380);
    expect(netC).toBe(420);

    const scoreA = calculateWeightedJobScore({
      incomeNorm: (netA / 420) * 100,
      travelTimeNorm: (1 - 20 / 90) * 100,
      jobMatchNorm: 90,
      distanceNorm: 80,
      reliabilityNorm: 85,
    });
    const scoreB = calculateWeightedJobScore({
      incomeNorm: (netB / 420) * 100,
      travelTimeNorm: (1 - 50 / 90) * 100,
      jobMatchNorm: 90,
      distanceNorm: 45,
      reliabilityNorm: 85,
    });
    const scoreC = calculateWeightedJobScore({
      incomeNorm: (netC / 420) * 100,
      travelTimeNorm: (1 - 15 / 90) * 100,
      jobMatchNorm: 90,
      distanceNorm: 88,
      reliabilityNorm: 85,
    });

    expect(scoreC).toBeGreaterThan(scoreA);
    expect(scoreC).toBeGreaterThan(scoreB);
  });

  it('computes Haversine distance accurately between Bangkok Siam and Bang Sue (~7.5 km)', () => {
    const d = haversineDistanceKm(13.7456, 100.5341, 13.8037, 100.5390);
    expect(d).toBeGreaterThan(6.0);
    expect(d).toBeLessThan(7.0);
    expect(haversineDistanceKm(13.7456, 100.5341, 13.7456, 100.5341)).toBe(0);
  });
});
