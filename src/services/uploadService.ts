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

/** POST /upload/multiple answers { success, data: { files: [...] } }. */
export type UploadMultipleResponse = ApiEnvelope<{ files: UploadedFile[] }>;

/** The API takes at most this many files per /upload/multiple request. */
export const MAX_FILES_PER_UPLOAD = 5;

export async function uploadMultiple(files: ArrayLike<File | Blob> & Iterable<File | Blob>): Promise<UploadMultipleResponse> {
  if (!files || files.length === 0) throw new Error('At least one file is required');
  if (files.length > MAX_FILES_PER_UPLOAD) throw new Error(`At most ${MAX_FILES_PER_UPLOAD} files can be uploaded at once`);
  const formData = new FormData();
  for (const f of files) formData.append('files', f);

  const response = await apiClient.post<UploadMultipleResponse>('/upload/multiple', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}

export default { uploadSingle, uploadMultiple };
