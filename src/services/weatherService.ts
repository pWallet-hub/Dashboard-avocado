import apiClient, { extractData, type ApiError } from './apiClient';
import type { Tone } from '../components/Ui/kit';

/**
 * Live weather (dash-api /api/weather, data from Open-Meteo). Types mirror
 * dash-api src/routes/weather.ts and src/services/weatherProvider.ts.
 * Every number carries a `source` id from `sources`.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;
/** YYYY-MM-DD */
type DateString = string;

export interface WeatherSource {
  id: string;
  name: string;
  url: string | null;
  licence?: string;
  licence_url?: string;
  attribution?: string;
  used_for: string;
}

export interface CurrentWeather {
  temperature_c: number;
  humidity_pct: number;
  rainfall_mm: number;
  wind_speed_kmh: number;
  soil_moisture_pct: number | null;
  conditions: string;
  observed_at: Timestamp;
  apparent_temperature_c?: number | null;
  wind_gusts_kmh?: number | null;
  wind_direction_deg?: number | null;
  cloud_cover_pct?: number | null;
  weather_code?: number | null;
  is_day?: boolean;
}

export interface DailyForecast {
  date: DateString;
  temp_min_c: number;
  temp_max_c: number;
  rainfall_mm: number;
  rain_probability_pct: number | null;
  humidity_pct: number | null;
  conditions: string;
  weather_code?: number | null;
  rain_hours?: number | null;
  wind_max_kmh?: number | null;
  gusts_max_kmh?: number | null;
  uv_index_max?: number | null;
  sunshine_hours?: number | null;
  et0_mm?: number | null;
  sunrise?: string | null;
  sunset?: string | null;
}

export interface HourlyPoint {
  time: string;
  temperature_c: number | null;
  humidity_pct: number | null;
  rain_mm: number | null;
  rain_probability_pct: number | null;
  wind_speed_kmh: number | null;
  wind_gusts_kmh: number | null;
  uv_index: number | null;
  et0_mm: number | null;
  leaf_wetness_pct: number | null;
  weather_code: number | null;
  conditions: string;
  soil_moisture_0_1_m3: number | null;
  soil_moisture_3_9_m3: number | null;
  soil_moisture_9_27_m3: number | null;
  soil_temperature_6cm_c: number | null;
}

/** The old display strings ("23°C", "70%", "1.2mm", "12 km/h") kept for older screens. */
export interface LegacyCurrent {
  temperature: string;
  humidity: string;
  rainfall: string;
  wind_speed: string;
  conditions: string;
}

export interface CurrentWeatherResult extends LegacyCurrent {
  location: string;
  resolved_location: string;
  source: string;
  current: CurrentWeather;
  sources: WeatherSource[];
  timestamp: Timestamp;
}

export interface WeatherForecastResult {
  location: string;
  resolved_location: string;
  source: string;
  forecast: Array<DailyForecast & { temperature: string; humidity: string; rainfall: string }>;
  sources: WeatherSource[];
  generated_at: Timestamp;
}

export interface FarmConditions {
  farm_id: string;
  farm_name: string;
  location: string;
  weather_point: string;
  source: string;
  current_conditions: LegacyCurrent & { soil_moisture: string; rainfall_today: string; observed_at: Timestamp };
  current: CurrentWeather;
  forecast: DailyForecast[];
  recommendations: string[];
  sources: WeatherSource[];
}

export type NormalStatus = 'much_drier' | 'drier' | 'normal' | 'wetter' | 'much_wetter';
export type AdviceLevel = 'good' | 'caution' | 'warning';
export type SoilStatus = 'dry' | 'moist' | 'wet' | 'waterlogged';

export interface Advice {
  id: 'spraying' | 'irrigation' | 'disease' | 'heat' | 'harvest' | 'rain';
  level: AdviceLevel;
  title: string;
  message: string;
  details: string[];
  source: 'derived';
  based_on: string[];
}

export interface WeatherAlert {
  id: string;
  level: 'warning' | 'watch';
  title: string;
  message: string;
  date: DateString;
  source: 'derived';
  based_on: string[];
}

export interface SprayWindow {
  start: string;
  end: string;
  hours: number;
}

export interface WaterBalancePart {
  rain_mm: number;
  et0_mm: number;
  balance_mm: number;
}

export interface WaterBalance {
  source: 'derived';
  based_on: string[];
  past_7d: WaterBalancePart | null;
  next_7d: WaterBalancePart | null;
}

export interface RainfallHistory {
  source: 'open-meteo-archive';
  end_date: DateString;
  years_compared: number;
  windows: {
    days: number;
    start_date: DateString;
    end_date: DateString;
    actual_mm: number;
    normal_mm: number | null;
    pct_of_normal: number | null;
    status: NormalStatus | null;
    label: string | null;
    et0_mm: number | null;
  }[];
  periods: { start_date: DateString; end_date: DateString; actual_mm: number; normal_mm: number | null }[];
}

export interface WeatherPoint {
  lat: number;
  lng: number;
  label: string;
  source: 'farm_gps' | 'district_centre' | 'query';
  approximate: boolean;
  farm_id?: string | null;
  farm_name?: string | null;
  district?: string | null;
}

