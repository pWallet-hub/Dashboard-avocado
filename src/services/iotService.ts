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
  /** Sequence numbers expected / received over the last 24 h; null = unknown. */
  seq_expected_24h?: number | null;
  seq_received_24h?: number | null;
  /** Share of expected packets lost (0–100); null = unknown, never shown as 0. */
  packet_loss_pct?: number | null;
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

/**
 * How a reading relates to calibration. applied: value is calibrated;
 * pending: a calibration exists but the engine has not applied it yet;
 * missing: no calibration; expired: the calibration ran out; not_required:
 * device-health metric.
 */
export type CalibrationStatus = 'pending' | 'applied' | 'missing' | 'expired' | 'not_required';

export interface LatestReading {
  metric: string;
  probe: string;
  /** Calibrated when calibration_status is 'applied', else the raw value. */
  value: string;
  raw_value?: string;
  calibration_status?: CalibrationStatus;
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
  /** The device this one replaced (hardware swap). */
  replaces_device_id?: string | null;
  /** Why the device was accepted without a calibration. */
  calibration_waived_reason?: string | null;
  /** Packet loss over 24 h, 0–100; null = unknown. */
  packet_loss_pct?: number | null;
  /** Latest calibration per metric/probe. */
  calibration?: Calibration[];
}

/** One calibration version: calibrated = raw * gain + offset. Decimals are strings. */
export interface Calibration {
  id: string;
  device_id: string;
  /** '' = every probe of the device. */
  probe: string;
  metric: string;
  version: number;
  gain: string;
  offset: string;
  reference_method: string;
  reference_value: string | null;
  raw_at_reference: string | null;
  valid_from: Timestamp;
  expires_at: Timestamp | null;
  notes: string | null;
  calibrated_by: string;
  created_at: Timestamp;
}

/** Exactly one way of giving the calibration. */
export type CalibrationValues =
  | { gain: number; offset?: number }
  | { reference_value: number; raw_at_reference: number }
  | { points: [{ reference: number; raw: number }, { reference: number; raw: number }] };

export type CalibrationCreate = {
  metric: string;
  /** '' or absent = every probe. */
  probe?: string;
  reference_method: string;
  valid_from?: string;
  expires_at?: string;
  notes?: string;
} & CalibrationValues;

export interface DeviceReplace {
  serial: string;
  mesh_node_id?: string;
  name?: string;
  reason: string;
}

export const MAINTENANCE_TYPES = [
  { id: 'inspection', label: 'Inspection' },
  { id: 'repair', label: 'Repair' },
  { id: 'battery_replacement', label: 'Battery replacement' },
  { id: 'calibration', label: 'Calibration' },
  { id: 'firmware_update', label: 'Firmware update' },
  { id: 'relocation', label: 'Relocation' },
  { id: 'replacement', label: 'Replacement' },
  { id: 'decommission', label: 'Decommission' },
  { id: 'other', label: 'Other' },
] as const;
export type MaintenanceType = (typeof MAINTENANCE_TYPES)[number]['id'];

export interface Maintenance {
  id: string;
  farm_id: string;
  device_id: string | null;
  gateway_id: string | null;
  type: MaintenanceType;
  finding: string;
  action_taken: string | null;
  performed_at: Timestamp;
  next_action_at: Timestamp | null;
  performed_by: string;
  created_at: Timestamp;
  farm_name?: string;
  device_name: string | null;
  device_serial: string | null;
  gateway_name: string | null;
  gateway_serial: string | null;
}

export interface MaintenanceCreate {
  device_id?: string;
  gateway_id?: string;
  type: MaintenanceType;
  finding: string;
  action_taken?: string;
  performed_at: string;
  next_action_at?: string;
}

export interface MaintenanceParams {
  farm_id?: string;
  device_id?: string;
  gateway_id?: string;
}

export type RuleStatus = 'draft' | 'active' | 'retired';
export type RuleType = 'below' | 'above' | 'flatline' | 'battery_runout';
export type Priority = 'P1' | 'P2' | 'P3' | 'P4';

