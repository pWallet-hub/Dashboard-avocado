import apiClient, { extractData, extractPage, fetchAllPages, type ApiError, type Page } from './apiClient';
import type { DiseaseSeverity } from './diseasesService';

/**
 * Tree counts and tree-level diseases per farm (dash-api /api/trees).
 * Types mirror dash-api src/routes/trees.ts and the TreeRecord / TreeDisease models.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export interface TreeRecord {
  id: string;
  farm_id: string;
  record_date: Timestamp;
  total_trees: number;
  age_0_2: number;
  age_3_5: number;
  age_6_10: number;
  age_above_10: number;
  healthy_count: number;
  diseased_count: number;
  dead_count: number;
  notes: string | null;
  recorded_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface TreeRecordInput {
  total_trees?: number | string;
  age_0_2?: number | string;
  age_3_5?: number | string;
  age_6_10?: number | string;
  age_above_10?: number | string;
  healthy_count?: number | string;
  diseased_count?: number | string;
  dead_count?: number | string;
  notes?: string;
  record_date?: string;
}

export interface TreeDisease {
  id: string;
  farm_id: string;
  disease_name: string;
  affected_count: number;
  severity: DiseaseSeverity;
  detected_date: Timestamp;
  treated: boolean;
  treatment_notes: string | null;
  notes: string | null;
  reported_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface TreeDiseaseInput {
  disease_name?: string;
  affected_count?: number | string;
  severity?: DiseaseSeverity;
  treated?: boolean;
  treatment_notes?: string;
  notes?: string;
  detected_date?: string;
}

export interface TreeSummary {
  latest_record: TreeRecord | null;
  untreated_diseases_count: number;
  all_disease_names: string[];
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Get a tree summary for a farm - latest tree record, untreated disease count, and all reported disease names
export async function getFarmTreeSummary(farmId: string): Promise<TreeSummary> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get(`/trees/farm/${farmId}/summary`);
    return extractData<TreeSummary>(response);
  } catch (error) {
    console.error('Error in getFarmTreeSummary:', error);
    throw new Error(errorMessage(error, 'Failed to load tree summary'));
  }
}

// List all tree records for a farm
export async function listFarmTrees(farmId: string): Promise<TreeRecord[]> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    // The API pages these (20 by default): read every page.
    return await fetchAllPages<TreeRecord>((page) =>
      apiClient.get(`/trees/farm/${farmId}`, { params: { page, limit: 100 } })
    );
  } catch (error) {
    console.error('Error in listFarmTrees:', error);
    throw new Error(errorMessage(error, 'Failed to load tree records'));
  }
}

// One page of a farm's tree records, with meta.pagination.
export async function listFarmTreesPage(
  farmId: string,
  options: { page?: number; limit?: number } = {}
): Promise<Page<TreeRecord>> {
  if (!farmId) throw new Error('Farm ID is required');
  try {
    const params: Record<string, number> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    return extractPage<TreeRecord>(await apiClient.get(`/trees/farm/${farmId}`, { params }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load tree records'));
  }
}

// Add a tree record to a farm
export async function addTreeRecord(farmId: string, treeData: TreeRecordInput): Promise<TreeRecord> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }
    if (!treeData || typeof treeData !== 'object') {
      throw new Error('Tree data is required');
    }

    const response = await apiClient.post(`/trees/farm/${farmId}`, treeData);
    return extractData<TreeRecord>(response);
  } catch (error) {
    console.error('Error in addTreeRecord:', error);
    throw new Error(errorMessage(error, 'Failed to add tree record'));
  }
}

// List tree-level disease records for a farm
export async function listFarmTreeDiseases(farmId: string): Promise<TreeDisease[]> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get(`/trees/farm/${farmId}/diseases`);
    const extractedData = extractData<TreeDisease[] | { data?: TreeDisease[] } | null>(response);

    if (Array.isArray(extractedData)) {
      return extractedData;
    } else if (extractedData && Array.isArray(extractedData.data)) {
      return extractedData.data;
    }
    return [];
  } catch (error) {
    console.error('Error in listFarmTreeDiseases:', error);
    throw new Error(errorMessage(error, 'Failed to load tree disease records'));
  }
}

// Report a tree-level disease
export async function reportTreeDisease(farmId: string, diseaseData: TreeDiseaseInput): Promise<TreeDisease> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }
    if (!diseaseData || typeof diseaseData !== 'object') {
      throw new Error('Disease data is required');
    }
    if (!diseaseData.disease_name) {
      throw new Error('Disease name is required');
    }
    if (!diseaseData.severity) {
      throw new Error('Severity is required');
    }

    const response = await apiClient.post(`/trees/farm/${farmId}/diseases`, diseaseData);
    return extractData<TreeDisease>(response);
  } catch (error) {
    console.error('Error in reportTreeDisease:', error);
    throw new Error(errorMessage(error, 'Failed to report tree disease'));
  }
}

// Update a tree disease record (mark treated/resolved)
export async function updateTreeDisease(diseaseId: string, diseaseData: TreeDiseaseInput): Promise<TreeDisease> {
  try {
    if (!diseaseId) {
      throw new Error('Disease record ID is required');
    }
    if (!diseaseData || typeof diseaseData !== 'object') {
      throw new Error('Valid disease data is required');
    }

    const response = await apiClient.put(`/trees/diseases/${diseaseId}`, diseaseData);
    return extractData<TreeDisease>(response);
  } catch (error) {
    console.error('Error in updateTreeDisease:', error);
    throw new Error(errorMessage(error, 'Failed to update tree disease record'));
  }
}
