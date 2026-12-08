import type { LocationPoint } from '@routemind/shared';
import { findNearestStation, resolveBangkokLocation } from './geocoder.js';

interface GoogleGeocodeResponse {
  status?: string;
  results?: Array<{
    formatted_address?: string;
    geometry?: {
      location?: { lat?: number; lng?: number };
      location_type?: string;
    };
    address_components?: Array<{ long_name: string; types: string[] }>;
  }>;
}

function component(
  components: Array<{ long_name: string; types: string[] }> | undefined,
  ...types: string[]
): string | null {
  return components?.find((entry) => types.some((type) => entry.types.includes(type)))?.long_name ?? null;
}

export async function geocodeBangkokLocation(
  queryText: string | null | undefined
): Promise<LocationPoint | null> {
  if (!queryText?.trim()) return null;
  const query = queryText.trim();
  if (/ออนไลน์|work\s*from\s*home|\bwfh\b/i.test(query)) return null;
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return resolveBangkokLocation(query);

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', query);
    url.searchParams.set('components', 'country:TH');
    url.searchParams.set('language', 'th');
    url.searchParams.set('key', apiKey);
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return resolveBangkokLocation(query);
    const payload = (await response.json()) as GoogleGeocodeResponse;
    if (payload.status !== 'OK') return resolveBangkokLocation(query);
    const match = payload.results?.[0];
    if (!match) return resolveBangkokLocation(query);
    const latitude = match?.geometry?.location?.lat;
    const longitude = match?.geometry?.location?.lng;
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return resolveBangkokLocation(query);
    }

    const province = component(match.address_components, 'administrative_area_level_1');
    const locality = component(
      match.address_components,
      'locality',
      'administrative_area_level_2',
      'sublocality'
    );
    const district = component(match.address_components, 'sublocality_level_1', 'sublocality');
    const isBangkokMetro = /กรุงเทพ|bangkok|นนทบุรี|nonthaburi|สมุทรปราการ|samut prakan/i.test(
      `${province ?? ''} ${locality ?? ''} ${match.formatted_address ?? ''}`
    );
    if (!isBangkokMetro) return resolveBangkokLocation(query);

    const nearest = findNearestStation(latitude, longitude);
    return {
      id: `geo-${latitude.toFixed(5)}-${longitude.toFixed(5)}`,
      label: match.formatted_address ?? query,
      addressText: match.formatted_address ?? query,
      district,
      province: province ?? 'กรุงเทพมหานคร',
      latitude,
      longitude,
      geocodeConfidence:
        match.geometry?.location_type === 'ROOFTOP' ||
        match.geometry?.location_type === 'RANGE_INTERPOLATED'
          ? 'exact'
          : 'approximate',
      nearestStationCode: nearest.distanceKm <= 20 ? nearest.station.code : null,
    };
  } catch {
    return resolveBangkokLocation(query);
  }
}
