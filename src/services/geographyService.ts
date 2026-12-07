import apiClient, { extractData, type ApiError } from './apiClient';

/**
 * Administrative divisions (dash-api /api/geography): province → district →
 * sector → cell → village tables, official boundaries and per-area statistics.
 * Types mirror dash-api src/routes/geography.ts and src/services/rwandaBoundaries.ts.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

interface DivisionRow {
  id: string;
  name: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface Province extends DivisionRow {
  code: string | null;
  /** Included by the list. */
  _count?: { districts: number };
}

export interface District extends DivisionRow {
  code: string | null;
  province_id: string;
  /** Included by the list. */
  _count?: { sectors: number };
}

export interface Sector extends DivisionRow {
  district_id: string;
}

export interface Cell extends DivisionRow {
  sector_id: string;
}

export interface Village extends DivisionRow {
  cell_id: string;
}

/** GET /geography/full: names and ids only, sorted by name at every level. */
export interface GeographyTree {
  id: string;
  name: string;
  districts: {
    id: string;
    name: string;
    sectors: {
      id: string;
      name: string;
      cells: { id: string; name: string; villages: { id: string; name: string }[] }[];
    }[];
  }[];
}

export interface ProvinceInput {
  name: string;
  code?: string;
}
export interface DistrictInput {
  name: string;
  province_id: string;
  code?: string;
}
export interface SectorInput {
  name: string;
  district_id: string;
}
export interface CellInput {
  name: string;
  sector_id: string;
}
export interface VillageInput {
  name: string;
  cell_id: string;
}

export type DivisionLevel = 'provinces' | 'districts' | 'sectors' | 'cells' | 'villages';
/** POST /geography/sync: rows per level after the sync and how many were added. */
export type SyncResult = Record<DivisionLevel, { total: number; added: number }>;

export type BoundaryLevel = 'province' | 'district' | 'sector' | 'cell';

export interface BoundaryFeature {
  type: 'Feature';
  properties: { province?: string; district?: string; sector?: string; cell?: string; [key: string]: unknown };
  geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };
}

export interface BoundaryCollection {
  type: 'FeatureCollection';
  /** geoBoundaries (CC BY 4.0): must be shown with the map. */
  attribution: string;
  features: BoundaryFeature[];
}

export interface AreaStatsRow {
  /** District or sector name. */
  area: string;
  farmers: number;
  /** Farmers who have claimed their account. */
  activated: number;
  farms: number;
  trees: number;
  hectares: number;
  on_map: number;
  with_boundary: number;
  /** Farms whose GPS point lies outside the recorded area. */
  gps_elsewhere: number;
}

