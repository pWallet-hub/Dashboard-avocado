import apiClient, { extractData, type ApiError } from './apiClient';
import type { Tone } from '../components/Ui/kit';
import type { Pagination as PaginationMeta } from './apiClient';
import type { Grade, PriceType } from './marketPricesService';

/**
 * Opportunities board and matching engine (dash-api /api/opportunities).
 * Types mirror dash-api src/routes/opportunities.ts and src/services/opportunityMatching.ts.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type OpportunityType =
  | 'buyer_demand'
  | 'export_contract'
  | 'grant_funding'
  | 'loan_credit'
  | 'input_subsidy'
  | 'training'
  | 'certification'
  | 'job'
  | 'tender'
  | 'other';

export type OpportunityStatus = 'open' | 'closed';
export type MatchLevel = 'excellent' | 'good' | 'fair' | 'low';

export interface OpportunityInterest {
  id: string;
  opportunity_id: string;
  farmer_id: string;
  message: string | null;
  quantity_kg: number | null;
  created_at: Timestamp;
}

export interface Opportunity {
  id: string;
  title: string;
  type: OpportunityType;
  description: string;
  organization: string | null;
  /** null = nationwide */
  province: string | null;
  district: string | null;
  quantity_kg: number | null;
  price_per_kg: number | null;
  min_grade: Grade | null;
  deadline: Timestamp | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  link: string | null;
  status: OpportunityStatus;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
  creator?: { id: string; full_name: string; role: string };
  /** List, get and create. */
  interest_count?: number;
  /** Farmers only: their own interest, if any. */
  my_interest?: Pick<OpportunityInterest, 'id' | 'created_at' | 'message' | 'quantity_kg'> | null;
  /** Create only: farmers notified in the area. */
  farmers_notified?: number;
}

export interface InterestedFarmer extends OpportunityInterest {
  farmer: {
    id: string;
    full_name: string;
    phone: string | null;
    farmer_profile: {
      district: string | null;
      sector: string | null;
      farm_district: string | null;
      farm_sector: string | null;
      tree_count: number;
      farm_size: number | null;
    } | null;
  };
}

export interface PriceInsight {
  kind: 'better_price';
  price_type: Extract<PriceType, 'farm_gate' | 'wholesale'>;
  district: string;
  average_price: number;
  observations: number;
  compared_to: 'your_district' | 'national_average';
  baseline_price: number;
  difference_pct: number;
}

export interface OpportunityInsights {
  district: string | null;
  period_days: number;
  insights: PriceInsight[];
}

/** How well one farmer fits one opportunity. */
export interface MatchScore {
  score: number;
  level: MatchLevel;
  reasons: string[];
  /** kg the farmer could offer; null for non-produce types. */
  supply_kg: number | null;
  /** Share of the requested quantity the supply covers. */
  supply_pct: number | null;
  distance_km: number | null;
}

/** What the matching engine knows about a farmer's supply. */
export interface FarmerSupply {
  user_id: string;
  full_name?: string;
  district: string | null;
  province: string | null;
  trees: number;
  /** Harvested, not yet sold. */
  ready_kg: number;
  /** Expected next harvest. */
  expected_kg: number;
  best_grade: Grade | null;
  verified: boolean;
}

export interface OpportunityMatches {
  farmer: FarmerSupply & { local_farm_gate_price: number | null };
  matches: Array<MatchScore & { opportunity: Opportunity & { type_label: string }; interested: boolean }>;
}

export interface MatchingFarmers {
  opportunity_id: string;
  candidates: number;
  matched: number;
  quantity_kg: number | null;
  total_supply_kg: number;
  /** How many of the best matches it takes to fill the quantity; null if they can't. */
  farmers_needed_to_fill: number | null;
  farmers: Array<FarmerSupply & MatchScore & { phone?: string | null }>;
}

export interface OpportunityFilters {
  type?: string;
  status?: string;
  district?: string;
  search?: string;
  /** Staff: only opportunities I posted ('true'). */
  mine?: string | boolean;
  page?: number;
  limit?: number;
}

/** Empty strings clear optional fields. */
export interface OpportunityInput {
  title?: string;
  type?: OpportunityType;
  description?: string;
  status?: OpportunityStatus;
  organization?: string | null;
  province?: string | null;
  district?: string | null;
  quantity_kg?: number | string | null;
  price_per_kg?: number | string | null;
  min_grade?: Grade | '' | null;
  deadline?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  link?: string | null;
  /** false = do not notify farmers (create only). */
  notify?: boolean | string;
}

