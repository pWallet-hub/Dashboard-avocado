import apiClient, { type ApiEnvelope } from './apiClient';

/**
 * Pending Farmers Service
 * Handles farmers registered without a login account yet, and their approval into real accounts
 * Base URL: /api/pending-farmers
 * Types mirror dash-api src/routes/pendingFarmers.ts and the PendingFarmer model.
 */

const BASE = '/pending-farmers';

export type PendingFarmerStatus = 'pending' | 'approved' | 'rejected';

export interface PendingFarmer {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  status: PendingFarmerStatus;
  created_by: string;
  approved_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PendingFarmerApproval {
  user: { id: string; email: string; full_name: string; role: 'farmer' };
  /** One-time password, also sent to the farmer by email/SMS. */
  temp_password: string;
}

// These return the whole API envelope ({ success, data, message }).
export const getPendingFarmers = async (status: PendingFarmerStatus = 'pending'): Promise<ApiEnvelope<PendingFarmer[]>> => {
  const response = await apiClient.get<ApiEnvelope<PendingFarmer[]>>(BASE, { params: { status } });
  return response.data;
};

export const addPendingFarmer = async (
  { full_name, email, phone }: { full_name: string; email: string; phone: string }
): Promise<ApiEnvelope<PendingFarmer>> => {
  const response = await apiClient.post<ApiEnvelope<PendingFarmer>>(BASE, { full_name, email, phone });
  return response.data;
};

export const approvePendingFarmer = async (id: string): Promise<ApiEnvelope<PendingFarmerApproval>> => {
  const response = await apiClient.put<ApiEnvelope<PendingFarmerApproval>>(`${BASE}/${id}/approve`);
  return response.data;
};

export const rejectPendingFarmer = async (id: string): Promise<ApiEnvelope<PendingFarmer>> => {
  const response = await apiClient.put<ApiEnvelope<PendingFarmer>>(`${BASE}/${id}/reject`);
  return response.data;
};

export const deletePendingFarmer = async (id: string): Promise<ApiEnvelope<null>> => {
  const response = await apiClient.delete<ApiEnvelope<null>>(`${BASE}/${id}`);
  return response.data;
};
