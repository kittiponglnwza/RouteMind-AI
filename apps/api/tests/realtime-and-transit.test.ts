import { describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';
import {
  findNearestStations,
  findShortestRailPath,
} from '../src/modules/geolocation/bangkok-network.js';
import { resolveBangkokLocation } from '../src/modules/geolocation/geocoder.js';
import { planMultiModalRoutes } from '../src/modules/routes/route-planner.js';

describe('Zero-Fake-Data DB, Real Bangkok Rail Graph & Route Geometry', () => {
  it('starts with 0 fake hardcoded jobs in the database', () => {
    const db = createDatabase(':memory:');
    seedDatabase(db);
    const count = (db.prepare('SELECT COUNT(*) as c FROM jobs').get() as { c: number }).c;
    expect(count).toBe(0);
    db.close();
  });

  it('finds the nearest BTS/MRT/ARL station from any Bangkok coordinate accurately', () => {
    // Victory Monument -> BTS Victory Monument (BTS-N3)
    const vmNearest = findNearestStations(13.7649, 100.5382, 3);
    expect(vmNearest[0].station.code).toBe('BTS-N3');
    expect(vmNearest[0].distanceKm).toBeLessThan(0.5);

    // Sukhumvit 21 / Asok -> BTS Asok / MRT Sukhumvit
    const asokNearest = findNearestStations(13.7374, 100.5604, 2);
    const codes = asokNearest.map((s) => s.station.code);
    expect(codes).toEqual(expect.arrayContaining(['BTS-E4', 'MRT-BL22']));
  });

  it('computes real station-by-station rail path including interchanges (Victory Monument -> Rama 9)', () => {
    // BTS Victory Monument -> BTS Asok (interchange) -> MRT Sukhumvit -> MRT Phra Ram 9
    const path = findShortestRailPath('BTS-N3', 'MRT-BL20');
    expect(path).not.toBeNull();
    expect(path!.stations[0].code).toBe('BTS-N3');
    expect(path!.stations[path!.stations.length - 1].code).toBe('MRT-BL20');
    expect(path!.transfers).toBeGreaterThanOrEqual(1);
    expect(path!.stations.length).toBeGreaterThanOrEqual(5);
  });

  it('strips house numbers like "32/16-17 ถนนสุขุมวิท 21 (อโศก)" so Asok does not jump to Soi 55', () => {
    const loc = resolveBangkokLocation('32/16-17 ถนนสุขุมวิท 21 (อโศก) เขตวัฒนา กรุงเทพมหานคร');
    expect(loc).not.toBeNull();
    expect(loc!.nearestStationCode).toMatch(/BTS-E4|MRT-BL22/);
    expect(loc!.latitude).toBeGreaterThan(13.73);
    expect(loc!.latitude).toBeLessThan(13.748);
    expect(loc!.longitude).toBeLessThan(100.57);
  });

  it('returns multi-segment route geometry with station stops on BTS/MRT options', async () => {
    const origin = resolveBangkokLocation('อนุสาวรีย์ชัยสมรภูมิ')!;
    const dest = resolveBangkokLocation('อโศก เขตวัฒนา')!;

    const plan = await planMultiModalRoutes(origin, dest, { skipExternalOsrm: true });
    const bts = plan.options.find((o) => o.mode === 'bts')!;
    expect(bts.geometry.length).toBeGreaterThanOrEqual(4);
    expect(bts.segments.length).toBeGreaterThanOrEqual(2);
    expect(bts.boardStation?.code).toBe('BTS-N3');
    expect(bts.alightStation?.code).toBe('BTS-E4');

    const mrt = plan.options.find((o) => o.mode === 'mrt')!;
    expect(mrt.geometry.length).toBeGreaterThanOrEqual(3);
    expect(mrt.boardStation).not.toBeNull();
    expect(mrt.alightStation).not.toBeNull();
  });

  it('routes BTS Siam -> Sala Daeng directly via Ratchadamri, Mo Chit -> Rama 9 via Chatuchak, connects Purple Line, and generates mixed BTS+MRT & walk options', async () => {
    const siamToSalaDaeng = findShortestRailPath('BTS-CEN', 'BTS-S2')!;
    expect(siamToSalaDaeng.stations.map((s) => s.code)).toEqual(['BTS-CEN', 'BTS-S1', 'BTS-S2']);

    const mochitToRama9 = findShortestRailPath('BTS-N8', 'MRT-BL20')!;
    expect(mochitToRama9.stations.map((s) => s.code)).toContain('MRT-BL13');
    expect(mochitToRama9.stations.length).toBeLessThanOrEqual(10);

    const purpleToSiam = findShortestRailPath('MRT-PP11', 'BTS-CEN');
    expect(purpleToSiam).not.toBeNull();
    expect(purpleToSiam!.stations.map((s) => s.code)).toContain('MRT-PP16');

    const ari = resolveBangkokLocation('BTS อารีย์')!;
    const huaiKhwang = resolveBangkokLocation('MRT ห้วยขวาง')!;
    const mixedPlan = await planMultiModalRoutes(ari, huaiKhwang);
    expect(mixedPlan.options.some((o) => o.mode === 'mixed')).toBe(true);

    const nearAri = {
      ...ari,
      id: 'loc-near-ari',
      latitude: ari.latitude + 0.001,
      longitude: ari.longitude + 0.001,
    };
    const walkPlan = await planMultiModalRoutes(ari, nearAri);
    const recommended = walkPlan.options.find((o) => o.id === walkPlan.recommendedOptionId)!;
    expect(recommended.mode).toBe('walk');
    expect(recommended.fareRoundTripThb).toBe(0);
  });
});
