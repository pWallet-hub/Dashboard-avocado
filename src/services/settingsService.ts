import apiClient, { extractData, type ApiError } from './apiClient';

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

/** A system setting. Values are always text; data_type says how to read them. */
export interface SystemSetting {
  id: string;
  key: string;
  value: string;
  description: string | null;
  category: string | null;
  data_type: 'string' | 'number' | 'boolean' | 'json';
  is_editable: boolean;
  updated_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SettingInput {
  key?: string;
  value?: string;
  description?: string;
  category?: string;
  data_type?: SystemSetting['data_type'];
  is_editable?: boolean;
}

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// List all system settings, optionally filtered by category (admin)
export async function listSettings(category?: string): Promise<SystemSetting[]> {
  try {
    const params: { category?: string } = {};
    if (category) params.category = category;

    const response = await apiClient.get('/settings', { params });
    const extractedData = extractData<SystemSetting[] | { data?: SystemSetting[] } | null>(response);

    if (Array.isArray(extractedData)) {
      return extractedData;
    } else if (extractedData && Array.isArray(extractedData.data)) {
      return extractedData.data;
    }
    return [];
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load settings'));
  }
}

// Create a new system setting (admin)
export async function createSetting(settingData: SettingInput): Promise<SystemSetting> {
  try {
    if (!settingData || typeof settingData !== 'object') {
      throw new Error('Setting data is required');
    }

    if (!settingData.key) {
      throw new Error('Setting key is required');
    }

    if (settingData.value === undefined || settingData.value === null || settingData.value === '') {
      throw new Error('Setting value is required');
    }

    const response = await apiClient.post('/settings', settingData);
    return extractData<SystemSetting>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to create setting'));
  }
}

// Seed default system settings if none exist yet (admin). No-op if settings already exist.
export async function initializeSettings(): Promise<{ created: number; message: string }> {
  try {
    const response = await apiClient.get('/settings/initialize');
    return extractData<{ created: number; message: string }>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to initialize settings'));
  }
}

// Get a single setting by key
export async function getSetting(key: string): Promise<SystemSetting> {
  try {
    if (!key) {
      throw new Error('Setting key is required');
    }

    const response = await apiClient.get(`/settings/${key}`);
    return extractData<SystemSetting>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to get setting'));
  }
}

// Set or update a setting value (admin)
export async function updateSetting(key: string, settingData: Pick<SettingInput, 'value' | 'description'>): Promise<SystemSetting> {
  try {
    if (!key) {
      throw new Error('Setting key is required');
    }

    if (!settingData || typeof settingData !== 'object') {
      throw new Error('Valid setting data is required');
    }

    // Empty strings are allowed (e.g. clearing notification_email).
    if (settingData.value === undefined || settingData.value === null) {
      throw new Error('Setting value is required');
    }

    const response = await apiClient.put(`/settings/${key}`, settingData);
    return extractData<SystemSetting>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to update setting'));
  }
}

// Delete a setting (admin)
export async function deleteSetting(key: string): Promise<null> {
  try {
    if (!key) {
      throw new Error('Setting key is required');
    }

    const response = await apiClient.delete(`/settings/${key}`);
    return extractData<null>(response);
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to delete setting'));
  }
}
