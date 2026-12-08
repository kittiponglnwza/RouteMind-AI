import crypto from 'node:crypto';
import {
  type LocationPoint,
  type RouteOptionRecord,
  type RoutePlanResult,
  type RouteStation,
  type RouteStepDetail,
  haversineDistanceKm,
  round2,
} from '@routemind/shared';
import { findNearestStation } from '../geolocation/geocoder.js';
import { findShortestRailPath } from '../geolocation/bangkok-network.js';

function estimateBtsFare(hops: number): number {
  const oneWayFareByHop = [17, 17, 25, 28, 32, 35, 40, 43, 47, 50, 52, 55, 59, 62];
  return oneWayFareByHop[Math.min(Math.max(0, hops), oneWayFareByHop.length - 1)];
}

function buildFeederStep(
  label: string,
  distKm: number,
  isOrigin: boolean
): { step: RouteStepDetail; extraMin: number; extraFare: number } {
  if (distKm <= 0.9) {
    const walkMin = Math.max(2, Math.round((distKm * 1.2) / 4.8 * 60));
    return {
      step: {
        instruction: isOrigin
          ? `เดินเท้าไปยังสถานี ${label}`
          : `เดินเท้าจากสถานี ${label} ไปยังสถานที่ทำงาน`,
        mode: 'walk',
        durationMin: walkMin,
        distanceKm: round2(distKm * 1.2),
        fareThb: 0,
      },
      extraMin: walkMin,
      extraFare: 0,
    };
  }
  const feederMin = Math.max(5, Math.round((distKm * 1.3) / 18 * 60) + 3);
  const feederFare = distKm <= 2.5 ? 20 : 30;
  return {
    step: {
      instruction: isOrigin
        ? `ต่อรถเชื่อมต่อ/วินมอเตอร์ไซค์ไปสถานี ${label}`
        : `ต่อรถเชื่อมต่อจากสถานี ${label} ไปสถานที่ทำงาน`,
      mode: 'bus',
      durationMin: feederMin,
      distanceKm: round2(distKm * 1.3),
      fareThb: feederFare,
    },
    extraMin: feederMin,
    extraFare: feederFare,
  };
}

export function planOnlineJobRoute(origin: LocationPoint): RoutePlanResult {
  const now = new Date().toISOString();
  const routeId = `route-online-${crypto.randomUUID().slice(0, 8)}`;
  const optId = `opt-wfh-${crypto.randomUUID().slice(0, 8)}`;
  const option: RouteOptionRecord = {
    id: optId,
    routeId,
    mode: 'walk',
    summaryLabel: 'ทำงานออนไลน์ (Work From Home — ไม่มีค่าเดินทาง)',
    originStop: origin.label,
    destinationStop: 'ที่พักของคุณ (WFH)',
    stationOrStopCount: 0,
    transfersCount: 0,
    distanceKm: 0,
    durationOneWayMin: 0,
    fareOneWayThb: 0,
    fareRoundTripThb: 0,
    steps: [
      {
        instruction: 'เริ่มงานออนไลน์จากที่พักโดยไม่ต้องเดินทาง',
        mode: 'walk',
        durationMin: 0,
        distanceKm: 0,
        fareThb: 0,
      },
    ],
    geometry: [],
    segments: [],
    deepLinkUrl: null,
    isEstimated: false,
    disclaimerText: 'งานออนไลน์ 100% ไม่มีต้นทุนเวลาและค่าโดยสาร',
    calculatedAt: now,
  };

  return {
    routeId,
    origin,
    destination: origin,
    straightDistanceKm: 0,
    providerSource: 'bangkok_transit_engine',
    calculatedAt: now,
    recommendedOptionId: optId,
    options: [option],
  };
}

