import apiClient, { extractData, type ApiError } from './apiClient';
import type { Farm, Page } from './farmsService';

/**
 * Disease registry, cases and outbreaks (dash-api /api/diseases).
 * Types mirror dash-api src/routes/diseases.ts and prisma/schema.prisma.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type DiseaseSeverity = 'low' | 'medium' | 'high' | 'critical';
export type DiseaseCaseStatus = 'active' | 'treated' | 'resolved' | 'monitoring';
export type OutbreakStatus = 'active' | 'contained' | 'resolved' | 'monitoring';

export interface DiseaseRegistryEntry {
  id: string;
  name: string;
  description: string | null;
  symptoms: string | null;
  prevention: string | null;
  treatment: string | null;
  /** Deleting an entry deactivates it. */
  is_active: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface DiseaseRegistryInput {
  name?: string;
  description?: string | null;
  symptoms?: string | null;
  prevention?: string | null;
  treatment?: string | null;
  is_active?: boolean;
}

export interface DiseaseCase {
  id: string;
  case_number: string;
  disease_name: string;
  farm_id: string;
  severity: DiseaseSeverity;
  status: DiseaseCaseStatus;
  affected_trees: number;
  detected_date: Timestamp;
  resolved_date: Timestamp | null;
  symptoms: string | null;
  treatment: string | null;
  notes: string | null;
  outbreak_id: string | null;
  reported_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Included by list, get, create and update. */
  farm?: Farm;
  /** Included by get. */
  outbreak?: DiseaseOutbreak | null;
}

export interface DiseaseCaseInput {
  farm_id?: string;
  disease_name?: string;
  severity?: DiseaseSeverity;
  status?: DiseaseCaseStatus;
  affected_trees?: number | string;
  symptoms?: string;
  treatment?: string;
  notes?: string;
  outbreak_id?: string;
  resolved_date?: string;
}

export interface DiseaseOutbreak {
  id: string;
  outbreak_number: string;
  disease_name: string;
  severity: DiseaseSeverity;
  status: OutbreakStatus;
  start_date: Timestamp;
  end_date: Timestamp | null;
  province: string | null;
  district: string | null;
  affected_farms: number;
  description: string | null;
  response_plan: string | null;
  reported_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Included by list and update. */
  _count?: { cases: number };
  /** Included by get. */
  cases?: DiseaseCase[];
}

export interface DiseaseOutbreakInput {
  disease_name?: string;
  severity?: DiseaseSeverity;
  status?: OutbreakStatus;
  province?: string;
  district?: string;
  description?: string;
  response_plan?: string;
  end_date?: string;
  affected_farms?: number | string;
}

export interface DiseaseStatistics {
  cases_by_status: { status: DiseaseCaseStatus; count: number }[];
  cases_by_severity: { severity: DiseaseSeverity; count: number }[];
  active_outbreaks_count: number;
  top_diseases: { disease_name: string; count: number }[];
}

export interface DiseaseCaseListOptions {
  status?: string;
  severity?: string;
  farm_id?: string;
  page?: number;
  limit?: number;
}

type QueryValue = string | number | boolean;
type Query = Record<string, QueryValue | undefined>;

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

/** A bare array, or `{ data: [...] }`. */
const listOf = <T>(extractedData: T[] | { data?: T[] } | null | undefined): T[] =>
  Array.isArray(extractedData) ? extractedData : (extractedData?.data || []);

// ==========================================================================
// Disease Registry (admin CRUD)
// ==========================================================================

// List disease registry entries
export async function listDiseaseRegistry(): Promise<DiseaseRegistryEntry[]> {
  try {
    const response = await apiClient.get('/diseases/registry');
    return listOf(extractData<DiseaseRegistryEntry[]>(response));
  } catch (error) {
    console.error('Error in listDiseaseRegistry:', error);
    throw new Error(errorMessage(error, 'Failed to load disease registry'));
  }
}

// Add a disease to the registry (admin)
export async function createDiseaseRegistryEntry(diseaseData: DiseaseRegistryInput): Promise<DiseaseRegistryEntry> {
  try {
    if (!diseaseData || typeof diseaseData !== 'object') {
      throw new Error('Disease data is required');
    }
    if (!diseaseData.name) {
      throw new Error('Disease name is required');
    }

    const response = await apiClient.post('/diseases/registry', diseaseData);
    return extractData<DiseaseRegistryEntry>(response);
  } catch (error) {
    console.error('Error in createDiseaseRegistryEntry:', error);
    throw new Error(errorMessage(error, 'Failed to add disease to registry'));
  }
}

