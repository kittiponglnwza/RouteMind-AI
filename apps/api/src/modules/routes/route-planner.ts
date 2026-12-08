import crypto from 'node:crypto';
import {
  type LocationPoint,
  type RouteOptionRecord,
  type RoutePlanResult,
  type RouteStepDetail,
  haversineDistanceKm,
  round2,
} from '@routemind/shared';
import { type TransitStation, findNearestStation } from '../geolocation/geocoder.js';

function computeBtsHops(a: TransitStation, b: TransitStation): { hops: number; transfers: number } {
  if (a.code === b.code) return { hops: 0, transfers: 0 };
  if (a.line === b.line) {
    return { hops: Math.abs(a.seq - b.seq), transfers: 0 };
  }
  // Transfer via BTS Siam (seq 7 on Sukhumvit, seq 0 on Silom)
  const sukhumvitSiamSeq = 7;
  const silomSiamSeq = 0;
  const distA = a.line === 'sukhumvit' ? Math.abs(a.seq - sukhumvitSiamSeq) : Math.abs(a.seq - silomSiamSeq);
  const distB = b.line === 'sukhumvit' ? Math.abs(b.seq - sukhumvitSiamSeq) : Math.abs(b.seq - silomSiamSeq);
  return { hops: distA + distB, transfers: 1 };
}

function computeBtsFare(hops: number): number {
  if (hops <= 0) return 17;
  const table = [17, 17, 25, 28, 32, 35, 40, 43, 47, 50, 52, 55, 59, 62];
  return hops < table.length ? table[hops] : 62;
}

function computeMrtHopsAndFare(a: TransitStation, b: TransitStation): {
  hops: number;
  transfers: number;
  fare: number;
} {
  if (a.code === b.code) return { hops: 0, transfers: 0, fare: 17 };
  if (a.line === b.line) {
    const rawDiff = Math.abs(a.seq - b.seq);
    const hops = a.line === 'blue' ? Math.min(rawDiff, 28 - rawDiff) : rawDiff;
    const fare = Math.min(45, 17 + Math.round(hops * 2.5));
    return { hops: Math.max(1, hops), transfers: 0, fare };
  }
  // Cross Blue <-> Purple at Tao Poon (BL10 / PP16)
  const distA = a.line === 'blue' ? Math.abs(a.seq - 10) : Math.abs(16 - a.seq);
  const distB = b.line === 'blue' ? Math.abs(b.seq - 10) : Math.abs(16 - b.seq);
  const hops = Math.max(1, distA + distB);
  const fare = Math.min(59, 17 + Math.round(hops * 2.6) + 10);
  return { hops, transfers: 1, fare };
}

