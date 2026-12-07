import apiClient, { extractData, type ApiError } from './apiClient';

/**
 * Welcome Service
 * Implements endpoints from API documentation:
 * Base Path: /welcome
 * - GET /welcome        Platform overview and public statistics
 * - GET /welcome/stats  Detailed system statistics — user/product/order counts and process memory/uptime (public)
 * Types mirror dash-api src/routes/welcome.ts.
 */

export interface PlatformOverview {
  message: string;
  description: string;
  stats: {
    users: number;
    products: number;
    orders: number;
    /** Seconds. */
    uptime: number;
    version: string;
    environment: string;
  };
  /** Name → API path. */
  endpoints: Record<string, string>;
  features: string[];
}

export interface PlatformStats {
  users: { total: number; active: number; farmers: number; agents: number; admins: number };
  products: { total: number; available: number };
  orders: { total: number; pending: number };
  system: {
    /** Seconds. */
    uptime: number;
    /** Heap use in MB. */
    memory: { used: number; total: number; percentage: number };
    version: string;
    environment: string;
    node_version: string;
  };
}

// Get the platform overview and public statistics
export async function getPlatformOverview(): Promise<PlatformOverview> {
  try {
    const response = await apiClient.get('/welcome');
    return extractData<PlatformOverview>(response);
  } catch (error) {
    console.error('Error in getPlatformOverview:', error);
    const err = error as ApiError;
    throw new Error(err.response?.data?.message || err.message || 'Failed to load platform overview');
  }
}

// Get detailed public system statistics
export async function getPlatformStats(): Promise<PlatformStats> {
  try {
    const response = await apiClient.get('/welcome/stats');
    return extractData<PlatformStats>(response);
  } catch (error) {
    console.error('Error in getPlatformStats:', error);
    const err = error as ApiError;
    throw new Error(err.response?.data?.message || err.message || 'Failed to load platform statistics');
  }
}

export default {
  getPlatformOverview,
  getPlatformStats,
};
