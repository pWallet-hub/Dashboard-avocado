import apiClient, { extractData, type ApiError } from './apiClient';
import type { Pagination as PaginationMeta } from './apiClient';

/**
 * Farmer surveys and the survey / member-register Excel import (dash-api /api/surveys).
 * Types mirror dash-api src/routes/surveys.ts, src/services/farmerImport.ts and the
 * SurveyImportBatch / FarmSurvey models in prisma/schema.prisma.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

/** 'survey' = field survey, 'register' = member list (accounts and farms only). */
export type ImportKind = 'survey' | 'register';
export type ImportStatus = 'previewed' | 'committing' | 'committed' | 'failed';
export type BatchRowFilter = 'all' | 'errors' | 'warnings' | 'duplicates';

/** An existing farmer account a row was matched to. */
export type RowMatch = { type: 'national_id' | 'phone'; farmer_id: string; farmer_name: string } | null;

/** One spreadsheet row as the preview shows it. */
export interface ImportRow {
  row_number: number;
  sheet: string | null;
  farmer_name: string | null;
  national_id: string | null;
  phone: string | null;
  district: string | null;
  sector: string | null;
  trees: number | null;
  upi: string | null;
  has_location: boolean;
  match: RowMatch;
  /** Why the row is skipped on commit (e.g. merged into an earlier row). */
  skip: string | null;
  errors: string[];
  warnings: string[];
}

export interface ImportCounts {
  total_rows: number;
  valid_rows: number;
  error_rows: number;
  duplicate_rows: number;
  warning_rows: number;
  matched_existing: number;
  new_farmers: number;
  with_location: number;
  with_upi: number;
  without_phone: number;
}

export interface ImportSheet {
  name: string;
  rows: number;
  /** Set when the sheet was not imported (e.g. no recognisable header row). */
  skipped_reason?: string;
  note?: string;
}

export interface ImportPreview extends ImportCounts {
  batch_id: string;
  file_name: string;
  kind: ImportKind;
  /** Sheet name when the workbook has one sheet. */
  sheet: string | null;
  sheets: ImportSheet[];
  columns: {
    recognized: Array<{ header: string; field: string }>;
    unrecognized: string[];
    missing_core: string[];
  };
  /** First 200 rows. */
  rows: ImportRow[];
}

export interface ImportResult {
  options: { create_accounts: boolean; update_profiles: boolean };
  created_farmers: number;
  linked_farmers: number;
  skipped_no_account: number;
  accounts_without_phone: number;
  created_farms: number;
  updated_farms: number;
  upis_saved: number;
  upi_conflicts: number;
  surveys: number;
  skipped_invalid: number;
  skipped_duplicates: number;
  failed: Array<{ row_number: number; sheet?: string; error: string }>;
  /** First accounts created (capped). Left out by the batch list and status endpoints. */
  new_accounts?: Array<{ row_number: number; farmer_id: string; name: string; phone: string | null }>;
}

export interface ImportBatchSummary {
  id: string;
  file_name: string;
  kind: ImportKind;
  status: ImportStatus;
  total_rows: number;
  valid_rows: number;
  error_rows: number;
  /** Rows processed so far by the commit. */
  progress: number;
  result: ImportResult | null;
  created_at: Timestamp;
  committed_at: Timestamp | null;
  creator: { full_name: string };
}

export interface ImportBatchDetail extends ImportCounts {
  id: string;
  batch_id: string;
  file_name: string;
  kind: ImportKind;
  status: ImportStatus;
  sheets: ImportSheet[] | null;
  progress: number;
  result: ImportResult | null;
  created_by: string;
  committed_at: Timestamp | null;
  created_at: Timestamp;
  running: boolean;
  filter: BatchRowFilter;
  total_filtered: number;
  page: number;
  rows: ImportRow[];
}

export interface ImportProgress {
  id: string;
  status: ImportStatus;
  progress: number;
  total_rows: number;
  result: ImportResult | null;
  committed_at: Timestamp | null;
  created_by: string;
  running: boolean;
}

