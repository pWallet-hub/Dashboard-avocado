import apiClient, { extractData, type ApiError } from './apiClient';
import type { Pagination as PaginationMeta } from './apiClient';

/**
 * Avocado market prices (dash-api /api/market-prices).
 * Types mirror dash-api src/routes/marketPrices.ts and the MarketPrice model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type PriceType = 'farm_gate' | 'wholesale' | 'retail' | 'export';
/** Produce grade, shared by market prices, harvest lots and opportunities. */
export type Grade = 'export' | 'grade_a' | 'grade_b' | 'processing' | 'reject';

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

export interface MarketPrice {
  id: string;
  commodity: string;
  variety: string;
  grade: Grade;
  price_type: PriceType;
  /** RWF per kg */
  price_per_kg: number;
  currency: string;
  province: string;
  district: string;
  market_name: string | null;
  source: string | null;
  price_date: Timestamp;
  notes: string | null;
  recorded_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Included by the list endpoint only. */
  recorder?: { id: string; full_name: string; role: string } | null;
}

export interface PriceSummaryRow {
  price_type: PriceType;
  average_price: number | null;
  min_price: number | null;
  max_price: number | null;
  observations: number;
  previous_average: number | null;
  change_pct: number | null;
}

export interface PriceSummary {
  /** Missing only in the empty fallback. */
  period_days?: number;
  variety?: string;
  summary: PriceSummaryRow[];
}

export interface TrendPoint {
  /** YYYY-MM-DD: the day, or the Monday of the week. */
  period: string;
  price_type: PriceType;
  average_price: number;
  min_price?: number;
  max_price?: number;
  observations?: number;
}

export interface PriceTrends {
  /** Missing only in the empty fallback. */
  interval?: 'day' | 'week';
  days?: number;
  series: TrendPoint[];
}

/** One chart row per period, one column per price type. */
export type TrendRow = { period: string } & Partial<Record<PriceType, number>>;

export interface MarketPriceFilters {
  commodity?: string;
  variety?: string;
  grade?: string;
  price_type?: string;
  province?: string;
  district?: string;
  from?: string;
  to?: string;
  days?: number | string;
  interval?: 'day' | 'week';
  page?: number;
  limit?: number;
}

export interface MarketPriceCreate {
  /** May come from a form input as a string; sent as a number. */
  price_per_kg: number | string;
  province: string;
  district: string;
  price_type?: PriceType;
  grade?: Grade;
  variety?: string;
  commodity?: string;
  market_name?: string;
  source?: string;
  notes?: string;
  currency?: string;
  price_date?: string;
}

export type MarketPriceUpdate = Partial<MarketPriceCreate>;

export const PRICE_TYPES: Option<PriceType>[] = [
  { value: 'farm_gate', label: 'Farm gate' },
  { value: 'wholesale', label: 'Wholesale' },
  { value: 'retail', label: 'Retail' },
  { value: 'export', label: 'Export' },
];

export const GRADES: Option<Grade>[] = [
  { value: 'export', label: 'Export' },
  { value: 'grade_a', label: 'Grade A' },
  { value: 'grade_b', label: 'Grade B' },
  { value: 'processing', label: 'Processing' },
  { value: 'reject', label: 'Reject' },
];

export const labelFor = (list: Option[], value: string | null | undefined): string =>
  list.find((i) => i.value === value)?.label || value || '—';

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

/** Drop empty filter values so they are not sent as `?district=`. */
const cleanParams = (params: object = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** List price observations. Returns { data, pagination }. */
export async function listMarketPrices(
  filters: MarketPriceFilters = {}
): Promise<{ data: MarketPrice[]; pagination: Partial<PaginationMeta> }> {
  try {
    const response = await apiClient.get('/market-prices', { params: cleanParams(filters) });
    const body = response.data || {};
    return {
      data: Array.isArray(body.data) ? body.data : [],
      pagination: body.meta?.pagination || { page: 1, totalPages: 1, total: 0 },
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load market prices'));
  }
}

/** Most recent price per district / variety / grade / price type. */
export async function getLatestPrices(filters: MarketPriceFilters = {}): Promise<MarketPrice[]> {
  try {
    const response = await apiClient.get('/market-prices/latest', { params: cleanParams(filters) });
    const data = extractData<unknown>(response);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load latest prices'));
  }
}

/** National averages per price type with % change vs the previous period. */
export async function getPriceSummary(filters: MarketPriceFilters = {}): Promise<PriceSummary> {
  try {
    const response = await apiClient.get('/market-prices/summary', { params: cleanParams(filters) });
    return extractData<PriceSummary | null>(response) || { summary: [] };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load price summary'));
  }
}

/** Day/week price series: { interval, days, series: [{ period, price_type, average_price, ... }] } */
export async function getPriceTrends(filters: MarketPriceFilters = {}): Promise<PriceTrends> {
  try {
    const response = await apiClient.get('/market-prices/trends', { params: cleanParams(filters) });
    return extractData<PriceTrends | null>(response) || { series: [] };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load price trends'));
  }
}

export async function createMarketPrice(payload: MarketPriceCreate): Promise<MarketPrice> {
  if (!payload?.price_per_kg || Number(payload.price_per_kg) <= 0) throw new Error('Price per kg must be greater than 0');
  if (!payload.province || !payload.district) throw new Error('Province and district are required');
  try {
    const response = await apiClient.post('/market-prices', { ...payload, price_per_kg: Number(payload.price_per_kg) });
    return extractData<MarketPrice>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to record price'));
  }
}

export async function updateMarketPrice(id: string, payload: MarketPriceUpdate): Promise<MarketPrice> {
  if (!id) throw new Error('Price ID is required');
  try {
    const response = await apiClient.put(`/market-prices/${id}`, payload);
    return extractData<MarketPrice>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to update price'));
  }
}

/** The API answers with data: null. */
export async function deleteMarketPrice(id: string): Promise<null> {
  if (!id) throw new Error('Price ID is required');
  try {
    const response = await apiClient.delete(`/market-prices/${id}`);
    return extractData<null>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to delete price'));
  }
}

/**
 * Pivot the trends series into chart rows: [{ period, farm_gate, wholesale, ... }].
 */
export function pivotTrendSeries(series: Array<Pick<TrendPoint, 'period' | 'price_type' | 'average_price'>> = []): TrendRow[] {
  const rows = new Map<string, TrendRow>();
  for (const point of series) {
    const row = rows.get(point.period) || { period: point.period };
    row[point.price_type] = point.average_price;
    rows.set(point.period, row);
  }
  return [...rows.values()].sort((a, b) => a.period.localeCompare(b.period));
}
