import apiClient, { extractData, type ApiError } from './apiClient';
import type { GeoJsonPolygon } from './landService';
import type { FarmVisit, FarmVisitWithAgent } from './visitsService';

/**
 * Farms (dash-api /api/farms). Types mirror dash-api src/routes/farms.ts and
 * the Farm model in prisma/schema.prisma. Dates are ISO strings.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

/** meta.pagination of a paginated list response (dash-api sendPaginatedResponse). */
export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

/** `{ data, pagination }` as returned by the `list…Page` helpers. Pagination is `{}` when the API sent none. */
export interface Page<T> {
  data: T[];
  pagination: Partial<Pagination>;
}

export type FarmStatus = 'preparing' | 'planted' | 'growing' | 'producing' | 'harvesting' | 'dormant';

/** Farm address (JSON column). New farms are checked against the official list; older rows may lack levels. */
export interface FarmLocation {
  province?: string;
  district?: string;
  sector?: string;
  cell?: string;
  village?: string;
  [key: string]: unknown;
}

export interface FarmOwner {
  full_name: string;
  email: string;
  phone: string | null;
}

/** A farm row as the API sends it (camelCase farmName/farmerName come straight from Prisma). */
export interface Farm {
  id: string;
  farmName: string;
  farmerName: string;
  farmer_id: string;
  location: FarmLocation;
  crop_type: string;
  /** Hectares. */
  farm_size: number;
  tree_count: number;
  varieties: string[];
  planting_date: Timestamp;
  expected_harvest: Timestamp | null;
  status: FarmStatus;
  organic_certified: boolean;
  irrigation_system: string | null;
  soil_type: string | null;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  latitude: number | null;
  longitude: number | null;
  archived_at: Timestamp | null;
  upi: string | null;
  parcel_area_sqm: number | null;
  land_use: string | null;
  land_tenure: string | null;
  parcel_boundary: GeoJsonPolygon | null;
  /** 'manual' | 'map' | 'registry' */
  land_source: string | null;
  land_verified_at: Timestamp | null;
  /** Included by list, get, create and update. */
  farmer?: FarmOwner;
}

/** GET /farms/mine: the farmer's own active farms. */
export type MyFarm = Pick<
  Farm,
  | 'id' | 'farmName' | 'location' | 'farm_size' | 'tree_count' | 'varieties' | 'status' | 'planting_date'
  | 'expected_harvest' | 'latitude' | 'longitude' | 'upi' | 'land_verified_at' | 'irrigation_system'
  | 'organic_certified' | 'notes' | 'created_at'
> & { _count: { harvest_lots: number; service_requests: number } };

export interface FarmDetails extends Farm {
  /** e.g. "1.2 tons" */
  estimated_yield: string;
  is_harvest_ready: boolean;
}

export interface FarmsOverview {
  total_farms: number;
  by_status: Partial<Record<FarmStatus, number>>;
  total_trees: number;
  /** Hectares. */
  total_area: number;
}

export interface FarmProductionStats {
  farm_id: string;
  farm_name: string;
  tree_count: number;
  farm_size: number;
  varieties: string[];
  expected_harvest: Timestamp | null;
  /** e.g. "2.4 tons" */
  estimated_annual_yield: string;
}

export interface FarmHistory {
  service_requests: { id: string; title: string; service_type: string; status: string; created_at: Timestamp }[];
  reports: { id: string; title: string; report_type: string; status: string; created_at: Timestamp }[];
  visits: FarmVisitWithAgent[];
}

/** Body of POST /farms and PUT /farms/:id. Farmers may leave out farmer_id (it is their own). */
export interface FarmInput {
  farmer_id?: string;
  farm_name?: string;
  location?: FarmLocation;
  farm_size?: number | string;
  tree_count?: number | string;
  varieties?: string[];
  planting_date?: string;
  planting_year?: number | string;
  expected_harvest?: string;
  crop_type?: string;
  status?: FarmStatus;
  organic_certified?: boolean;
  irrigation_system?: string;
  soil_type?: string;
  notes?: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
}

export interface FarmListOptions {
  page?: number;
  limit?: number;
  farmer_id?: string;
  status?: string;
  province?: string;
  district?: string;
  search?: string;
}

/** The pagination listFarms builds itself (the API's meta.pagination is not read there). */
export interface FarmListPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
}

export interface FarmList {
  data: Farm[];
  pagination: FarmListPagination;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// List farms (admin/agent) with optional filters
export async function listFarms(options: FarmListOptions = {}): Promise<FarmList> {
  try {
    const params: FarmListOptions = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.farmer_id) params.farmer_id = options.farmer_id;
    if (options.status) params.status = options.status;
    if (options.province) params.province = options.province;
    if (options.district) params.district = options.district;
    if (options.search) params.search = options.search;

    const response = await apiClient.get('/farms', { params });
    const extractedData = extractData<Farm[] | { data?: Farm[]; pagination?: FarmListPagination } | null>(response);

    if (extractedData && !Array.isArray(extractedData) && extractedData.data) {
      return {
        data: Array.isArray(extractedData.data) ? extractedData.data : [],
        pagination: extractedData.pagination || {
          currentPage: 1,
          totalPages: 1,
          totalItems: extractedData.data ? extractedData.data.length : 0,
          itemsPerPage: options.limit || 10
        }
      };
    } else if (Array.isArray(extractedData)) {
      return {
        data: extractedData,
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: extractedData.length,
          itemsPerPage: options.limit || 10
        }
      };
    } else {
      return {
        data: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 0,
          itemsPerPage: options.limit || 10
        }
      };
    }
  } catch (error) {
    console.error('Error in listFarms:', error);
    throw new Error(errorMessage(error, 'Failed to load farms'));
  }
}

