import axios, { type AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

/** A field-level validation message from the API (400/422). */
export interface FieldError {
  field: string;
  message: string;
}

/** An express-validator error as some routes send it verbatim. */
export interface ValidatorError {
  msg: string;
  path?: string;
  param?: string;
  location?: string;
  value?: unknown;
  type?: string;
}

/** meta.pagination of a paginated list response (dash-api sendPaginatedResponse). */
export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

/** Pagination whose page/totalPages/total are always set (a default is filled in when the API sent none). */
export type BasicPagination = Pick<Pagination, 'page' | 'totalPages' | 'total'> & Partial<Pagination>;

/** `{ data, pagination }` as returned by the `list…Page` helpers. Pagination is `{}` when the API sent none. */
export interface Page<T> {
  data: T[];
  pagination: Partial<Pagination>;
}

/** The older `{ currentPage, totalPages, totalItems, itemsPerPage }` shape some list helpers return. */
export interface ListPageInfo {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
}

/** The standard API envelope: { success, data, message, errors, meta }. */
export interface ApiEnvelope<T = unknown> {
  success: boolean;
  data: T;
  message?: string;
  errors?: Array<FieldError | ValidatorError | string>;
  meta?: { pagination?: Pagination; [k: string]: unknown };
}

/** Every rejected API call is an Error that still carries the HTTP response. */
export interface ApiError extends Error {
  response?: AxiosResponse<Partial<ApiEnvelope>>;
  status?: number;
  fields?: FieldError[];
}

type RetryConfig = InternalAxiosRequestConfig & { _retry?: boolean };

// Determine the base URL based on environment
const getBaseURL = () => {
  // Check if environment variable is set
  const envBaseURL = import.meta.env.VITE_API_BASE_URL;
  
  // In production, use the environment variable or fallback to the default backend URL
  if (import.meta.env.PROD) {
    return envBaseURL || 'https://api.rwandaavocados.rw/api';
  }
  
  // In development, use the Vite proxy
  return '/api';
};

// Debug logging only in development — in production the console would expose
// tokens and farmers' personal data to anyone with devtools open.
const debug = (...args: unknown[]) => {
  if (import.meta.env.DEV) console.log(...args);
};
const debugError = (...args: unknown[]) => {
  if (import.meta.env.DEV) console.error(...args);
};

debug('🌍 Environment:', import.meta.env.MODE);
debug('🔗 API Base URL:', getBaseURL());

// Create axios instance with base configuration
const apiClient = axios.create({
  baseURL: getBaseURL(),
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 90000, // 90 seconds timeout (for backend cold starts on Render.com)
});

// Track if we're already refreshing token to prevent multiple refresh requests
let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string | null) => void; reject: (error: unknown) => void }> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  
  failedQueue = [];
};

// Helper: build an Error that still carries the original axios error.response
// so downstream code (e.g. error.response?.data in usersService.js) keeps working.
const rejectWithResponse = (message: string, originalError: { response?: AxiosResponse }): Promise<never> => {
  const err: ApiError = new Error(message);
  err.response = originalError.response;
  err.status = originalError.response?.status;
  return Promise.reject(err);
};

// Request interceptor to add auth token
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    debug(`🔵 API Request: ${config.method?.toUpperCase()} ${config.baseURL}${config.url}`);
    return config;
  },
  (error) => {
    debugError('❌ Request error:', error);
    return Promise.reject(error);
  }
);

