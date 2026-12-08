import { describe, expect, it } from 'vitest';
import {
  BANGKOK_STATIONS,
  resolveBangkokLocation,
} from '../src/modules/geolocation/geocoder.js';
import { planMultiModalRoutes } from '../src/modules/routes/route-planner.js';

describe('Bangkok Geolocation & BTS/MRT Station-Graph Route Planner', () => {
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

  it('plans BTS and MRT station-graph routes with geometry, segments, and round-trip fare estimates', async () => {
    const origin = resolveBangkokLocation('อนุสาวรีย์ชัยสมรภูมิ')!;
    const destination = resolveBangkokLocation('เทอร์มินอล 21 อโศก')!;

    const plan = await planMultiModalRoutes(origin, destination);

    expect(plan.providerSource).toBe('bangkok_transit_engine');
    expect(plan.calculatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(plan.straightDistanceKm).toBeGreaterThan(2);

    const modes = plan.options.map((o) => o.mode);
    expect(modes).toEqual(expect.arrayContaining(['bts', 'mrt']));

    const bts = plan.options.find((o) => o.mode === 'bts')!;
    expect(bts.originStop).toContain('อนุสาวรีย์');
    expect(bts.destinationStop).toContain('อโศก');
    expect(bts.stationOrStopCount).toBeGreaterThanOrEqual(5);
    expect(bts.fareOneWayThb).toBeGreaterThanOrEqual(17);
    expect(bts.fareOneWayThb).toBeLessThanOrEqual(65);
    expect(bts.fareRoundTripThb).toBe(bts.fareOneWayThb * 2);
    expect(bts.geometry.length).toBeGreaterThanOrEqual(4);
    expect(bts.segments.length).toBeGreaterThanOrEqual(2);

    const mrt = plan.options.find((o) => o.mode === 'mrt')!;
    expect(mrt.fareOneWayThb).toBeGreaterThanOrEqual(17);
    expect(mrt.fareRoundTripThb).toBe(mrt.fareOneWayThb * 2);

    expect(plan.options.some((o) => o.id === plan.recommendedOptionId)).toBe(true);
  });
});
