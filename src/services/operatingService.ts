import apiClient from './apiClient';
import { call } from './apiCall';

export interface RoleGrant {
  id: string;
  user_id: string;
  farm_id: string | null;
  role: string;
  status: string;
  expires_at?: string | null;
}

export interface Entitlement {
  id: string;
  farm_id: string;
  feature: string;
  status: string;
  expires_at?: string | null;
}

export interface InstitutionGrant {
  id: string;
  institution_id: string;
  purpose: string;
  fields: string[];
  status: string;
  expires_at?: string | null;
  revoked_at?: string | null;
}

export const getOperatingGrants = (farmId: string) =>
  call<{ role_grants: RoleGrant[]; entitlements: Entitlement[]; institution_grants: InstitutionGrant[] }>(
    () => apiClient.get(`/operating/grants/${farmId}`),
    'Failed to load operating grants',
  );

export const createRoleGrant = (body: { user_id: string; farm_id?: string | null; role: string; expires_at?: string }) =>
  call(() => apiClient.post('/operating/grants', body), 'Failed to create role grant');

export const createEntitlement = (body: { farm_id: string; feature: string; expires_at?: string }) =>
  call(() => apiClient.post('/operating/entitlements', body), 'Failed to create entitlement');

export const createInstitutionGrant = (body: { institution_id: string; farm_id: string; purpose: string; fields: string[]; expires_at?: string }) =>
  call(() => apiClient.post('/operating/institution-grants', body), 'Failed to create institution grant');

export const getInstitutionSummary = (farmId: string) =>
  call<{ purpose_limited: boolean; purpose: string; fields: string[]; farm: Record<string, unknown>; grant_expires_at: string | null }>(
    () => apiClient.get(`/operating/institutions/${farmId}/summary`),
    'Failed to load institution summary',
  );

export const createWorker = (body: { farm_id: string; full_name: string; phone?: string; national_id?: string }) =>
  call(() => apiClient.post('/operating/workers', body), 'Failed to create worker');

export const createWorkPlan = (body: { farm_id: string; title: string; planned_for: string; notes?: string; assignments?: Array<{ worker_id: string; task: string; quantity_target?: number; unit?: string }> }) =>
  call(() => apiClient.post('/operating/work-plans', body), 'Failed to create work plan');

export const createAttendance = (body: { worker_id: string; farm_id: string; checked_in_at?: string; quantity?: number; unit?: string; notes?: string }) =>
  call(() => apiClient.post('/operating/attendance', body), 'Failed to record attendance');

export const createLoan = (body: { farm_id: string; lender: string; principal_minor: number; annual_rate_bps?: number; schedule?: Array<{ installment: number; due_at: string; principal_minor: number; interest_minor: number }> }) =>
  call(() => apiClient.post('/operating/loans', body), 'Failed to create loan');

export const createPhRound = (body: { farm_id: string; round_number: string; sites: Array<{ site_number: number; latitude?: number; longitude?: number }> }) =>
  call<{ id: string; sites: Array<{ id: string; site_number: number }> }>(() => apiClient.post('/operating/ph-rounds', body), 'Failed to create pH round');

export interface PhRound {
  id: string;
  status: string;
  sites: Array<{ id: string; site_number: number; samples: Array<{ ph_value: number; quality_status: string }> }>;
}

export const getPhRound = (roundId: string) =>
  call<PhRound>(() => apiClient.get(`/operating/ph-rounds/${roundId}`), 'Failed to load pH round');

export const addPhSample = (roundId: string, body: { site_number: number; ph_value: number; instrument?: string; observed_at?: string }) =>
  call(() => apiClient.post(`/operating/ph-rounds/${roundId}/samples`, body), 'Failed to record pH sample');

export const completePhRound = (roundId: string) =>
  call(() => apiClient.post(`/operating/ph-rounds/${roundId}/complete`), 'Failed to complete pH round');

export const createRecommendation = (body: { farm_id: string; title: string; recommendation: string; rule_version: string; evidence_event_ids?: string[] }) =>
  call(() => apiClient.post('/operating/recommendations', body), 'Failed to create recommendation');

export const createExport = (body: { farm_id?: string; report_type?: string; format?: 'csv' | 'json' }) =>
  call<{ export_id: string; status: string }>(() => apiClient.post('/operating/exports/reports', body), 'Failed to queue export');

export const getExportStatus = (exportId: string) =>
  call<{ status: string; manifest?: { checksum_sha256: string; size_bytes: number; expires_at: string } | null; download_url?: string | null }>(
    () => apiClient.get(`/operating/exports/reports/${exportId}`),
    'Failed to load export status',
  );

export const revokeInstitutionGrant = (grantId: string, reason?: string) =>
  call(() => apiClient.post(`/operating/institution-grants/${grantId}/revoke`, { reason }), 'Failed to revoke institution grant');

export interface LedgerAccount {
  id: string;
  code: string;
  name: string;
  type: string;
  currency: string;
  active: boolean;
}

export interface JournalLine {
  id: string;
  account_id: string;
  debit_minor: number;
  credit_minor: number;
  memo?: string | null;
}

export interface FarmJournal {
  id: string;
  reference: string;
  description: string;
  status: 'draft' | 'posted' | 'reversed';
  currency: string;
  journal_date: string;
  lines: JournalLine[];
}

