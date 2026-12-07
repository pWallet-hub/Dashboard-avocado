import type { GeoJsonPolygon, LatLngRing } from '../../services/landService';

/** Geodesic area of a [lat,lng] ring in m² (same formula as the API). */
// Takes plain number[][] too, so callers with untyped [lat, lng] arrays need no cast.
export function areaSqm(latlngs: number[][]): number {
  if (latlngs.length < 3) return 0;
  const R = 6378137;
  const rad = (d: number) => (d * Math.PI) / 180;
  let a = 0;
  for (let i = 0; i < latlngs.length; i++) {
    const [lat1, lng1] = latlngs[i];
    const [lat2, lng2] = latlngs[(i + 1) % latlngs.length];
    a += rad(lng2 - lng1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
  }
  return Math.abs((a * R * R) / 2);
}

/** GeoJSON Polygon ([lng,lat], closed) ⇄ editor ring ([lat,lng], open). */
export const ringToGeoJson = (ring: number[][]): GeoJsonPolygon | null =>
  ring.length >= 3 ? { type: 'Polygon', coordinates: [[...ring.map(([lat, lng]) => [lng, lat]), [ring[0][1], ring[0][0]]]] } : null;

export const geoJsonToRing = (polygon: { coordinates?: number[][][] } | null | undefined): LatLngRing => {
  const coords = polygon?.coordinates?.[0];
  if (!Array.isArray(coords) || coords.length < 4) return [];
  return coords.slice(0, -1).map(([lng, lat]): [number, number] => [lat, lng]);
};
