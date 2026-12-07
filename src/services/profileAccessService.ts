import apiClient, { extractData, type ApiError } from './apiClient';
import type { User, UserRole } from './usersService';
import type { FarmerProfile } from './farmer-information';
import type { AgentProfile } from './agent-information';
import type { PublicCard } from './membershipService';

/**
 * Profile Access Service
 * Implements endpoints from API documentation:
 * Base Path: /profile-access
 * - GET    /profile-access/qr/{userId}           Generate QR code image for a user (agent/admin)
 * - GET    /profile-access/generate-qr/{userId}  Generate a QR code containing a fresh 7-day access key (agent/admin)
 * - POST   /profile-access/regenerate/{userId}   Regenerate QR code token for a user
 * - DELETE /profile-access/expire/{userId}       Immediately expire a user's QR code token
 * - GET    /profile-access/activity/{userId}     QR scan activity log for a user
 * - POST   /profile-access/bulk-import           Bulk import users from Excel file (admin)
 *
 * Public endpoints (no auth) — implemented here for completeness, intentionally unused
 * by the authenticated dashboard UI. These are meant to be hit from a farmer's phone
 * after scanning a QR code / receiving an access key, outside this app's auth flow.
 * - GET    /profile-access/scan/{token}          Get user profile by QR token (public)
 * - PUT    /profile-access/scan/{token}           Update user profile via QR scan (agent/admin)
 * - POST   /profile-access/verify-access-key     Verify a one-time access key (public)
 * - PUT    /profile-access/update-profile        Update a user profile using a one-time access key (public)
 * Types mirror dash-api src/routes/profile-access.ts.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export interface UserQRCode {
  userId: string;
  qr_code_token: string;
  /** PNG data URL. */
  qr_image: string;
}

export interface AccessKeyQRCode {
  user_id: string;
  user_name: string;
  access_key: string;
  /** PNG data URL; the QR holds {access_key, user_name, expires_at}. */
  qr_image: string;
  expires_at: Timestamp;
}

export interface QRActivity {
  id: string;
  user_id: string;
  /** scanned | regenerated | expired | verified … */
  action: string;
  scanned_by: string | null;
  ip_address: string | null;
  created_at: Timestamp;
}

export interface BulkImportResult {
  total: number;
  imported: number;
  failed: number;
  errors: { row: Record<string, unknown>; error: string }[];
  access_keys: { user_id: string; full_name: string; email: string; access_key: string; qr_token: string | null }[];
}

/**
 * Staff allowed to serve the user get the full record; anyone else gets only
 * the public card view.
 */
export type ScanResult =
  | { user: User; profile: FarmerProfile | AgentProfile | Record<string, unknown> | null }
  | { card: PublicCard };

export interface AccessKeyUser {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  profile: Record<string, unknown> | null;
}

const message = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Generate/fetch the QR code image for a user (agent/admin)
export async function getUserQRCode(userId: string): Promise<UserQRCode> {
  if (!userId) {
    throw new Error('User ID is required');
  }

  try {
    const response = await apiClient.get(`/profile-access/qr/${userId}`);
    return extractData<UserQRCode>(response);
  } catch (error) {
    console.error('Error in getUserQRCode:', error);
    throw new Error(message(error, 'Failed to generate QR code'));
  }
}

// Generate a QR code containing a fresh 7-day access key for a user (agent/admin)
export async function generateAccessKeyQRCode(userId: string): Promise<AccessKeyQRCode> {
  if (!userId) {
    throw new Error('User ID is required');
  }

  try {
    const response = await apiClient.get(`/profile-access/generate-qr/${userId}`);
    return extractData<AccessKeyQRCode>(response);
  } catch (error) {
    console.error('Error in generateAccessKeyQRCode:', error);
    throw new Error(message(error, 'Failed to generate access key QR code'));
  }
}

// Regenerate QR code token for a user
export async function regenerateQRToken(userId: string): Promise<{ qr_code_token: string }> {
  if (!userId) {
    throw new Error('User ID is required');
  }

  try {
    const response = await apiClient.post(`/profile-access/regenerate/${userId}`);
    return extractData<{ qr_code_token: string }>(response);
  } catch (error) {
    console.error('Error in regenerateQRToken:', error);
    throw new Error(message(error, 'Failed to regenerate QR code token'));
  }
}

