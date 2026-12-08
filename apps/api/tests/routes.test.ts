import { describe, expect, it } from 'vitest';
import {
  BANGKOK_STATIONS,
  resolveBangkokLocation,
} from '../src/modules/geolocation/geocoder.js';
import { planMultiModalRoutes } from '../src/modules/routes/route-planner.js';

describe('Bangkok Geolocation & 5-Mode Multi-Modal Route Planner (README §3.4 & §3.5)', () => {
  it('resolves Thai Bangkok districts and BTS/MRT landmarks with station metadata', () => {
    expect(BANGKOK_STATIONS.length).toBeGreaterThanOrEqual(45);

    const ari = resolveBangkokLocation('ซอยอารีย์ 1 ติด BTS อารีย์');
    expect(ari).not.toBeNull();
    expect(ari!.district).toContain('พญาไท');
    expect(ari!.nearestStationCode).toBe('BTS-N5');

    const bangsue = resolveBangkokLocation('สาขาบางซื่อ');
    expect(bangsue).not.toBeNull();
    expect(bangsue!.latitude).toBeGreaterThan(13.79);

    const unknown = resolveBangkokLocation('ดาวอังคารโซน 99');
    expect(unknown).toBeNull();
  });

  it('plans BTS, MRT, Bus, Grab (with Deep Link), and Walking routes with round-trip fares & metadata', async () => {
    const origin = resolveBangkokLocation('อนุสาวรีย์ชัยสมรภูมิ')!;
    const destination = resolveBangkokLocation('เทอร์มินอล 21 อโศก')!;

    const plan = await planMultiModalRoutes(origin, destination);

    expect(plan.providerSource).toBe('bangkok_transit_engine');
    expect(plan.calculatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(plan.straightDistanceKm).toBeGreaterThan(2);

    const modes = plan.options.map((o) => o.mode);
    expect(modes).toEqual(expect.arrayContaining(['bts', 'mrt', 'bus', 'grab', 'walk']));

    const bts = plan.options.find((o) => o.mode === 'bts')!;
    expect(bts.originStop).toContain('อนุสาวรีย์');
    expect(bts.destinationStop).toContain('อโศก');
    expect(bts.stationOrStopCount).toBeGreaterThanOrEqual(5);
    expect(bts.fareOneWayThb).toBeGreaterThanOrEqual(17);
    expect(bts.fareOneWayThb).toBeLessThanOrEqual(65);
    expect(bts.fareRoundTripThb).toBe(bts.fareOneWayThb * 2);

    const mrt = plan.options.find((o) => o.mode === 'mrt')!;
    expect(mrt.fareOneWayThb).toBeGreaterThanOrEqual(17);
    expect(mrt.fareRoundTripThb).toBe(mrt.fareOneWayThb * 2);

    const bus = plan.options.find((o) => o.mode === 'bus')!;
    expect(bus.summaryLabel).toContain('รถเมล์');
    expect(bus.fareOneWayThb).toBeGreaterThanOrEqual(8);
    expect(bus.fareOneWayThb).toBeLessThanOrEqual(50);

    const grab = plan.options.find((o) => o.mode === 'grab')!;
    expect(grab.deepLinkUrl).toContain('grab://open');
    expect(grab.deepLinkUrl).toContain(String(destination.latitude));
    expect(grab.isEstimated).toBe(true);
    expect(grab.disclaimerText.length).toBeGreaterThan(10);

    const walk = plan.options.find((o) => o.mode === 'walk')!;
    expect(walk.fareOneWayThb).toBe(0);
    expect(walk.fareRoundTripThb).toBe(0);

    expect(plan.options.some((o) => o.id === plan.recommendedOptionId)).toBe(true);
  });

  it('recommends walking when origin and destination are within immediate walking distance (< 0.8 km)', async () => {
    const origin = resolveBangkokLocation('อนุสาวรีย์ชัยสมรภูมิ')!;
    const nearDest = {
      ...origin,
      id: 'loc-near-victory',
      label: 'เกาะพญาไท อนุสาวรีย์ชัยฯ',
      latitude: origin.latitude + 0.002,
      longitude: origin.longitude + 0.001,
    };

    const plan = await planMultiModalRoutes(origin, nearDest);
    const recommended = plan.options.find((o) => o.id === plan.recommendedOptionId)!;
    expect(recommended.mode).toBe('walk');
    expect(recommended.fareRoundTripThb).toBe(0);
  });
});
