import apiClient, { extractData, extractPage, fetchAllPages, type ApiError, type Page } from './apiClient';

/**
 * Training Service
 * Implements endpoints from API documentation:
 * Base Path: /training
 * - GET    /training              List published training content (everyone; no status filter)
 * - GET    /training/all          List all training content regardless of status (admin)
 * - POST   /training              Create training content (admin)
 * - GET    /training/{id}         Get a training content item (records access for farmers)
 * - PUT    /training/{id}         Update training content (admin; ignores status)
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

/** GET /training filters. It only ever lists published content, so there is no status filter. */
export interface TrainingQuery {
  content_type?: string;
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

const trainingParams = (options: TrainingQuery): QueryParams => {
  const params: QueryParams = {};
  if (options.content_type) params.content_type = options.content_type;
  if (options.category) params.category = options.category;
  if (options.search) params.search = options.search;
  return params;
};

// One page of published training content, with meta.pagination.
export async function listTrainingPage(options: TrainingQuery = {}): Promise<Page<TrainingSummary>> {
  const params = trainingParams(options);
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  try {
    return extractPage<TrainingSummary>(await apiClient.get('/training', { params }));
  } catch (error) {
    throw new Error(failMessage(error, 'Failed to load training content'));
  }
}

// Published training content. With `page`, that one page; otherwise every page
// (`limit` items per request, default 100).
export async function listTraining(options: TrainingQuery = {}): Promise<TrainingSummary[]> {
  try {
    if (options.page) return (await listTrainingPage(options)).data;
    const params = trainingParams(options);
    return await fetchAllPages<TrainingSummary>((page) =>
      apiClient.get('/training', { params: { ...params, page, limit: options.limit || 100 } })
    );
  } catch (error) {
    console.error('Error in listTraining:', error);
    throw new Error(failMessage(error, 'Failed to load training content'));
  }
}

// List all training content regardless of status (admin). /training/all reads
// no filters, so content_type/status are applied here, over every page.
export async function listAllTraining(
  options: { content_type?: TrainingContentType; status?: TrainingStatus } = {}
): Promise<TrainingContent[]> {
  try {
    const all = await fetchAllPages<TrainingContent>((page) =>
      apiClient.get('/training/all', { params: { page, limit: 100 } })
    );
    return all.filter(
      (item) =>
        (!options.content_type || item.content_type === options.content_type) &&
        (!options.status || item.status === options.status)
    );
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
): Promise<Page<TrainingContent>> {
  try {
    return extractPage<TrainingContent>(await apiClient.get('/training/all', { params: { page, limit } }));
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

  // PUT /training/:id ignores status: a status change goes through the
  // publish/archive endpoints. The API has no way back to draft.
  const { status, ...fields } = trainingData;
  if (status === 'draft') {
    throw new Error('Training content cannot be moved back to draft');
  }

  try {
    const response = await apiClient.put(`/training/${trainingId}`, fields);
    const updated = extractData<TrainingContent>(response);
    if (status === 'published' && updated.status !== 'published') return await publishTraining(trainingId);
    if (status === 'archived' && updated.status !== 'archived') return await archiveTraining(trainingId);
    return updated;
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
  listTrainingPage,
  listAllTraining,
  getTraining,
  createTraining,
  updateTraining,
  deleteTraining,
  publishTraining,
  archiveTraining,
};
