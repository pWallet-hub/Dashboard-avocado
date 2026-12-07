/**
 * Farmer Information API Integration
 *
 * This module provides methods to interact with the Farmer Information API endpoints.
 * All methods require authentication via JWT token.
 * Types mirror dash-api src/routes/farmer-information.ts and the FarmerProfile model.
 *
 * @module farmer-information
 */

import apiClient, { type ApiEnvelope } from './apiClient';
import type { User } from './usersService';

const FARMER_INFO_ENDPOINT = '/farmer-information';

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type Gender = 'Male' | 'Female' | 'Other';
export type MaritalStatus = 'Single' | 'Married' | 'Divorced' | 'Widowed';
export type EducationLevel = 'Primary' | 'Secondary' | 'University' | 'None';
export type FarmerVerificationStatus = 'pending' | 'verified' | 'rejected';

/** A FarmerProfile row (one per farmer user). */
export interface FarmerProfile {
  id: string;
  user_id: string;
  age: number | null;
  id_number: string | null;
  gender: Gender | null;
  marital_status: MaritalStatus | null;
  education_level: EducationLevel | null;
  province: string | null;
  district: string | null;
  sector: string | null;
  cell: string | null;
  village: string | null;
  farm_age: number | null;
  planted: string | null;
  avocado_type: string | null;
  mixed_percentage: number | null;
  /** Hectares. */
  farm_size: number | null;
  tree_count: number;
  upi_number: string | null;
  farm_province: string | null;
  farm_district: string | null;
  farm_sector: string | null;
  farm_cell: string | null;
  farm_village: string | null;
  assistance: string[];
  image: string | null;
  verification_status: FarmerVerificationStatus;
  /** Membership card number, printed as ASR-000123. */
  member_no?: number;
  membership_valid_from?: Timestamp | null;
  membership_valid_until?: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** Profile fields the farmer (or staff) may edit. */
export type FarmerProfileFields = Pick<
  FarmerProfile,
  | 'age' | 'id_number' | 'gender' | 'marital_status' | 'education_level'
  | 'province' | 'district' | 'sector' | 'cell' | 'village'
  | 'farm_age' | 'planted' | 'avocado_type' | 'mixed_percentage' | 'farm_size' | 'tree_count' | 'upi_number'
  | 'farm_province' | 'farm_district' | 'farm_sector' | 'farm_cell' | 'farm_village'
  | 'assistance' | 'image'
>;

/**
 * Body of PUT /farmer-information/me: profile fields only. The account's
 * full_name / phone go through updateUserInfo (PUT /users/me).
 */
export type FarmerProfileUpdate = Partial<FarmerProfileFields>;

/** Account fields a farmer may change themselves (email only by an admin). */
export interface FarmerAccountUpdate {
  full_name?: string;
  phone?: string;
}

export interface FarmerUserInfo {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  status: 'active' | 'inactive';
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface FarmerInformation {
  farmer_id: string;
  user_info: FarmerUserInfo;
  /**
   * The FarmerProfile row; when the farmer has none, the user's legacy JSON
   * profile ({} if that is empty too). Never null.
   */
  farmer_profile: Partial<FarmerProfile>;
}

export interface ListFarmerProfilesOptions {
  page?: number;
  limit?: number;
  search?: string;
  verification_status?: FarmerVerificationStatus;
  province?: string;
  district?: string;
  status?: 'active' | 'inactive';
}

/**
 * Test if Farmer Information routes are working
 *
 * @example
 * const result = await testFarmerRoutes();
 * console.log(result.message); // "Farmer Information routes are working!"
 */
export const testFarmerRoutes = async (): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await apiClient.get<{ success: boolean; message: string }>(`${FARMER_INFO_ENDPOINT}/test`);
    return response.data;
  } catch (error) {
    console.error('Test farmer routes error:', error);
    throw error;
  }
};

/**
 * Get complete farmer information including user details and farmer profile
 *
 * @throws {Error} If user is not authenticated or not a farmer
 *
 * @example
 * const farmerInfo = await getFarmerInformation();
 * console.log(farmerInfo.data.farmer_profile.tree_count);
 */
