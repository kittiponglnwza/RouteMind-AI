import { haversineDistanceKm } from '@routemind/shared';
import { BANGKOK_STATIONS, type TransitStation } from './geocoder.js';

export { BANGKOK_STATIONS };

export interface NearestStation {
  station: TransitStation;
  distanceKm: number;
}

export interface RailPath {
  stations: TransitStation[];
  transfers: number;
  distanceKm: number;
}

export function findNearestStations(
  latitude: number,
  longitude: number,
  count = 5
): NearestStation[] {
  return BANGKOK_STATIONS
    .map((station) => ({
      station,
      distanceKm: haversineDistanceKm(latitude, longitude, station.latitude, station.longitude),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, Math.max(0, count));
}

type RailEdge = { to: string; distanceKm: number };

function buildRailGraph(): Map<string, RailEdge[]> {
  const graph = new Map(BANGKOK_STATIONS.map((station) => [station.code, [] as RailEdge[]]));
  const addEdge = (from: TransitStation, to: TransitStation, extraKm = 0) => {
    const distanceKm = haversineDistanceKm(from.latitude, from.longitude, to.latitude, to.longitude) + extraKm;
    graph.get(from.code)?.push({ to: to.code, distanceKm });
    graph.get(to.code)?.push({ to: from.code, distanceKm });
  };

  const lines = new Map<string, TransitStation[]>();
  for (const station of BANGKOK_STATIONS) {
    const key = `${station.system}:${station.line}`;
    lines.set(key, [...(lines.get(key) ?? []), station]);
  }
  for (const [key, stations] of lines.entries()) {
    stations.sort((a, b) => a.seq - b.seq);
    for (let i = 1; i < stations.length; i++) {
      // Silom line splits at BTS-CEN: BTS-W1 (seq -1) <-> BTS-CEN <-> BTS-S1 (seq 1).
      // Never link BTS-W1 directly to BTS-S1 bypassing Siam.
      if (key === 'bts:silom' && stations[i - 1].code === 'BTS-W1' && stations[i].code === 'BTS-S1') {
        continue;
      }
      addEdge(stations[i - 1], stations[i]);
    }
  }

  // Paid-area / direct interchange links across Bangkok BTS & MRT lines.
  const interchanges: Array<[string, string]> = [
    ['BTS-CEN', 'BTS-W1'],
    ['BTS-CEN', 'BTS-S1'],
    ['BTS-N8', 'MRT-BL13'],
    ['BTS-N9', 'MRT-BL14'],
    ['BTS-E4', 'MRT-BL22'],
    ['BTS-S2', 'MRT-BL26'],
    ['MRT-BL10', 'MRT-PP16'],
  ];
  for (const [aCode, bCode] of interchanges) {
    const a = BANGKOK_STATIONS.find((station) => station.code === aCode);
    const b = BANGKOK_STATIONS.find((station) => station.code === bCode);
    if (a && b) addEdge(a, b, 0.12);
  }
  return graph;
}

const RAIL_GRAPH = buildRailGraph();

export function findShortestRailPath(
  originCode: string,
  destinationCode: string,
  system?: 'bts' | 'mrt'
): RailPath | null {
  const origin = BANGKOK_STATIONS.find((station) => station.code === originCode);
  const destination = BANGKOK_STATIONS.find((station) => station.code === destinationCode);
  if (!origin || !destination || (system && (origin.system !== system || destination.system !== system))) {
    return null;
  }
  if (originCode === destinationCode) return { stations: [origin], transfers: 0, distanceKm: 0 };

  const distances = new Map<string, number>([[originCode, 0]]);
  const previous = new Map<string, string>();
  const pending = new Set(RAIL_GRAPH.keys());
  while (pending.size > 0) {
    let current: string | undefined;
    let currentDistance = Number.POSITIVE_INFINITY;
    for (const code of pending) {
      const distance = distances.get(code) ?? Number.POSITIVE_INFINITY;
      if (distance < currentDistance) {
        current = code;
        currentDistance = distance;
      }
    }
    if (!current || currentDistance === Number.POSITIVE_INFINITY) break;
    if (current === destinationCode) break;
    pending.delete(current);

    for (const edge of RAIL_GRAPH.get(current) ?? []) {
      if (!pending.has(edge.to)) continue;
      const nextStation = BANGKOK_STATIONS.find((station) => station.code === edge.to);
      if (system && nextStation?.system !== system) continue;
      const candidate = currentDistance + edge.distanceKm;
      if (candidate < (distances.get(edge.to) ?? Number.POSITIVE_INFINITY)) {
        distances.set(edge.to, candidate);
        previous.set(edge.to, current);
      }
    }
  }

  if (!distances.has(destinationCode)) return null;
  const codes = [destinationCode];
  while (codes[0] !== originCode) {
    const parent = previous.get(codes[0]);
    if (!parent) return null;
    codes.unshift(parent);
  }
  const stations = codes
    .map((code) => BANGKOK_STATIONS.find((station) => station.code === code))
    .filter((station): station is TransitStation => Boolean(station));
  let transfers = 0;
  for (let i = 1; i < stations.length; i++) {
    if (stations[i].system !== stations[i - 1].system || stations[i].line !== stations[i - 1].line) {
      transfers++;
    }
  }
  return {
    stations,
    transfers,
    distanceKm: Math.round((distances.get(destinationCode)! + Number.EPSILON) * 100) / 100,
  };
}