export interface AreaStats {
  level: 'district' | 'sector';
  district: string | null;
  items: AreaStatsRow[];
  farms_without_area: number;
  attribution: string;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Helper to normalize list-shaped responses (array, or {data: [...]})
const toArray = <T>(extractedData: T[] | { data?: T[] } | null | undefined): T[] => {
  if (Array.isArray(extractedData)) return extractedData;
  if (extractedData && Array.isArray(extractedData.data)) return extractedData.data;
  return [];
};

// Full geography tree (Province -> District -> Sector -> Cell -> Village)
export async function getFullGeography(): Promise<GeographyTree[]> {
  try {
    const response = await apiClient.get('/geography/full');
    return extractData<GeographyTree[]>(response);
  } catch (error) {
    console.error('Error in getFullGeography:', error);
    throw new Error(errorMessage(error, 'Failed to load geography data'));
  }
}

// ---- Provinces ----

export async function listProvinces(): Promise<Province[]> {
  try {
    const response = await apiClient.get('/geography/provinces');
    return toArray(extractData<Province[]>(response));
  } catch (error) {
    console.error('Error in listProvinces:', error);
    throw new Error(errorMessage(error, 'Failed to load provinces'));
  }
}

export async function createProvince(provinceData: ProvinceInput): Promise<Province> {
  try {
    if (!provinceData || !provinceData.name) {
      throw new Error('Province name is required');
    }

    const response = await apiClient.post('/geography/provinces', provinceData);
    return extractData<Province>(response);
  } catch (error) {
    console.error('Error in createProvince:', error);
    throw new Error(errorMessage(error, 'Failed to create province'));
  }
}

export async function updateProvince(provinceId: string, provinceData: Partial<ProvinceInput>): Promise<Province> {
  try {
    if (!provinceId) {
      throw new Error('Province ID is required');
    }
    if (!provinceData || typeof provinceData !== 'object') {
      throw new Error('Valid province data is required');
    }

    const response = await apiClient.put(`/geography/provinces/${provinceId}`, provinceData);
    return extractData<Province>(response);
  } catch (error) {
    console.error('Error in updateProvince:', error);
    throw new Error(errorMessage(error, 'Failed to update province'));
  }
}

// Delete a province - only if it has no districts (admin)
export async function deleteProvince(provinceId: string): Promise<{ id: string }> {
  try {
    if (!provinceId) {
      throw new Error('Province ID is required');
    }

    const response = await apiClient.delete(`/geography/provinces/${provinceId}`);
    return extractData<{ id: string }>(response);
  } catch (error) {
    console.error('Error in deleteProvince:', error);
    throw new Error(errorMessage(error, 'Failed to delete province'));
  }
}

// ---- Districts ----

export async function listDistricts(provinceId: string): Promise<District[]> {
  try {
    if (!provinceId) {
      throw new Error('Province ID is required');
    }

    const response = await apiClient.get(`/geography/provinces/${provinceId}/districts`);
    return toArray(extractData<District[]>(response));
  } catch (error) {
    console.error('Error in listDistricts:', error);
    throw new Error(errorMessage(error, 'Failed to load districts'));
  }
}

export async function createDistrict(districtData: DistrictInput): Promise<District> {
  try {
    if (!districtData || !districtData.name) {
      throw new Error('District name is required');
    }
    if (!districtData.province_id) {
      throw new Error('Province is required');
    }

    const response = await apiClient.post('/geography/districts', districtData);
    return extractData<District>(response);
  } catch (error) {
    console.error('Error in createDistrict:', error);
    throw new Error(errorMessage(error, 'Failed to create district'));
  }
}

export async function updateDistrict(districtId: string, districtData: Partial<DistrictInput>): Promise<District> {
  try {
    if (!districtId) {
      throw new Error('District ID is required');
    }
    if (!districtData || typeof districtData !== 'object') {
      throw new Error('Valid district data is required');
    }

    const response = await apiClient.put(`/geography/districts/${districtId}`, districtData);
    return extractData<District>(response);
  } catch (error) {
    console.error('Error in updateDistrict:', error);
    throw new Error(errorMessage(error, 'Failed to update district'));
  }
}

// ---- Sectors ----

export async function listSectors(districtId: string): Promise<Sector[]> {
  try {
    if (!districtId) {
      throw new Error('District ID is required');
    }

    const response = await apiClient.get(`/geography/districts/${districtId}/sectors`);
    return toArray(extractData<Sector[]>(response));
  } catch (error) {
    console.error('Error in listSectors:', error);
    throw new Error(errorMessage(error, 'Failed to load sectors'));
  }
}

export async function createSector(sectorData: SectorInput): Promise<Sector> {
  try {
    if (!sectorData || !sectorData.name) {
      throw new Error('Sector name is required');
    }
    if (!sectorData.district_id) {
      throw new Error('District is required');
    }

    const response = await apiClient.post('/geography/sectors', sectorData);
    return extractData<Sector>(response);
  } catch (error) {
    console.error('Error in createSector:', error);
    throw new Error(errorMessage(error, 'Failed to create sector'));
  }
}

// ---- Cells ----

export async function listCells(sectorId: string): Promise<Cell[]> {
  try {
    if (!sectorId) {
      throw new Error('Sector ID is required');
    }

    const response = await apiClient.get(`/geography/sectors/${sectorId}/cells`);
    return toArray(extractData<Cell[]>(response));
  } catch (error) {
    console.error('Error in listCells:', error);
    throw new Error(errorMessage(error, 'Failed to load cells'));
  }
}

export async function createCell(cellData: CellInput): Promise<Cell> {
  try {
    if (!cellData || !cellData.name) {
      throw new Error('Cell name is required');
    }
    if (!cellData.sector_id) {
      throw new Error('Sector is required');
    }

    const response = await apiClient.post('/geography/cells', cellData);
    return extractData<Cell>(response);
  } catch (error) {
    console.error('Error in createCell:', error);
    throw new Error(errorMessage(error, 'Failed to create cell'));
  }
}

// ---- Villages ----

export async function listVillages(cellId: string): Promise<Village[]> {
  try {
    if (!cellId) {
      throw new Error('Cell ID is required');
    }

    const response = await apiClient.get(`/geography/cells/${cellId}/villages`);
    return toArray(extractData<Village[]>(response));
  } catch (error) {
    console.error('Error in listVillages:', error);
    throw new Error(errorMessage(error, 'Failed to load villages'));
  }
}

export async function createVillage(villageData: VillageInput): Promise<Village> {
  try {
    if (!villageData || !villageData.name) {
      throw new Error('Village name is required');
    }
    if (!villageData.cell_id) {
      throw new Error('Cell is required');
    }

    const response = await apiClient.post('/geography/villages', villageData);
    return extractData<Village>(response);
  } catch (error) {
    console.error('Error in createVillage:', error);
    throw new Error(errorMessage(error, 'Failed to create village'));
  }
}

// ---- Official divisions, boundaries and per-area statistics ----

/** Fill the division tables with Rwanda's official provinces → villages (admin). */
export async function syncOfficialDivisions(): Promise<SyncResult> {
  try {
    return extractData<SyncResult>(await apiClient.post('/geography/sync', {}, { timeout: 120000 }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Could not load the official divisions'));
  }
}

const boundaryCache = new Map<string, Promise<BoundaryCollection>>();
/**
 * GeoJSON boundaries: level = province | district | sector | cell. Sectors and
 * cells can be limited to one district, and cells further to one sector.
 */
export async function getBoundaries(
  level: BoundaryLevel,
  { district, sector }: { district?: string; sector?: string } = {}
): Promise<BoundaryCollection> {
  const key = `${level}|${district || ''}|${sector || ''}`;
  let pending = boundaryCache.get(key);
  if (!pending) {
    const params: Record<string, string> = {};
    if (district) params.district = district;
    if (sector) params.sector = sector;
    pending = apiClient
      .get(`/geography/boundaries/${level}`, { params })
      .then((response) => extractData<BoundaryCollection>(response));
    boundaryCache.set(key, pending);
  }
  try {
    return await pending;
  } catch (error) {
    boundaryCache.delete(key);
    throw new Error(errorMessage(error, 'Failed to load boundaries'));
  }
}

/** Farmers, farms, trees, hectares … per district, or per sector of one district. */
export async function getAreaStats({ level = 'district', district }: { level?: 'district' | 'sector'; district?: string } = {}): Promise<AreaStats> {
  try {
    return extractData<AreaStats>(await apiClient.get('/geography/stats', { params: { level, ...(district ? { district } : {}) } }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load area statistics'));
  }
}