export type FarmPageOptions = Pick<FarmListOptions, 'page' | 'limit' | 'farmer_id' | 'status'>;

// Paginated variant: returns { data, pagination } where pagination = meta.pagination
// ({ page, limit, total, totalPages, hasNext, hasPrev }).
export async function listFarmsPage(options: FarmPageOptions = {}): Promise<Page<Farm>> {
  const params: Partial<Record<keyof FarmPageOptions, string | number>> = {};
  (['page', 'limit', 'farmer_id', 'status'] as const).forEach((k) => {
    const v = options[k];
    if (v) params[k] = v;
  });
  try {
    const response = await apiClient.get('/farms', { params });
    return {
      data: Array.isArray(response.data?.data) ? response.data.data : [],
      pagination: response.data?.meta?.pagination || {},
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load farms'));
  }
}

// Register a new farm (admin/agent)
export async function createFarm(farmData: FarmInput): Promise<Farm> {
  try {
    if (!farmData || typeof farmData !== 'object') {
      throw new Error('Farm data is required');
    }
    if (!farmData.farmer_id) {
      throw new Error('Farmer is required');
    }
    if (!farmData.farm_name) {
      throw new Error('Farm name is required');
    }

    const response = await apiClient.post('/farms', farmData);
    return extractData<Farm>(response);
  } catch (error) {
    console.error('Error in createFarm:', error);
    throw new Error(errorMessage(error, 'Failed to create farm'));
  }
}

// Aggregate farm statistics (admin/agent)
export async function getFarmsOverview(): Promise<FarmsOverview> {
  try {
    const response = await apiClient.get('/farms/overview');
    return extractData<FarmsOverview>(response);
  } catch (error) {
    console.error('Error in getFarmsOverview:', error);
    throw new Error(errorMessage(error, 'Failed to load farms overview'));
  }
}

// Get farm by ID
export async function getFarm(farmId: string): Promise<Farm> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get(`/farms/${farmId}`);
    return extractData<Farm>(response);
  } catch (error) {
    console.error('Error in getFarm:', error);
    throw new Error(errorMessage(error, 'Failed to load farm'));
  }
}

// Update farm
export async function updateFarm(farmId: string, farmData: FarmInput): Promise<Farm> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }
    if (!farmData || typeof farmData !== 'object') {
      throw new Error('Valid farm data is required');
    }

    const response = await apiClient.put(`/farms/${farmId}`, farmData);
    return extractData<Farm>(response);
  } catch (error) {
    console.error('Error in updateFarm:', error);
    throw new Error(errorMessage(error, 'Failed to update farm'));
  }
}

// Delete farm (admin)
export async function deleteFarm(farmId: string): Promise<null> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.delete(`/farms/${farmId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in deleteFarm:', error);
    throw new Error(errorMessage(error, 'Failed to delete farm'));
  }
}

// Archive (soft-delete) a farm
export async function archiveFarm(farmId: string): Promise<Farm> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.put(`/farms/${farmId}/archive`);
    return extractData<Farm>(response);
  } catch (error) {
    console.error('Error in archiveFarm:', error);
    throw new Error(errorMessage(error, 'Failed to archive farm'));
  }
}

// Assign an agent to a farm
/** Schedules (or returns the already open) visit of that agent to the farm. */
export async function assignFarmAgent(farmId: string, agentId: string): Promise<FarmVisit> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }
    if (!agentId) {
      throw new Error('Agent ID is required');
    }

    const response = await apiClient.put(`/farms/${farmId}/assign-agent`, { agent_id: agentId });
    return extractData<FarmVisit>(response);
  } catch (error) {
    console.error('Error in assignFarmAgent:', error);
    throw new Error(errorMessage(error, 'Failed to assign agent to farm'));
  }
}

// Extended farm information including yield estimate
export async function getFarmDetails(farmId: string): Promise<FarmDetails> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get(`/farms/${farmId}/details`);
    return extractData<FarmDetails>(response);
  } catch (error) {
    console.error('Error in getFarmDetails:', error);
    throw new Error(errorMessage(error, 'Failed to load farm details'));
  }
}

// Farm change history (service requests, visits, forecasts)
export async function getFarmHistory(farmId: string): Promise<FarmHistory> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get(`/farms/${farmId}/history`);
    return extractData<FarmHistory>(response);
  } catch (error) {
    console.error('Error in getFarmHistory:', error);
    throw new Error(errorMessage(error, 'Failed to load farm history'));
  }
}

// Farm production statistics
export async function getFarmProductionStats(farmId: string): Promise<FarmProductionStats> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get(`/farms/${farmId}/production-stats`);
    return extractData<FarmProductionStats>(response);
  } catch (error) {
    console.error('Error in getFarmProductionStats:', error);
    throw new Error(errorMessage(error, 'Failed to load farm production stats'));
  }
}

/** Farmer: my active farms (a farmer can have several). */
export async function listMyFarms(): Promise<MyFarm[]> {
  try {
    const data = extractData<MyFarm[] | null>(await apiClient.get('/farms/mine'));
    return Array.isArray(data) ? data : [];
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load your farms'));
  }
}

/** Farmer: add one of my farms. Only farm_name and a district are required. */
export async function addMyFarm(farmData: FarmInput): Promise<Farm> {
  try {
    return extractData<Farm>(await apiClient.post('/farms', farmData));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to add the farm'));
  }
}
