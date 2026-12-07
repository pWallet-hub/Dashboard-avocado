import apiClient, { extractData, type ApiError } from './apiClient';
import type { Page } from './farmsService';

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type DocumentType = 'profile_card' | 'contract' | 'ipm_form' | 'notarized_upload' | 'other';
export type DocumentStatus = 'generated' | 'pending_notarization' | 'notarized' | 'rejected';

/** A stored document (types mirror dash-api src/routes/documents.ts and the Document model). */
export interface DocumentRecord {
  id: string;
  owner_id: string;
  type: DocumentType;
  status: DocumentStatus;
  service_request_id: string | null;
  /** Private storage key; download through /documents/:id/download. */
  file_url: string;
  file_key: string;
  mimetype: string;
  version: number;
  uploaded_by: string | null;
  rejection_reason: string | null;
  signature_id: string | null;
  /** Document-type-specific extras, e.g. { template: 'ipm_v1' }. */
  metadata: Record<string, unknown> | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Included by the list. */
  owner?: { id: string; full_name: string; email: string; phone: string | null };
}

export interface Signature {
  id: string;
  reference_id: string;
  signer_id: string;
  image_url: string;
  image_key: string;
  ip_address: string | null;
  captured_at: Timestamp;
}

export interface DocumentListOptions {
  type?: string;
  /** Admin only. */
  owner_id?: string;
  page?: number;
  limit?: number;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

/**
 * Documents Service
 * Implements endpoints from API documentation:
 * Base Path: /documents
 * - GET    /documents                      List documents owned by current user (admin may pass owner_id)
 * - GET    /documents/{id}                 Get a document's metadata
 * - GET    /documents/{id}/download         Download a document's file (streamed, private storage)
 * - POST   /documents/{id}/notarize         Upload a physically notarized copy for admin review (agent/admin)
 * - PUT    /documents/{id}/notarize-review  Approve or reject a document pending notarization review (admin only)
 * - POST   /documents/{id}/signature        Attach a captured signature image to a document
 */

// List documents owned by the current user (admin may pass owner_id to view another user's documents)
export async function listDocuments(options: DocumentListOptions = {}): Promise<DocumentRecord[]> {
  try {
    const params: DocumentListOptions = {};
    if (options.type) params.type = options.type;
    if (options.owner_id) params.owner_id = options.owner_id;

    const response = await apiClient.get('/documents', { params });
    const extractedData = extractData<DocumentRecord[] | { data?: DocumentRecord[] } | null>(response);

    if (extractedData && !Array.isArray(extractedData) && Array.isArray(extractedData.data)) {
      return extractedData.data;
    } else if (Array.isArray(extractedData)) {
      return extractedData;
    }
    return [];
  } catch (error) {
    console.error('Error in listDocuments:', error);
    throw new Error(errorMessage(error, 'Failed to load documents'));
  }
}

// Paginated variant: returns { data, pagination }. Admins pass owner_id to see
// another user's documents (without it the API returns the caller's own).
export async function listDocumentsPage(options: DocumentListOptions = {}): Promise<Page<DocumentRecord>> {
  const params: Partial<Record<keyof DocumentListOptions, string | number>> = {};
  (['type', 'owner_id', 'page', 'limit'] as const).forEach((k) => {
    if (options[k]) params[k] = options[k];
  });
  try {
    const response = await apiClient.get('/documents', { params });
    return {
      data: Array.isArray(response.data?.data) ? response.data.data : [],
      pagination: response.data?.meta?.pagination || {},
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load documents'));
  }
}

// Fetch a private document's file as a Blob (authenticated), for in-app viewing.
export async function fetchDocumentBlob(documentId: string): Promise<Blob> {
  if (!documentId) {
    throw new Error('Document ID is required');
  }
  try {
    const response = await apiClient.get<Blob>(`/documents/${documentId}/download`, { responseType: 'blob' });
    const header: unknown = response.headers?.['content-type'];
    const type = (typeof header === 'string' && header) || response.data?.type || 'application/octet-stream';
    return new Blob([response.data], { type });
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load document file'));
  }
}

// Get a document's metadata
export async function getDocument(documentId: string): Promise<DocumentRecord> {
  if (!documentId) {
    throw new Error('Document ID is required');
  }

  try {
    const response = await apiClient.get(`/documents/${documentId}`);
    return extractData<DocumentRecord>(response);
  } catch (error) {
    console.error('Error in getDocument:', error);
    throw new Error(errorMessage(error, 'Failed to get document'));
  }
}

// Download a document's file and trigger a browser download
export async function downloadDocument(documentId: string, filename?: string): Promise<true> {
  if (!documentId) {
    throw new Error('Document ID is required');
  }

  try {
    const response = await apiClient.get<Blob>(`/documents/${documentId}/download`, {
      responseType: 'blob',
    });

    const blob = new Blob([response.data]);
    const url = window.URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = filename || `document-${documentId}`;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    return true;
  } catch (error) {
    console.error('Error in downloadDocument:', error);
    throw new Error(errorMessage(error, 'Failed to download document'));
  }
}

// Upload a physically notarized copy of a document for admin review (agent/admin)
export async function uploadNotarizedCopy(documentId: string, file: File | Blob): Promise<DocumentRecord> {
  if (!documentId) {
    throw new Error('Document ID is required');
  }
  if (!file) {
    throw new Error('File is required');
  }

  const formData = new FormData();
  formData.append('file', file);

  try {
    const response = await apiClient.post(`/documents/${documentId}/notarize`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return extractData<DocumentRecord>(response);
  } catch (error) {
    console.error('Error in uploadNotarizedCopy:', error);
    throw new Error(errorMessage(error, 'Failed to upload notarized copy'));
  }
}

// Approve or reject a document pending notarization review (admin only)
export async function reviewNotarization(
  documentId: string,
  { approved, rejectionReason }: { approved?: boolean; rejectionReason?: string } = {}
): Promise<DocumentRecord> {
  if (!documentId) {
    throw new Error('Document ID is required');
  }
  if (typeof approved !== 'boolean') {
    throw new Error('Approved (true/false) is required');
  }
  if (!approved && !rejectionReason) {
    throw new Error('Rejection reason is required when rejecting a document');
  }

  const payload: { approved: boolean; rejection_reason?: string } = { approved };
  if (!approved) {
    payload.rejection_reason = rejectionReason;
  }

  try {
    const response = await apiClient.put(`/documents/${documentId}/notarize-review`, payload);
    return extractData<DocumentRecord>(response);
  } catch (error) {
    console.error('Error in reviewNotarization:', error);
    throw new Error(errorMessage(error, 'Failed to review notarization'));
  }
}

// Attach a captured signature image to a document
export async function attachSignature(documentId: string, file: File | Blob): Promise<{ document: DocumentRecord; signature: Signature }> {
  if (!documentId) {
    throw new Error('Document ID is required');
  }
  if (!file) {
    throw new Error('Signature image is required');
  }

  const formData = new FormData();
  formData.append('file', file);

  try {
    const response = await apiClient.post(`/documents/${documentId}/signature`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return extractData<{ document: DocumentRecord; signature: Signature }>(response);
  } catch (error) {
    console.error('Error in attachSignature:', error);
    throw new Error(errorMessage(error, 'Failed to attach signature'));
  }
}

export default {
  listDocuments,
  getDocument,
  downloadDocument,
  uploadNotarizedCopy,
  reviewNotarization,
  attachSignature,
};
