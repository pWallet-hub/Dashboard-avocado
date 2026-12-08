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

export const getOperatingGrants = (farmId: string) =>
  call<{ role_grants: RoleGrant[]; entitlements: Entitlement[] }>(
    () => apiClient.get(`/operating/grants/${farmId}`),
    'Failed to load operating grants',
  );

export const createRoleGrant = (body: { user_id: string; farm_id?: string | null; role: string; expires_at?: string }) =>
  call(() => apiClient.post('/operating/grants', body), 'Failed to create role grant');

export const createEntitlement = (body: { farm_id: string; feature: string; expires_at?: string }) =>
  call(() => apiClient.post('/operating/entitlements', body), 'Failed to create entitlement');

export const createInstitutionGrant = (body: { institution_id: string; farm_id: string; purpose: string; fields: string[]; expires_at?: string }) =>
  call(() => apiClient.post('/operating/institution-grants', body), 'Failed to create institution grant');

export const createWorker = (body: { farm_id: string; full_name: string; phone?: string; national_id?: string }) =>
  call(() => apiClient.post('/operating/workers', body), 'Failed to create worker');

export const createWorkPlan = (body: { farm_id: string; title: string; planned_for: string; notes?: string; assignments?: Array<{ worker_id: string; task: string; quantity_target?: number; unit?: string }> }) =>
  call(() => apiClient.post('/operating/work-plans', body), 'Failed to create work plan');

export const createAttendance = (body: { worker_id: string; farm_id: string; checked_in_at?: string; quantity?: number; unit?: string; notes?: string }) =>
  call(() => apiClient.post('/operating/attendance', body), 'Failed to record attendance');

export const createLoan = (body: { farm_id: string; lender: string; principal_minor: number; annual_rate_bps?: number; schedule?: Array<{ installment: number; due_at: string; principal_minor: number; interest_minor: number }> }) =>
  call(() => apiClient.post('/operating/loans', body), 'Failed to create loan');

export const createPhRound = (body: { farm_id: string; round_number: string; sites: Array<{ site_number: number; latitude?: number; longitude?: number }> }) =>
  call(() => apiClient.post('/operating/ph-rounds', body), 'Failed to create pH round');

export const createRecommendation = (body: { farm_id: string; title: string; recommendation: string; rule_version: string; evidence_event_ids?: string[] }) =>
  call(() => apiClient.post('/operating/recommendations', body), 'Failed to create recommendation');

export const createExport = (body: { farm_id?: string; report_type?: string; format?: 'csv' | 'json' }) =>
  call<{ export_id: string; status: string }>(() => apiClient.post('/operating/exports/reports', body), 'Failed to queue export');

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
