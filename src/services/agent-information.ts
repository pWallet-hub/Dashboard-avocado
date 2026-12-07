import apiClient, { extractData, type ApiError } from './apiClient';

/**
 * Agent (VBA) extended profiles and territories (dash-api /api/agent-information).
 * Types mirror dash-api src/routes/agent-information.ts and the AgentProfile model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

/** One area a VBA serves. Each level narrows the one before it. */
export interface TerritoryArea {
  province?: string;
  district?: string;
  sector?: string;
  cell?: string;
  village?: string;
}

/** An AgentProfile row (one per agent user). */
export interface AgentProfile {
  id: string;
  user_id: string;
  agentId: string;
  province: string | null;
  /** Areas served; older rows may hold plain names or other shapes. */
  territory: unknown;
  district: string | null;
  sector: string | null;
  cell: string | null;
  village: string | null;
  specialization: string | null;
  experience: string | null;
  certification: string | null;
  /** {farmersAssisted, totalTransactions, performance, activeFarmers, territoryUtilization} */
  statistics: Record<string, unknown> | null;
  farmersAssisted: number;
  totalTransactions: number;
  performance: string | null;
  profileImage: string | null;
  /** Number printed on the staff ID card (VBA-0001). */
  staff_no: number;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface AgentUserInfo {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: 'agent';
  status: 'active' | 'inactive';
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface AgentInformation {
  user_info: AgentUserInfo;
  /** null until the agent profile has been created. */
  agent_profile: AgentProfile | null;
}

/** Fields the agent profile endpoints read. */
export interface AgentProfileInput {
  /** Admin creating a profile for another agent (POST only). */
  agent_id?: string;
  statistics?: Record<string, unknown>;
  province?: string;
  district?: string;
  sector?: string;
  cell?: string;
  village?: string;
  specialization?: string;
  experience?: string;
  certification?: string;
}

export interface AgentPerformanceInput {
  farmersAssisted?: number;
  totalTransactions?: number;
  /** Performance percentage, e.g. "85%". */
  performance?: string;
  statistics?: Record<string, unknown>;
}

export interface AgentTerritory {
  territory: TerritoryArea[];
  farmers_covered: number;
}

/**
 * Get agent profile information
 * @returns Agent profile data with user_info and agent_profile
 */
export async function getAgentInformation(): Promise<AgentInformation> {
  try {
    const response = await apiClient.get('/agent-information/me');
    return extractData<AgentInformation>(response);
  } catch (error) {
    console.error('Error fetching agent information:', error);
    throw error;
  }
}

/**
 * Create agent profile (first-time setup)
 * @returns Created agent profile
 */
export async function createAgentProfile(profileData: AgentProfileInput): Promise<AgentProfile> {
  try {
    const response = await apiClient.post('/agent-information', profileData);
    return extractData<AgentProfile>(response);
  } catch (error) {
    console.error('Error creating agent profile:', error);
    throw error;
  }
}

/**
 * Update agent profile information
 * @returns Updated agent profile
 */
export async function updateAgentInformation(updateData: AgentProfileInput): Promise<AgentProfile> {
  try {
    // Validate that at least one field is being updated
    if (!updateData || Object.keys(updateData).length === 0) {
      throw new Error('Update data is required');
    }

    const response = await apiClient.put('/agent-information/me', updateData);
    return extractData<AgentProfile>(response);
  } catch (error) {
    console.error('Error updating agent information:', error);
    throw error;
  }
}

/**
 * List agents with extended profiles (admin)
 * @param options - Optional query options (page, limit, search)
 * @returns One page of agents with their extended profiles
 */
export async function listAgentProfiles(options: { page?: number; limit?: number; search?: string } = {}): Promise<AgentInformation[]> {
  try {
    const params: { page?: number; limit?: number; search?: string } = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.search) params.search = options.search;

    const response = await apiClient.get('/agent-information', { params });
    return extractData<AgentInformation[]>(response);
  } catch (error) {
    console.error('Error fetching agent profiles:', error);
    throw error;
  }
}

/**
 * Get a single agent's extended profile by ID (admin/agent)
 * @param agentId - The user id of the agent
 * @returns Agent profile data with user_info and agent_profile
 */
export async function getAgentProfileById(agentId: string): Promise<AgentInformation> {
  try {
    if (!agentId) {
      throw new Error('Agent ID is required');
    }

    const response = await apiClient.get(`/agent-information/${agentId}`);
    return extractData<AgentInformation>(response);
  } catch (error) {
    console.error('Error fetching agent profile:', error);
    throw error;
  }
}

/**
 * Update an agent's extended profile by ID (admin/agent)
 * @param agentId - The user id of the agent
 * @returns Updated agent profile
 */
export async function updateAgentProfileById(agentId: string, updateData: AgentProfileInput): Promise<AgentProfile> {
  try {
    if (!agentId) {
      throw new Error('Agent ID is required');
    }
    if (!updateData || typeof updateData !== 'object') {
      throw new Error('Update data is required');
    }

    const response = await apiClient.put(`/agent-information/${agentId}`, updateData);
    return extractData<AgentProfile>(response);
  } catch (error) {
    console.error('Error updating agent profile:', error);
    throw error;
  }
}

/**
 * Update an agent's performance metrics (admin only)
 * @param agentUserId - The user id of the agent being updated
 * @returns Updated agent profile with new metrics
 */
export async function updateAgentPerformance(agentUserId: string, metricsData: AgentPerformanceInput): Promise<AgentProfile> {
  try {
    if (!agentUserId) {
      throw new Error('Agent user id is required');
    }
    if (!metricsData || typeof metricsData !== 'object') {
      throw new Error('Metrics data is required');
    }

    const response = await apiClient.put(`/agent-information/${agentUserId}/performance`, metricsData);
    return extractData<AgentProfile>(response);
  } catch (error) {
    console.error('Error updating agent performance:', error);
    throw error;
  }
}

/** Areas a VBA serves and how many farmers that covers. */
export async function getAgentTerritory(agentId: string): Promise<AgentTerritory> {
  try {
    return extractData<AgentTerritory>(await apiClient.get(`/agent-information/${agentId}/territory`));
  } catch (error) {
    const err = error as ApiError;
    throw new Error(err.response?.data?.message || err.message || 'Failed to load the area');
  }
}

/** Admin: replace the areas a VBA serves. areas: [{ province?, district?, sector?, cell?, village? }] */
export async function setAgentTerritory(agentId: string, areas: TerritoryArea[]): Promise<AgentTerritory> {
  try {
    return extractData<AgentTerritory>(await apiClient.put(`/agent-information/${agentId}/territory`, { territory: areas }));
  } catch (error) {
    const err = error as ApiError;
    throw new Error(err.response?.data?.message || err.message || 'Failed to save the area');
  }
}