export const getFarmerInformation = async (): Promise<ApiEnvelope<FarmerInformation>> => {
  try {
    const response = await apiClient.get<ApiEnvelope<FarmerInformation>>(`${FARMER_INFO_ENDPOINT}/me`);
    return response.data;
  } catch (error) {
    console.error('Get farmer information error:', error);
    throw error;
  }
};

/**
 * Update farmer profile information
 * Creates profile if it doesn't exist (upsert behavior)
 *
 * @returns The envelope with the updated FarmerProfile row
 *
 * @example
 * const updated = await updateFarmerInformation({
 *   age: 35,
 *   farm_size: 2.5,
 *   tree_count: 150,
 *   avocado_type: "Hass"
 * });
 */
export const updateFarmerInformation = async (updateData: FarmerProfileUpdate): Promise<ApiEnvelope<FarmerProfile>> => {
  const response = await apiClient.put<ApiEnvelope<FarmerProfile>>(`${FARMER_INFO_ENDPOINT}/me`, updateData);
  return response.data;
};

/**
 * Create a new farmer profile
 * Use this for first-time profile creation (the API upserts)
 *
 * @example
 * const newProfile = await createFarmerProfile({
 *   age: 35,
 *   gender: "Male",
 *   farm_size: 2.5,
 *   tree_count: 150,
 *   province: "Eastern",
 *   district: "Nyagatare"
 * });
 */
export const createFarmerProfile = async (
  profileData: Partial<FarmerProfileFields> & { farmer_id?: string }
): Promise<ApiEnvelope<FarmerProfile>> => {
  try {
    const response = await apiClient.post<ApiEnvelope<FarmerProfile>>(FARMER_INFO_ENDPOINT, profileData);
    return response.data;
  } catch (error) {
    console.error('Create farmer profile error:', error);
    throw error;
  }
};

/**
 * Update tree count only
 * Quick update endpoint for a specific field
 * Creates profile if it doesn't exist
 *
 * @param treeCount - Number of trees (must be >= 0)
 * @throws {Error} If tree count is invalid (negative or not a number)
 *
 * @example
 * const updated = await updateTreeCount(175);
 */
export const updateTreeCount = async (treeCount: number) => {
  if (typeof treeCount !== 'number' || treeCount < 0) {
    throw new Error('Tree count must be a non-negative number');
  }

  return updateFarmerInformation({ tree_count: treeCount });
};

/**
 * Update multiple specific fields at once
 * Helper function for common field updates
 *
 * @example
 * const updated = await updateSpecificFields({
 *   tree_count: 200,
 *   farm_size: 3.0,
 *   avocado_type: "Hass"
 * });
 */
export const updateSpecificFields = async (fields: FarmerProfileUpdate) => {
  return updateFarmerInformation(fields);
};

/**
 * Update the farmer's account name / phone (PUT /users/me; the farmer-information
 * endpoint does not store them). Email can only be changed by an admin.
 *
 * @example
 * const updated = await updateUserInfo({
 *   full_name: "John Doe",
 *   phone: "+250788123456"
 * });
 */
export const updateUserInfo = async (userData: FarmerAccountUpdate): Promise<ApiEnvelope<User>> => {
  const validFields: FarmerAccountUpdate = {};
  if (userData.full_name?.trim()) validFields.full_name = userData.full_name.trim();
  if (userData.phone?.trim()) validFields.phone = userData.phone.trim();
  if (Object.keys(validFields).length === 0) throw new Error('Nothing to update');

  const response = await apiClient.put<ApiEnvelope<User>>('/users/me', validFields);
  return response.data;
};

/**
 * Update personal location information
 *
 * @example
 * const updated = await updatePersonalLocation({
 *   province: "Northern Province",
 *   district: "Gakenke",
 *   sector: "Ruli"
 * });
 */
export const updatePersonalLocation = async (
  location: Partial<Pick<FarmerProfileFields, 'province' | 'district' | 'sector' | 'cell' | 'village'>>
) => {
  return updateFarmerInformation(location);
};

/**
 * Update farm location information
 *
 * @example
 * const updated = await updateFarmLocation({
 *   farm_province: "Eastern",
 *   farm_district: "Nyagatare",
 *   farm_sector: "Karangazi"
 * });
 */
export const updateFarmLocation = async (
  farmLocation: Partial<Pick<FarmerProfileFields, 'farm_province' | 'farm_district' | 'farm_sector' | 'farm_cell' | 'farm_village'>>
) => {
  return updateFarmerInformation(farmLocation);
};

