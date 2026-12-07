import apiClient, { extractData } from './apiClient';

/**
 * Smart Farm IoT: sensors, gateways and their readings (dash-api /api/iot).
 * Readings come from the data engine; a device the engine has not heard from
 * has state null / freshness NO_DATA. Missing data is never shown as zero.
 */

const fail = (error, fallback) => {
  const err = new Error(error.response?.data?.message || error.message || fallback);
  err.response = error.response;
  err.fields = error.response?.data?.errors;
  return err;
};

const call = async (fn, fallback) => {
  try {
    return extractData(await fn());
  } catch (error) {
    throw fail(error, fallback);
  }
};

export const getFarmOverview = (farmId) =>
  call(() => apiClient.get(`/iot/farms/${farmId}/overview`), 'Failed to load sensors');

export const listGateways = (params = {}) =>
  call(() => apiClient.get('/iot/gateways', { params }), 'Failed to load gateways');

export const listDevices = (params = {}) =>
  call(() => apiClient.get('/iot/devices', { params }), 'Failed to load devices');

export const getDevice = (id) => call(() => apiClient.get(`/iot/devices/${id}`), 'Failed to load device');

/** bucket: raw | 15m | 1h | 1d. Empty buckets are absent: gaps stay gaps. */
export const getReadings = (deviceId, { metric, from, to, bucket }) =>
  call(
    () => apiClient.get(`/iot/devices/${deviceId}/readings`, { params: { metric, from, to, bucket } }),
    'Failed to load readings'
  );

export const createGateway = (data) => call(() => apiClient.post('/iot/gateways', data), 'Failed to register gateway');
export const updateGateway = (id, data) => call(() => apiClient.patch(`/iot/gateways/${id}`, data), 'Failed to update gateway');
export const revokeGateway = (id, reason) =>
  call(() => apiClient.post(`/iot/gateways/${id}/revoke`, { reason }), 'Failed to revoke gateway');

export const createDevice = (data) => call(() => apiClient.post('/iot/devices', data), 'Failed to register device');
export const updateDevice = (id, data) => call(() => apiClient.patch(`/iot/devices/${id}`, data), 'Failed to update device');
export const activateDevice = (id) => call(() => apiClient.post(`/iot/devices/${id}/activate`), 'Failed to accept installation');
export const revokeDevice = (id, reason) =>
  call(() => apiClient.post(`/iot/devices/${id}/revoke`, { reason }), 'Failed to revoke device');

/** Display info per metric. Environment metrics first, in the order farmers care about. */
export const METRICS = {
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
};

export const metricLabel = (m) => METRICS[m]?.label || m;
export const formatMetric = (m, v) => (v === null || v === undefined ? '—' : METRICS[m]?.format ? METRICS[m].format(v) : String(v));
export const metricOrder = (m) => {
  const i = Object.keys(METRICS).indexOf(m);
  return i === -1 ? 99 : i;
};

/** Freshness of a device's data, with the tone, label and explanation the UI shows. */
export const FRESHNESS = {
  FRESH: { tone: 'brand', label: 'Live', help: 'Reporting on schedule' },
  DELAYED: { tone: 'amber', label: 'Delayed', help: 'Last report is late' },
  STALE: { tone: 'amber', label: 'Stale', help: 'Several reports missed; values may be out of date' },
  OFFLINE: { tone: 'rose', label: 'Offline', help: 'No data for hours; values are not current' },
  NO_DATA: { tone: 'slate', label: 'No data yet', help: 'Nothing received from this device yet' },
};

export const freshnessOf = (device) => device?.state?.freshness || 'NO_DATA';

/** "5 min ago", "3 h ago", "2 days ago". */
export const ago = (value) => {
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
];
