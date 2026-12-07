import apiClient, { extractData, type ApiError } from './apiClient';
import type { PaginationMeta } from './productsService';

/**
 * Training Service
 * Implements endpoints from API documentation:
 * Base Path: /training
 * - GET    /training              List training content (published only for farmers)
 * - GET    /training/all          List all training content regardless of status (admin)
 * - POST   /training              Create training content (admin)
 * - GET    /training/{id}         Get a training content item (records access for farmers)
 * - PUT    /training/{id}         Update training content (admin)
 * - DELETE /training/{id}         Delete training content (admin)
 * - PUT    /training/{id}/publish Publish a draft training item (admin)
 * - PUT    /training/{id}/archive Archive a training item (admin)
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type TrainingContentType = 'article' | 'video' | 'guide' | 'checklist' | 'faq';
export type TrainingStatus = 'draft' | 'published' | 'archived';

/** Types mirror dash-api src/routes/training.ts and the TrainingContent model. */
export interface TrainingContent {
  id: string;
  title: string;
  description: string | null;
  content: string;
  content_type: TrainingContentType;
  category: string | null;
  tags: string[];
  status: TrainingStatus;
  published_at: Timestamp | null;
  view_count: number;
  author_id: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  author: { full_name: string } | null;
}

/** What GET /training lists (published items, without the body). */
export type TrainingSummary = Pick<
  TrainingContent,
  'id' | 'title' | 'description' | 'content_type' | 'category' | 'tags' | 'view_count' | 'published_at' | 'author'
>;