/**
 * Update farm information
 *
 * @example
 * const updated = await updateFarmInfo({
 *   farm_age: 5,
 *   avocado_type: "Hass",
 *   farm_size: 3.5,
 *   tree_count: 200
 * });
 */
export const updateFarmInfo = async (
  farmInfo: Partial<Pick<FarmerProfileFields, 'farm_age' | 'planted' | 'avocado_type' | 'mixed_percentage' | 'farm_size' | 'tree_count' | 'upi_number'>>
) => {
  return updateFarmerInformation(farmInfo);
};

/**
 * Add or update assistance types
 *
 * @example
 * const updated = await updateAssistance(["irrigation", "fertilizers", "training"]);
 */
export const updateAssistance = async (assistanceTypes: string[]) => {
  if (!Array.isArray(assistanceTypes)) {
    throw new Error('Assistance must be an array');
  }

  return updateFarmerInformation({ assistance: assistanceTypes });
};

/**
 * Update farmer/farm image
 *
 * @example
 * const updated = await updateFarmerImage("https://example.com/farm-image.jpg");
 */
export const updateFarmerImage = async (imageUrl: string) => {
  return updateFarmerInformation({ image: imageUrl });
};

/**
 * List farmers with extended profiles (admin/agent only)
 *
 * @returns The envelope: data is the page of farmers, meta.pagination the paging info
 *
 * @example
 * const result = await listFarmerProfiles({ verification_status: 'pending' });
 * console.log(result.data);
 */
export const listFarmerProfiles = async (options: ListFarmerProfilesOptions = {}): Promise<ApiEnvelope<FarmerInformation[]>> => {
  try {
    const params: ListFarmerProfilesOptions = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.search) params.search = options.search;
    if (options.verification_status) params.verification_status = options.verification_status;
    if (options.province) params.province = options.province;
    if (options.district) params.district = options.district;
    if (options.status) params.status = options.status;

    const response = await apiClient.get<ApiEnvelope<FarmerInformation[]>>(FARMER_INFO_ENDPOINT, { params });
    return response.data;
  } catch (error) {
    console.error('List farmer profiles error:', error);
    throw error;
  }
};

/**
 * Get a single farmer's extended profile by ID (admin/agent only)
 *
 * @param id - Farmer (user) ID
 * @throws {Error} If id is not provided
 *
 * @example
 * const farmer = await getFarmerProfileById('123');
 * console.log(farmer.data.farmer_profile);
 */
export const getFarmerProfileById = async (id: string): Promise<ApiEnvelope<FarmerInformation>> => {
  if (!id) {
    throw new Error('Farmer ID is required');
  }

  try {
    const response = await apiClient.get<ApiEnvelope<FarmerInformation>>(`${FARMER_INFO_ENDPOINT}/${id}`);
    return response.data;
  } catch (error) {
    console.error('Get farmer profile by id error:', error);
    throw error;
  }
};

/**
 * Update a farmer's extended profile by ID (agent/admin only)
 *
 * @param id - Farmer (user) ID
 * @throws {Error} If id or updateData is missing/invalid
 *
 * @example
 * const updated = await updateFarmerProfileById('123', { tree_count: 200 });
 */
export const updateFarmerProfileById = async (id: string, updateData: Partial<FarmerProfileFields>): Promise<ApiEnvelope<FarmerProfile>> => {
  if (!id) {
    throw new Error('Farmer ID is required');
  }

  if (!updateData || typeof updateData !== 'object') {
    throw new Error('Valid update data is required');
  }

  try {
    const response = await apiClient.put<ApiEnvelope<FarmerProfile>>(`${FARMER_INFO_ENDPOINT}/${id}`, updateData);
    return response.data;
  } catch (error) {
    console.error('Update farmer profile by id error:', error);
    throw error;
  }
};

/**
 * Verify or reject a farmer profile (admin only)
 * Note: {id} here is the FarmerProfile record ID, not the user ID
 *
 * @param id - FarmerProfile record ID
 * @throws {Error} If id is missing or verificationStatus is invalid
 *
 * @example
 * const result = await verifyFarmerProfile('456', 'verified');
 */
