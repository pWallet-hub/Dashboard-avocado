import apiClient, { type ApiEnvelope } from './apiClient';

/** A stored upload (dash-api src/routes/upload.ts). */
export interface UploadedFile {
  url: string;
  filename: string;
  mimetype: string;
  /** Bytes. */
  size: number;
}

/**
 * Upload Service
 * Implements endpoints from API documentation:
 * Base Path: /upload
 * - POST /upload           Upload single file (multipart form with `file`)
 * - POST /upload/multiple  Upload multiple files (multipart with `files`)
 */

export async function uploadSingle(file: File | Blob): Promise<ApiEnvelope<UploadedFile>> {
  if (!file) throw new Error('File is required');
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiClient.post<ApiEnvelope<UploadedFile>>('/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data; // keep full structure { success, data: { url, ... } }
}

export async function uploadMultiple(files: ArrayLike<File | Blob> & Iterable<File | Blob>): Promise<ApiEnvelope<{ files: UploadedFile[] }>> {
  if (!files || files.length === 0) throw new Error('At least one file is required');
  const formData = new FormData();
  for (const f of files) formData.append('files', f);

  const response = await apiClient.post<ApiEnvelope<{ files: UploadedFile[] }>>('/upload/multiple', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}

export default { uploadSingle, uploadMultiple };
