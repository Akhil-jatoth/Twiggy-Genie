export interface GeoPoint {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers using the Haversine formula.
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Estimates urban delivery travel time in minutes from distance in km.
 * Assumes ~20 km/h average city scooter speed (3 min/km) + 3 min pickup/handoff,
 * minimum 5 minutes.
 */
export function estimateTravelMinutes(distanceKm: number): number {
  const safeKm = Math.max(0, distanceKm);
  return Math.max(5, Math.round(safeKm * 3 + 3));
}

/**
 * Delivery ETA = prep_minutes + travel time from restaurant lat/lng to user address.
 */
export function calculateEtaMinutes(prepMinutes: number, distanceKm: number): number {
  return Math.max(1, Math.round(prepMinutes) + estimateTravelMinutes(distanceKm));
}