export interface FarmLoan {
  id: string;
  lender: string;
  principal_minor: number;
  currency: string;
  annual_rate_bps: number;
  status: string;
  schedules: Array<{ installment: number; due_at: string; principal_minor: number; interest_minor: number; paid_minor: number; status: string }>;
  payments?: Array<{ id: string; amount_minor: number; payment_reference: string; principal_minor: number; interest_minor: number; paid_at: string }>;
}

export const getLedgerAccounts = (farmId: string) =>
  call<LedgerAccount[]>(() => apiClient.get(`/operating/finance/${farmId}/accounts`), 'Failed to load ledger accounts');

export const createLedgerAccount = (farmId: string, body: { code: string; name: string; type: 'asset' | 'liability' | 'income' | 'expense' | 'equity'; currency?: string }) =>
  call<LedgerAccount>(() => apiClient.post(`/operating/finance/${farmId}/accounts`, body), 'Failed to create ledger account');

export const getJournals = (farmId: string) =>
  call<FarmJournal[]>(() => apiClient.get(`/operating/finance/${farmId}/journals`), 'Failed to load journals');

export const createJournal = (body: { farm_id: string; reference: string; description: string; journal_date?: string; currency?: string; lines: Array<{ account_id: string; debit_minor: number; credit_minor: number; memo?: string }> }) =>
  call<FarmJournal>(() => apiClient.post('/operating/journals', body), 'Failed to create journal');

export const postJournal = (journalId: string) =>
  call<FarmJournal>(() => apiClient.post(`/operating/journals/${journalId}/post`), 'Failed to post journal');

export const reverseJournal = (journalId: string, reason?: string) =>
  call<FarmJournal>(() => apiClient.post(`/operating/journals/${journalId}/reverse`, { reason }), 'Failed to reverse journal');

export const getLoans = (farmId: string) =>
  call<FarmLoan[]>(() => apiClient.get(`/operating/finance/${farmId}/loans`), 'Failed to load loans');

export interface OperatingWorkflow {
  id: string;
  kind: string;
  title: string;
  status: string;
  payload: Record<string, unknown>;
  due_at?: string | null;
}

export const getWorkflows = (farmId: string, kind: string) =>
  call<OperatingWorkflow[]>(() => apiClient.get(`/operating/workflows/${farmId}/${kind}`), 'Failed to load workflow records');

export const createWorkflow = (farmId: string, kind: string, body: { title: string; payload?: Record<string, unknown>; due_at?: string }) =>
  call<OperatingWorkflow>(() => apiClient.post(`/operating/workflows/${farmId}/${kind}`, body), 'Failed to create workflow record');

export const transitionWorkflow = (recordId: string, status: string, payload?: Record<string, unknown>) =>
  call<OperatingWorkflow>(() => apiClient.post(`/operating/workflows/${recordId}/transition`, { status, payload }), 'Failed to update workflow record');

export const repayLoan = (loanId: string, body: { amount_minor: number; payment_reference: string; cash_account_id: string; principal_account_id: string; interest_account_id?: string }) =>
  call(() => apiClient.post(`/operating/loans/${loanId}/repayments`, body), 'Failed to record loan repayment');

export const activateLoan = (loanId: string, body: { installments: number; first_due_at: string }) =>
  call<FarmLoan>(() => apiClient.post(`/operating/loans/${loanId}/activate`, body), 'Failed to activate loan');

export const defaultLoan = (loanId: string) =>
  call(() => apiClient.post(`/operating/loans/${loanId}/default`), 'Failed to mark loan defaulted');

export const recalculateLoan = (loanId: string) =>
  call(() => apiClient.post(`/operating/loans/${loanId}/recalculate`), 'Failed to recalculate loan schedule');

export const getOperatingDashboard = (farmId: string) =>
  call<Record<string, any>>(() => apiClient.get(`/operating/dashboards/${farmId}`), 'Failed to load operating dashboard');

export const getPrivacyDashboard = (farmId: string) =>
  call<Record<string, any>>(() => apiClient.get(`/operating/privacy/${farmId}`), 'Failed to load privacy dashboard');

export const getSecurityDashboard = (farmId: string) =>
  call<Record<string, any>>(() => apiClient.get(`/operating/security/${farmId}`), 'Failed to load security dashboard');

export const createEvidencePackage = (farmId: string) =>
  call<{ export_id: string; checksum_sha256: string; size_bytes: number; download_url: string }>(
    () => apiClient.post(`/operating/evidence-packages/${farmId}`),
    'Failed to generate evidence package',
  );

export const createScheduledReport = (body: { farm_id: string; report_type?: string; format: 'csv' | 'json'; recurrence: 'once' | 'daily' | 'weekly' | 'monthly'; next_run_at: string }) =>
  call(() => apiClient.post('/operating/scheduled-reports', body), 'Failed to schedule report');

export const getScheduledReports = (farmId: string) =>
  call<Array<{ id: string; active: boolean; format: string; recurrence: string; next_run_at: string; last_export_id?: string | null }>>(
    () => apiClient.get(`/operating/scheduled-reports/${farmId}`),
    'Failed to load scheduled reports',
  );

export const cancelScheduledReport = (scheduleId: string) =>
  call(() => apiClient.post(`/operating/scheduled-reports/${scheduleId}/cancel`), 'Failed to cancel scheduled report');
