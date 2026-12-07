import apiClient, { extractData, type ApiError } from './apiClient';
import type { FarmLocation, FarmStatus } from './farmsService';

/**
 * Land parcels (dash-api /api/land) and the farm map (/api/map/farms).
 * Types mirror dash-api src/routes/land.ts, src/routes/map.ts,
 * src/services/landRegistry.ts and parseUpi in src/services/rwandaGeo.ts.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

/** GeoJSON Polygon, [lng, lat] order, first ring closed. */
export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

/** A UPI decoded from its codes. */
export interface ParsedUpi {
  /** e.g. 5/01/02/03/1234 */
  normalized: string;
  province_code: number;
  district_code: number;
  sector_code: number;
  cell_code: number;
  parcel_number: number;
  unit: number | null;
  province: string | null;
  district: string | null;
}

export interface RegistryParcel {
  upi: string;
  area_sqm: number | null;
  land_use: string | null;
  tenure: string | null;
  /** Farmers get `{ name: 'hidden' }` per owner. */
  owners: { name: string; national_id?: string | null }[];
  geometry: GeoJsonPolygon | null;
}

/** National land registry lookup. 'disabled' until the NLA connector is configured. */
export type RegistryLookup =
  | { status: 'disabled' }
  | { status: 'found'; parcel: RegistryParcel }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

export type LandCheckCode =
  | 'point_outside_boundary'
  | 'area_mismatch'
  | 'outside_rwanda'
  | 'outside_recorded_area'
  | 'upi_elsewhere'
  | 'upi_without_boundary'
  | 'not_on_map'
  | 'overlap';

export interface LandCheck {
  code: LandCheckCode;
  message: string;
}

export interface LandStatus {
  registry_enabled: boolean;
}

/** GET /land/upi. Farmers see only whether each farm using the UPI is their own. */
export interface UpiCheck {
  valid: true;
  parsed: ParsedUpi;
  in_use_by: Array<{ id: string; farmName: string; farmer_id: string } | { id: string | null; own: boolean }>;
  registry: RegistryLookup;
}

/** Land view of a farm. */
export interface FarmLand {
  farm_id: string;
  farm_name: string;
  farmer_name: string;
  location: FarmLocation;
  latitude: number | null;
  longitude: number | null;
  upi: string | null;
  upi_info: ParsedUpi | null;
  parcel_area_sqm: number | null;
  parcel_area_ha: number | null;
  land_use: string | null;
  land_tenure: string | null;
  parcel_boundary: GeoJsonPolygon | null;
  /** 'manual' | 'map' | 'registry' */
  land_source: string | null;
  land_verified_at: Timestamp | null;
}

export interface FarmLandDetails extends FarmLand {
  checks: LandCheck[];
}

export interface SavedFarmLand extends FarmLand {
  warnings: string[];
  checks: LandCheck[];
}

export interface VerifiedFarmLand extends FarmLand {
  registry_status: RegistryLookup['status'];
}

/** Body of PUT /land/farms/:farmId. Changing land data clears the verification stamp. */
export interface FarmLandInput {
  upi?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  parcel_boundary?: GeoJsonPolygon | null;
  parcel_area_sqm?: number | string | null;
  land_use?: string | null;
  land_tenure?: string | null;
}

export interface FarmMapFilters {
  province?: string | null;
  district?: string | null;
  variety?: string | null;
  status?: string | null;
  has_upi?: string | null;
  verified?: string | null;
  /** 'true' adds parcel polygons as extra features (kind: 'parcel'). */
  boundaries?: string | null;
}

export interface FarmMapProperties {
  id: string;
  farm_name: string;
  farmer_name: string;
  farmer_id: string;
  /** Staff only. */
  farmer_phone?: string | null;
  province: string | null;
  district: string | null;
  sector: string | null;
  village: string | null;
  tree_count: number;
  farm_size_ha: number;
  varieties: string[];
  status: FarmStatus;
  organic_certified: boolean;
  upi: string | null;
  parcel_area_sqm: number | null;
  land_verified: boolean;
  harvest_lots: number;
  /** Set on the boundary feature of a farm. */
  kind?: 'parcel';
}

export interface FarmMapFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] } | GeoJsonPolygon;
  properties: FarmMapProperties;
}

export interface FarmMap {
  type: 'FeatureCollection';
  features: FarmMapFeature[];
  meta: {
    total_farms: number;
    mapped: number;
    missing_location: number;
    total_trees: number;
    with_upi: number;
    verified: number;
  };
}

/** Editor ring: [lat, lng] corners, open (no repeated last point). */
export type LatLngRing = [number, number][];

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

/** Rwanda UPI shape: province/district/sector/cell/parcel (+ optional -unit). */
export const UPI_PATTERN = /^\s*\d\s*[/\\]\s*\d{1,2}\s*[/\\]\s*\d{1,2}\s*[/\\]\s*\d{1,2}\s*[/\\]\s*\d{1,7}(-\d{1,4})?\s*$/;
export const looksLikeUpi = (value: string | null | undefined): boolean => UPI_PATTERN.test(String(value || ''));

export async function getLandRegistryStatus(): Promise<LandStatus> {
  try {
    return extractData<LandStatus>(await apiClient.get('/land/status'));
  } catch {
    return { registry_enabled: false };
  }
}

