import apiClient, { extractData, type ApiError } from './apiClient';
import type { Pagination as PaginationMeta } from './apiClient';
import type { Grade } from './marketPricesService';

/**
 * Harvest lots and public traceability (dash-api /api/harvest-lots, /api/traceability).
 * Types mirror dash-api src/routes/harvestLots.ts and the HarvestLot model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type LotStatus = 'recorded' | 'verified' | 'sold' | 'delivered' | 'rejected';
export type LotAction = 'verify' | 'reject' | 'sell' | 'deliver' | 'delete';

export interface HarvestLot {
  id: string;
  /** AVO-YYYYMMDD-XXXXXX, printed as a QR code. */
  lot_code: string;
  farm_id: string;
  farmer_id: string;
  variety: string;
  harvest_date: Timestamp;
  quantity_kg: number;
  crates: number | null;
  grade: Grade;
  /** Dry matter % (maturity indicator). */
  dry_matter_pct: number | null;
  maturity_passed: boolean | null;
  status: LotStatus;
  verified_by: string | null;
  verified_at: Timestamp | null;
  rejection_reason: string | null;
  buyer_name: string | null;
  buyer_contact: string | null;
  price_per_kg: number | null;
  total_value: number | null;
  sold_at: Timestamp | null;
  delivered_at: Timestamp | null;
  notes: string | null;
  created_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  farm: { id: string; farmName: string; location: unknown; organic_certified: boolean };
  farmer: { id: string; full_name: string; phone: string | null };
  verifier: { id: string; full_name: string } | null;
}

export interface FarmOption {
  id: string;
  farmName: string;
  farmerName: string;
  farmer_id: string;
  varieties: string[];
}

export interface MonthSummary {
  /** YYYY-MM */
  month: string;
  lots: number;
  total_kg: number;
  sold_kg: number;
  revenue: number;
  rejected_kg: number;
  average_price_per_kg: number | null;
}

export interface HarvestLotSummary {
  period: { year: number | null; month: number | null };
  total_lots: number;
  total_kg: number;
  sold_kg: number;
  revenue: number;
  average_price_per_kg: number | null;
  by_status: Array<{ status: LotStatus; lots: number; quantity_kg: number }>;
  by_grade: Array<{ grade: Grade; lots: number; quantity_kg: number }>;
  by_month: MonthSummary[];
}

export interface LotQr {
  lot_code: string;
  trace_url: string;
  /** PNG data URL. */
  qr_code: string;
}

/** What anyone who scans the QR sees: origin and quality, no names or prices. */
export interface LotTrace {
  lot_code: string;
  variety: string;
  harvest_date: Timestamp;
  quantity_kg: number;
  grade: Grade;
  dry_matter_pct: number | null;
  maturity_passed: boolean | null;
  status: LotStatus;
  verified: boolean;
  verified_at: Timestamp | null;
  origin: { country: string; province: string | null; district: string | null; sector: string | null };
  organic_certified: boolean;
}