export interface AlertRule {
  id: string;
  rule_key: string;
  version: number;
  status: RuleStatus;
  /** null = all farms. */
  farm_id: string | null;
  farm_name: string | null;
  /** null = all device types. */
  device_type: string | null;
  metric: string;
  /** null = every probe. */
  probe: string | null;
  rule_type: RuleType;
  threshold: string | null;
  consecutive: number;
  window_hours: number | null;
  priority: Priority;
  title: string;
  description: string | null;
  approved_by: string | null;
  approved_at: Timestamp | null;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface RuleBody {
  rule_key?: string;
  farm_id?: string | null;
  device_type?: string | null;
  metric?: string;
  probe?: string | null;
  rule_type?: RuleType;
  threshold?: number | null;
  consecutive?: number;
  window_hours?: number | null;
  priority?: Priority;
  title?: string;
  description?: string | null;
}

export interface RuleParams {
  status?: RuleStatus;
  rule_key?: string;
  farm_id?: string;
  metric?: string;
}

export type AlertStatus = 'open' | 'cleared';

export interface AlertDetail {
  threshold?: string | number | null;
  values?: (string | number)[];
  input_event_ids?: string[];
  observed_at?: Timestamp;
  evaluated_at?: Timestamp;
  rule_detail?: unknown;
  [key: string]: unknown;
}

export interface IotAlert {
  id: string;
  farm_id: string;
  device_id: string;
  rule_id: string;
  rule_key: string;
  rule_version: number;
  rule_type: string;
  metric: string;
  probe: string;
  priority: Priority | string;
  title: string;
  detail: AlertDetail | null;
  status: AlertStatus;
  opened_at: Timestamp;
  cleared_at: Timestamp | null;
  acknowledged_by: string | null;
  acknowledged_at: Timestamp | null;
  acknowledge_note: string | null;
  service_request_id: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  farm_name?: string;
  device_name?: string;
  device_serial?: string;
  zone_label: string | null;
}

export interface AlertParams {
  farm_id?: string;
  status?: AlertStatus | 'all';
  device_id?: string;
}

export interface WorkOrder {
  alert: IotAlert;
  service_request: { id: string; request_number?: string; title?: string; status?: string; [key: string]: unknown };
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
  /** Calibrated when calibration_status is 'applied', else raw. */
  value?: string;
  raw_value?: string;
  calibration_status?: CalibrationStatus;
  /** Readings in this point/bucket not calibrated (pending, missing or expired). */
  uncalibrated_count?: number;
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
  err.status = error.response?.status ?? error.status;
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
/** 409 when the device has no calibration and no waiver reason is given. */
export const activateDevice = (id: string, calibrationWaivedReason?: string) =>
  call<Device>(() => apiClient.post(`/iot/devices/${id}/activate`, calibrationWaivedReason ? { calibration_waived_reason: calibrationWaivedReason } : {}),
    'Failed to accept installation');
/** Revoke the device and register new hardware in its place (commissioning). */
export const replaceDevice = (id: string, data: DeviceReplace) =>
  call<{ old_device: Device; device: Device; maintenance: Maintenance }>(() => apiClient.post(`/iot/devices/${id}/replace`, data), 'Failed to replace device');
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

// ── Calibration ─────────────────────────────────────────────────────────────

/** Every version, newest first. */
export const listCalibrations = (deviceId: string, metric?: string) =>
  call<Calibration[]>(() => apiClient.get(`/iot/devices/${deviceId}/calibrations`, { params: metric ? { metric } : {} }), 'Failed to load calibrations');
export const createCalibration = (deviceId: string, data: CalibrationCreate) =>
  call<Calibration & { recalibration_queued: boolean }>(() => apiClient.post(`/iot/devices/${deviceId}/calibrations`, data), 'Failed to record calibration');

// ── Maintenance ─────────────────────────────────────────────────────────────

/** Newest first, at most 500. */
export const listMaintenance = (params: MaintenanceParams = {}) =>
  call<Maintenance[]>(() => apiClient.get('/iot/maintenance', { params }), 'Failed to load maintenance log');
export const createMaintenance = (data: MaintenanceCreate) =>
  call<Maintenance>(() => apiClient.post('/iot/maintenance', data), 'Failed to record maintenance');

// ── Alert rules (admin + agent read; admin write) ───────────────────────────

export const listRules = (params: RuleParams = {}) =>
  call<AlertRule[]>(() => apiClient.get('/iot/rules', { params }), 'Failed to load alert rules');
export const getRule = (id: string) => call<AlertRule>(() => apiClient.get(`/iot/rules/${id}`), 'Failed to load alert rule');
export const createRule = (data: RuleBody) => call<AlertRule>(() => apiClient.post('/iot/rules', data), 'Failed to create rule');
/** A draft is edited in place; an active rule gets a new draft version (different id). */
export const updateRule = (id: string, data: RuleBody) =>
  call<AlertRule>(() => apiClient.patch(`/iot/rules/${id}`, data), 'Failed to update rule');
export const activateRule = (id: string) => call<AlertRule>(() => apiClient.post(`/iot/rules/${id}/activate`), 'Failed to activate rule');
export const retireRule = (id: string) => call<AlertRule>(() => apiClient.post(`/iot/rules/${id}/retire`), 'Failed to retire rule');

// ── Alerts ──────────────────────────────────────────────────────────────────

export const listAlerts = (params: AlertParams = {}) =>
  call<IotAlert[]>(() => apiClient.get('/iot/alerts', { params }), 'Failed to load alerts');
export const getAlert = (id: string) => call<IotAlert>(() => apiClient.get(`/iot/alerts/${id}`), 'Failed to load alert');
/** Admin or the farm owner. */
export const acknowledgeAlert = (id: string, note?: string) =>
  call<IotAlert>(() => apiClient.post(`/iot/alerts/${id}/acknowledge`, note ? { note } : {}), 'Failed to acknowledge alert');
/** Admin or agent: open a maintenance service request for the alert. */
export const createWorkOrder = (id: string, note?: string) =>
  call<WorkOrder>(() => apiClient.post(`/iot/alerts/${id}/work-order`, note ? { note } : {}), 'Failed to create work order');

export const PRIORITY: Record<Priority, { tone: Tone; label: string }> = {
  P1: { tone: 'rose', label: 'P1 · Urgent' },
  P2: { tone: 'amber', label: 'P2 · High' },
  P3: { tone: 'blue', label: 'P3 · Medium' },
  P4: { tone: 'slate', label: 'P4 · Low' },
};