/** 202 answer: the import continues in the background. */
export interface ImportStarted {
  background: true;
  batch_id: string;
  status: 'committing';
  progress: number;
  total_rows: number;
}

export interface CommitOptions {
  create_accounts?: boolean;
  update_profiles?: boolean;
}

/** A survey in the list (a subset of the columns). */
export interface SurveyListItem {
  id: string;
  owner_name: string | null;
  respondent_name: string | null;
  sex: string | null;
  farmer_age: number | null;
  national_id: string | null;
  farmer_contact: string | null;
  province: string | null;
  district: string | null;
  sector: string | null;
  cell: string | null;
  village: string | null;
  interview_date: Timestamp | null;
  enumerator_name: string | null;
  physical_tree_count: number | null;
  hass_trees: number | null;
  fuerte_trees: number | null;
  farm_area: number | null;
  latitude: number | null;
  longitude: number | null;
  ever_harvested: boolean | null;
  uses_fertilizer: boolean | null;
  uses_credit: boolean | null;
  farmer_id: string | null;
  farm_id: string | null;
}

/** The full survey record, with every original spreadsheet column in raw. */
export interface Survey extends SurveyListItem {
  batch_id: string | null;
  row_number: number | null;
  survey_province: string | null;
  survey_district: string | null;
  enumerator_contact: string | null;
  consent: boolean | null;
  respondent_contact: string | null;
  respondent_is_owner: boolean | null;
  respondent_role: string | null;
  respondent_position: string | null;
  has_disability: boolean | null;
  date_of_birth: Timestamp | null;
  land_owner: string | null;
  farm_zoning: string | null;
  tree_arrangement: string | null;
  seedling_sources: string[];
  varieties: string[];
  planting_date: Timestamp | null;
  avocados_per_tree: number | null;
  fruits_per_tree_per_year: number | null;
  total_tons: number | null;
  price_per_avocado: number | null;
  fertilizer_types: string[];
  uses_pesticides: boolean | null;
  pesticide_types: string[];
  input_access: string[];
  selling_channels: string[];
  selling_site: string | null;
  main_market_outlet: string | null;
  production_info_access: string[];
  market_info_access: string[];
  credit_access: string[];
  aggregation_effectiveness: string | null;
  challenges: string | null;
  raw: Record<string, unknown>;
  created_at: Timestamp;
  updated_at: Timestamp;
  farmer: { id: string; full_name: string; phone: string | null; credentials_claimed: boolean } | null;
  farm: { id: string; farmName: string; upi: string | null } | null;
  batch: { id: string; file_name: string; created_at: Timestamp } | null;
}

/** Yes answers among those who answered; pct is null when nobody answered. */
export interface SurveyRate {
  yes: number;
  answered: number;
  pct: number | null;
}

export interface LabelCount {
  label: string;
  count: number;
}

export interface SurveyAnalytics {
  totals: {
    surveys: number;
    linked_farmers: number;
    with_location: number;
    trees: number;
    hass_trees: number;
    fuerte_trees: number;
    total_tons: number;
    avg_price_per_avocado: number | null;
    avg_farm_area: number | null;
    avg_age: number | null;
  };
  sex: { male: number; female: number; unknown: number };
  age_groups: LabelCount[];
  rates: Record<
    'uses_fertilizer' | 'uses_pesticides' | 'uses_credit' | 'ever_harvested' | 'has_disability' | 'respondent_is_owner',
    SurveyRate
  >;
  by_district: Array<{ district: string; province: string | null; surveys: number; trees: number; tons: number; with_location: number }>;
  top: Record<
    | 'seedling_sources'
    | 'selling_channels'
    | 'main_market_outlet'
    | 'market_info_access'
    | 'production_info_access'
    | 'credit_access'
    | 'fertilizer_types'
    | 'challenges'
    | 'aggregation_effectiveness'
    | 'varieties',
    LabelCount[]
  >;
}

