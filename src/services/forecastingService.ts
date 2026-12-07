import apiClient, { extractData, type ApiError } from './apiClient';
import type { Page } from './apiClient';

/**
 * Harvest forecasts (dash-api /api/forecasting).
 * Types mirror dash-api src/routes/forecasting.ts and the HarvestForecast model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export interface HarvestForecast {
  id: string;
  forecast_number: string;
  /** null for a regional (province/district) forecast. */
  farm_id: string | null;
  province: string | null;
  district: string | null;
  forecast_year: number;
  forecast_season: string | null;
  predicted_kg: number;
  confidence_pct: number;
  actual_kg: number | null;
  variance_pct: number | null;
  basis: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  farm: { farmName: string; farmer_id: string } | null;
}

/** A forecast with actual_kg, rated by its variance (|variance| < 10 % = on_track). */
export interface ForecastComparison extends HarvestForecast {
  accuracy_rating: 'on_track' | 'over' | 'under';
}

/** Totals per province for one year. */
export interface RegionalForecast {
  province: string | null;
  total_predicted_kg: number;
  total_actual_kg: number;
  farm_count: number;
}

export interface ForecastInput {
  farm_id?: string;
  province?: string;
  district?: string;
  forecast_year?: number | string;
  forecast_season?: string;
  predicted_kg?: number | string;
  actual_kg?: number | string | null;
  confidence_pct?: number | string;
  basis?: string;
  notes?: string;
}

export interface ForecastListOptions {
  page?: number;
  limit?: number;
  farm_id?: string;
  province?: string;
  district?: string;
  forecast_year?: number | string;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

/** A bare array, or `{ data: [...] }`. */
const listOf = <T>(extractedData: T[] | { data?: T[] } | null | undefined): T[] =>
  Array.isArray(extractedData) ? extractedData : (extractedData?.data || []);

// List harvest forecasts (optionally filtered)
export async function listForecasts(options: ForecastListOptions = {}): Promise<HarvestForecast[]> {
  try {
    const params: ForecastListOptions = {};
    if (options.farm_id) params.farm_id = options.farm_id;
    if (options.province) params.province = options.province;
    if (options.district) params.district = options.district;
    if (options.forecast_year) params.forecast_year = options.forecast_year;

    const response = await apiClient.get('/forecasting', { params });
    return listOf(extractData<HarvestForecast[]>(response));
  } catch (error) {
    console.error('Error in listForecasts:', error);
    throw new Error(errorMessage(error, 'Failed to load harvest forecasts'));
  }
}

// Get a single harvest forecast by ID
export async function getForecast(forecastId: string): Promise<HarvestForecast> {
  try {
    if (!forecastId) {
      throw new Error('Forecast ID is required');
    }

    const response = await apiClient.get(`/forecasting/${forecastId}`);
    return extractData<HarvestForecast>(response);
  } catch (error) {
    console.error('Error in getForecast:', error);
    throw new Error(errorMessage(error, 'Failed to get harvest forecast'));
  }
}

// Create a harvest forecast
export async function createForecast(forecastData: ForecastInput): Promise<HarvestForecast> {
  try {
    if (!forecastData || typeof forecastData !== 'object') {
      throw new Error('Forecast data is required');
    }
    if (!forecastData.forecast_year) {
      throw new Error('Forecast year is required');
    }
    if (forecastData.predicted_kg === undefined || forecastData.predicted_kg === null || forecastData.predicted_kg === '') {
      throw new Error('Predicted kg is required');
    }

    const response = await apiClient.post('/forecasting', forecastData);
    return extractData<HarvestForecast>(response);
  } catch (error) {
    console.error('Error in createForecast:', error);
    throw new Error(errorMessage(error, 'Failed to create harvest forecast'));
  }
}

// Update a forecast (including actual kg when harvested)
export async function updateForecast(forecastId: string, forecastData: ForecastInput): Promise<HarvestForecast> {
  try {
    if (!forecastId) {
      throw new Error('Forecast ID is required');
    }
    if (!forecastData || typeof forecastData !== 'object') {
      throw new Error('Valid forecast data is required');
    }

    const response = await apiClient.put(`/forecasting/${forecastId}`, forecastData);
    return extractData<HarvestForecast>(response);
  } catch (error) {
    console.error('Error in updateForecast:', error);
    throw new Error(errorMessage(error, 'Failed to update harvest forecast'));
  }
}

// Delete a forecast
export async function deleteForecast(forecastId: string): Promise<null> {
  try {
    if (!forecastId) {
      throw new Error('Forecast ID is required');
    }

    const response = await apiClient.delete(`/forecasting/${forecastId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in deleteForecast:', error);
    throw new Error(errorMessage(error, 'Failed to delete harvest forecast'));
  }
}

// List forecasts that have actual_kg recorded, with a computed accuracy_rating (admin/agent)
export async function compareForecast(options: Pick<ForecastListOptions, 'forecast_year' | 'province'> = {}): Promise<ForecastComparison[]> {
  try {
    const params: ForecastListOptions = {};
    if (options.forecast_year) params.forecast_year = options.forecast_year;
    if (options.province) params.province = options.province;

    const response = await apiClient.get('/forecasting/compare', { params });
    return listOf(extractData<ForecastComparison[]>(response));
  } catch (error) {
    console.error('Error in compareForecast:', error);
    throw new Error(errorMessage(error, 'Failed to load forecast comparison'));
  }
}

// Aggregated forecast vs actual per province for one forecast_year (admin/agent)
export async function getRegionalForecast(options: Pick<ForecastListOptions, 'forecast_year'> = {}): Promise<RegionalForecast[]> {
  try {
    const params: ForecastListOptions = {};
    if (options.forecast_year) params.forecast_year = options.forecast_year;
    const response = await apiClient.get('/forecasting/regional', { params });
    return listOf(extractData<RegionalForecast[]>(response));
  } catch (error) {
    console.error('Error in getRegionalForecast:', error);
    throw new Error(errorMessage(error, 'Failed to load regional forecast data'));
  }
}

// Paginated list of forecasts: returns { data, pagination } (pagination = meta.pagination).
export async function listForecastsPage(options: ForecastListOptions = {}): Promise<Page<HarvestForecast>> {
  const params: Partial<Record<keyof ForecastListOptions, string | number>> = {};
  (['page', 'limit', 'farm_id', 'province', 'district', 'forecast_year'] as const).forEach((k) => {
    if (options[k]) params[k] = options[k];
  });
  try {
    const response = await apiClient.get('/forecasting', { params });
    return {
      data: Array.isArray(response.data?.data) ? response.data.data : [],
      pagination: response.data?.meta?.pagination || {},
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load harvest forecasts'));
  }
}
