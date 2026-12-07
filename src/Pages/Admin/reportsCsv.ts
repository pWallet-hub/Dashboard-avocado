import type { Report } from '../../services/reportsService';

/**
 * Client-side CSV for field reports, same columns as dash-api GET /reports/export.
 * Used when the "Scheduled from/to" filter is set: the export endpoint filters
 * from/to on created_at, while the list filters date_from/date_to on scheduled_date,
 * so the server CSV would not match the screen.
 */
export const REPORT_CSV_COLUMNS = [
  'id', 'title', 'report_type', 'status', 'priority', 'agent_name', 'agent_email', 'farmer_id',
  'scheduled_date', 'completed_date', 'findings', 'recommendations', 'created_at',
] as const;

/** Quote a cell when needed (RFC 4180) and defuse spreadsheet formulas. */
export const csvCell = (v: unknown): string => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const iso = (v: unknown): string => {
  if (!v) return '';
  const d = new Date(v as string);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

export const reportsToCsv = (reports: Report[]): string => {
  const rows = reports.map((r) => [
    r.id, r.title, r.report_type, r.status, r.priority, r.agent?.full_name, r.agent?.email, r.farmer_id,
    iso(r.scheduled_date), iso(r.completed_date), r.findings, r.recommendations, iso(r.created_at),
  ].map(csvCell).join(','));
  return [REPORT_CSV_COLUMNS.join(','), ...rows].join('\n');
};