export interface HarvestLotFilters {
  status?: string;
  grade?: string;
  farm_id?: string;
  farmer_id?: string;
  variety?: string;
  search?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface HarvestLotSummaryFilters {
  farmer_id?: string;
  year?: number | string;
  month?: number | string;
}

/** Numbers may arrive from form inputs as strings; the API parses them. */
export interface HarvestLotCreate {
  farm_id: string;
  harvest_date: string;
  quantity_kg: number | string;
  crates?: number | string;
  grade?: Grade;
  dry_matter_pct?: number | string;
  variety?: string;
  notes?: string | null;
}

export type HarvestLotUpdate = Partial<Omit<HarvestLotCreate, 'farm_id'>>;

/** Body of verify / reject / sell / deliver. */
export interface LotActionPayload {
  quantity_kg?: number | string;
  dry_matter_pct?: number | string;
  grade?: Grade;
  notes?: string;
  /** reject */
  reason?: string;
  /** sell */
  buyer_name?: string;
  buyer_contact?: string;
  price_per_kg?: number | string;
}

export const LOT_STATUSES: Array<{ value: LotStatus; label: string; className: string }> = [
  { value: 'recorded', label: 'Recorded', className: 'bg-gray-100 text-gray-700' },
  { value: 'verified', label: 'Verified', className: 'bg-blue-100 text-blue-700' },
  { value: 'sold', label: 'Sold', className: 'bg-amber-100 text-amber-800' },
  { value: 'delivered', label: 'Delivered', className: 'bg-green-100 text-green-700' },
  { value: 'rejected', label: 'Rejected', className: 'bg-red-100 text-red-700' },
];

export const statusMeta = (status: string) => LOT_STATUSES.find((s) => s.value === status) || LOT_STATUSES[0];

/** Which workflow actions a role may take on a lot in its current status. */
export function allowedLotActions(lot: Pick<HarvestLot, 'status'> | null | undefined, role: string): LotAction[] {
  if (!lot) return [];
  const staff = role === 'admin' || role === 'agent';
  const actions: LotAction[] = [];
  if (staff && lot.status === 'recorded') actions.push('verify');
  if (staff && ['recorded', 'verified'].includes(lot.status)) actions.push('reject');
  if (lot.status === 'verified') actions.push('sell');
  if (lot.status === 'sold') actions.push('deliver');
  if (lot.status === 'recorded' && (role === 'farmer' || role === 'admin')) actions.push('delete');
  return actions;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};
const cleanParams = (params: object = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export async function listHarvestLots(
  filters: HarvestLotFilters = {}
): Promise<{ data: HarvestLot[]; pagination: Partial<PaginationMeta> }> {
  try {
    const response = await apiClient.get('/harvest-lots', { params: cleanParams(filters) });
    const body = response.data || {};
    return {
      data: Array.isArray(body.data) ? body.data : [],
      pagination: body.meta?.pagination || { page: 1, totalPages: 1, total: 0 },
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load harvest lots'));
  }
}

/** Farms the current user can record a lot against (farmers: own farms only). */
export async function getFarmOptions(search = ''): Promise<FarmOption[]> {
  try {
    const response = await apiClient.get('/harvest-lots/farm-options', { params: search ? { search } : {} });
    const data = extractData<unknown>(response);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load farms'));
  }
}

export async function getHarvestLotSummary(filters: HarvestLotSummaryFilters = {}): Promise<HarvestLotSummary> {
  try {
    const response = await apiClient.get('/harvest-lots/summary', { params: cleanParams(filters) });
    return extractData<HarvestLotSummary>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load harvest summary'));
  }
}

export async function createHarvestLot(payload: HarvestLotCreate): Promise<HarvestLot> {
  if (!payload?.farm_id) throw new Error('Please choose a farm');
  if (!payload.harvest_date) throw new Error('Harvest date is required');
  if (!payload.quantity_kg || Number(payload.quantity_kg) <= 0) throw new Error('Quantity must be greater than 0');
  try {
    const response = await apiClient.post('/harvest-lots', payload);
    return extractData<HarvestLot>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to record harvest lot'));
  }
}

const lotAction = (action: Exclude<LotAction, 'delete'>, fallback: string) =>
  async (id: string, payload: LotActionPayload = {}): Promise<HarvestLot> => {
    if (!id) throw new Error('Lot ID is required');
    try {
      const response = await apiClient.post(`/harvest-lots/${id}/${action}`, payload);
      return extractData<HarvestLot>(response);
    } catch (error) {
      throw new Error(errorMessage(error, fallback));
    }
  };

export const verifyHarvestLot = lotAction('verify', 'Failed to verify lot');
export const rejectHarvestLot = lotAction('reject', 'Failed to reject lot');
export const sellHarvestLot = lotAction('sell', 'Failed to record sale');
export const deliverHarvestLot = lotAction('deliver', 'Failed to mark lot as delivered');

export async function updateHarvestLot(id: string, payload: HarvestLotUpdate): Promise<HarvestLot> {
  try {
    const response = await apiClient.put(`/harvest-lots/${id}`, payload);
    return extractData<HarvestLot>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to update lot'));
  }
}

/** The API answers with data: null. */
export async function deleteHarvestLot(id: string): Promise<null> {
  try {
    const response = await apiClient.delete(`/harvest-lots/${id}`);
    return extractData<null>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to delete lot'));
  }
}

export async function getHarvestLotQr(id: string): Promise<LotQr> {
  try {
    const response = await apiClient.get(`/harvest-lots/${id}/qr`);
    return extractData<LotQr>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to generate QR code'));
  }
}

/** Public (no login) trace lookup used by the /trace/:lotCode page. */
export async function traceLot(lotCode: string): Promise<LotTrace> {
  if (!lotCode) throw new Error('Lot code is required');
  try {
    const response = await apiClient.get(`/traceability/${encodeURIComponent(lotCode.trim())}`);
    return extractData<LotTrace>(response);
  } catch (error) {
    if ((error as ApiError).response?.status === 404) throw new Error('No harvest lot found with this code.');
    throw new Error(errorMessage(error, 'Failed to look up lot'));
  }
}