export interface SoilNow {
  source: string;
  observed_at: string;
  moisture_0_1cm_m3: number | null;
  moisture_3_9cm_m3: number | null;
  moisture_9_27cm_m3: number | null;
  temperature_6cm_c: number | null;
  status: SoilStatus | null;
  deep_status: SoilStatus | null;
}

/**
 * GET /weather/overview. The forecast part (current … harvest_days) is absent
 * when forecast_available is false; `partial` / `errors` say which upstream failed.
 */
export interface WeatherOverview {
  location: WeatherPoint;
  forecast_available: boolean;
  current?: CurrentWeather & { source: string };
  today?: (DailyForecast & { source: string }) | null;
  /** Next 48 hours. */
  hourly?: Array<HourlyPoint & { spray_ok: boolean }>;
  hourly_source?: string;
  /** Today and up to 15 more days. */
  daily?: Array<DailyForecast & { harvest_ok: boolean }>;
  daily_source?: string;
  past_daily?: DailyForecast[];
  soil?: SoilNow | null;
  water_balance?: WaterBalance;
  elevation_m?: number | null;
  advice?: Advice[];
  alerts?: WeatherAlert[];
  spray_windows?: SprayWindow[];
  harvest_days?: DateString[];
  rainfall_history: RainfallHistory | null;
  /** ADVICE_THRESHOLDS: groups of numbers (°C, %, mm, km/h, m³/m³). */
  thresholds: Record<string, Record<string, number>>;
  partial: boolean;
  errors: { part: string; message: string }[];
  sources: WeatherSource[];
  generated_at: Timestamp;
  /** The farmer's farms, for the picker (empty for staff). */
  farms: { id: string; name: string; district: string | null; has_gps: boolean }[];
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Current weather for a location
export async function getCurrentWeather(location: string): Promise<CurrentWeatherResult> {
  try {
    if (!location || typeof location !== 'string') {
      throw new Error('Location is required');
    }

    const response = await apiClient.get('/weather/current', { params: { location } });
    return extractData<CurrentWeatherResult>(response);
  } catch (error) {
    console.error('Error in getCurrentWeather:', error);
    throw new Error(errorMessage(error, 'Failed to load current weather'));
  }
}

// Daily weather forecast for a location: `days` 1–16 (the API clamps it), default 7
export async function getForecast(location: string, days = 7): Promise<WeatherForecastResult> {
  try {
    if (!location || typeof location !== 'string') {
      throw new Error('Location is required');
    }

    const params: { location: string; days?: number } = { location };
    if (days) params.days = days;

    const response = await apiClient.get('/weather/forecast', { params });
    return extractData<WeatherForecastResult>(response);
  } catch (error) {
    console.error('Error in getForecast:', error);
    throw new Error(errorMessage(error, 'Failed to load forecast'));
  }
}

// Weather conditions specific to a farm, including farming recommendations
export async function getFarmConditions(farmId: string): Promise<FarmConditions> {
  try {
    if (!farmId) {
      throw new Error('Farm ID is required');
    }

    const response = await apiClient.get('/weather/farm-conditions', { params: { farm_id: farmId } });
    return extractData<FarmConditions>(response);
  } catch (error) {
    console.error('Error in getFarmConditions:', error);
    throw new Error(errorMessage(error, 'Failed to load farm conditions'));
  }
}

// Weather for multiple locations at once
export async function getMultiLocationWeather(locations: string[]): Promise<CurrentWeatherResult[]> {
  try {
    if (!Array.isArray(locations) || locations.length === 0) {
      throw new Error('At least one location is required');
    }

    const response = await apiClient.post('/weather/multi-location', { locations });
    return extractData<CurrentWeatherResult[]>(response);
  } catch (error) {
    console.error('Error in getMultiLocationWeather:', error);
    throw new Error(errorMessage(error, 'Failed to load multi-location weather'));
  }
}

/**
 * Everything for the farmer weather page in one call: current, 48 h hourly,
 * 16-day daily, soil, water balance, rainfall vs the 10-year normal, advice,
 * alerts and `sources`. Pass one of: { farmId } | { lat, lng } | { district }.
 * With nothing, a farmer gets their first farm (or profile district).
 */
export async function getWeatherOverview(
  { farmId, lat, lng, district }: { farmId?: string; lat?: number | string | null; lng?: number | string | null; district?: string } = {}
): Promise<WeatherOverview> {
  try {
    const params: { lat?: number | string; lng?: number | string; farm_id?: string; district?: string } = {};
    if (lat != null && lng != null) {
      params.lat = lat;
      params.lng = lng;
    } else if (farmId) {
      params.farm_id = farmId;
    } else if (district) {
      params.district = district;
    }
    const response = await apiClient.get('/weather/overview', { params, timeout: 45000 });
    return extractData<WeatherOverview>(response);
  } catch (error) {
    console.error('Error in getWeatherOverview:', error);
    throw new Error(errorMessage(error, 'Failed to load weather'));
  }
}

/** Meaning of the rainfall-vs-normal status codes, for labels and colours. */
export const NORMAL_STATUS: Record<NormalStatus, { label: string; tone: Tone }> = {
  much_drier: { label: 'Much drier than normal', tone: 'rose' },
  drier: { label: 'Drier than normal', tone: 'amber' },
  normal: { label: 'About normal', tone: 'brand' },
  wetter: { label: 'Wetter than normal', tone: 'blue' },
  much_wetter: { label: 'Much wetter than normal', tone: 'blue' },
};
