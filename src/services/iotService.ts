import type { AxiosResponse } from 'axios';
import apiClient, { extractData, type ApiError } from './apiClient';
import type { Tone } from '../components/Ui/kit';

/**
 * Smart Farm IoT: sensors, gateways and their readings (dash-api /api/iot).
 * Readings come from the data engine; a device the engine has not heard from
 * has state null / freshness NO_DATA. Missing data is never shown as zero.
 * Types mirror dash-api src/routes/iot.ts and src/services/engineData.ts.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type Freshness = 'FRESH' | 'DELAYED' | 'STALE' | 'OFFLINE' | 'NO_DATA';
export type BatteryState = 'UNKNOWN' | 'OK' | 'LOW';
export type GatewayStatus = 'pending' | 'active' | 'revoked';
export type DeviceStatus = 'commissioning' | 'active' | 'revoked';
export type GatewayConnection = 'NO_DATA' | 'ONLINE' | 'OFFLINE';
/** raw = every reading; others are min/avg/max/count per time bucket. */
export type Bucket = 'raw' | '15m' | '1h' | '1d';

/** Engine view of a device. Numeric readings are strings (exact decimals). */
export interface DeviceState {
  device_id: string;
  last_observed_at: Timestamp | null;
  last_received_at: Timestamp | null;
  last_sequence: number | null;
  freshness: Freshness;
  freshness_changed_at: Timestamp | null;
  battery_mv: string | null;
  battery_pct: string | null;
  rssi_dbm: string | null;
  snr_db: string | null;
  health_observed_at: Timestamp | null;
  battery_state: BatteryState;
}

export interface GatewayHealth {
  /** Readings stored on the gateway, not yet uploaded. */
  queue_depth?: number;
  [key: string]: unknown;
}

export interface GatewayState {
  gateway_id: string;
  last_batch_at: Timestamp | null;
  last_firmware_version: string | null;
  health: GatewayHealth | null;
  status: GatewayConnection;
  status_changed_at: Timestamp | null;
}

export interface LatestReading {
  metric: string;
  probe: string;
  value: string;
  unit: string;
  observed_at: Timestamp;
  received_at: Timestamp;
  quality_flags: string[];
}

export interface Gateway {
  id: string;
  serial: string;
  name: string;
  farm_id: string;
  farm_name?: string;
  status: GatewayStatus;
  firmware_version: string | null;
  notes: string | null;
  has_public_key: boolean;
  public_key_fingerprint: string | null;
  revoked_at: Timestamp | null;
  revoked_reason: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Admins only. */
  created_by?: string;
  revoked_by?: string | null;
  state: GatewayState | null;
}

export interface Device {
  id: string;
  serial: string;
  name: string;
  device_type: DeviceType;
  farm_id: string;
  gateway_id: string;
  gateway_name?: string;
  gateway_serial?: string;
  mesh_node_id: string | null;
  status: DeviceStatus;
  report_interval_seconds: number;
  /** null = no battery alerts. */
  low_battery_mv: number | null;
  zone_label: string | null;
  latitude: number | null;
  longitude: number | null;
  activated_at: Timestamp | null;
  revoked_at: Timestamp | null;
  revoked_reason: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Admins only. */
  created_by?: string;
  activated_by?: string | null;
  revoked_by?: string | null;
  state: DeviceState | null;
  latest: LatestReading[];
}

export interface FarmOverview {
  farm: { id: string; name: string };
  summary: {
    devices: number;
    fresh: number;
    delayed: number;
    stale: number;
    offline: number;
    no_data: number;
    low_battery: number;
  };
  gateways: Gateway[];
  devices: Device[];
  server_time: Timestamp;
}

/** One reading (raw) or one time bucket. Values are decimal strings. */
export interface SeriesPoint {
  t: Timestamp;
  probe: string;
  value?: string;
  quality_flags?: string[];
  min?: string;
  avg?: string;
  max?: string;
  count?: number;
}

