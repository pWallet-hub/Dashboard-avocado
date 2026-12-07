import apiClient, { extractData, type ApiError } from './apiClient';
import type { Page } from './farmsService';

/**
 * Facility directory, nearby services and OpenStreetMap import (dash-api /api/facilities).
 * Types mirror dash-api src/routes/facilities.ts, src/services/osmFacilities.ts and the Facility model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export const FACILITY_TYPES = [
  { value: 'market', label: 'Market', plural: 'Markets' },
  { value: 'collection_center', label: 'Collection centre', plural: 'Collection centres' },
  { value: 'cold_storage', label: 'Cold storage', plural: 'Cold storage' },
  { value: 'packhouse', label: 'Pack house', plural: 'Pack houses' },
  { value: 'processing_plant', label: 'Processing plant', plural: 'Processing plants' },
  { value: 'airport', label: 'Airport', plural: 'Airports' },
  { value: 'nursery', label: 'Seedling nursery', plural: 'Seedling nurseries' },
  { value: 'demo_farm', label: 'Demonstration farm', plural: 'Demonstration farms' },
  { value: 'input_supplier', label: 'Input supplier', plural: 'Input suppliers' },
  { value: 'sacco_bank', label: 'SACCO / bank', plural: 'SACCOs & banks' },
  { value: 'government_office', label: 'Government / RAB office', plural: 'Government & RAB offices' },
  { value: 'other', label: 'Other', plural: 'Other places' },
] as const;

export type FacilityType = (typeof FACILITY_TYPES)[number]['value'];

export interface Facility {
  id: string;
  name: string;
  type: FacilityType;
  description: string | null;
  province: string;
  district: string;
  sector: string | null;
  latitude: number;
  longitude: number;
  contact_name: string | null;
  contact_phone: string | null;
  opening_hours: string | null;
  active: boolean;
  /** 'manual' | 'osm' (OpenStreetMap, attribution required) */
  source: string;
  /** e.g. 'osm:node/123456' */
  external_id: string | null;
  created_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** Body of create / update. The API derives the province from the district. */
export interface FacilityInput {
  name?: string;
  type?: FacilityType;
  district?: string;
  province?: string;
  latitude?: number | string;
  longitude?: number | string;
  active?: boolean | string;
  description?: string | null;
  sector?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  opening_hours?: string | null;
}

export interface FacilityFilters {
  type?: string;
  district?: string;
  province?: string;
  active?: string | boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface NearbyParams {
  lat?: number | string | null;
  lng?: number | string | null;
  farm_id?: string | null;
  district?: string | null;
  /** Comma-separated facility types. */
  types?: string | null;
  /** Per group, default 5, max 20. */
  limit?: number | null;
}

/** Where "near" was measured from. */
export interface NearbyOrigin {
  lat: number;
  lng: number;
  source: 'query' | 'farm_gps' | 'district_centre';
  label: string;
  district: string | null;
  sector: string | null;
}

export interface NearbyAgent {
  id: string;
  full_name: string;
  phone: string | null;
  district: string | null;
  sector: string | null;
  specialization: string | null;
  profile_image: string | null;
  covers_your_district: boolean;
  covers_your_sector: boolean;
  distance_km: number;
  /** Measured to the district centre. */
  distance_approx: true;
}

export interface NearbyShop {
  id: string;
  name: string;
  description: string | null;
  district: string;
  province: string | null;
  phone: string | null;
  distance_km: number;
  distance_approx: true;
}

export interface NearbyFacility extends Facility {
  distance_km: number;
  distance_approx: false;
  /** Markets only: average avocado farm-gate price (RWF/kg) in the district over 60 days. */
  farm_gate_price_60d?: number | null;
}

export interface Nearby {
  origin: NearbyOrigin;
  agents: NearbyAgent[];
  shops: NearbyShop[];
  /** Nearest first, per facility type. */
  facilities: Partial<Record<FacilityType, NearbyFacility[]>>;
  facility_types: FacilityType[];
}

export interface OsmCandidate {
  external_id: string;
  name: string;
  type: FacilityType;
  latitude: number;
  longitude: number;
  province: string | null;
  district: string | null;
  sector: string | null;
  contact_phone: string | null;
  opening_hours: string | null;
  description: string | null;
  already_in_directory: { id: string; name: string } | null;
}

export interface OsmSearchResult {
  items: OsmCandidate[];
  total: number;
  /** Results not yet in the directory. */
  new: number;
  attribution: string;
}

export interface OsmImportResult {
  created: number;
  skipped_already_imported: number;
  errors: string[];
  attribution: string;
}

export const facilityTypeLabel = (t: string | null | undefined): string =>
  FACILITY_TYPES.find((x) => x.value === t)?.label || t || 'Place';

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};
const cleanParams = (params: object = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** Agents, shops and facilities closest to the farm (or to { lat, lng }). */
export async function getNearby(params: NearbyParams = {}): Promise<Nearby> {
  try {
    const response = await apiClient.get('/facilities/nearby', { params: cleanParams(params) });
    return extractData<Nearby>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load nearby services'));
  }
}

export async function listFacilities(filters: FacilityFilters = {}): Promise<Page<Facility>> {
  try {
    const response = await apiClient.get('/facilities', { params: cleanParams(filters) });
    const body = response.data || {};
    return {
      data: Array.isArray(body.data) ? body.data : [],
      pagination: body.meta?.pagination || { page: 1, totalPages: 1, total: 0 },
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load facilities'));
  }
}

export async function saveFacility(id: string | null | undefined, payload: FacilityInput): Promise<Facility> {
  try {
    const response = id ? await apiClient.put(`/facilities/${id}`, payload) : await apiClient.post('/facilities', payload);
    return extractData<Facility>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to save facility'));
  }
}

export async function deleteFacility(id: string): Promise<null> {
  try {
    const response = await apiClient.delete(`/facilities/${id}`);
    return extractData<null>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to delete facility'));
  }
}

/** Google Maps directions link to a point (opens the maps app on phones). */
export const directionsUrl = (lat: number | string, lng: number | string): string =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

/** Browser GPS as a promise of { lat, lng }. */
export const currentPosition = (): Promise<{ lat: number; lng: number }> =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This device cannot share its location'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission was denied' : 'Could not get your location')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  });

/** Facility types that can be searched on OpenStreetMap. */
export const OSM_TYPES: FacilityType[] = ['market', 'sacco_bank', 'input_supplier', 'government_office', 'airport', 'nursery', 'cold_storage'];

/** Search OpenStreetMap (admin). { types, district? } → { items, total, new, attribution } */
export async function searchOsmFacilities(body: { types?: string[]; district?: string }): Promise<OsmSearchResult> {
  try {
    return extractData<OsmSearchResult>(await apiClient.post('/facilities/osm/search', body, { timeout: 120000 }));
  } catch (error) {
    throw new Error(errorMessage(error, 'OpenStreetMap search failed'));
  }
}

/** Save selected OpenStreetMap places to the directory (admin). */
export async function importOsmFacilities(items: Array<Partial<OsmCandidate>>): Promise<OsmImportResult> {
  try {
    return extractData<OsmImportResult>(await apiClient.post('/facilities/osm/import', { items }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Import failed'));
  }
}