export interface SurveyFilters {
  province?: string;
  district?: string;
  sector?: string;
  sex?: string;
  batch_id?: string;
  has_location?: string | boolean;
  linked?: string | boolean;
  search?: string;
  page?: number;
  limit?: number;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};
const cleanParams = (params: object = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** Upload the survey spreadsheet and get a validated preview (nothing is imported yet). */
export async function previewSurveyImport(file: File): Promise<ImportPreview> {
  if (!file) throw new Error('Choose an Excel or CSV file first');
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('Only .xlsx, .xls or .csv files are supported');
  const form = new FormData();
  form.append('file', file);
  try {
    const response = await apiClient.post('/surveys/import/preview', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 180000,
    });
    return extractData<ImportPreview>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Could not read the spreadsheet'));
  }
}

export async function getImportBatch(
  batchId: string,
  { filter = 'all', page = 1, limit = 50 }: { filter?: BatchRowFilter; page?: number; limit?: number } = {}
): Promise<ImportBatchDetail> {
  try {
    const response = await apiClient.get(`/surveys/import/batches/${batchId}`, { params: { filter, page, limit } });
    return extractData<ImportBatchDetail>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load import batch'));
  }
}

export async function listImportBatches(): Promise<ImportBatchSummary[]> {
  try {
    const response = await apiClient.get('/surveys/import/batches');
    const data = extractData<unknown>(response);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load previous imports'));
  }
}

/** Cheap progress check while a large import runs in the background. */
export async function getImportStatus(batchId: string): Promise<ImportProgress> {
  try {
    return extractData<ImportProgress>(await apiClient.get(`/surveys/import/batches/${batchId}/status`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load import progress'));
  }
}

/**
 * Start the import. Small files finish right away ({ ...result });
 * large ones answer 202 with { status: 'committing' } — poll getImportStatus.
 */
export async function commitSurveyImport(batchId: string, options: CommitOptions = {}): Promise<ImportResult | ImportStarted> {
  try {
    const response = await apiClient.post(`/surveys/import/batches/${batchId}/commit`, options, { timeout: 120000 });
    if (response.status === 202) return { background: true, ...extractData<Omit<ImportStarted, 'background'>>(response) };
    return extractData<ImportResult>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Import failed'));
  }
}

export async function listSurveys(
  filters: SurveyFilters = {}
): Promise<{ data: SurveyListItem[]; pagination: Partial<PaginationMeta> }> {
  try {
    const response = await apiClient.get('/surveys', { params: cleanParams(filters) });
    const body = response.data || {};
    return { data: Array.isArray(body.data) ? body.data : [], pagination: body.meta?.pagination || { page: 1, totalPages: 1, total: 0 } };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load surveys'));
  }
}

export async function getSurvey(id: string): Promise<Survey> {
  try {
    return extractData<Survey>(await apiClient.get(`/surveys/${id}`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load survey'));
  }
}

export async function getSurveyAnalytics(filters: SurveyFilters = {}): Promise<SurveyAnalytics> {
  try {
    return extractData<SurveyAnalytics>(await apiClient.get('/surveys/analytics', { params: cleanParams(filters) }));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load survey analytics'));
  }
}

/** Download a binary endpoint with the auth header and save it as a file. */
async function download(path: string, params: object, fallbackName: string): Promise<void> {
  const response = await apiClient.get<Blob>(path, { params: cleanParams(params), responseType: 'blob', timeout: 180000 });
  const disposition = String(response.headers?.['content-disposition'] || '');
  const name = disposition.match(/filename="?([^"]+)"?/)?.[1] || fallbackName;
  const url = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportSurveys(filters: SurveyFilters = {}): Promise<void> {
  try {
    await download('/surveys/export', filters, 'farmer-surveys.xlsx');
  } catch (error) {
    throw new Error(errorMessage(error, 'Export failed'));
  }
}

export async function downloadSurveyTemplate(): Promise<void> {
  try {
    await download('/surveys/template', {}, 'farmer-survey-template.xlsx');
  } catch (error) {
    throw new Error(errorMessage(error, 'Could not download the template'));
  }
}