export const OPPORTUNITY_TYPES: Array<{ value: OpportunityType; label: string }> = [
  { value: 'buyer_demand', label: 'Buyer demand' },
  { value: 'export_contract', label: 'Export contract' },
  { value: 'grant_funding', label: 'Grant / funding' },
  { value: 'loan_credit', label: 'Loan / credit' },
  { value: 'input_subsidy', label: 'Subsidised inputs' },
  { value: 'training', label: 'Training' },
  { value: 'certification', label: 'Certification support' },
  { value: 'job', label: 'Job' },
  { value: 'tender', label: 'Tender' },
  { value: 'other', label: 'Other' },
];

export const opportunityTypeLabel = (t: string | null | undefined): string =>
  OPPORTUNITY_TYPES.find((x) => x.value === t)?.label || t || 'Opportunity';

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};
const cleanParams = (params: object = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export async function listOpportunities(
  filters: OpportunityFilters = {}
): Promise<{ data: Opportunity[]; pagination: Partial<PaginationMeta> }> {
  try {
    const response = await apiClient.get('/opportunities', { params: cleanParams(filters) });
    const body = response.data || {};
    return {
      data: Array.isArray(body.data) ? body.data : [],
      pagination: body.meta?.pagination || { page: 1, totalPages: 1, total: 0 },
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load opportunities'));
  }
}

/** Price-based tips: districts paying noticeably more than the farmer's own. */
export async function getOpportunityInsights(params: { district?: string; days?: number | string } = {}): Promise<OpportunityInsights> {
  try {
    const response = await apiClient.get('/opportunities/insights', { params: cleanParams(params) });
    return extractData<OpportunityInsights>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load market tips'));
  }
}

/** Creates when id is empty, otherwise updates. */
export async function saveOpportunity(id: string | null | undefined, payload: OpportunityInput): Promise<Opportunity> {
  try {
    const response = id ? await apiClient.put(`/opportunities/${id}`, payload) : await apiClient.post('/opportunities', payload);
    return extractData<Opportunity>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to save opportunity'));
  }
}

/** The API answers with data: null. */
export async function deleteOpportunity(id: string): Promise<null> {
  try {
    return extractData<null>(await apiClient.delete(`/opportunities/${id}`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to delete opportunity'));
  }
}

export async function listInterests(id: string): Promise<InterestedFarmer[]> {
  try {
    const data = extractData<unknown>(await apiClient.get(`/opportunities/${id}/interests`));
    return Array.isArray(data) ? data : [];
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load interested farmers'));
  }
}

export async function expressInterest(
  id: string,
  payload: { message?: string; quantity_kg?: number | string } = {}
): Promise<OpportunityInterest> {
  try {
    return extractData<OpportunityInterest>(await apiClient.post(`/opportunities/${id}/interest`, payload));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to send your interest'));
  }
}

/** The API answers with data: null. */
export async function withdrawInterest(id: string): Promise<null> {
  try {
    return extractData<null>(await apiClient.delete(`/opportunities/${id}/interest`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to withdraw interest'));
  }
}

/** Matching engine: opportunities ranked by fit for a farmer (own, or ?farmer_id for staff). */
export async function getMatches(farmerId?: string): Promise<OpportunityMatches> {
  try {
    return extractData<OpportunityMatches>(await apiClient.get('/opportunities/matches', { params: cleanParams({ farmer_id: farmerId }) }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load your best matches'));
  }
}

/** Matching engine, reverse: best-fit farmers for one opportunity (staff). */
export async function getMatchingFarmers(id: string, limit = 25): Promise<MatchingFarmers> {
  try {
    return extractData<MatchingFarmers>(await apiClient.get(`/opportunities/${id}/matching-farmers`, { params: { limit } }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to find matching farmers'));
  }
}

export const MATCH_LEVELS: Record<MatchLevel, { label: string; tone: Tone }> = {
  excellent: { label: 'Excellent match', tone: 'brand' },
  good: { label: 'Good match', tone: 'blue' },
  fair: { label: 'Fair match', tone: 'amber' },
  low: { label: 'Weak match', tone: 'slate' },
};
