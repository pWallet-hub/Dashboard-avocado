import axios from 'axios';
import apiClient, { extractData, type ApiError } from './apiClient';

/** Health and monitoring (dash-api /health and /api/monitoring). Types mirror src/server.ts and src/routes/monitoring.ts. */

/** GET /health (outside /api). Memory in bytes. */
export interface ServiceHealth {
  status: 'healthy';
  timestamp: string;
  /** Seconds. */
  uptime: number;
  database: string;
  memory: { used: number; total: number; percentage: number };
}

/** GET /monitoring/health. Memory in MB. */
export interface MonitoringHealth {
  status: 'healthy' | 'degraded';
  database: { status: 'healthy' | 'unhealthy'; type: string };
  memory: { used: number; total: number };
  /** Seconds. */
  uptime: number;
}

/** GET /monitoring/system. Memory in MB. */
export interface SystemInfo {
  platform: string;
  arch: string;
  node_version: string;
  uptime: number;
  memory: { heap_used: number; heap_total: number; rss: number; external: number };
  cpu: { count: number; model: string };
  os_memory: { total: number; free: number };
  env: string;
}

export type UsagePeriod = '24h' | '7d' | '30d';

/** GET /monitoring/usage: log volume per level since dateFilter. */
export interface UsageStats {
  period: string;
  totalRequests: number;
  byLevel: Record<string, number>;
  dateFilter: string;
}

export interface DatabaseStatus {
  status: 'connected';
  type: string;
  query_time_ms: number;
  table_counts: { users: number; products: number; orders: number; logs: number };
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Service health check (public). This endpoint lives at the bare `/health`
// path, outside the `/api` prefix apiClient's baseURL always adds, so it
// needs its own request against the API's origin rather than apiClient.
export async function getServiceHealth(): Promise<ServiceHealth> {
  try {
    const origin = (apiClient.defaults.baseURL ?? '').replace(/\/api\/?$/, '');
    const response = await axios.get(`${origin}/health`);
    return extractData<ServiceHealth>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load service health'));
  }
}

// Database and system health check
export async function getMonitoringHealth(): Promise<MonitoringHealth> {
  try {
    const response = await apiClient.get('/monitoring/health');
    return extractData<MonitoringHealth>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load health status'));
  }
}

// System resource information — CPU, memory, uptime (admin)
export async function getSystemInfo(): Promise<SystemInfo> {
  try {
    const response = await apiClient.get('/monitoring/system');
    return extractData<SystemInfo>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load system information'));
  }
}

// Request/log volume broken down by log level over a time window (admin)
export async function getUsageStats(period = '24h'): Promise<UsageStats> {
  try {
    const validPeriods = ['24h', '7d', '30d'];
    const params: { period?: string } = {};
    if (period && validPeriods.includes(period)) params.period = period;

    const response = await apiClient.get('/monitoring/usage', { params });
    return extractData<UsageStats>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load usage statistics'));
  }
}

// Database connectivity check and row counts for key tables (admin)
export async function getDatabaseStatus(): Promise<DatabaseStatus> {
  try {
    const response = await apiClient.get('/monitoring/database');
    return extractData<DatabaseStatus>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load database status'));
  }
}