// Immediately expire a user's QR code token
export async function expireQRToken(userId: string): Promise<null> {
  if (!userId) {
    throw new Error('User ID is required');
  }

  try {
    const response = await apiClient.delete(`/profile-access/expire/${userId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in expireQRToken:', error);
    throw new Error(message(error, 'Failed to expire QR code token'));
  }
}

// QR scan activity log for a user
export async function getActivityLog(userId: string): Promise<QRActivity[]> {
  if (!userId) {
    throw new Error('User ID is required');
  }

  try {
    const response = await apiClient.get(`/profile-access/activity/${userId}`);
    const extractedData = extractData<QRActivity[] | { data?: unknown } | null>(response);

    if (extractedData && 'data' in extractedData && Array.isArray(extractedData.data)) {
      return extractedData.data as QRActivity[];
    } else if (Array.isArray(extractedData)) {
      return extractedData;
    }
    return [];
  } catch (error) {
    console.error('Error in getActivityLog:', error);
    throw new Error(message(error, 'Failed to load activity log'));
  }
}

// Bulk import users from an Excel file (admin). Each imported user gets an access key.
export async function bulkImportUsers(file: File | Blob): Promise<BulkImportResult> {
  if (!file) {
    throw new Error('Excel file is required');
  }

  const formData = new FormData();
  formData.append('file', file);

  try {
    const response = await apiClient.post('/profile-access/bulk-import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return extractData<BulkImportResult>(response);
  } catch (error) {
    console.error('Error in bulkImportUsers:', error);
    throw new Error(message(error, 'Failed to bulk import users'));
  }
}

// --- Public / out-of-scope-for-this-UI endpoints (implemented for completeness only) ---

// Get user profile by QR token (public — no auth required)
export async function getProfileByScanToken(token: string): Promise<ScanResult> {
  if (!token) {
    throw new Error('Token is required');
  }

  try {
    const response = await apiClient.get(`/profile-access/scan/${token}`);
    return extractData<ScanResult>(response);
  } catch (error) {
    console.error('Error in getProfileByScanToken:', error);
    throw new Error(message(error, 'Failed to load profile'));
  }
}

// Update user profile via QR scan (agent/admin)
export async function updateProfileByScanToken(token: string, profileData: Record<string, unknown>): Promise<{ userId: string }> {
  if (!token) {
    throw new Error('Token is required');
  }
  if (!profileData || typeof profileData !== 'object') {
    throw new Error('Valid profile data is required');
  }

  try {
    const response = await apiClient.put(`/profile-access/scan/${token}`, profileData);
    return extractData<{ userId: string }>(response);
  } catch (error) {
    console.error('Error in updateProfileByScanToken:', error);
    throw new Error(message(error, 'Failed to update profile'));
  }
}

// Verify a one-time access key (public)
export async function verifyAccessKey(accessKey: string): Promise<{ user: AccessKeyUser; access_key_id: string }> {
  if (!accessKey) {
    throw new Error('Access key is required');
  }

  try {
    const response = await apiClient.post('/profile-access/verify-access-key', { access_key: accessKey });
    return extractData<{ user: AccessKeyUser; access_key_id: string }>(response);
  } catch (error) {
    console.error('Error in verifyAccessKey:', error);
    throw new Error(message(error, 'Failed to verify access key'));
  }
}

// Update a user profile using a one-time access key (public). Marks the access key as used.
export async function updateProfileWithAccessKey(accessKey: string, profileData: Record<string, unknown>): Promise<{ user: Omit<User, 'qr_code_token'> }> {
  if (!accessKey) {
    throw new Error('Access key is required');
  }
  if (!profileData || typeof profileData !== 'object') {
    throw new Error('Valid profile data is required');
  }

  try {
    const response = await apiClient.put('/profile-access/update-profile', {
      access_key: accessKey,
      profile_data: profileData,
    });
    return extractData<{ user: Omit<User, 'qr_code_token'> }>(response);
  } catch (error) {
    console.error('Error in updateProfileWithAccessKey:', error);
    throw new Error(message(error, 'Failed to update profile'));
  }
}

export default {
  getUserQRCode,
  generateAccessKeyQRCode,
  regenerateQRToken,
  expireQRToken,
  getActivityLog,
  bulkImportUsers,
  getProfileByScanToken,
  updateProfileByScanToken,
  verifyAccessKey,
  updateProfileWithAccessKey,
};
