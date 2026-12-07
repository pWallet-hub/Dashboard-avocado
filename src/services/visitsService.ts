import apiClient, { extractData, type ApiError } from './apiClient';
import type { Page } from './farmsService';

/**
 * Farm visits by field agents (dash-api /api/visits).
 * Types mirror dash-api src/routes/visits.ts and the FarmVisit model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type VisitStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';

/** A FarmVisit row without includes. */
export interface FarmVisit {
  id: string;
  visit_number: string;
  farm_id: string;
  agent_id: string;
  status: VisitStatus;
  scheduled_at: Timestamp;
  completed_at: Timestamp | null;
  purpose: string | null;
  findings: string | null;
  recommendations: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** A visit as list/get/create/update return it. */
export interface Visit extends FarmVisit {
  farm: { farmName: string; farmer_id: string };
  agent: { full_name: string; email: string };
}

/** A visit as /visits/farm/:farmId returns it. */
export interface FarmVisitWithAgent extends FarmVisit {
  agent: { full_name: string };
}

export interface VisitListOptions {
  status?: string;
  farm_id?: string;
  agent_id?: string;
  page?: number;
  limit?: number;
}

export interface VisitInput {
  farm_id?: string;
  /** Defaults to the signed-in user when scheduling. */
  agent_id?: string;
  scheduled_at?: string;
  purpose?: string;
  findings?: string;
  recommendations?: string;
}

export interface VisitOutcome {
  findings?: string;
  recommendations?: string;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Normalize a variety of response shapes into a plain array
const toArray = <T>(extractedData: T[] | { data?: T[] } | null | undefined): T[] => {
  if (Array.isArray(extractedData)) return extractedData;
  if (Array.isArray(extractedData?.data)) return extractedData.data;
  return [];
};

// List farm visits (admin sees all, agents see their own)
export async function listVisits(options: VisitListOptions = {}): Promise<Visit[]> {
  try {
    const params: VisitListOptions = {};
    if (options.status) params.status = options.status;
    if (options.farm_id) params.farm_id = options.farm_id;
    if (options.agent_id) params.agent_id = options.agent_id;

    const response = await apiClient.get('/visits', { params });
    return toArray(extractData<Visit[]>(response));
  } catch (error) {
    console.error('Error in listVisits:', error);
    throw new Error(errorMessage(error, 'Failed to load visits'));
  }
}

// Paginated variant: returns { data, pagination } using the API's meta.pagination
export async function listVisitsPage(options: VisitListOptions = {}): Promise<Page<Visit>> {
  try {
    const params: VisitListOptions = { page: options.page || 1, limit: options.limit || 20 };
    if (options.status) params.status = options.status;
    if (options.farm_id) params.farm_id = options.farm_id;
    const response = await apiClient.get('/visits', { params });
    return {
      data: Array.isArray(response.data?.data) ? response.data.data : [],
      pagination: response.data?.meta?.pagination || { page: 1, totalPages: 1, total: 0 },
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load visits'));
  }
}

// List all visits for a specific farm
export async function listFarmVisits(farmId: string): Promise<FarmVisitWithAgent[]> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get(`/visits/farm/${farmId}`);
    return toArray(extractData<FarmVisitWithAgent[]>(response));
  } catch (error) {
    console.error('Error in listFarmVisits:', error);
    throw new Error(errorMessage(error, 'Failed to load farm visits'));
  }
}

// Get a single farm visit
export async function getVisit(visitId: string): Promise<Visit> {
  try {
    if (!visitId) {
      throw new Error('Visit ID is required');
    }

    const response = await apiClient.get(`/visits/${visitId}`);
    const extractedData = extractData<Visit & { data?: Visit }>(response);
    return extractedData?.data || extractedData;
  } catch (error) {
    console.error('Error in getVisit:', error);
    throw new Error(errorMessage(error, 'Failed to get visit'));
  }
}

// Schedule a farm visit
export async function scheduleVisit(visitData: VisitInput): Promise<Visit> {
  try {
    if (!visitData || typeof visitData !== 'object') {
      throw new Error('Visit data is required');
    }

    if (!visitData.farm_id) {
      throw new Error('Farm is required');
    }

    if (!visitData.scheduled_at) {
      throw new Error('Scheduled date/time is required');
    }

    // Agents always schedule their own visits (the API uses their id); anyone
    // else (admin) must pick the agent.
    const isAgent = localStorage.getItem('role') === 'agent';
    const agentId = visitData.agent_id || (isAgent ? localStorage.getItem('id') : null);
    if (!agentId) {
      throw new Error('Choose the agent who will make this visit');
    }
    const payload = { ...visitData, agent_id: agentId };
    const response = await apiClient.post('/visits', payload);
    return extractData<Visit>(response);
  } catch (error) {
    console.error('Error in scheduleVisit:', error);
    throw new Error(errorMessage(error, 'Failed to schedule visit'));
  }
}

// Update visit details
export async function updateVisit(visitId: string, visitData: VisitInput): Promise<Visit> {
  try {
    if (!visitId) {
      throw new Error('Visit ID is required');
    }

    if (!visitData || typeof visitData !== 'object') {
      throw new Error('Valid visit data is required');
    }

    const response = await apiClient.put(`/visits/${visitId}`, visitData);
    return extractData<Visit>(response);
  } catch (error) {
    console.error('Error in updateVisit:', error);
    throw new Error(errorMessage(error, 'Failed to update visit'));
  }
}

// Cancel a scheduled visit
export async function cancelVisit(visitId: string, reason?: string): Promise<Visit> {
  try {
    if (!visitId) {
      throw new Error('Visit ID is required');
    }

    const response = await apiClient.put(`/visits/${visitId}/cancel`, reason ? { reason } : {});
    return extractData<Visit>(response);
  } catch (error) {
    console.error('Error in cancelVisit:', error);
    throw new Error(errorMessage(error, 'Failed to cancel visit'));
  }
}

// Mark a visit as completed. `outcome` is either { findings, recommendations }
// or a plain string (stored as findings) — the API ignores any other fields.
export async function completeVisit(visitId: string, outcome?: VisitOutcome | string | null): Promise<Visit> {
  try {
    if (!visitId) {
      throw new Error('Visit ID is required');
    }

    const body: VisitOutcome = typeof outcome === 'string' ? (outcome ? { findings: outcome } : {}) : outcome || {};
    const response = await apiClient.put(`/visits/${visitId}/complete`, body);
    return extractData<Visit>(response);
  } catch (error) {
    console.error('Error in completeVisit:', error);
    throw new Error(errorMessage(error, 'Failed to complete visit'));
  }
}

// Mark a scheduled visit as in-progress
export async function startVisit(visitId: string): Promise<Visit> {
  try {
    if (!visitId) {
      throw new Error('Visit ID is required');
    }

    const response = await apiClient.put(`/visits/${visitId}/start`);
    return extractData<Visit>(response);
  } catch (error) {
    console.error('Error in startVisit:', error);
    throw new Error(errorMessage(error, 'Failed to start visit'));
  }
}
