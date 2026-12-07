import apiClient, { extractData, type ApiError } from './apiClient';

/** System logs (dash-api /api/logs). Types mirror dash-api src/routes/logs.ts and the Log model. */

export interface LogEntry {
  id: string;
  /** 'error' | 'warn' | 'info' | 'debug' … */
  level: string;
  message: string;
  meta: Record<string, unknown> | null;
  /** ISO 8601 */
  timestamp: string;
}

/** data of GET /logs. */
interface LogsBody {
  logs?: LogEntry[];
  pagination?: { total?: number; page?: number; pages?: number };
}

export interface LogList {
  data: LogEntry[];
  pagination: { page: number; totalPages: number; total: number };
}

export interface LogStatistics {
  total_count: number;
  error_count: number;
  warn_count: number;
  info_count: number;
  debug_count: number;
  today_count: number;
  last_7_days: number;
}

export interface LogFilters {
  page?: number;
  limit?: number;
  level?: string;
  /** timestamp range (inclusive), ISO date or date-time */
  start_date?: string;
  end_date?: string;
  /** case-insensitive match on the message */
  search?: string;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Paginated system logs (admin).
// Backend returns data: { logs, pagination: { total, page, pages } } and filters
// by level, start_date/end_date and search (message text).
// Returns { data, pagination: { page, totalPages, total } }.
export async function listLogs(options: LogFilters = {}): Promise<LogList> {
  try {
    const params: LogFilters = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.level) params.level = options.level;
    if (options.start_date) params.start_date = options.start_date;
    if (options.end_date) params.end_date = options.end_date;
    if (options.search?.trim()) params.search = options.search.trim();

    const response = await apiClient.get('/logs', { params });
    const raw = extractData<LogsBody | LogEntry[] | null>(response) || {};
    const body: LogsBody = Array.isArray(raw) ? {} : raw;
    const rows = Array.isArray(body.logs) ? body.logs : Array.isArray(raw) ? raw : [];
    const p = body.pagination || {};
    return {
      data: rows,
      pagination: {
        page: p.page || options.page || 1,
        totalPages: Math.max(1, p.pages || 1),
        total: p.total ?? rows.length,
      },
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load logs'));
  }
}

// Delete logs older than a given number of days (admin)
export async function cleanupLogs(olderThanDays = 30): Promise<{ deleted_count: number }> {
  try {
    if (!Number.isInteger(olderThanDays) || olderThanDays < 1) {
      throw new Error('older_than_days must be a positive integer');
    }

    const response = await apiClient.delete('/logs/cleanup', { data: { older_than_days: olderThanDays } });
    return extractData<{ deleted_count: number }>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to clean up logs'));
  }
}

// Export logs as a CSV file (admin) — returns a Blob for the caller to download
export async function exportLogs(options: LogFilters = {}): Promise<Blob> {
  try {
    const params: LogFilters = {};
    if (options.level) params.level = options.level;
    if (options.start_date) params.start_date = options.start_date;
    if (options.end_date) params.end_date = options.end_date;

    const response = await apiClient.get<Blob>('/logs/export', { params, responseType: 'blob' });
    return response.data;
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to export logs'));
  }
}

// Log level statistics (admin)
export async function getLogStatistics(): Promise<LogStatistics> {
  try {
    const response = await apiClient.get('/logs/statistics');
    return extractData<LogStatistics>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load log statistics'));
  }
}