export interface ReadingSeries {
  device_id: string;
  metric: string;
  bucket: Bucket;
  from: Timestamp;
  to: Timestamp;
  report_interval_seconds: number;
  points: SeriesPoint[];
}

export interface ListParams {
  farm_id?: string;
  status?: string;
}

export interface GatewayCreate {
  farm_id: string;
  serial: string;
  name: string;
  public_key?: string;
  firmware_version?: string;
  notes?: string;
}

export interface GatewayUpdate {
  name?: string;
  /** Adding a key to a pending gateway activates it; a new key rotates it. */
  public_key?: string;
  firmware_version?: string | null;
  notes?: string | null;
}

export interface DeviceUpdate {
  name?: string;
  mesh_node_id?: string | null;
  zone_label?: string | null;
  report_interval_seconds?: number;
  low_battery_mv?: number | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface DeviceCreate extends DeviceUpdate {
  serial: string;
  name: string;
  gateway_id: string;
  device_type: DeviceType;
}

const fail = (error: ApiError, fallback: string): ApiError => {
  const err: ApiError = new Error(error.response?.data?.message || error.message || fallback);
  err.response = error.response;
  err.fields = error.response?.data?.errors?.filter((e): e is { field: string; message: string } => typeof e !== 'string');
  return err;
};

const call = async <T>(fn: () => Promise<AxiosResponse>, fallback: string): Promise<T> => {
  try {
    return extractData<T>(await fn());
  } catch (error) {
    throw fail(error as ApiError, fallback);
  }
};

export const getFarmOverview = (farmId: string) =>
  call<FarmOverview>(() => apiClient.get(`/iot/farms/${farmId}/overview`), 'Failed to load sensors');

export const listGateways = (params: ListParams = {}) =>
  call<Gateway[]>(() => apiClient.get('/iot/gateways', { params }), 'Failed to load gateways');

export const listDevices = (params: ListParams = {}) =>
  call<Device[]>(() => apiClient.get('/iot/devices', { params }), 'Failed to load devices');

export const getDevice = (id: string) => call<Device>(() => apiClient.get(`/iot/devices/${id}`), 'Failed to load device');

/** Empty buckets are absent: gaps stay gaps. */
export const getReadings = (deviceId: string, params: { metric: string; from: string; to: string; bucket: Bucket }) =>
  call<ReadingSeries>(() => apiClient.get(`/iot/devices/${deviceId}/readings`, { params }), 'Failed to load readings');

export const createGateway = (data: GatewayCreate) =>
  call<Gateway>(() => apiClient.post('/iot/gateways', data), 'Failed to register gateway');
export const updateGateway = (id: string, data: GatewayUpdate) =>
  call<Gateway>(() => apiClient.patch(`/iot/gateways/${id}`, data), 'Failed to update gateway');
export const revokeGateway = (id: string, reason: string) =>
  call<Gateway>(() => apiClient.post(`/iot/gateways/${id}/revoke`, { reason }), 'Failed to revoke gateway');

export const createDevice = (data: DeviceCreate) =>
  call<Device>(() => apiClient.post('/iot/devices', data), 'Failed to register device');
export const updateDevice = (id: string, data: DeviceUpdate) =>
  call<Device>(() => apiClient.patch(`/iot/devices/${id}`, data), 'Failed to update device');
export const activateDevice = (id: string) =>
  call<Device>(() => apiClient.post(`/iot/devices/${id}/activate`), 'Failed to accept installation');
export const revokeDevice = (id: string, reason: string) =>
  call<Device>(() => apiClient.post(`/iot/devices/${id}/revoke`, { reason }), 'Failed to revoke device');

interface MetricInfo {
  label: string;
  unit: string;
  format: (v: number | string) => string;
  /** Short form for chart axes. */
  axis?: (v: number) => string;
  /** Device health rather than a farm measurement. */
  health?: boolean;
}

/** Display info per metric. Environment metrics first, in the order farmers care about. */
const METRIC_INFO = {
  soil_vwc: { label: 'Soil moisture', unit: 'm³/m³', format: (v) => `${(Number(v) * 100).toFixed(1)} %`, axis: (v) => `${Math.round(v * 100)}%` },
  soil_temp: { label: 'Soil temperature', unit: '°C', format: (v) => `${Number(v).toFixed(1)} °C` },
  soil_ec: { label: 'Soil EC', unit: 'dS/m', format: (v) => `${Number(v).toFixed(2)} dS/m` },
  soil_ph: { label: 'Soil pH', unit: 'pH', format: (v) => `pH ${Number(v).toFixed(1)}` },
  air_temp: { label: 'Air temperature', unit: '°C', format: (v) => `${Number(v).toFixed(1)} °C` },
  air_humidity: { label: 'Air humidity', unit: '%', format: (v) => `${Math.round(Number(v))} %` },
  rainfall: { label: 'Rainfall', unit: 'mm', format: (v) => `${Number(v).toFixed(1)} mm` },
  solar_radiation: { label: 'Solar radiation', unit: 'W/m²', format: (v) => `${Math.round(Number(v))} W/m²` },
  wind_speed: { label: 'Wind speed', unit: 'm/s', format: (v) => `${Number(v).toFixed(1)} m/s` },
  leaf_wetness: { label: 'Leaf wetness', unit: '%', format: (v) => `${Math.round(Number(v))} %` },
  battery_mv: { label: 'Battery', unit: 'mV', format: (v) => `${(Number(v) / 1000).toFixed(2)} V`, health: true },
  battery_pct: { label: 'Battery', unit: '%', format: (v) => `${Math.round(Number(v))} %`, health: true },
  rssi_dbm: { label: 'Radio signal', unit: 'dBm', format: (v) => `${Math.round(Number(v))} dBm`, health: true },
  snr_db: { label: 'Signal/noise', unit: 'dB', format: (v) => `${Number(v).toFixed(1)} dB`, health: true },
} satisfies Record<string, MetricInfo>;

export type MetricName = keyof typeof METRIC_INFO;

/** Lookup by any metric name: the engine may send metrics this UI does not know yet. */
export const METRICS: Partial<Record<string, MetricInfo>> = METRIC_INFO;

const METRIC_ORDER = Object.keys(METRIC_INFO);

export const metricLabel = (m: string): string => METRICS[m]?.label || m;
export const formatMetric = (m: string, v: number | string | null | undefined): string => {
  if (v === null || v === undefined) return '—';
  const info = METRICS[m];
  return info ? info.format(v) : String(v);
};
export const metricOrder = (m: string): number => {
  const i = METRIC_ORDER.indexOf(m);
  return i === -1 ? 99 : i;
};

/** Freshness of a device's data, with the tone, label and explanation the UI shows. */
export const FRESHNESS: Record<Freshness, { tone: Tone; label: string; help: string }> = {
  FRESH: { tone: 'brand', label: 'Live', help: 'Reporting on schedule' },
  DELAYED: { tone: 'amber', label: 'Delayed', help: 'Last report is late' },
  STALE: { tone: 'amber', label: 'Stale', help: 'Several reports missed; values may be out of date' },
  OFFLINE: { tone: 'rose', label: 'Offline', help: 'No data for hours; values are not current' },
  NO_DATA: { tone: 'slate', label: 'No data yet', help: 'Nothing received from this device yet' },
};

export const freshnessOf = (device: Pick<Device, 'state'> | null | undefined): Freshness =>
  device?.state?.freshness || 'NO_DATA';

/** "5 min ago", "3 h ago", "2 days ago". */
export const ago = (value: string | number | Date | null | undefined): string => {
  if (!value) return 'never';
  const s = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};

export const DEVICE_TYPES = [
  { id: 'soil_station', label: 'Soil station' },
  { id: 'weather_station', label: 'Weather station' },
  { id: 'other', label: 'Other' },
] as const;

export type DeviceType = (typeof DEVICE_TYPES)[number]['id'];