function selectBusLines(originDistrict: string | null, destDistrict: string | null): {
  lineLabel: string;
  fareOneWay: number;
  transfers: number;
} {
  const pair = `${originDistrict ?? ''}-${destDistrict ?? ''}`;
  if (/จตุจักร|พญาไท|ราชเทวี|ปทุมวัน/.test(originDistrict ?? '') && /จตุจักร|พญาไท|ราชเทวี|ปทุมวัน/.test(destDistrict ?? '')) {
    return { lineLabel: 'รถเมล์ปรับอากาศ สาย 29 / 34 / 510', fareOneWay: 15, transfers: 0 };
  }
  if (/บางซื่อ/.test(pair)) {
    return { lineLabel: 'รถเมล์ ขสมก. สาย 50 / 97', fareOneWay: 15, transfers: 0 };
  }
  if (/วัฒนา|คลองเตย|บางนา/.test(pair)) {
    return { lineLabel: 'รถเมล์ปรับอากาศ สาย 38 / 511', fareOneWay: 20, transfers: 0 };
  }
  if (/ห้วยขวาง/.test(pair)) {
    return { lineLabel: 'รถเมล์ปรับอากาศ สาย 73 / 136 / 514', fareOneWay: 20, transfers: 1 };
  }
  if (/บางรัก|สาทร/.test(pair)) {
    return { lineLabel: 'รถเมล์ปรับอากาศ สาย 77 / 504', fareOneWay: 20, transfers: 0 };
  }
  return { lineLabel: 'รถเมล์ ขสมก. ต่อสายหลักเข้าเมือง', fareOneWay: 24, transfers: 1 };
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
  destination: LocationPoint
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

  // Optional live Google Maps Routes API enrichment for driving/walking baseline when key is configured
  let providerSource: 'google_routes_api' | 'bangkok_transit_engine' = 'bangkok_transit_engine';
  let liveDriveMin: number | null = null;
  const gmapsKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (gmapsKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': gmapsKey,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } } },
          destination: { location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } } },
          travelMode: 'DRIVE',
        }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as { routes?: Array<{ duration?: string }> };
        const durSec = Number(json.routes?.[0]?.duration?.replace('s', ''));
        if (durSec > 0) {
          liveDriveMin = Math.max(5, Math.round(durSec / 60));
          providerSource = 'google_routes_api';
        }
      }
    } catch {
      // Fallback cleanly to Bangkok Transit Engine
    }
  }

  const disclaimer =
    'ค่าโดยสารและเวลาเดินทางอาจเปลี่ยนแปลงตามช่วงเวลาเร่งด่วน สภาพการจราจร และโปรโมชันของผู้ให้บริการ';

  // 1. BTS Option
  const btsOrig = findNearestStation(origin.latitude, origin.longitude, 'bts');
  const btsDest = findNearestStation(destination.latitude, destination.longitude, 'bts');
  const btsCalc = computeBtsHops(btsOrig.station, btsDest.station);
  const btsBaseFare = computeBtsFare(btsCalc.hops);
  const btsFeederIn = buildFeederStep(`BTS ${btsOrig.station.nameTh}`, btsOrig.distanceKm, true);
  const btsFeederOut = buildFeederStep(`BTS ${btsDest.station.nameTh}`, btsDest.distanceKm, false);
  const btsRailMin = Math.max(3, Math.round(btsCalc.hops * 2.2) + 4 + btsCalc.transfers * 4);
  const btsOneWayFare = btsBaseFare + btsFeederIn.extraFare + btsFeederOut.extraFare;
  const btsOneWayMin = btsRailMin + btsFeederIn.extraMin + btsFeederOut.extraMin;
  const btsOpt: RouteOptionRecord = {
    id: `opt-bts-${crypto.randomUUID().slice(0, 8)}`,
    routeId,
    mode: 'bts',
    summaryLabel: `BTS ${btsOrig.station.nameTh} → BTS ${btsDest.station.nameTh}${btsCalc.transfers > 0 ? ' (เปลี่ยนสายที่สยาม)' : ''}`,
    originStop: `BTS ${btsOrig.station.nameTh}`,
    destinationStop: `BTS ${btsDest.station.nameTh}`,
    stationOrStopCount: btsCalc.hops,
    transfersCount: btsCalc.transfers + (btsFeederIn.extraFare > 0 ? 1 : 0) + (btsFeederOut.extraFare > 0 ? 1 : 0),
    distanceKm: round2(Math.max(straightKm * 1.22, btsCalc.hops * 1.05)),
    durationOneWayMin: btsOneWayMin,
    fareOneWayThb: btsOneWayFare,
    fareRoundTripThb: btsOneWayFare * 2,
    steps: [
      btsFeederIn.step,
      {
        instruction: `ขึ้นรถไฟฟ้า BTS จากสถานี${btsOrig.station.nameTh} ไปยังสถานี${btsDest.station.nameTh} (${btsCalc.hops} สถานี)`,
        mode: 'bts',
        durationMin: btsRailMin,
        distanceKm: round2(Math.max(1, btsCalc.hops * 1.05)),
        fareThb: btsBaseFare,
        lineName: 'BTS Skytrain',
      },
      btsFeederOut.step,
    ],
    deepLinkUrl: null,
    isEstimated: false,
    disclaimerText: `อ้างอิงโครงสร้างอัตราค่าโดยสารรถไฟฟ้า BTS | ${disclaimer}`,
    calculatedAt: now,
  };

  // 2. MRT Option
  const mrtOrig = findNearestStation(origin.latitude, origin.longitude, 'mrt');
  const mrtDest = findNearestStation(destination.latitude, destination.longitude, 'mrt');
  const mrtCalc = computeMrtHopsAndFare(mrtOrig.station, mrtDest.station);
  const mrtFeederIn = buildFeederStep(`MRT ${mrtOrig.station.nameTh}`, mrtOrig.distanceKm, true);
  const mrtFeederOut = buildFeederStep(`MRT ${mrtDest.station.nameTh}`, mrtDest.distanceKm, false);
  const mrtRailMin = Math.max(3, Math.round(mrtCalc.hops * 2.3) + 4 + mrtCalc.transfers * 5);
  const mrtOneWayFare = mrtCalc.fare + mrtFeederIn.extraFare + mrtFeederOut.extraFare;
  const mrtOneWayMin = mrtRailMin + mrtFeederIn.extraMin + mrtFeederOut.extraMin;
  const mrtOpt: RouteOptionRecord = {
    id: `opt-mrt-${crypto.randomUUID().slice(0, 8)}`,
    routeId,
    mode: 'mrt',
    summaryLabel: `MRT ${mrtOrig.station.nameTh} → MRT ${mrtDest.station.nameTh}${mrtCalc.transfers > 0 ? ' (เปลี่ยนสายที่เตาปูน)' : ''}`,
    originStop: `MRT ${mrtOrig.station.nameTh}`,
    destinationStop: `MRT ${mrtDest.station.nameTh}`,
    stationOrStopCount: mrtCalc.hops,
    transfersCount: mrtCalc.transfers + (mrtFeederIn.extraFare > 0 ? 1 : 0) + (mrtFeederOut.extraFare > 0 ? 1 : 0),
    distanceKm: round2(Math.max(straightKm * 1.25, mrtCalc.hops * 1.1)),
    durationOneWayMin: mrtOneWayMin,
    fareOneWayThb: mrtOneWayFare,
    fareRoundTripThb: mrtOneWayFare * 2,
    steps: [
      mrtFeederIn.step,
      {
        instruction: `ขึ้นรถไฟฟ้า MRT จากสถานี${mrtOrig.station.nameTh} ไปยังสถานี${mrtDest.station.nameTh} (${mrtCalc.hops} สถานี)`,
        mode: 'mrt',
        durationMin: mrtRailMin,
        distanceKm: round2(Math.max(1, mrtCalc.hops * 1.1)),
        fareThb: mrtCalc.fare,
        lineName: 'MRT Metro',
      },
      mrtFeederOut.step,
    ],
    deepLinkUrl: null,
    isEstimated: false,
    disclaimerText: `อ้างอิงโครงสร้างอัตราค่าโดยสารรถไฟฟ้า MRT | ${disclaimer}`,
    calculatedAt: now,
  };

  // 3. Bus (รถเมล์ ขสมก.) Option
  const busInfo = selectBusLines(origin.district, destination.district);
  const busRoadKm = round2(Math.max(0.8, straightKm * 1.35));
  const busMin = Math.max(10, Math.round((busRoadKm / 14.5) * 60) + 8 + busInfo.transfers * 7);
  const busStops = Math.max(2, Math.round(busRoadKm * 2.1));
  const busOpt: RouteOptionRecord = {
    id: `opt-bus-${crypto.randomUUID().slice(0, 8)}`,
    routeId,
    mode: 'bus',
    summaryLabel: busInfo.lineLabel,
    originStop: `ป้ายใกล้ ${origin.label}`,
    destinationStop: `ป้ายใกล้ ${destination.label}`,
    stationOrStopCount: busStops,
    transfersCount: busInfo.transfers,
    distanceKm: busRoadKm,
    durationOneWayMin: busMin,
    fareOneWayThb: busInfo.fareOneWay,
    fareRoundTripThb: busInfo.fareOneWay * 2,
    steps: [
      {
        instruction: `เดินไปยังป้ายรถโดยสารประจำทางใกล้ ${origin.label}`,
        mode: 'walk',
        durationMin: 3,
        distanceKm: 0.25,
        fareThb: 0,
      },
      {
        instruction: `นั่ง ${busInfo.lineLabel} (${busStops} ป้าย)`,
        mode: 'bus',
        durationMin: busMin - 6,
        distanceKm: round2(Math.max(0.5, busRoadKm - 0.5)),
        fareThb: busInfo.fareOneWay,
        lineName: busInfo.lineLabel,
      },
      {
        instruction: `เดินจากป้ายรถเมล์ไปยัง ${destination.label}`,
        mode: 'walk',
        durationMin: 3,
        distanceKm: 0.25,
        fareThb: 0,
      },
    ],
    deepLinkUrl: null,
    isEstimated: true,
    disclaimerText: `เวลาเดินรถเมล์ขึ้นอยู่กับสภาพการจราจรบนถนนหลัก | ${disclaimer}`,
    calculatedAt: now,
  };

  // 4. Grab Option (with Official Booking Deep Link)
  const grabRoadKm = round2(Math.max(0.6, straightKm * 1.32));
  const grabMin = liveDriveMin ?? Math.max(6, Math.round((grabRoadKm / 24) * 60) + 4);
  const grabFareOneWay = Math.max(35, Math.round(25 + grabRoadKm * 9.5 + grabMin * 0.8));
  const grabDeepLink = `grab://open?screenType=BOOKING&pickUpLatitude=${origin.latitude}&pickUpLongitude=${origin.longitude}&dropOffLatitude=${destination.latitude}&dropOffLongitude=${destination.longitude}`;
  const grabOpt: RouteOptionRecord = {
    id: `opt-grab-${crypto.randomUUID().slice(0, 8)}`,
    routeId,
    mode: 'grab',
    summaryLabel: `GrabBike / JustGrab (${grabRoadKm} กม.)`,
    originStop: origin.label,
    destinationStop: destination.label,
    stationOrStopCount: 1,
    transfersCount: 0,
    distanceKm: grabRoadKm,
    durationOneWayMin: grabMin,
    fareOneWayThb: grabFareOneWay,
    fareRoundTripThb: grabFareOneWay * 2,
    steps: [
      {
        instruction: `เรียกรถผ่านแอป Grab จาก ${origin.label} ไปยัง ${destination.label}`,
        mode: 'grab',
        durationMin: grabMin,
        distanceKm: grabRoadKm,
        fareThb: grabFareOneWay,
        lineName: 'Grab On-Demand',
      },
    ],
    deepLinkUrl: grabDeepLink,
    isEstimated: true,
    disclaimerText:
      'ราคาประมาณการเบื้องต้นเท่านั้น กรุณาตรวจสอบราคาเสนอจริงแบบเรียลไทม์ในแอป Grab ผ่านปุ่ม Deep Link',
    calculatedAt: now,
  };

  // 5. Walking Option
  const walkKm = round2(Math.max(0.1, straightKm * 1.24));
  const walkMin = Math.max(2, Math.round((walkKm / 4.8) * 60));
  const walkOpt: RouteOptionRecord = {
    id: `opt-walk-${crypto.randomUUID().slice(0, 8)}`,
    routeId,
    mode: 'walk',
    summaryLabel: `เดินเท้า (${walkKm} กม.)`,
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
        instruction: `เดินเท้าตามทางเท้าจาก ${origin.label} ไปยัง ${destination.label}`,
        mode: 'walk',
        durationMin: walkMin,
        distanceKm: walkKm,
        fareThb: 0,
      },
    ],
    deepLinkUrl: null,
    isEstimated: false,
    disclaimerText: 'ระยะเวลาเดินเท้าคำนวณที่ความเร็วเฉลี่ย 4.8 กม./ชม.',
    calculatedAt: now,
  };

  const options = [btsOpt, mrtOpt, busOpt, grabOpt, walkOpt];

  // Select best recommended option balancing round-trip cost and commute time
  let recommended = btsOpt;
  if (walkKm <= 0.95) {
    recommended = walkOpt;
  } else {
    let lowestFriction = Number.POSITIVE_INFINITY;
    for (const opt of options) {
      // Disfavor walking long distances (> 2.2 km) in Bangkok heat
      const walkPenalty = opt.mode === 'walk' && walkKm > 2.2 ? 500 : 0;
      const friction = opt.fareRoundTripThb + opt.durationOneWayMin * 2.1 + walkPenalty;
      if (friction < lowestFriction) {
        lowestFriction = friction;
        recommended = opt;
      }
    }
  }

  return {
    routeId,
    origin,
    destination,
    straightDistanceKm: straightKm,
    providerSource,
    calculatedAt: now,
    recommendedOptionId: recommended.id,
    options,
  };
}
