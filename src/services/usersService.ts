import apiClient, { extractData, extractPage, type ApiEnvelope, type ApiError, type Page } from './apiClient';
import type { FarmerProfile, FarmerProfileFields } from './farmer-information';
import type { AgentProfile } from './agent-information';

/**
 * Users (dash-api /api/users). Types mirror dash-api src/routes/users.ts
 * (userSelect, flattenProfile) and the User model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type UserRole = 'admin' | 'agent' | 'farmer' | 'shop_manager';
export type UserStatus = 'active' | 'inactive';

/** A user as the API sends it (never the password). */
export interface User {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  /** Free-form JSON profile (legacy / imported details). */
  profile: Record<string, unknown> | null;
  qr_code_token: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** Fields that the profile rows add when flattened onto the user. */
type ProfileExtras<P> = Partial<Omit<P, 'id' | 'user_id' | 'created_at' | 'updated_at'>>;

/** GET /users/farmers: a farmer with their FarmerProfile fields flattened on (when they have one). */
export type FarmerUser = User & ProfileExtras<FarmerProfile>;

/** GET /users/agents: an agent with their AgentProfile fields flattened on (when they have one). */
export type AgentUser = User & ProfileExtras<AgentProfile>;

/** A newly created account and its one-time password. */
export type CreatedUser = User & { default_password: string };

/** Shared with every service; re-exported here for existing imports. */
export type { Pagination } from './apiClient';

export interface ListUsersOptions {
  page?: number;
  limit?: number;
  role?: UserRole;
  status?: UserStatus;
  search?: string;
}

export interface UserCreate {
  email: string;
  full_name: string;
  phone?: string;
  /** Defaults to shop_manager. 'agent' goes to POST /users/agents. */
  role?: UserRole;
  /** Agents only (stored on the AgentProfile); POST /users ignores them. */
  province?: string;
  district?: string;
  sector?: string;
}

export type FarmerCreate = Partial<Omit<FarmerProfileFields, 'image'>> & {
  email: string;
  full_name: string;
  gender: NonNullable<FarmerProfile['gender']>;
  phone?: string;
};

export interface AgentCreate {
  email: string;
  full_name: string;
  phone?: string;
  province?: string;
  district?: string;
  sector?: string;
}

export interface UserUpdate {
  full_name?: string;
  phone?: string | null;
  profile?: Record<string, unknown>;
  /** Admins only. */
  email?: string;
  role?: UserRole;
  status?: UserStatus;
}

export type UserKind = 'farmers' | 'agents' | 'shop-managers' | 'all';

// Get all users (Admin only)
export async function listUsers(options: ListUsersOptions = {}): Promise<User[]> {
  const params: ListUsersOptions = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  if (options.role) params.role = options.role;
  if (options.status) params.status = options.status;
  if (options.search) params.search = options.search;

  const response = await apiClient.get('/users', { params });
  return extractData<User[]>(response);
}

// Get user by ID
export async function getUser(userId: string): Promise<User> {
  if (!userId) {
    throw new Error("User ID is required");
  }

  const response = await apiClient.get(`/users/${userId}`);
  return extractData<User>(response);
}

// UPDATED: Create user - now handles agents correctly
export async function createUser(userData: UserCreate): Promise<CreatedUser> {
  if (!userData || typeof userData !== 'object') {
    throw new Error("Valid user data is required");
  }

  // Validate required fields
  if (!userData.email || !userData.full_name) {
    throw new Error("Email and full name are required");
  }

  // Agents go through their own endpoint, which also creates the AgentProfile
  // (province/district/sector). Any other role uses POST /users.
  if (userData.role === 'agent') {
    const { role: _role, ...agentData } = userData;
    const response = await apiClient.post('/users/agents', agentData);
    return extractData<CreatedUser>(response);
  }

  // For regular users, use the standard endpoint
  const response = await apiClient.post('/users', userData);
  return extractData<CreatedUser>(response);
}

// NEW: Dedicated function for creating farmers
export async function createFarmer(farmerData: FarmerCreate): Promise<CreatedUser> {
  if (!farmerData || typeof farmerData !== 'object') {
    throw new Error("Valid farmer data is required");
  }

  // Validate required fields for farmer creation
  if (!farmerData.email || !farmerData.full_name || !farmerData.gender) {
    throw new Error("Email, full name, and gender are required");
  }

  const response = await apiClient.post('/users/farmers', farmerData);
  return extractData<CreatedUser>(response);
}

// NEW: Dedicated function for creating agents
export async function createAgent(agentData: AgentCreate): Promise<CreatedUser> {
  if (!agentData || typeof agentData !== 'object') {
    throw new Error("Valid agent data is required");
  }

  // Validate required fields for agent creation
  if (!agentData.email || !agentData.full_name) {
    throw new Error("Email and full name are required");
  }


  try {
    const response = await apiClient.post('/users/agents', agentData);
    return extractData<CreatedUser>(response);
  } catch (error) {
    console.error('Agent creation error:', error);
    console.error('Error response:', (error as ApiError).response?.data);
    throw error;
  }
}

// Update user
export async function updateUser(userId: string, userData: UserUpdate): Promise<User> {
  if (!userId) {
    throw new Error("User ID is required");
  }

  if (!userData || typeof userData !== 'object') {
    throw new Error("Valid user data is required");
  }

  const response = await apiClient.put(`/users/${userId}`, userData);
  const updatedUser = extractData<User>(response);

  // If this is the current user, update localStorage
  const currentUserId = localStorage.getItem('id');
  if (currentUserId === userId && updatedUser) {
    localStorage.setItem('user', JSON.stringify(updatedUser));
    // Update role if it changed
    if (updatedUser.role) {
      localStorage.setItem('role', updatedUser.role);
    }
  }

  return updatedUser;
}

// Delete user
export async function deleteUser(userId: string): Promise<null> {
  if (!userId) {
    throw new Error("User ID is required");
  }

  const response = await apiClient.delete(`/users/${userId}`);
  return extractData<null>(response);
}

// Get all farmers
export async function listFarmers(options: Omit<ListUsersOptions, 'role'> = {}): Promise<ApiEnvelope<FarmerUser[]>> {
  const params: Omit<ListUsersOptions, 'role'> = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  if (options.status) params.status = options.status;
  if (options.search) params.search = options.search;

  const response = await apiClient.get<ApiEnvelope<FarmerUser[]>>('/users/farmers', { params });
  // Return the full response.data to preserve meta.pagination
  return response.data;
}

// UPDATED: Get all agents with better error handling
export async function listAgents(options: Omit<ListUsersOptions, 'role'> = {}): Promise<AgentUser[]> {
  try {
    const params: Record<string, unknown> = {};
    (['page', 'limit', 'status', 'search'] as const).forEach((k) => { if (options[k]) params[k] = options[k]; });
    const response = await apiClient.get('/users/agents', { params });
    return extractData<AgentUser[]>(response);
  } catch (error) {
    console.error('Error fetching agents:', error);
    console.error('Error response:', (error as ApiError).response?.data);
    throw error;
  }
}

// Get all shop managers
export async function getShopManagers(options: { page?: number; limit?: number } = {}): Promise<User[]> {
  try {
    const params: { page?: number; limit?: number } = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;

    const response = await apiClient.get('/users/shop-managers', { params });
    return extractData<User[]>(response);
  } catch (error) {
    console.error('Error fetching shop managers:', error);
    console.error('Error response:', (error as ApiError).response?.data);
    throw error;
  }
}

// Update user status
export async function updateUserStatus(userId: string, status: UserStatus): Promise<User> {
  if (!userId) {
    throw new Error("User ID is required");
  }

  if (!status || typeof status !== 'string') {
    throw new Error("Valid status is required");
  }

  const response = await apiClient.put(`/users/${userId}/status`, { status });
  const updatedUser = extractData<User>(response);

  // If this is the current user, update localStorage
  const currentUserId = localStorage.getItem('id');
  if (currentUserId === userId && updatedUser) {
    const currentUser = JSON.parse(localStorage.getItem('user') || '{}') as Partial<User>;
    currentUser.status = status;
    localStorage.setItem('user', JSON.stringify(currentUser));
  }

  return updatedUser;
}

// Update user role
export async function updateUserRole(userId: string, role: UserRole): Promise<User> {
  if (!userId) {
    throw new Error("User ID is required");
  }

  if (!role || typeof role !== 'string') {
    throw new Error("Valid role is required");
  }

  const response = await apiClient.put(`/users/${userId}/role`, { role });
  const updatedUser = extractData<User>(response);

  // If this is the current user, update localStorage
  const currentUserId = localStorage.getItem('id');
  if (currentUserId === userId && updatedUser) {
    const currentUser = JSON.parse(localStorage.getItem('user') || '{}') as Partial<User>;
    currentUser.role = role;
    localStorage.setItem('user', JSON.stringify(currentUser));
    localStorage.setItem('role', role);
  }

  return updatedUser;
}
// Paginated, server-filtered list of one kind of user for the admin pages.
// kind: 'farmers' | 'agents' | 'shop-managers' | 'all'
// Returns { data, pagination } where pagination = meta.pagination from the API ({} if absent).
export function listUsersPage(kind: 'farmers', options?: ListUsersOptions): Promise<Page<FarmerUser>>;
export function listUsersPage(kind: 'agents', options?: ListUsersOptions): Promise<Page<AgentUser>>;
export function listUsersPage(kind: UserKind, options?: ListUsersOptions): Promise<Page<User>>;
export async function listUsersPage(kind: UserKind, options: ListUsersOptions = {}): Promise<Page<User>> {
  const params: Record<string, unknown> = {};
  (['page', 'limit', 'status', 'search', 'role'] as const).forEach((k) => {
    if (options[k]) params[k] = options[k];
  });
  const path = kind && kind !== 'all' ? `/users/${kind}` : '/users';
  return extractPage<User>(await apiClient.get<ApiEnvelope<User[]>>(path, { params }));
}

// Admin: set a new one-time password for another user. Returns { default_password }.
export async function resetUserPassword(userId: string): Promise<{ default_password: string }> {
  if (!userId) throw new Error('User ID is required');
  const response = await apiClient.post(`/users/${userId}/reset-password`);
  return extractData<{ default_password: string }>(response);
}