export interface TrainingQuery {
  content_type?: string;
  status?: string;
  category?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface TrainingInput {
  title?: string;
  description?: string | null;
  content?: string;
  content_type?: TrainingContentType;
  category?: string | null;
  tags?: string[];
  status?: TrainingStatus;
}

type QueryParams = Record<string, string | number>;

const failMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Must match the backend TrainingContentType enum (dash-api prisma/schema.prisma).
export const CONTENT_TYPES: TrainingContentType[] = ['article', 'video', 'guide', 'checklist', 'faq'];
const STATUSES: string[] = ['draft', 'published', 'archived'];

// List training content (published only for farmers, all statuses visible to admin per backend rules)
export async function listTraining(options: TrainingQuery = {}): Promise<TrainingSummary[]> {
  try {
    const params: QueryParams = {};
    if (options.content_type) params.content_type = options.content_type;
    if (options.status) params.status = options.status;
    if (options.category) params.category = options.category;
    if (options.search) params.search = options.search;
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;

    const response = await apiClient.get('/training', { params });
    const extractedData = extractData<TrainingSummary[] | { data?: unknown } | null>(response);

    if (extractedData && !Array.isArray(extractedData) && Array.isArray(extractedData.data)) {
      return extractedData.data as TrainingSummary[];
    } else if (Array.isArray(extractedData)) {
      return extractedData;
    }
    return [];
  } catch (error) {
    console.error('Error in listTraining:', error);
    throw new Error(failMessage(error, 'Failed to load training content'));
  }
}

// List all training content regardless of status (admin)
export async function listAllTraining(options: Pick<TrainingQuery, 'content_type' | 'status'> = {}): Promise<TrainingContent[]> {
  try {
    const params: QueryParams = {};
    if (options.content_type) params.content_type = options.content_type;
    if (options.status) params.status = options.status;

    const response = await apiClient.get('/training/all', { params });
    const extractedData = extractData<TrainingContent[] | { data?: unknown } | null>(response);

    if (extractedData && !Array.isArray(extractedData) && Array.isArray(extractedData.data)) {
      return extractedData.data as TrainingContent[];
    } else if (Array.isArray(extractedData)) {
      return extractedData;
    }
    return [];
  } catch (error) {
    console.error('Error in listAllTraining:', error);
    throw new Error(failMessage(error, 'Failed to load training content'));
  }
}

// Paginated list of all training content regardless of status (admin).
// Returns { data, pagination } with pagination taken from the response meta.
// Note: the backend's /training/all ignores status/content_type filters.
export async function listAllTrainingPaged(
  { page = 1, limit = 100 }: { page?: number; limit?: number } = {}
): Promise<{ data: TrainingContent[]; pagination: Partial<PaginationMeta> }> {
  try {
    const response = await apiClient.get('/training/all', { params: { page, limit } });
    const body = response.data || {};
    return {
      data: Array.isArray(body.data) ? body.data : [],
      pagination: body.meta?.pagination || { page, limit, total: 0, totalPages: 1 },
    };
  } catch (error) {
    throw new Error(failMessage(error, 'Failed to load training content'));
  }
}

// Get a single training content item by id
export async function getTraining(trainingId: string): Promise<TrainingContent> {
  if (!trainingId) {
    throw new Error('Training content ID is required');
  }

  try {
    const response = await apiClient.get(`/training/${trainingId}`);
    return extractData<TrainingContent>(response);
  } catch (error) {
    console.error('Error in getTraining:', error);
    throw new Error(failMessage(error, 'Failed to get training content'));
  }
}

// Create training content (admin)
export async function createTraining(trainingData: TrainingInput): Promise<TrainingContent> {
  if (!trainingData || typeof trainingData !== 'object') {
    throw new Error('Training content data is required');
  }
  if (!trainingData.title || !trainingData.title.trim()) {
    throw new Error('Title is required');
  }
  if (!trainingData.content_type) {
    throw new Error('Content type is required');
  }
  if (!CONTENT_TYPES.includes(trainingData.content_type)) {
    throw new Error(`Invalid content type. Must be one of: ${CONTENT_TYPES.join(', ')}`);
  }

  try {
    const response = await apiClient.post('/training', trainingData);
    return extractData<TrainingContent>(response);
  } catch (error) {
    console.error('Error in createTraining:', error);
    throw new Error(failMessage(error, 'Failed to create training content'));
  }
}

// Update training content (admin)
export async function updateTraining(trainingId: string, trainingData: TrainingInput): Promise<TrainingContent> {
  if (!trainingId) {
    throw new Error('Training content ID is required');
  }
  if (!trainingData || typeof trainingData !== 'object') {
    throw new Error('Valid training content data is required');
  }
  if (trainingData.content_type && !CONTENT_TYPES.includes(trainingData.content_type)) {
    throw new Error(`Invalid content type. Must be one of: ${CONTENT_TYPES.join(', ')}`);
  }
  if (trainingData.status && !STATUSES.includes(trainingData.status)) {
    throw new Error(`Invalid status. Must be one of: ${STATUSES.join(', ')}`);
  }

  try {
    const response = await apiClient.put(`/training/${trainingId}`, trainingData);
    return extractData<TrainingContent>(response);
  } catch (error) {
    console.error('Error in updateTraining:', error);
    throw new Error(failMessage(error, 'Failed to update training content'));
  }
}

// Delete training content (admin)
export async function deleteTraining(trainingId: string): Promise<null> {
  if (!trainingId) {
    throw new Error('Training content ID is required');
  }

  try {
    const response = await apiClient.delete(`/training/${trainingId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in deleteTraining:', error);
    throw new Error(failMessage(error, 'Failed to delete training content'));
  }
}

// Publish a draft training item (admin)
export async function publishTraining(trainingId: string): Promise<TrainingContent> {
  if (!trainingId) {
    throw new Error('Training content ID is required');
  }

  try {
    const response = await apiClient.put(`/training/${trainingId}/publish`);
    return extractData<TrainingContent>(response);
  } catch (error) {
    console.error('Error in publishTraining:', error);
    throw new Error(failMessage(error, 'Failed to publish training content'));
  }
}

// Archive a training item (admin)
export async function archiveTraining(trainingId: string): Promise<TrainingContent> {
  if (!trainingId) {
    throw new Error('Training content ID is required');
  }

  try {
    const response = await apiClient.put(`/training/${trainingId}/archive`);
    return extractData<TrainingContent>(response);
  } catch (error) {
    console.error('Error in archiveTraining:', error);
    throw new Error(failMessage(error, 'Failed to archive training content'));
  }
}

export default {
  listTraining,
  listAllTraining,
  getTraining,
  createTraining,
  updateTraining,
  deleteTraining,
  publishTraining,
  archiveTraining,
};