export async function checkUpi(upi: string): Promise<UpiCheck> {
  if (!looksLikeUpi(upi)) throw new Error('Use the format province/district/sector/cell/parcel, e.g. 5/01/02/03/1234');
  try {
    return extractData<UpiCheck>(await apiClient.get('/land/upi', { params: { upi: upi.trim() } }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Could not check this UPI'));
  }
}

export async function getFarmLand(farmId: string): Promise<FarmLandDetails> {
  try {
    return extractData<FarmLandDetails>(await apiClient.get(`/land/farms/${farmId}`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load land details'));
  }
}

export async function saveFarmLand(farmId: string, payload: FarmLandInput): Promise<SavedFarmLand> {
  try {
    return extractData<SavedFarmLand>(await apiClient.put(`/land/farms/${farmId}`, payload));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to save land details'));
  }
}

export async function verifyFarmLand(farmId: string): Promise<VerifiedFarmLand> {
  try {
    return extractData<VerifiedFarmLand>(await apiClient.post(`/land/farms/${farmId}/verify`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to verify land details'));
  }
}

export async function getFarmMap(filters: FarmMapFilters = {}): Promise<FarmMap> {
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '' && v !== undefined && v !== null));
  try {
    return extractData<FarmMap>(await apiClient.get('/map/farms', { params }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load the farm map'));
  }
}

/** m² → readable hectares */
export const formatArea = (sqm: number | null | undefined): string =>
  sqm ? `${(sqm / 10000).toLocaleString(undefined, { maximumFractionDigits: 3 })} ha` : '—';

/**
 * RwaSIS (Rwanda Soil Information System, RAB) shows the parcel of a UPI on a
 * map. It has no API for other systems, so we only link to it: the user looks
 * the UPI up there and traces the same shape on our map.
 */
export const RWASIS_PORTAL_URL: string = import.meta.env?.VITE_RWASIS_PORTAL_URL || 'https://rwasis.rab.gov.rw/portal';

/** The parts of a GeoJSON object (of any type) that largestRing walks. Coordinates are checked before use. */
interface GeoObject {
  type?: string;
  features?: GeoObject[];
  geometry?: GeoObject;
  geometries?: GeoObject[];
  coordinates?: unknown[][];
}

/** Largest polygon ring ([[lng,lat],…]) in a GeoJSON object of any shape. */
function largestRing(geo: string | GeoObject): number[][] | null {
  const rings: unknown[] = [];
  const walk = (g: GeoObject | null | undefined) => {
    if (!g) return;
    if (g.type === 'FeatureCollection') g.features?.forEach((f) => walk(f));
    else if (g.type === 'Feature') walk(g.geometry);
    else if (g.type === 'GeometryCollection') g.geometries?.forEach(walk);
    else if (g.type === 'Polygon') rings.push(g.coordinates?.[0]);
    else if (g.type === 'MultiPolygon') g.coordinates?.forEach((p) => rings.push(p?.[0]));
    else if (g.type === 'LineString' && (g.coordinates?.length ?? 0) >= 3) rings.push(g.coordinates); // a walked track
  };
  walk(typeof geo === 'string' ? (JSON.parse(geo) as GeoObject) : geo);
  const valid = rings.filter(
    (r): r is number[][] => Array.isArray(r) && r.length >= 3 && r.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]))
  );
  if (!valid.length) return null;
  const size = (r: number[][]) => {
    const xs = r.map((p) => p[0]);
    const ys = r.map((p) => p[1]);
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  };
  return valid.sort((a, b) => size(b) - size(a))[0];
}

/** KML (Google Earth, phone GPS apps) → [[lng,lat],…] of its largest polygon or track. */
function kmlRing(text: string): number[][] | null {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  // textContent of an element is never null; `?? ''` only satisfies the DOM typings.
  const blocks = [...doc.getElementsByTagName('coordinates')].map((n) =>
    (n.textContent ?? '').trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
  );
  return largestRing({ type: 'GeometryCollection', geometries: blocks.map((c) => ({ type: 'LineString', coordinates: c })) });
}

/**
 * Read a boundary file (.geojson/.json or .kml) → editor ring [[lat,lng],…]
 * (open, no repeated last point). Throws with a readable message.
 */
export async function readBoundaryFile(file: File): Promise<LatLngRing> {
  const text = await file.text();
  let ring: number[][] | null;
  try {
    ring = /\.kml$/i.test(file.name) || text.trimStart().startsWith('<') ? kmlRing(text) : largestRing(text);
  } catch {
    throw new Error('Could not read this file. Use a GeoJSON (.geojson/.json) or KML (.kml) file.');
  }
  if (!ring) throw new Error('No polygon or track found in this file.');
  let pts: LatLngRing = ring.map(([lng, lat]): [number, number] => [lat, lng]);
  const [f, l] = [pts[0], pts[pts.length - 1]];
  if (f[0] === l[0] && f[1] === l[1]) pts = pts.slice(0, -1);
  if (pts.some(([lat, lng]) => lat < -2.95 || lat > -1.0 || lng < 28.8 || lng > 30.95)) {
    throw new Error('The shape in this file is not in Rwanda (check that it uses longitude/latitude, WGS84).');
  }
  // Keep the editor responsive: thin very dense GPS tracks to ≤ 200 corners.
  if (pts.length > 200) {
    const step = Math.ceil(pts.length / 200);
    pts = pts.filter((_, i) => i % step === 0);
  }
  return pts;
}
