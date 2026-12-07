import apiClient, { extractData, type ApiEnvelope, type ApiError, type BasicPagination } from './apiClient';
import type { Gender } from './farmer-information';

/**
 * Activating imported farmers and completing their profiles (dash-api /api/activation),
 * plus the land-data issue list (/api/land/issues).
 * Types mirror dash-api src/routes/activation.ts and src/routes/land.ts.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

/** Query params; empty values are dropped before sending. */
type Filters = Record<string, string | number | boolean | null | undefined>;

/** '' (as from an "All" select) means no filter: empty values are not sent. */
export interface ActivationFilters extends Filters {
  status?: 'pending' | 'activated' | '';
  invited?: 'true' | 'false' | '';
  has_phone?: 'true' | 'false' | '';
  batch_id?: string;
  district?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/** Background SMS invitation job (one at a time, kept in server memory). */
export interface InviteJob {
  started_at: Timestamp;
  started_by: string;
  total: number;
  sent: number;
  failed: number;
  done: boolean;
  last_error?: string;
}

export interface ActivationSummary {
  total: number;
  activated: number;
  pending: number;
  pending_with_phone: number;
  pending_without_phone: number;
  invited_not_activated: number;
  sms_configured: boolean;
  invite_job: InviteJob | null;
}

export interface ActivationFarmer {
  id: string;
  full_name: string;
  phone: string | null;
  /** null for import placeholder addresses. */
  email: string | null;
  status: 'active' | 'inactive';
  activated: boolean;
  invited_at: Timestamp | null;
  can_activate: boolean;
  national_id: string | null;
  district: string | null;
  sector: string | null;
  member_no: number | null;
  /** 'registered', or the import source. */
  source: string;
  created_at: Timestamp;
}

/** meta.pagination, or { page: 1, totalPages: 1, total: 0 } when the API sent none. */
export type ActivationPagination = BasicPagination;

export interface InviteRequest {
  farmer_ids?: string[];
  batch_id?: string;
  district?: string;
  resend?: boolean;
  dry_run?: boolean;
}

/** Dry run / nothing to send: { recipients, sms_configured, sent: false }. Started: { recipients, job }. */
export interface InviteResult {
  recipients: number;
  sms_configured?: boolean;
  sent?: false;
  job?: InviteJob;
}

export interface ProfileItem {
  key: string;
  label: string;
  done: boolean;
  section: 'account' | 'personal' | 'farm' | 'land';
  farm_id?: string;
}

export interface ProfileStatus {
  percent: number;
  complete: boolean;
  missing: ProfileItem[];
  items: ProfileItem[];
  farm_id: string | null;
}

export interface LandIssue {
  code: string;
  message: string;
}

export interface LandIssueRow {
  farm_id: string;
  farm_name: string;
  farmer_name: string;
  farmer_id: string;
  district: string | null;
  sector: string | null;
  upi: string | null;
  verified: boolean;
  issues: LandIssue[];
}

export interface LandIssues {
  farms_checked: number;
  /** Issue code → number of farms. */
  counts: Record<string, number>;
  total: number;
  page: number;
  limit: number;
  items: LandIssueRow[];
}

export interface ActivationFarmerDetail {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  credentials_claimed: boolean;
  activation_invited_at: Timestamp | null;
  farmer_profile: {
    id_number: string | null;
    gender: Gender | null;
    age: number | null;
    province: string | null;
    district: string | null;
    sector: string | null;
    cell: string | null;
    village: string | null;
    farm_province: string | null;
    farm_district: string | null;
    farm_sector: string | null;
    farm_cell: string | null;
    farm_village: string | null;
  } | null;
}

export interface ActivationFarmerUpdate {
  full_name?: string;
  phone?: string;
  national_id?: string;
  gender?: Gender | '';
  age?: number | string | null;
  province?: string;
  district?: string;
  sector?: string | null;
  cell?: string | null;
  village?: string | null;
  farm_district?: string;
  farm_sector?: string | null;
  farm_cell?: string | null;
  farm_village?: string | null;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};
const clean = (params: Filters = {}) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** Activation counters (filters: batch_id, district, search). */
export async function getActivationSummary(filters: ActivationFilters = {}): Promise<ActivationSummary> {
  try {
    return extractData<ActivationSummary>(await apiClient.get('/activation/summary', { params: clean(filters) }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load activation summary'));
  }
}

/** Farmers with their activation state. filters: status, invited, has_phone, batch_id, district, search, page, limit */
export async function listActivationFarmers(
  filters: ActivationFilters = {}
): Promise<{ data: ActivationFarmer[]; pagination: ActivationPagination }> {
  try {
    const response = await apiClient.get<Partial<ApiEnvelope<ActivationFarmer[]>>>('/activation/farmers', { params: clean(filters) });
    const body = response.data || {};
    return { data: Array.isArray(body.data) ? body.data : [], pagination: body.meta?.pagination || { page: 1, totalPages: 1, total: 0 } };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load farmers'));
  }
}

/** { farmer_ids?, batch_id?, district?, resend?, dry_run? } → { recipients, … } */
export async function sendActivationInvites(body: InviteRequest): Promise<InviteResult> {
  try {
    return extractData<InviteResult>(await apiClient.post('/activation/invites', body));
  } catch (error) {
    throw new Error(errorMessage(error, 'Could not send the invitations'));
  }
}

/** The current invitation job, or null when none ran since the server started (or on error). */
export async function getInviteStatus(): Promise<InviteJob | null> {
  try {
    return extractData<InviteJob | null>(await apiClient.get('/activation/invites/status'));
  } catch {
    return null;
  }
}

/** The signed-in farmer's profile completeness. */
export async function getMyProfileStatus(): Promise<ProfileStatus> {
  try {
    return extractData<ProfileStatus>(await apiClient.get('/activation/me'));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load your profile status'));
  }
}

/** Farms whose land data needs work: filters code, district, page, limit. */
export async function getLandIssues(
  filters: { code?: string; district?: string; page?: number; limit?: number } = {}
): Promise<LandIssues> {
  try {
    return extractData<LandIssues>(await apiClient.get('/land/issues', { params: clean(filters) }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load land issues'));
  }
}

/** Account + profile fields staff can complete for one farmer. */
export async function getActivationFarmer(id: string): Promise<ActivationFarmerDetail> {
  try {
    return extractData<ActivationFarmerDetail>(await apiClient.get(`/activation/farmers/${id}`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load the farmer'));
  }
}

/** Save missing details (phone, national ID, gender, age, home and farm location). */
export async function updateActivationFarmer(id: string, body: ActivationFarmerUpdate): Promise<ActivationFarmerDetail> {
  try {
    return extractData<ActivationFarmerDetail>(await apiClient.patch(`/activation/farmers/${id}`, body));
  } catch (error) {
    throw new Error(errorMessage(error, 'Could not save the farmer'));
  }
}
