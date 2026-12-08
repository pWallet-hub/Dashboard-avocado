import type { AxiosResponse } from 'axios';
import { extractData, extractPage, type ApiError, type Page } from './apiClient';

/**
 * Errors from the media, camera and drone routes carry more than a message:
 * media errors a `code` (PARTS_MISSING, CHECKSUM_MISMATCH …) and `details`,
 * drone transition errors `code`, `current_status` and `allowed[]`.
 */
export interface CodedApiError extends ApiError {
  code?: string;
  details?: unknown;
  current_status?: string;
  allowed?: string[];
}

interface ErrorBody {
  message?: string;
  code?: string;
  details?: unknown;
  current_status?: string;
  allowed?: string[];
  errors?: Array<{ field: string; message: string } | string>;
}

/** Any rejected call → CodedApiError with the server's message, status, field errors and code. */
export const toApiError = (error: unknown, fallback: string): CodedApiError => {
  const e = (error ?? {}) as ApiError;
  const body = (e.response?.data ?? {}) as ErrorBody;
  const err: CodedApiError = new Error(body.message || e.message || fallback);
  err.response = e.response;
  err.status = e.response?.status ?? e.status;
  err.fields = Array.isArray(body.errors)
    ? body.errors.filter((x): x is { field: string; message: string } => typeof x !== 'string' && !!x && 'field' in x)
    : undefined;
  err.code = body.code;
  err.details = body.details;
  err.current_status = body.current_status;
  err.allowed = body.allowed;
  return err;
};

export const call = async <T>(fn: () => Promise<AxiosResponse>, fallback: string): Promise<T> => {
  try {
    return extractData<T>(await fn());
  } catch (error) {
    throw toApiError(error, fallback);
  }
};

export const callPage = async <T>(fn: () => Promise<AxiosResponse>, fallback: string): Promise<Page<T>> => {
  try {
    return extractPage<T>(await fn());
  } catch (error) {
    throw toApiError(error, fallback);
  }
};

/** Drop undefined/empty-string params so they are not sent as `?x=`. */
export const cleanParams = <T extends object>(params: T): Partial<T> =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Partial<T>;