// Response interceptor to handle errors and token refresh
apiClient.interceptors.response.use(
  (response) => {
    debug(`✅ API Response: ${response.status}`, response.data);
    // If response has success: false, reject with error message
    if (response.data && response.data.success === false) {
      return rejectWithResponse(response.data.message || 'API request failed', { response });
    }
    return response;
  },
  async (error: AxiosError<Partial<ApiEnvelope> & { error?: string }>) => {
    debugError('❌ API Error:', {
      message: error.message,
      status: error.response?.status,
      data: error.response?.data,
      url: error.config?.url
    });

    const originalRequest = error.config as RetryConfig;
    
    // Handle network errors
    if (!error.response) {
      return Promise.reject(new Error('Network error. Please check your internet connection.'));
    }
    
    // A 401 from a sign-in style call is a wrong password / inactive account,
    // not an expired session: show the server's message instead of reloading.
    const isPublicAuthCall = /\/auth\/(login|register|verify-phone|forgot-password|reset-password)/.test(originalRequest?.url || '');
    if (error.response?.status === 401 && isPublicAuthCall) {
      return rejectWithResponse(error.response?.data?.message || 'Invalid credentials', error);
    }

    // Handle token refresh for 401 errors (except for refresh token requests)
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      // Don't retry refresh token requests
      if (originalRequest.url?.includes('/auth/refresh')) {
        // Clear tokens and redirect to login
        localStorage.removeItem('token');
        localStorage.removeItem('refreshToken');
        window.location.href = '/';
        return Promise.reject(new Error('Session expired. Please log in again.'));
      }
      
      if (isRefreshing) {
        // If already refreshing, add to queue
        return new Promise<string | null>(function(resolve, reject) {
          failedQueue.push({resolve, reject});
        }).then(token => {
          originalRequest.headers['Authorization'] = 'Bearer ' + token;
          return apiClient(originalRequest);
        }).catch(err => {
          return Promise.reject(err);
        });
      }
      
      originalRequest._retry = true;
      isRefreshing = true;
      
      const refreshToken = localStorage.getItem('refreshToken');
      
      if (refreshToken) {
        try {
          const response = await axios.post(`${getBaseURL()}/auth/refresh`, { refreshToken });
          const { token: newToken } = response.data.data;

          localStorage.setItem('token', newToken);
          apiClient.defaults.headers.common['Authorization'] = 'Bearer ' + newToken;
          processQueue(null, newToken);

          return apiClient(originalRequest);
        } catch (err) {
          processQueue(err, null);
          localStorage.removeItem('token');
          localStorage.removeItem('refreshToken');
          window.location.href = '/';
          return Promise.reject(new Error('Session expired. Please log in again.'));
        } finally {
          isRefreshing = false;
        }
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('refreshToken');
        window.location.href = '/';
        return Promise.reject(new Error('Session expired. Please log in again.'));
      }
    }
    
    // Handle other error statuses with specific messages
    if (error.response?.status === 403) {
      return rejectWithResponse('Access denied. You do not have permission to perform this action.', error);
    }
    
    // 409 Conflict: the server says what clashed (email, UPI, batch already imported …)
    if (error.response?.status === 409) {
      return rejectWithResponse(error.response?.data?.message || 'This conflicts with existing data.', error);
    }
    
    // Add specific handling for 400/422 validation errors
    if (error.response?.status === 400 || error.response?.status === 422) {
      const data = error.response?.data;
      const nested = data?.data as { errors?: unknown; message?: string } | undefined;
      const details = data?.errors || nested?.errors;
      const detailMsg = Array.isArray(details) && details.length > 0
        ? details.map((d: string | { message?: string; msg?: string }) => (typeof d === 'string' ? d : d.message || d.msg || JSON.stringify(d))).join('; ')
        : (data?.message || nested?.message || 'Validation error. Please check your input data.');

      return rejectWithResponse(detailMsg, error);
    }
    
    // Add specific handling for 429 Too Many Requests errors
    if (error.response?.status === 429) {
      return rejectWithResponse('Too many requests. Please try again later.', error);
    }
    
    if (error.response?.status === 404) {
      const endpoint = error.config?.url || 'endpoint';
      debugError('🚨 404 Not Found:', {
        endpoint,
        baseURL: error.config?.baseURL,
        fullURL: `${error.config?.baseURL}${endpoint}`,
        method: error.config?.method
      });
      return rejectWithResponse(`Resource not found: ${endpoint}. Please check if the API endpoint is correct.`, error);
    }
    
    if (error.response?.status === 500) {
      debugError('🚨 500 Server Error:', {
        endpoint: error.config?.url,
        method: error.config?.method,
        requestData: error.config?.data,
        responseData: error.response?.data,
        fullError: error.response
      });
      const errorMessage = error.response?.data?.message || error.response?.data?.error || 'Server error. Please try again later.';
      return rejectWithResponse(errorMessage, error);
    }
    
    // Extract error message from response if available
    if (error.response?.data?.message) {
      return rejectWithResponse(error.response.data.message, error);
    }
    
    const nestedMessage = (error.response?.data?.data as { message?: string } | undefined)?.message;
    if (nestedMessage) {
      return rejectWithResponse(nestedMessage, error);
    }
    
    return rejectWithResponse('An unexpected error occurred. Please try again.', error);
  }
);

// Helper function to extract data from standardized API response
// Callers name the payload type: extractData<Farm[]>(await apiClient.get('/farms')).
export const extractData = <T = unknown>(response: AxiosResponse | undefined): T => {
  if (response && response.data && response.data.success) {
    return response.data.data as T;
  }
  return response as T;
};

/**
 * `{ data, pagination }` from a paginated list response. `data` is [] when the
 * payload is not an array; pagination is meta.pagination ({} when absent).
 */
export const extractPage = <T>(response: AxiosResponse<Partial<ApiEnvelope<unknown>>> | undefined): Page<T> => {
  const body = response?.data;
  const data = body?.data;
  return {
    data: Array.isArray(data) ? (data as T[]) : [],
    pagination: body?.meta?.pagination || {},
  };
};

/**
 * `{ data, pagination }` in the older ListPageInfo shape, read from meta.pagination.
 * Falls back to one page holding `data` when the API sent no pagination.
 */
export const extractListPage = <T>(
  response: AxiosResponse<Partial<ApiEnvelope<unknown>>> | undefined,
  requested: { page?: number; limit?: number } = {}
): { data: T[]; pagination: ListPageInfo } => {
  const { data, pagination } = extractPage<T>(response);
  return {
    data,
    pagination: {
      currentPage: pagination.page ?? requested.page ?? 1,
      totalPages: pagination.totalPages ?? 1,
      totalItems: pagination.total ?? data.length,
      itemsPerPage: pagination.limit ?? requested.limit ?? data.length,
    },
  };
};

/**
 * Every item of a paginated list: calls `fetchPage(1)`, `fetchPage(2)`, … until
 * meta.pagination says there is no next page (or the API sent none). Stops after
 * `maxPages` requests as a safety net.
 */
export const fetchAllPages = async <T>(
  fetchPage: (page: number) => Promise<AxiosResponse<Partial<ApiEnvelope<unknown>>>>,
  maxPages = 50
): Promise<T[]> => {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const { data, pagination } = extractPage<T>(await fetchPage(page));
    items.push(...data);
    const more = pagination.hasNext ?? (pagination.totalPages !== undefined && page < pagination.totalPages);
    if (!more || data.length === 0) break;
  }
  return items;
};

export default apiClient;