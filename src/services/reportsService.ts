import apiClient, { extractData, type ApiError } from './apiClient';
import type { PaginationMeta } from './productsService';

/**
 * Reports Service
 * Implements endpoints from API documentation:
 * Base Path: /reports
 * - GET    /reports                List reports (admin sees all, agent sees only their own)
 * - POST   /reports                Create report (agent auto-assigned; admin must supply agent_id)
 * - GET    /reports/export         Export reports as CSV/JSON file download
 * - GET    /reports/statistics     Report statistics — counts by status, type, priority
 * - GET    /reports/{id}           Get report by ID
 * - PUT    /reports/{id}           Update report
 * - DELETE /reports/{id}           Delete report (admin)
 * - POST   /reports/{id}/attachments  Upload file attachments to a report
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type ReportType = 'inspection' | 'audit' | 'assessment' | 'survey' | 'other';
export type ReportStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type ReportPriority = 'low' | 'medium' | 'high' | 'urgent';

/** Stored as JSON: this app sends a plain string; the schema documents { lat, lng, address }. */
export type ReportLocation = string | { lat?: number; lng?: number; address?: string };

/** Types mirror dash-api src/routes/reports.ts (reportSelect) and the Report model. */
export interface Report {
  id: string;
  title: string;
  description: string;
  report_type: ReportType;
  status: ReportStatus;
  priority: ReportPriority;
  agent_id: string;
  farmer_id: string | null;
  scheduled_date: Timestamp;
  completed_date: Timestamp | null;
  location: ReportLocation;
  /** Private storage keys; download with downloadReportAttachment(id, index). */
  attachments: string[];
  findings: string | null;
  recommendations: string | null;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  agent: { full_name: string; email: string };
}

/** Counts keyed by status / type / priority value. */
export interface ReportStatistics {
  total: number;
  byStatus: Partial<Record<ReportStatus, number>>;
  byType: Partial<Record<ReportType, number>>;
  byPriority: Partial<Record<ReportPriority, number>>;
}

export interface ReportQuery {
  report_type?: string;
  status?: string;
  agent_id?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  limit?: number;
}

export interface ReportCreate {
  title: string;
  description: string;
  report_type: ReportType;
  scheduled_date: string;
  location: string;
  priority?: ReportPriority;
  farmer_id?: string | null;
  findings?: string | null;
  recommendations?: string | null;
  notes?: string | null;
  /** Required when an admin creates a report; agents are assigned automatically. */
  agent_id?: string;
}

export interface ReportUpdate {
  title?: string;
  description?: string;
  report_type?: ReportType;
  status?: ReportStatus;
  priority?: ReportPriority;
  farmer_id?: string | null;
  location?: ReportLocation;
  findings?: string | null;
  recommendations?: string | null;
  notes?: string | null;
  scheduled_date?: string;
  completed_date?: string | null;
  /** Admins only. */
  agent_id?: string;
}

export interface ReportExportOptions {
  format?: 'csv' | 'json';
  report_type?: string;
  status?: string;
  agent_id?: string;
  /** created_at range */
  from?: string;
  to?: string;
}

type QueryParams = Record<string, string | number>;

const failMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

const REPORT_TYPES: string[] = ['inspection', 'audit', 'assessment', 'survey', 'other'];
const STATUSES: string[] = ['pending', 'in_progress', 'completed', 'cancelled'];
const PRIORITIES: string[] = ['low', 'medium', 'high', 'urgent'];

// List reports. Agents only see their own reports; admins may filter by agent_id.
export async function listReports(options: ReportQuery = {}): Promise<Report[]> {
  try {
    const params: QueryParams = {};
    if (options.report_type) params.report_type = options.report_type;
    if (options.status) params.status = options.status;
    if (options.agent_id) params.agent_id = options.agent_id;
    if (options.date_from) params.date_from = options.date_from;
    if (options.date_to) params.date_to = options.date_to;

    const response = await apiClient.get('/reports', { params });
    const extractedData = extractData<Report[] | { data?: unknown } | null>(response);

    if (extractedData && !Array.isArray(extractedData) && Array.isArray(extractedData.data)) {
      return extractedData.data as Report[];
    } else if (Array.isArray(extractedData)) {
      return extractedData;
    }
    return [];
  } catch (error) {
    console.error('Error in listReports:', error);
    throw new Error(failMessage(error, 'Failed to load reports'));
  }
}

// Paginated variant: returns { data, pagination } (pagination = meta.pagination)
export async function listReportsPage(
  options: ReportQuery = {}
): Promise<{ data: Report[]; pagination: Partial<PaginationMeta> }> {
  const params: QueryParams = {};
  (['report_type', 'status', 'agent_id', 'date_from', 'date_to', 'page', 'limit'] as const).forEach((k) => {
    const value = options[k];
    if (value) params[k] = value;
  });
  try {
    const response = await apiClient.get('/reports', { params });
    return {
      data: Array.isArray(response.data?.data) ? response.data.data : [],
      pagination: response.data?.meta?.pagination || { page: 1, totalPages: 1, total: 0 },
    };
  } catch (error) {
    throw new Error(failMessage(error, 'Failed to load reports'));
  }
}

// Get report statistics — counts by status, type and priority
export async function getReportStatistics(): Promise<ReportStatistics> {
  try {
    const response = await apiClient.get('/reports/statistics');
    return extractData<ReportStatistics>(response);
  } catch (error) {
    console.error('Error in getReportStatistics:', error);
    throw new Error(failMessage(error, 'Failed to load report statistics'));
  }
}