// Update a disease registry entry (admin)
export async function updateDiseaseRegistryEntry(diseaseId: string, diseaseData: DiseaseRegistryInput): Promise<DiseaseRegistryEntry> {
  try {
    if (!diseaseId) {
      throw new Error('Disease ID is required');
    }
    if (!diseaseData || typeof diseaseData !== 'object') {
      throw new Error('Valid disease data is required');
    }

    const response = await apiClient.put(`/diseases/registry/${diseaseId}`, diseaseData);
    return extractData<DiseaseRegistryEntry>(response);
  } catch (error) {
    console.error('Error in updateDiseaseRegistryEntry:', error);
    throw new Error(errorMessage(error, 'Failed to update disease registry entry'));
  }
}

// Deactivate a disease registry entry (admin). DELETE only sets is_active = false:
// the row (and the cases that point to it) stay; returns the updated entry.
export async function deleteDiseaseRegistryEntry(diseaseId: string): Promise<DiseaseRegistryEntry> {
  try {
    if (!diseaseId) {
      throw new Error('Disease ID is required');
    }

    const response = await apiClient.delete(`/diseases/registry/${diseaseId}`);
    return extractData<DiseaseRegistryEntry>(response);
  } catch (error) {
    console.error('Error in deleteDiseaseRegistryEntry:', error);
    throw new Error(errorMessage(error, 'Failed to delete disease registry entry'));
  }
}

// ==========================================================================
// Disease Cases
// ==========================================================================

// List disease cases (optionally filtered by status / farm_id)
export async function listDiseaseCases(options: DiseaseCaseListOptions = {}): Promise<DiseaseCase[]> {
  try {
    const params: Query = {};
    (['status', 'severity', 'farm_id', 'page', 'limit'] as const).forEach((k) => {
      if (options[k]) params[k] = options[k];
    });

    const response = await apiClient.get('/diseases/cases', { params });
    return listOf(extractData<DiseaseCase[]>(response));
  } catch (error) {
    console.error('Error in listDiseaseCases:', error);
    throw new Error(errorMessage(error, 'Failed to load disease cases'));
  }
}

