export interface Point {
  lat: number;
  lng: number;
}

export const CITIES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
} as const satisfies Record<string, Point>;

export type City = keyof typeof CITIES;
export const CITY_NAMES = Object.keys(CITIES) as [City, ...City[]];

const ROAD_FACTOR = 1.3; // roads are longer than a straight line
const SPEED_KMPH = 25; // average two-wheeler speed in city traffic
/** Farthest straight-line distance we deliver. Covers a whole city, never two. */
export const MAX_DELIVERY_KM = 30;

export function distanceKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function travelMinutes(from: Point, to: Point): number {
  return Math.ceil(((distanceKm(from, to) * ROAD_FACTOR) / SPEED_KMPH) * 60);
}