export const verifyFarmerProfile = async (
  id: string,
  verificationStatus: Exclude<FarmerVerificationStatus, 'pending'>
): Promise<ApiEnvelope<FarmerProfile>> => {
  if (!id) {
    throw new Error('Farmer profile ID is required');
  }

  if (!['verified', 'rejected'].includes(verificationStatus)) {
    throw new Error('Verification status must be either "verified" or "rejected"');
  }

  try {
    const response = await apiClient.put<ApiEnvelope<FarmerProfile>>(`${FARMER_INFO_ENDPOINT}/${id}/verify`, {
      verification_status: verificationStatus,
    });
    return response.data;
  } catch (error) {
    console.error('Verify farmer profile error:', error);
    throw error;
  }
};

/**
 * Check if farmer has a profile
 *
 * @returns True if profile exists, false otherwise
 *
 * @example
 * const hasProfile = await hasFarmerProfile();
 * if (!hasProfile) {
 *   await createFarmerProfile({ age: 35, gender: "Male" });
 * }
 */
export const hasFarmerProfile = async (): Promise<boolean> => {
  try {
    const response = await getFarmerInformation();
    // farmer_profile is never null: without a FarmerProfile row the API sends
    // the legacy JSON profile ({}). Only a real row has an id.
    return Boolean(response.data?.farmer_profile?.id);
  } catch (error) {
    console.error('Check farmer profile error:', error);
    return false;
  }
};

/**
 * Get specific farmer profile field
 *
 * @returns Field value or null if not found (or falsy)
 *
 * @example
 * const treeCount = await getFarmerProfileField('tree_count');
 * console.log(treeCount); // 150
 */
export const getFarmerProfileField = async <K extends keyof FarmerProfile>(fieldName: K): Promise<FarmerProfile[K] | null> => {
  try {
    const response = await getFarmerInformation();
    return response.data.farmer_profile?.[fieldName] || null;
  } catch (error) {
    console.error('Get farmer profile field error:', error);
    return null;
  }
};

export interface FarmerInfoBatchUpdate {
  userInfo?: FarmerAccountUpdate;
  personalInfo?: Partial<FarmerProfileFields>;
  personalLocation?: Partial<FarmerProfileFields>;
  farmInfo?: Partial<FarmerProfileFields>;
  farmLocation?: Partial<FarmerProfileFields>;
  assistance?: string[];
  image?: string;
}

/**
 * Batch update multiple farmer information sections
 *
 * @example
 * const updated = await batchUpdateFarmerInfo({
 *   userInfo: { full_name: "John Doe", phone: "+250788123456" },
 *   farmInfo: { tree_count: 200, farm_size: 3.5 },
 *   assistance: ["irrigation", "fertilizers"]
 * });
 */
export const batchUpdateFarmerInfo = async (
  updates: FarmerInfoBatchUpdate
): Promise<{ user?: User; profile?: FarmerProfile }> => {
  const allUpdates: FarmerProfileUpdate = {
    ...updates.personalInfo,
    ...updates.personalLocation,
    ...updates.farmInfo,
    ...updates.farmLocation,
  };

  if (updates.assistance) {
    allUpdates.assistance = updates.assistance;
  }

  if (updates.image) {
    allUpdates.image = updates.image;
  }

  const result: { user?: User; profile?: FarmerProfile } = {};
  if (updates.userInfo && (updates.userInfo.full_name?.trim() || updates.userInfo.phone?.trim())) {
    result.user = (await updateUserInfo(updates.userInfo)).data;
  }
  if (Object.keys(allUpdates).length > 0) {
    result.profile = (await updateFarmerInformation(allUpdates)).data;
  }
  return result;
};

// Export all functions as default object
export default {
  testFarmerRoutes,
  getFarmerInformation,
  updateFarmerInformation,
  createFarmerProfile,
  listFarmerProfiles,
  getFarmerProfileById,
  updateFarmerProfileById,
  verifyFarmerProfile,
  updateTreeCount,
  updateSpecificFields,
  updateUserInfo,
  updatePersonalLocation,
  updateFarmLocation,
  updateFarmInfo,
  updateAssistance,
  updateFarmerImage,
  hasFarmerProfile,
  getFarmerProfileField,
  batchUpdateFarmerInfo,
};