export async function planMultiModalRoutes(
  origin: LocationPoint,
  destination: LocationPoint,
  routeOptions: { skipExternalOsrm?: boolean } = {}
): Promise<RoutePlanResult> {
  if (destination.id === 'loc-online' || destination.district === 'ออนไลน์') {
    return planOnlineJobRoute(origin);
  }

  const now = new Date().toISOString();
  const routeId = `route-${crypto.randomUUID().slice(0, 8)}`;
  const straightKm = haversineDistanceKm(
    origin.latitude,
    origin.longitude,
    destination.latitude,
    destination.longitude
  );

  // Rail geometry uses the local station graph. It is not a live traffic or schedule feed.
  const providerSource: 'bangkok_transit_engine' = 'bangkok_transit_engine';

  const disclaimer =
    'ค่าโดยสารและเวลาเดินทางอาจเปลี่ยนแปลงตามช่วงเวลาเร่งด่วน สภาพการจราจร และโปรโมชันของผู้ให้บริการ';

  // 1. BTS Option
  const btsOrig = findNearestStation(origin.latitude, origin.longitude, 'bts');
  const btsDest = findNearestStation(destination.latitude, destination.longitude, 'bts');
  const btsPath = findShortestRailPath(btsOrig.station.code, btsDest.station.code, 'bts');
  const btsCalc = { hops: Math.max(0, (btsPath?.stations.length ?? 1) - 1), transfers: btsPath?.transfers ?? 0 };
  const btsBaseFare = estimateBtsFare(btsCalc.hops);
  const btsFeederIn = buildFeederStep(`BTS ${btsOrig.station.nameTh}`, btsOrig.distanceKm, true);
  const btsFeederOut = buildFeederStep(`BTS ${btsDest.station.nameTh}`, btsDest.distanceKm, false);
  const btsRailMin = Math.max(3, Math.round(btsCalc.hops * 2.2) + 4 + btsCalc.transfers * 4);
  const btsOneWayFare = btsBaseFare + btsFeederIn.extraFare + btsFeederOut.extraFare;
  const btsOneWayMin = btsRailMin + btsFeederIn.extraMin + btsFeederOut.extraMin;
  const btsTrackGeometry = btsPath?.stations.map((station) => [station.latitude, station.longitude] as [number, number]) ?? [];
  const btsGeometry = [[origin.latitude, origin.longitude] as [number, number], ...btsTrackGeometry, [destination.latitude, destination.longitude] as [number, number]];
  const btsOpt: RouteOptionRecord = {
    id: `opt-bts-${crypto.randomUUID().slice(0, 8)}`,
    routeId,
    mode: 'bts',
    summaryLabel: `BTS ${btsOrig.station.nameTh} → BTS ${btsDest.station.nameTh}${btsCalc.transfers > 0 ? ' (เปลี่ยนสายที่สยาม)' : ''}`,
    originStop: `BTS ${btsOrig.station.nameTh}`,
    destinationStop: `BTS ${btsDest.station.nameTh}`,
    stationOrStopCount: btsCalc.hops,
    transfersCount: btsCalc.transfers + (btsFeederIn.extraFare > 0 ? 1 : 0) + (btsFeederOut.extraFare > 0 ? 1 : 0),
    distanceKm: round2((btsPath?.distanceKm ?? straightKm) + btsOrig.distanceKm + btsDest.distanceKm),
    durationOneWayMin: btsOneWayMin,
    fareOneWayThb: btsOneWayFare,
    fareRoundTripThb: btsOneWayFare * 2,
    steps: [
      btsFeederIn.step,
      {
        instruction: btsPath ? `ขึ้น BTS ${btsPath.stations.map((station) => station.nameTh).join(' → ')}` : `ขึ้น BTS จากสถานี${btsOrig.station.nameTh} ไปยังสถานี${btsDest.station.nameTh}`,
        mode: 'bts',
        durationMin: btsRailMin,
        distanceKm: btsPath?.distanceKm ?? straightKm,
        fareThb: btsBaseFare,
        lineName: 'BTS Skytrain',
      },
      btsFeederOut.step,
    ],
    geometry: btsGeometry,
    segments: [
      { mode: 'walk', lineName: 'ทางเข้าสถานีโดยประมาณ', geometry: [btsGeometry[0], btsGeometry[1]] },
      { mode: 'bts', lineName: 'แนวสถานี BTS', geometry: btsTrackGeometry },
      { mode: 'walk', lineName: 'ทางออกจากสถานีโดยประมาณ', geometry: [btsGeometry[btsGeometry.length - 2], btsGeometry[btsGeometry.length - 1]] },
    ],
    boardStation: btsOrig.station as RouteStation,
    alightStation: btsDest.station as RouteStation,
    deepLinkUrl: null,
    isEstimated: true,
    disclaimerText: `แนวสถานีอ้างอิงจากโครงข่ายสถานี ค่าเวลาและค่าโดยสารเป็นค่าประมาณ | ${disclaimer}`,
    calculatedAt: now,
  };

  // 2. MRT Option
  const mrtOrig = findNearestStation(origin.latitude, origin.longitude, 'mrt');
  const mrtDest = findNearestStation(destination.latitude, destination.longitude, 'mrt');
  const mrtPath = findShortestRailPath(mrtOrig.station.code, mrtDest.station.code, 'mrt');
  const mrtCalc = {
    hops: Math.max(0, (mrtPath?.stations.length ?? 1) - 1),
    transfers: mrtPath?.transfers ?? 0,
    fare: Math.min(45, 17 + Math.round(Math.max(0, (mrtPath?.stations.length ?? 1) - 1) * 2.5)),
  };
  const mrtFeederIn = buildFeederStep(`MRT ${mrtOrig.station.nameTh}`, mrtOrig.distanceKm, true);
  const mrtFeederOut = buildFeederStep(`MRT ${mrtDest.station.nameTh}`, mrtDest.distanceKm, false);
  const mrtRailMin = Math.max(3, Math.round(mrtCalc.hops * 2.3) + 4 + mrtCalc.transfers * 5);
  const mrtOneWayFare = mrtCalc.fare + mrtFeederIn.extraFare + mrtFeederOut.extraFare;
  const mrtOneWayMin = mrtRailMin + mrtFeederIn.extraMin + mrtFeederOut.extraMin;
  const mrtTrackGeometry = mrtPath?.stations.map((station) => [station.latitude, station.longitude] as [number, number]) ?? [];
  const mrtGeometry = [[origin.latitude, origin.longitude] as [number, number], ...mrtTrackGeometry, [destination.latitude, destination.longitude] as [number, number]];
  const mrtOpt: RouteOptionRecord = {
    id: `opt-mrt-${crypto.randomUUID().slice(0, 8)}`,
    routeId,
    mode: 'mrt',
    summaryLabel: `MRT ${mrtOrig.station.nameTh} → MRT ${mrtDest.station.nameTh}${mrtCalc.transfers > 0 ? ' (เปลี่ยนสายที่เตาปูน)' : ''}`,
    originStop: `MRT ${mrtOrig.station.nameTh}`,
    destinationStop: `MRT ${mrtDest.station.nameTh}`,
    stationOrStopCount: mrtCalc.hops,
    transfersCount: mrtCalc.transfers + (mrtFeederIn.extraFare > 0 ? 1 : 0) + (mrtFeederOut.extraFare > 0 ? 1 : 0),
    distanceKm: round2((mrtPath?.distanceKm ?? straightKm) + mrtOrig.distanceKm + mrtDest.distanceKm),
    durationOneWayMin: mrtOneWayMin,
    fareOneWayThb: mrtOneWayFare,
    fareRoundTripThb: mrtOneWayFare * 2,
    steps: [
      mrtFeederIn.step,
      {
        instruction: mrtPath ? `ขึ้น MRT ${mrtPath.stations.map((station) => station.nameTh).join(' → ')}` : `ขึ้น MRT จากสถานี${mrtOrig.station.nameTh} ไปยังสถานี${mrtDest.station.nameTh}`,
        mode: 'mrt',
        durationMin: mrtRailMin,
        distanceKm: mrtPath?.distanceKm ?? straightKm,
        fareThb: mrtCalc.fare,
        lineName: 'MRT Metro',
      },
      mrtFeederOut.step,
    ],
    geometry: mrtGeometry,
    segments: [
      { mode: 'walk', lineName: 'ทางเข้าสถานีโดยประมาณ', geometry: [mrtGeometry[0], mrtGeometry[1]] },
      { mode: 'mrt', lineName: 'แนวสถานี MRT', geometry: mrtTrackGeometry },
      { mode: 'walk', lineName: 'ทางออกจากสถานีโดยประมาณ', geometry: [mrtGeometry[mrtGeometry.length - 2], mrtGeometry[mrtGeometry.length - 1]] },
    ],
    boardStation: mrtOrig.station as RouteStation,
    alightStation: mrtDest.station as RouteStation,
    deepLinkUrl: null,
    isEstimated: true,
    disclaimerText: `แนวสถานีอ้างอิงจากโครงข่ายสถานี ค่าเวลาและค่าโดยสารเป็นค่าประมาณ | ${disclaimer}`,
    calculatedAt: now,
  };

  const options: RouteOptionRecord[] = [];

  // Optional direct walk when origin & destination are close (<= 1.2 km)
  if (straightKm <= 1.2) {
    const walkKm = round2(Math.max(0.1, straightKm * 1.2));
    const walkMin = Math.max(2, Math.round((walkKm / 4.8) * 60));
    options.push({
      id: `opt-walk-${crypto.randomUUID().slice(0, 8)}`,
      routeId,
      mode: 'walk',
      summaryLabel: `เดินเท้าตรงไปยังสถานที่ทำงาน (${walkKm} กม.)`,
      originStop: origin.label,
      destinationStop: destination.label,
      stationOrStopCount: 0,
      transfersCount: 0,
      distanceKm: walkKm,
      durationOneWayMin: walkMin,
      fareOneWayThb: 0,
      fareRoundTripThb: 0,
      steps: [
        {
          instruction: `เดินเท้าจากจุดเริ่มต้นไปยัง ${destination.label}`,
          mode: 'walk',
          durationMin: walkMin,
          distanceKm: walkKm,
          fareThb: 0,
        },
      ],
      geometry: [
        [origin.latitude, origin.longitude],
        [destination.latitude, destination.longitude],
      ],
      segments: [
        {
          mode: 'walk',
          lineName: 'เส้นทางเดินเท้าโดยประมาณ',
          geometry: [
            [origin.latitude, origin.longitude],
            [destination.latitude, destination.longitude],
          ],
        },
      ],
      boardStation: null,
      alightStation: null,
      deepLinkUrl: null,
      isEstimated: true,
      disclaimerText: `ระยะเดินเท้าเป็นค่าประมาณ | ${disclaimer}`,
      calculatedAt: now,
    });
  }

  if (btsPath && btsCalc.hops > 0) options.push(btsOpt);
  if (mrtPath && mrtCalc.hops > 0) options.push(mrtOpt);

  // 3. Mixed BTS <-> MRT interchange option when nearest stations are on different rail systems
  const anyOrig = findNearestStation(origin.latitude, origin.longitude);
  const anyDest = findNearestStation(destination.latitude, destination.longitude);
  if (anyOrig.station.system !== anyDest.station.system) {
    const mixedPath = findShortestRailPath(anyOrig.station.code, anyDest.station.code);
    if (mixedPath && mixedPath.stations.length >= 2) {
      const mixedHops = mixedPath.stations.length - 1;
      const btsHops = mixedPath.stations.filter((s) => s.system === 'bts').length - 1;
      const mrtHops = mixedPath.stations.filter((s) => s.system === 'mrt').length - 1;
      const mixedRailFare =
        (btsHops > 0 ? estimateBtsFare(btsHops) : 17) +
        (mrtHops > 0 ? Math.min(45, 17 + Math.round(mrtHops * 2.5)) : 17);
      const feedIn = buildFeederStep(
        `${anyOrig.station.system.toUpperCase()} ${anyOrig.station.nameTh}`,
        anyOrig.distanceKm,
        true
      );
      const feedOut = buildFeederStep(
        `${anyDest.station.system.toUpperCase()} ${anyDest.station.nameTh}`,
        anyDest.distanceKm,
        false
      );
      const mixedRailMin = Math.max(6, Math.round(mixedHops * 2.3) + 6 + mixedPath.transfers * 5);
      const mixedOneWayFare = mixedRailFare + feedIn.extraFare + feedOut.extraFare;
      const mixedOneWayMin = mixedRailMin + feedIn.extraMin + feedOut.extraMin;
      const mixedTrack = mixedPath.stations.map(
        (station) => [station.latitude, station.longitude] as [number, number]
      );
      const mixedGeometry = [
        [origin.latitude, origin.longitude] as [number, number],
        ...mixedTrack,
        [destination.latitude, destination.longitude] as [number, number],
      ];
      options.push({
        id: `opt-mixed-${crypto.randomUUID().slice(0, 8)}`,
        routeId,
        mode: 'mixed',
        summaryLabel: `${anyOrig.station.system.toUpperCase()} ${anyOrig.station.nameTh} ↔ ${anyDest.station.system.toUpperCase()} ${anyDest.station.nameTh} (เชื่อมต่อ BTS/MRT)`,
        originStop: `${anyOrig.station.system.toUpperCase()} ${anyOrig.station.nameTh}`,
        destinationStop: `${anyDest.station.system.toUpperCase()} ${anyDest.station.nameTh}`,
        stationOrStopCount: mixedHops,
        transfersCount:
          mixedPath.transfers + (feedIn.extraFare > 0 ? 1 : 0) + (feedOut.extraFare > 0 ? 1 : 0),
        distanceKm: round2(mixedPath.distanceKm + anyOrig.distanceKm + anyDest.distanceKm),
        durationOneWayMin: mixedOneWayMin,
        fareOneWayThb: mixedOneWayFare,
        fareRoundTripThb: mixedOneWayFare * 2,
        steps: [
          feedIn.step,
          {
            instruction: `เชื่อมต่อรถไฟฟ้า ${mixedPath.stations.map((s) => `${s.system.toUpperCase()} ${s.nameTh}`).join(' → ')}`,
            mode: 'mixed',
            durationMin: mixedRailMin,
            distanceKm: mixedPath.distanceKm,
            fareThb: mixedRailFare,
            lineName: 'BTS ↔ MRT',
          },
          feedOut.step,
        ],
        geometry: mixedGeometry,
        segments: [
          { mode: 'walk', lineName: 'ทางเข้าสถานีโดยประมาณ', geometry: [mixedGeometry[0], mixedGeometry[1]] },
          { mode: 'mixed', lineName: 'แนวสถานีเชื่อมต่อ BTS ↔ MRT', geometry: mixedTrack },
          {
            mode: 'walk',
            lineName: 'ทางออกจากสถานีโดยประมาณ',
            geometry: [mixedGeometry[mixedGeometry.length - 2], mixedGeometry[mixedGeometry.length - 1]],
          },
        ],
        boardStation: anyOrig.station as RouteStation,
        alightStation: anyDest.station as RouteStation,
        deepLinkUrl: null,
        isEstimated: true,
        disclaimerText: `แนวสถานีเชื่อมต่อ BTS/MRT จากโครงข่ายสถานี ค่าเวลาและค่าโดยสารเป็นค่าประมาณ | ${disclaimer}`,
        calculatedAt: now,
      });
    }
  }

  // Fallback if both rail options had 0 hops and straightKm > 1.2
  if (options.length === 0) {
    if (btsPath) options.push(btsOpt);
    if (mrtPath) options.push(mrtOpt);
  }

  const recommended = options.length > 0 ? options.reduce((best, option) =>
    option.fareRoundTripThb + option.durationOneWayMin * 2.1 <
    best.fareRoundTripThb + best.durationOneWayMin * 2.1
      ? option
      : best
  ) : null;

  return {
    routeId,
    origin,
    destination,
    straightDistanceKm: straightKm,
    providerSource,
    calculatedAt: now,
    recommendedOptionId: recommended?.id ?? '',
    options,
  };
}