// Paginated variant: returns { data, pagination } (pagination = meta.pagination)
export async function listDiseaseCasesPage(options: DiseaseCaseListOptions = {}): Promise<Page<DiseaseCase>> {
  const params: Query = {};
  (['status', 'severity', 'farm_id', 'page', 'limit'] as const).forEach((k) => {
    if (options[k]) params[k] = options[k];
  });
  try {
    const response = await apiClient.get('/diseases/cases', { params });
    return {
      data: Array.isArray(response.data?.data) ? response.data.data : [],
      pagination: response.data?.meta?.pagination || {},
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load disease cases'));
  }
}

// Get a disease case by ID, including farm and outbreak details
export async function getDiseaseCase(caseId: string): Promise<DiseaseCase> {
  try {
    if (!caseId) {
      throw new Error('Disease case ID is required');
    }

    const response = await apiClient.get(`/diseases/cases/${caseId}`);
    return extractData<DiseaseCase>(response);
  } catch (error) {
    console.error('Error in getDiseaseCase:', error);
    throw new Error(errorMessage(error, 'Failed to get disease case'));
  }
}

// Report a disease case on a farm
export async function reportDiseaseCase(caseData: DiseaseCaseInput): Promise<DiseaseCase> {
  try {
    if (!caseData || typeof caseData !== 'object') {
      throw new Error('Disease case data is required');
    }
    if (!caseData.farm_id) {
      throw new Error('Farm is required');
    }
    if (!caseData.disease_name) {
      throw new Error('Disease name is required');
    }

    const response = await apiClient.post('/diseases/cases', caseData);
    return extractData<DiseaseCase>(response);
  } catch (error) {
    console.error('Error in reportDiseaseCase:', error);
    throw new Error(errorMessage(error, 'Failed to report disease case'));
  }
}

// Update a disease case (e.g. status)
export async function updateDiseaseCase(caseId: string, caseData: DiseaseCaseInput): Promise<DiseaseCase> {
  try {
    if (!caseId) {
      throw new Error('Disease case ID is required');
    }
    if (!caseData || typeof caseData !== 'object') {
      throw new Error('Valid disease case data is required');
    }

    const response = await apiClient.put(`/diseases/cases/${caseId}`, caseData);
    return extractData<DiseaseCase>(response);
  } catch (error) {
    console.error('Error in updateDiseaseCase:', error);
    throw new Error(errorMessage(error, 'Failed to update disease case'));
  }
}

// ==========================================================================
// Disease Outbreaks
// ==========================================================================

// List disease outbreaks
export async function listDiseaseOutbreaks(): Promise<DiseaseOutbreak[]> {
  try {
    const response = await apiClient.get('/diseases/outbreaks');
    return listOf(extractData<DiseaseOutbreak[]>(response));
  } catch (error) {
    console.error('Error in listDiseaseOutbreaks:', error);
    throw new Error(errorMessage(error, 'Failed to load disease outbreaks'));
  }
}

// Get a disease outbreak by ID, including all linked disease cases
export async function getDiseaseOutbreak(outbreakId: string): Promise<DiseaseOutbreak> {
  try {
    if (!outbreakId) {
      throw new Error('Outbreak ID is required');
    }

    const response = await apiClient.get(`/diseases/outbreaks/${outbreakId}`);
    return extractData<DiseaseOutbreak>(response);
  } catch (error) {
    console.error('Error in getDiseaseOutbreak:', error);
    throw new Error(errorMessage(error, 'Failed to get disease outbreak'));
  }
}

// Declare a disease outbreak (admin)
export async function declareDiseaseOutbreak(outbreakData: DiseaseOutbreakInput): Promise<DiseaseOutbreak> {
  try {
    if (!outbreakData || typeof outbreakData !== 'object') {
      throw new Error('Outbreak data is required');
    }
    // Backend body: { disease_name, severity?, province?, district?, description?, response_plan? }
    if (!outbreakData.disease_name) {
      throw new Error('Disease name is required');
    }

    const response = await apiClient.post('/diseases/outbreaks', outbreakData);
    return extractData<DiseaseOutbreak>(response);
  } catch (error) {
    console.error('Error in declareDiseaseOutbreak:', error);
    throw new Error(errorMessage(error, 'Failed to declare disease outbreak'));
  }
}

// Update a disease outbreak (admin/agent). Auto-sets end_date when status is set to resolved.
export async function updateDiseaseOutbreak(outbreakId: string, outbreakData: DiseaseOutbreakInput): Promise<DiseaseOutbreak> {
  try {
    if (!outbreakId) {
      throw new Error('Outbreak ID is required');
    }
    if (!outbreakData || typeof outbreakData !== 'object') {
      throw new Error('Valid outbreak data is required');
    }

    const response = await apiClient.put(`/diseases/outbreaks/${outbreakId}`, outbreakData);
    return extractData<DiseaseOutbreak>(response);
  } catch (error) {
    console.error('Error in updateDiseaseOutbreak:', error);
    throw new Error(errorMessage(error, 'Failed to update disease outbreak'));
  }
}

// ==========================================================================
// Statistics
// ==========================================================================

// Disease statistics - case counts by status and severity
export async function getDiseaseStatistics(): Promise<DiseaseStatistics> {
  try {
    const response = await apiClient.get('/diseases/statistics');
    return extractData<DiseaseStatistics>(response);
  } catch (error) {
    console.error('Error in getDiseaseStatistics:', error);
    throw new Error(errorMessage(error, 'Failed to load disease statistics'));
  }
}

// Paginated variants returning { data, pagination } (pagination = meta.pagination).
const pagedGet = async <T>(path: string, options: Query, keys: string[], fallback: string): Promise<Page<T>> => {
  const params: Query = {};
  keys.forEach((k) => {
    if (options[k] !== undefined && options[k] !== '') params[k] = options[k];
  });
  try {
    const response = await apiClient.get(path, { params });
    return {
      data: Array.isArray(response.data?.data) ? response.data.data : [],
      pagination: response.data?.meta?.pagination || {},
    };
  } catch (error) {
    throw new Error(errorMessage(error, fallback));
  }
};

// options: { page, limit, search, is_active }
export function listDiseaseRegistryPage(
  options: { page?: number; limit?: number; search?: string; is_active?: boolean | string } = {}
): Promise<Page<DiseaseRegistryEntry>> {
  return pagedGet<DiseaseRegistryEntry>('/diseases/registry', options, ['page', 'limit', 'search', 'is_active'], 'Failed to load disease registry');
}

// options: { page, limit, status, province }
export function listDiseaseOutbreaksPage(
  options: { page?: number; limit?: number; status?: string; province?: string } = {}
): Promise<Page<DiseaseOutbreak>> {
  return pagedGet<DiseaseOutbreak>('/diseases/outbreaks', options, ['page', 'limit', 'status', 'province'], 'Failed to load disease outbreaks');
}