// Get a single report by id
export async function getReport(reportId: string): Promise<Report> {
  if (!reportId) {
    throw new Error('Report ID is required');
  }

  try {
    const response = await apiClient.get(`/reports/${reportId}`);
    return extractData<Report>(response);
  } catch (error) {
    console.error('Error in getReport:', error);
    throw new Error(failMessage(error, 'Failed to get report'));
  }
}

// Create a report (agent is auto-assigned; admin must supply agent_id)
export async function createReport(reportData: ReportCreate): Promise<Report> {
  if (!reportData || typeof reportData !== 'object') {
    throw new Error('Report data is required');
  }
  if (!reportData.title || !reportData.title.trim()) {
    throw new Error('Title is required');
  }
  if (!reportData.description || !reportData.description.trim()) {
    throw new Error('Description is required');
  }
  if (!reportData.report_type) {
    throw new Error('Report type is required');
  }
  if (!REPORT_TYPES.includes(reportData.report_type)) {
    throw new Error(`Invalid report type. Must be one of: ${REPORT_TYPES.join(', ')}`);
  }
  if (!reportData.scheduled_date) {
    throw new Error('Scheduled date is required');
  }
  if (!reportData.location || !reportData.location.trim()) {
    throw new Error('Location is required');
  }

  try {
    const response = await apiClient.post('/reports', reportData);
    return extractData<Report>(response);
  } catch (error) {
    console.error('Error in createReport:', error);
    throw new Error(failMessage(error, 'Failed to create report'));
  }
}

// Update a report
export async function updateReport(reportId: string, reportData: ReportUpdate): Promise<Report> {
  if (!reportId) {
    throw new Error('Report ID is required');
  }
  if (!reportData || typeof reportData !== 'object') {
    throw new Error('Valid report data is required');
  }
  if (reportData.report_type && !REPORT_TYPES.includes(reportData.report_type)) {
    throw new Error(`Invalid report type. Must be one of: ${REPORT_TYPES.join(', ')}`);
  }
  if (reportData.status && !STATUSES.includes(reportData.status)) {
    throw new Error(`Invalid status. Must be one of: ${STATUSES.join(', ')}`);
  }
  if (reportData.priority && !PRIORITIES.includes(reportData.priority)) {
    throw new Error(`Invalid priority. Must be one of: ${PRIORITIES.join(', ')}`);
  }

  try {
    const response = await apiClient.put(`/reports/${reportId}`, reportData);
    return extractData<Report>(response);
  } catch (error) {
    console.error('Error in updateReport:', error);
    throw new Error(failMessage(error, 'Failed to update report'));
  }
}

// Delete a report (admin)
export async function deleteReport(reportId: string): Promise<null> {
  if (!reportId) {
    throw new Error('Report ID is required');
  }

  try {
    const response = await apiClient.delete(`/reports/${reportId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in deleteReport:', error);
    throw new Error(failMessage(error, 'Failed to delete report'));
  }
}

// Upload file attachments to a report (agents may only upload to reports they own)
export async function uploadReportAttachments(
  reportId: string,
  files: File | File[]
): Promise<{ attachments: string[]; report: Report }> {
  if (!reportId) {
    throw new Error('Report ID is required');
  }
  const fileList = Array.isArray(files) ? files : [files];
  if (!fileList || fileList.length === 0 || !fileList[0]) {
    throw new Error('At least one file is required');
  }

  const formData = new FormData();
  for (const f of fileList) formData.append('files', f);

  try {
    const response = await apiClient.post(`/reports/${reportId}/attachments`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return extractData<{ attachments: string[]; report: Report }>(response);
  } catch (error) {
    console.error('Error in uploadReportAttachments:', error);
    throw new Error(failMessage(error, 'Failed to upload attachments'));
  }
}

// Download one attachment (by its index in report.attachments) and trigger a browser download
export async function downloadReportAttachment(reportId: string, index: number, filename?: string): Promise<true> {
  try {
    const response = await apiClient.get<Blob>(`/reports/${reportId}/attachments/${index}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = window.document.createElement('a');
    link.href = url;
    link.download = filename || `attachment-${index + 1}`;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    return true;
  } catch (error) {
    throw new Error(failMessage(error, 'Failed to download attachment'));
  }
}

// Export reports as a CSV or JSON file download
export async function exportReports(options: ReportExportOptions = {}): Promise<true> {
  try {
    const params: QueryParams & { format: 'csv' | 'json' } = { format: options.format === 'json' ? 'json' : 'csv' };
    if (options.report_type) params.report_type = options.report_type;
    if (options.status) params.status = options.status;
    if (options.agent_id) params.agent_id = options.agent_id;
    if (options.from) params.from = options.from;
    if (options.to) params.to = options.to;

    const response = await apiClient.get<Blob>('/reports/export', {
      params,
      responseType: 'blob',
    });

    const blob = new Blob([response.data]);
    const url = window.URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `reports-export-${new Date().toISOString().slice(0, 10)}.${params.format}`;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    return true;
  } catch (error) {
    console.error('Error in exportReports:', error);
    throw new Error(failMessage(error, 'Failed to export reports'));
  }
}

export default {
  listReports,
  getReportStatistics,
  getReport,
  createReport,
  updateReport,
  deleteReport,
  uploadReportAttachments,
  exportReports,
};
