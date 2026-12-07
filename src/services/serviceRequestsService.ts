import apiClient, { extractData, type ApiEnvelope, type ApiError } from './apiClient';
import type { Pagination } from './usersService';

/**
 * Service requests: harvest, pest management, property evaluation, harvesting
 * plan and IPM routine (dash-api /api/service-requests).
 * Types mirror dash-api src/routes/serviceRequests.ts and the ServiceRequest model.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type ServiceType =
  | 'harvest' | 'planting' | 'maintenance' | 'consultation' | 'pest_control' | 'other'
  | 'harvesting_plan' | 'ipm_routine';
export type ServiceStatus = 'pending' | 'approved' | 'rejected' | 'assigned' | 'in_progress' | 'completed' | 'cancelled';
export type ServicePriority = 'low' | 'medium' | 'high' | 'urgent';
export type PestSeverity = 'low' | 'medium' | 'high' | 'critical';

/** Where the work is. Usually copied from the farm. */
export interface ServiceLocation {
  province?: string | null;
  district?: string | null;
  sector?: string | null;
  cell?: string | null;
  village?: string | null;
  farm_name?: string;
  /** Legacy fields some older records carry. */
  street_address?: string;
  city?: string;
  [field: string]: unknown;
}

export interface HarvestDetails {
  workers_needed: number;
  equipment_needed: string[];
  trees_to_harvest: number;
  harvest_date_from: Timestamp;
  harvest_date_to: Timestamp;
  harvest_images: string[];
  hass_breakdown: Record<string, unknown>;
  /** Set on approval. */
  approved_workers?: number;
  approved_equipment?: unknown;
  /** Set on completion. */
  actual_workers_used?: number;
  actual_harvest_amount?: unknown;
  harvest_quality_notes?: string;
  completion_images?: string[];
  [field: string]: unknown;
}

export interface PestOrDisease {
  name: string;
  [field: string]: unknown;
}

export interface PestManagementDetailsInput {
  pests_diseases: PestOrDisease[];
  first_noticed: string;
  damage_observed: unknown;
  damage_details: string;
  control_methods_tried: string;
  severity_level: PestSeverity;
  [field: string]: unknown;
}

export interface PestManagementDetails extends PestManagementDetailsInput {
  /** Set on completion. */
  treatment_applied?: unknown;
  completion_images?: string[];
  [field: string]: unknown;
}

/** Property evaluations (service_type 'other') keep their details in pest_management_details. */
export interface PropertyEvaluationDetails {
  irrigation_source: string;
  irrigation_timing: string | null;
  soil_testing: string;
  visit_start_date: Timestamp;
  visit_end_date: Timestamp;
  evaluation_purpose: string;
  property_details: Record<string, unknown>;
  certified_valuation_requested: boolean;
  /** Set on completion. */
  evaluation_report?: Record<string, unknown>;
  follow_up_required?: boolean;
  follow_up_date?: string;
  [field: string]: unknown;
}

export interface HarvestingPlanDetails {
  plannedHarvestDate: string;
  estimatedYield: unknown;
  farmSize: unknown;
  laborRequirement: unknown;
  marketTarget: string;
  /** Set on completion. */
  actual_yield?: unknown;
  completion_images?: string[];
  [field: string]: unknown;
}

export interface IPMRoutineDetails {
  scheduledDate: string;
  farmSize: unknown;
  pestType: string[] | string;
  ipmMethod: string[] | string;
  chemicalsNeeded?: unknown;
  equipmentNeeded?: unknown;
  laborRequired: unknown;
  targetArea: unknown;
  severity?: string;
  preventiveMeasures?: unknown;
  followUpDate?: string;
  specialInstructions?: string;
  /** Set on completion. */
  treatment_outcome?: unknown;
  completion_images?: string[];
  [field: string]: unknown;
}

export interface VisitDetails {
  visit_date: string;
  visit_time: string;
  estimated_duration?: unknown;
  preparation_notes?: string;
  farmer_instructions?: string;
  reschedule_history?: {
    previous_date: string;
    previous_time: string;
    reason: string;
    rescheduled_by: string;
    rescheduled_at: Timestamp;
  }[];
  [field: string]: unknown;
}

/** Contact details carried on the request (e.g. a farmer who is not registered yet). */
export interface FarmerInfo {
  name: string;
  phone: string;
  email?: string;
  location?: ServiceLocation | string;
  registered?: boolean;
  on_behalf_of?: boolean;
  [field: string]: unknown;
}

export interface ServiceFeedback {
  rating: number;
  comment: string;
  submitted_at: Timestamp;
}

/** A user joined onto a request (lists: id, name, phone; detail adds email). */
export interface RequestParty {
  id: string;
  full_name: string;
  phone: string | null;
  email?: string;
}

export interface ServiceRequest {
  id: string;
  farmer_id: string;
  /** Who asked, when not the farmer themself (another farmer or a VBA). */
  requested_by: string | null;
  farm_id: string | null;
  agent_id: string | null;
  service_type: ServiceType;
  title: string;
  description: string;
  request_number: string;
  status: ServiceStatus;
  priority: ServicePriority;
  requested_date: Timestamp;
  scheduled_date: Timestamp | null;
  started_at: Timestamp | null;
  completed_at: Timestamp | null;
  approved_at: Timestamp | null;
  rejected_at: Timestamp | null;
  approved_by: string | null;
  rejected_by: string | null;
  completed_by: string | null;
  rejection_reason: string | null;
  location: ServiceLocation;
  cost_estimate: number | null;
  final_cost: number | null;
  notes: string | null;
  start_notes: string | null;
  completion_notes: string | null;
  harvest_details: HarvestDetails | null;
  pest_management_details: PestManagementDetails | PropertyEvaluationDetails | null;
  harvesting_plan_details: HarvestingPlanDetails | null;
  ipm_routine_details: IPMRoutineDetails | null;
  visit_details: VisitDetails | null;
  farmer_info: FarmerInfo | null;
  attachments: string[];
  feedback: ServiceFeedback | null;
  due_date: Timestamp | null;
  escalated_at: Timestamp | null;
  is_escalated: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Included by the list and detail endpoints. */
  farmer?: RequestParty;
  agent?: RequestParty | null;
}

/** meta.pagination, or { page: 1, totalPages: 1, total: 0 } when the API sent none. */
export type ListPagination = Pick<Pagination, 'page' | 'totalPages' | 'total'> & Partial<Pagination>;

export interface ServiceRequestPage {
  data: ServiceRequest[];
  pagination: ListPagination;
}

/** Filters for the list endpoints (each endpoint reads only some of them). */
export interface ServiceRequestListOptions {
  page?: number;
  limit?: number;
  farmer_id?: string;
  agent_id?: string;
  service_type?: ServiceType | string;
  status?: ServiceStatus | string;
  priority?: ServicePriority | string;
  province?: string;
  city?: string;
  date_from?: string;
  date_to?: string;
  search?: string;
  harvest_date_from?: string;
  harvest_date_to?: string;
  visit_date_from?: string;
  visit_date_to?: string;
  irrigation_source?: string;
  soil_testing?: string;
  evaluation_purpose?: string;
  severity_level?: PestSeverity | string;
  escalated?: boolean;
}

/** A farmer found by phone, to request a harvest for them. */
export interface FarmerLookup {
  id: string;
  full_name: string;
  district: string | null;
  sector: string | null;
  farms: { id: string; farmName: string; tree_count: number; sector: string | null; district: string | null }[];
}

export interface AssignAgentInput {
  agent_id: string;
  scheduled_date?: string;
  [field: string]: unknown;
}

export interface StatusUpdateInput {
  status: ServiceStatus;
  [field: string]: unknown;
}

export interface FeedbackInput {
  /** 1–5. */
  rating: number;
  comment?: string;
  [field: string]: unknown;
}

export interface HarvestRequestInput {
  /** The farm to harvest; location, tree count and crew size default from it. */
  farm_id?: string;
  harvestDateFrom: string;
  /** Defaults to 4 days after the start. */
  harvestDateTo?: string;
  treesToHarvest?: number | string;
  workersNeeded?: number | string;
  equipmentNeeded?: string[];
  harvestImages?: string[];
  hassBreakdown?: Record<string, unknown>;
  notes?: string;
  priority?: ServicePriority;
  location?: ServiceLocation;
  /** A farmer asking for another registered farmer (found via lookupFarmerByPhone). */
  for_farmer_id?: string;
  /** Someone not registered yet. */
  other_farmer?: { name: string; phone: string; location: ServiceLocation };
  /** A VBA booking for a farmer in their area. */
  farmer_id?: string;
}

export interface ApprovalInput {
  agent_id?: string;
  scheduled_date?: string;
  cost_estimate?: number;
  notes?: string;
  /** Harvest only. */
  approved_workers?: number | string;
  approved_equipment?: unknown;
  [field: string]: unknown;
}

export interface RejectionInput {
  rejection_reason: string;
  notes?: string;
}

export interface StartInput {
  start_notes?: string;
  [field: string]: unknown;
}

/** Completion body; each service type reads its own fields. */
export interface CompletionInput {
  completion_notes?: string;
  completion_images?: string[];
  /** Harvest. */
  actual_workers_used?: number | string;
  actual_harvest_amount?: unknown;
  harvest_quality_notes?: string;
  /** Harvesting plan. */
  actual_yield?: unknown;
  /** IPM routine. */
  treatment_outcome?: unknown;
  /** Pest management. */
  treatment_applied?: unknown;
  [field: string]: unknown;
}

export interface PropertyEvaluationInput {
  irrigationSource?: string;
  irrigationTiming?: string;
  soilTesting?: string;
  visitStartDate?: string;
  visitEndDate?: string;
  evaluationPurpose?: string;
  priority?: ServicePriority;
  notes?: string;
  location?: ServiceLocation;
  certifiedValuationRequested?: boolean;
  farmSize?: unknown;
  cropTypes?: unknown;
  currentIrrigationSystem?: unknown;
  soilType?: unknown;
  waterAccess?: unknown;
}

export interface PropertyApprovalInput {
  agent_id?: string;
  scheduled_date?: string;
  cost_estimate?: number;
  notes?: string;
  evaluation_type?: string;
  specialist_required?: boolean;
}

export interface PropertyAssignInput {
  agent_id: string;
  notes?: string;
  expected_completion_date?: string;
}

export interface PropertyCompletionInput {
  notes?: string;
  followUpRequired?: boolean;
  followUpDate?: string;
  attachments?: string[];
  soilQualityRating?: unknown;
  irrigationAssessment?: unknown;
  recommendations?: unknown;
  estimatedYieldPotential?: unknown;
  requiredImprovements?: unknown;
  costEstimates?: unknown;
  soilTestResults?: unknown;
  waterQualityAnalysis?: unknown;
  cropSuitability?: unknown;
  riskFactors?: unknown;
}

export interface EvaluationFeedbackInput {
  overall_rating: number;
  additional_comments?: string;
  report_clarity?: unknown;
  agent_professionalism?: unknown;
  recommendations_usefulness?: unknown;
  would_recommend?: boolean;
}

export interface PropertyEvaluationStats {
  total: number;
  by_status: Partial<Record<ServiceStatus, number>>;
  average_cost_estimate: number | null;
  average_final_cost: number | null;
}

export interface VisitScheduleInput {
  visit_date: string;
  visit_time: string;
  estimated_duration?: unknown;
  preparation_notes?: string;
  farmer_instructions?: string;
}

export interface VisitRescheduleInput {
  new_visit_date: string;
  new_visit_time?: string;
  reason: string;
  rescheduled_by?: string;
  farmer_notified?: boolean;
}

export interface CancellationInput {
  cancellation_reason: string;
  cancelled_by?: string;
  refund_applicable?: boolean;
}

export interface PestManagementInput {
  service_type: 'pest_control';
  title: string;
  description: string;
  priority?: ServicePriority;
  preferred_date?: string;
  location: ServiceLocation;
  pest_management_details: PestManagementDetailsInput;
  farmer_info: FarmerInfo;
  attachments?: string[];
  notes?: string;
}

export interface HarvestingPlanInput {
  plannedHarvestDate: string;
  estimatedYield: unknown;
  farmSize: unknown;
  laborRequirement: unknown;
  marketTarget: string;
  location: ServiceLocation;
  priority?: ServicePriority;
  notes?: string;
  /** Agents: the farmer the plan is for. */
  farmer_id?: string;
  farmerInfo?: FarmerInfo;
}

export interface IPMRoutineInput {
  scheduledDate: string;
  farmSize: unknown;
  pestType: string[];
  ipmMethod: string[];
  chemicalsNeeded?: unknown;
  equipmentNeeded?: unknown;
  laborRequired: unknown;
  targetArea: unknown;
  severity?: string;
  preventiveMeasures?: unknown;
  followUpDate?: string;
  specialInstructions?: string;
  location: ServiceLocation;
  priority?: ServicePriority | PestSeverity;
  notes?: string;
  farmer_id?: string;
  farmerInfo?: FarmerInfo;
}

/** The list envelope; on 404/500 some list helpers return { success: false, data: [], message } instead. */
export type ServiceRequestListResponse = ApiEnvelope<ServiceRequest[]> & { total?: number };

/** Older (pre-Prisma) field names getAllServiceRequests still looks for. */
interface LegacyRequestFields {
  farmerName?: string;
  farmerPhone?: string;
  farmerEmail?: string;
  farmerLocation?: string;
  submittedAt?: string;
  visitStartDate?: string;
  visit_start_date?: string;
  visitEndDate?: string;
  visit_end_date?: string;
  irrigationSource?: string;
  irrigation_source?: string;
  irrigationTiming?: string;
  irrigation_timing?: string;
  soilTesting?: string;
  soil_testing?: string;
  evaluationPurpose?: string;
  evaluation_purpose?: string;
  workersNeeded?: unknown;
  equipmentNeeded?: unknown;
  treesToHarvest?: unknown;
  harvestDateFrom?: unknown;
  harvestDateTo?: unknown;
  hassBreakdown?: unknown;
  harvestImages?: unknown;
  pest_type?: unknown;
  pestType?: unknown;
  affected_area?: unknown;
  affectedArea?: unknown;
  severity_level?: unknown;
  severityLevel?: unknown;
  treatment_method?: unknown;
  treatmentMethod?: unknown;
  estimated_cost?: unknown;
  estimatedCost?: unknown;
}

type LegacyServiceRequest = ServiceRequest & LegacyRequestFields;

/** Errors from apiClient; config is only set on raw axios errors. */
type RequestError = ApiError & { config?: { url?: string } };

/** The old API sent farmer_id populated with the user; the current one sends the id string. */
const populatedFarmer = (farmerId: unknown): { full_name?: string; phone?: string; email?: string } | undefined =>
  farmerId && typeof farmerId === 'object' ? farmerId : undefined;

// Get all service requests (using property evaluation endpoint as per requirement)
export async function listServiceRequests(options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  try {
    const params: Record<string, unknown> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.farmer_id) params.farmer_id = options.farmer_id;
    if (options.agent_id) params.agent_id = options.agent_id;
    if (options.service_type) params.service_type = options.service_type;
    if (options.status) params.status = options.status;
    if (options.priority) params.priority = options.priority;
    if (options.province) params.province = options.province;
    if (options.city) params.city = options.city;
    if (options.date_from) params.date_from = options.date_from;
    if (options.date_to) params.date_to = options.date_to;
    if (options.search) params.search = options.search;
    
    // Use /service-requests/property-evaluation as per user instruction
    const response = await apiClient.get('/service-requests/property-evaluation', { params });
    return extractData<ServiceRequest[]>(response);
  } catch (error) {
    const err = error as RequestError;
    console.error('API Error in listServiceRequests:', err.response?.status, err.message);
    
    // If it's a 404, return empty array as fallback
    if (err.response?.status === 404) {
      console.warn('Property evaluation requests endpoint not found. Using fallback data.');
      return [];
    }
    
    throw error;
  }
}

// Get service request by ID
export async function getServiceRequest(requestId: string): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Service request ID is required");
  }
  
  const response = await apiClient.get(`/service-requests/${requestId}`);
  return extractData<ServiceRequest>(response);
}

// Assign agent to service request
export async function assignAgentToServiceRequest(requestId: string, agentData: AssignAgentInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Service request ID is required");
  }
  
  if (!agentData || typeof agentData !== 'object') {
    throw new Error("Agent data is required");
  }
  
  if (!agentData.agent_id) {
    throw new Error("Agent ID is required");
  }
  
  const response = await apiClient.put(`/service-requests/${requestId}/assign`, agentData);
  return extractData<ServiceRequest>(response);
}

// Update service request status
export async function updateServiceRequestStatus(requestId: string, statusData: StatusUpdateInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Service request ID is required");
  }
  
  if (!statusData || typeof statusData !== 'object') {
    throw new Error("Status data is required");
  }
  
  if (!statusData.status) {
    throw new Error("Status is required");
  }
  
  const response = await apiClient.put(`/service-requests/${requestId}/status`, statusData);
  return extractData<ServiceRequest>(response);
}

// Submit feedback for completed service request
export async function submitServiceRequestFeedback(requestId: string, feedbackData: FeedbackInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Service request ID is required");
  }
  
  if (!feedbackData || typeof feedbackData !== 'object') {
    throw new Error("Feedback data is required");
  }
  
  if (feedbackData.rating === undefined || feedbackData.rating === null) {
    throw new Error("Rating is required");
  }
  
  if (feedbackData.rating < 1 || feedbackData.rating > 5) {
    throw new Error("Rating must be between 1 and 5");
  }
  
  const response = await apiClient.post(`/service-requests/${requestId}/feedback`, feedbackData);
  return extractData<ServiceRequest>(response);
}

// Get service requests for a specific farmer
export async function getServiceRequestsForFarmer(farmerId: string, options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  if (!farmerId) {
    throw new Error("Farmer ID is required");
  }
  
  const params: Record<string, unknown> = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  if (options.status) params.status = options.status;
  if (options.service_type) params.service_type = options.service_type;
  
  const response = await apiClient.get(`/service-requests/farmer/${farmerId}`, { params });
  return extractData<ServiceRequest[]>(response);
}

// Cancel any service request (farmers: own pending requests only). Backend reads `notes`.
export async function cancelServiceRequest(requestId: string, notes = ''): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Service request ID is required");
  }
  const response = await apiClient.put(`/service-requests/${requestId}/cancel`, notes ? { notes } : {});
  return extractData<ServiceRequest>(response);
}

// Paginated variant for the farmer's own request list: returns { data, pagination }
export async function listServiceRequestsForFarmerPage(farmerId: string, options: ServiceRequestListOptions = {}): Promise<ServiceRequestPage> {
  if (!farmerId) {
    throw new Error("Farmer ID is required");
  }
  const params: Record<string, unknown> = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  if (options.status) params.status = options.status;
  if (options.service_type) params.service_type = options.service_type;

  const response = await apiClient.get(`/service-requests/farmer/${farmerId}`, { params });
  const body: Partial<ApiEnvelope<ServiceRequest[]>> = response.data || {};
  return {
    data: Array.isArray(body.data) ? body.data : [],
    pagination: (body.meta?.pagination as ListPagination | undefined) || { page: 1, totalPages: 1, total: 0 },
  };
}

// Get service requests assigned to a specific agent
export async function getServiceRequestsForAgent(agentId: string, options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  if (!agentId) {
    throw new Error("Agent ID is required");
  }
  
  const params: Record<string, unknown> = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  if (options.status) params.status = options.status;
  if (options.service_type) params.service_type = options.service_type;
  
  const response = await apiClient.get(`/service-requests/agent/${agentId}`, { params });
  return extractData<ServiceRequest[]>(response);
}

// Paginated variant for an agent's assigned requests (all types): returns { data, pagination }
export async function listServiceRequestsForAgentPage(agentId: string, options: ServiceRequestListOptions = {}): Promise<ServiceRequestPage> {
  if (!agentId) {
    throw new Error("Agent ID is required");
  }
  const params: Record<string, unknown> = {};
  (['page', 'limit', 'status', 'service_type'] as const).forEach((k) => {
    if (options[k]) params[k] = options[k];
  });
  const response = await apiClient.get(`/service-requests/agent/${agentId}`, { params });
  const body: Partial<ApiEnvelope<ServiceRequest[]>> = response.data || {};
  return {
    data: Array.isArray(body.data) ? body.data : [],
    pagination: (body.meta?.pagination as ListPagination | undefined) || { page: 1, totalPages: 1, total: 0 },
  };
}

// =============================================================================
// HARVEST REQUEST FUNCTIONS
// =============================================================================

// Create harvest request
export async function createHarvestRequest(harvestData: HarvestRequestInput): Promise<ServiceRequest> {
  // Only the start date is always required: trees, crew size, end date and
  // location default from the chosen farm on the server.
  if (!harvestData || typeof harvestData !== 'object') {
    throw new Error("Harvest request data is required");
  }
  if (!harvestData.harvestDateFrom) {
    throw new Error("Choose the day the harvest can start");
  }
  const response = await apiClient.post('/service-requests/harvest', harvestData);
  return extractData<ServiceRequest>(response);
}

/** Find a registered farmer by phone, to request a harvest for them. */
export async function lookupFarmerByPhone(phone: string): Promise<FarmerLookup> {
  try {
    return extractData<FarmerLookup>(await apiClient.get('/service-requests/farmer-lookup', { params: { phone } }));
  } catch (error) {
    const cause = error as ApiError;
    const err: ApiError = new Error(cause.response?.data?.message || cause.message || 'Lookup failed');
    err.status = cause.response?.status;
    throw err;
  }
}

// Get the authenticated agent's assigned harvest requests
export async function getHarvestRequestsForCurrentAgent(options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  try {
    const params: Record<string, unknown> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;

    const response = await apiClient.get('/service-requests/harvest/agent/me', { params });
    return extractData<ServiceRequest[]>(response);
  } catch (error) {
    const err = error as RequestError;
    console.error('API Error in getHarvestRequestsForCurrentAgent:', err.response?.status, err.message);

    if (err.response?.status === 404) {
      console.warn('Harvest agent/me endpoint not found. Using fallback data.');
      return [];
    }

    throw error;
  }
}

// Get all harvest requests with improved error handling
export async function listHarvestRequests(options: ServiceRequestListOptions = {}): Promise<ServiceRequestListResponse> {
  try {
    console.log('🔄 Calling harvest requests API...');
    
    const params: Record<string, unknown> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;
    if (options.priority) params.priority = options.priority;
    if (options.harvest_date_from) params.harvest_date_from = options.harvest_date_from;
    if (options.harvest_date_to) params.harvest_date_to = options.harvest_date_to;
    if (options.agent_id) params.agent_id = options.agent_id; // Add agent_id filter
    
    console.log('📤 Request params:', params);
    
    const response = await apiClient.get<ServiceRequestListResponse>('/service-requests/harvest', { params });
    console.log('📥 Raw API response:', response);
    
    // Handle different response structures
    if (response.data) {
      console.log('📊 Response data structure:', {
        type: typeof response.data,
        hasSuccess: 'success' in response.data,
        hasData: 'data' in response.data,
        isArray: Array.isArray(response.data),
        keys: Object.keys(response.data)
      });
      
      return response.data; // Return the full response structure
    }
    
    return { success: false, data: [], message: 'No data received' };
    
  } catch (error) {
    const err = error as RequestError;
    console.error('❌ Error fetching harvest requests:', error);
    console.error('Error details:', {
      message: err.message,
      status: err.response?.status,
      statusText: err.response?.statusText,
      data: err.response?.data
    });
    
    // Return consistent error structure for fallback handling
    if (err.response?.status === 404) {
      console.warn('Harvest requests endpoint not found. Using fallback data.');
      return { success: false, data: [], message: 'Endpoint not found' };
    }
    
    // Rethrow for other errors
    throw new Error(`Failed to fetch harvest requests: ${err.message}`);
  }
}

// Approve harvest request (Admin only)
export async function approveHarvestRequest(requestId: string, approvalData?: ApprovalInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  const response = await apiClient.put(`/service-requests/${requestId}/approve-harvest`, approvalData);
  return extractData<ServiceRequest>(response);
}

// Reject harvest request (Admin only)
export async function rejectHarvestRequest(requestId: string, rejectionData: RejectionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!rejectionData.rejection_reason) {
    throw new Error("Rejection reason is required");
  }
  
  const response = await apiClient.put(`/service-requests/${requestId}/reject`, rejectionData);
  return extractData<ServiceRequest>(response);
}

// Start harvest request (Agent only)
export async function startHarvestRequest(requestId: string, startData?: StartInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  const response = await apiClient.put(`/service-requests/${requestId}/start`, startData);
  return extractData<ServiceRequest>(response);
}

// Complete harvest request (Admin/Agent)
export async function completeHarvestRequest(requestId: string, completionData?: CompletionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  const response = await apiClient.put(`/service-requests/${requestId}/complete-harvest`, completionData);
  return extractData<ServiceRequest>(response);
}

// =============================================================================
// PROPERTY EVALUATION REQUEST FUNCTIONS
// =============================================================================

/**
 * Create a new property evaluation request (Farmers only)
 */
export async function createPropertyEvaluationRequest(requestData: PropertyEvaluationInput): Promise<ServiceRequest> {
  if (!requestData || typeof requestData !== 'object') {
    throw new Error("Valid property evaluation data is required");
  }

  // Validate required fields
  if (!requestData.irrigationSource) {
    throw new Error("Irrigation source is required");
  }

  if (requestData.irrigationSource === 'Yes' && !requestData.irrigationTiming) {
    throw new Error("Irrigation timing is required when irrigation source is Yes");
  }

  if (!requestData.visitStartDate || !requestData.visitEndDate) {
    throw new Error("Visit start date and end date are required");
  }

  // Validate date range
  const startDate = new Date(requestData.visitStartDate);
  const endDate = new Date(requestData.visitEndDate);
  const currentDate = new Date();

  if (startDate < currentDate) {
    throw new Error("Visit start date cannot be in the past");
  }

  if (endDate < startDate) {
    throw new Error("Visit end date cannot be before start date");
  }

  // Calculate date difference in days
  const timeDifference = endDate.getTime() - startDate.getTime();
  const dayDifference = timeDifference / (1000 * 3600 * 24);
  if (dayDifference !== 4) { // Inclusive range: 5 days total (start date + 4 days = end date)
    throw new Error("Visit date range must be exactly 5 days");
  }

  // The backend stores province/district/sector/cell/village/farm_name; province is required.
  if (!requestData.location?.province) {
    throw new Error("Province is required");
  }

  // Transform frontend data to match API expectations
  const apiData = {
    irrigationSource: requestData.irrigationSource,
    irrigationTiming: requestData.irrigationTiming,
    soilTesting: requestData.soilTesting || '',
    visitStartDate: requestData.visitStartDate,
    visitEndDate: requestData.visitEndDate,
    evaluationPurpose: requestData.evaluationPurpose || 'Property evaluation',
    priority: requestData.priority || 'medium',
    notes: requestData.notes,
    location: requestData.location,
    certified_valuation_requested: requestData.certifiedValuationRequested || false,
    property_details: {
      farm_size: requestData.farmSize,
      crop_types: requestData.cropTypes,
      current_irrigation_system: requestData.currentIrrigationSystem,
      soil_type: requestData.soilType,
      water_access: requestData.waterAccess
    }
  };

  const response = await apiClient.post('/service-requests/property-evaluation', apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Get all property evaluation requests with role-based filtering
 */
export async function getPropertyEvaluationRequests(options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  try {
    const params: Record<string, unknown> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;
    if (options.priority) params.priority = options.priority;
    if (options.farmer_id) params.farmer_id = options.farmer_id;
    if (options.agent_id) params.agent_id = options.agent_id;
    if (options.visit_date_from) params.visit_date_from = options.visit_date_from;
    if (options.visit_date_to) params.visit_date_to = options.visit_date_to;
    if (options.irrigation_source) params.irrigation_source = options.irrigation_source;
    if (options.soil_testing) params.soil_testing = options.soil_testing;
    if (options.evaluation_purpose) params.evaluation_purpose = options.evaluation_purpose;

    const response = await apiClient.get('/service-requests/property-evaluation', { params });
    return extractData<ServiceRequest[]>(response);
  } catch (error) {
    const err = error as RequestError;
    console.error('API Error in getPropertyEvaluationRequests:', err.response?.status, err.message);
    
    if (err.response?.status === 404) {
      console.warn('Property evaluation requests endpoint not found. Using fallback data.');
      return [];
    }
    
    throw error;
  }
}

/**
 * Get property evaluation request by ID
 */
export async function getPropertyEvaluationRequestById(requestId: string): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  const response = await apiClient.get(`/service-requests/${requestId}`);
  return extractData<ServiceRequest>(response);
}

/**
 * Update property evaluation request (Farmers only, before approval)
 */
export async function updatePropertyEvaluationRequest(requestId: string, requestData: PropertyEvaluationInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  if (!requestData || typeof requestData !== 'object') {
    throw new Error("Valid property evaluation data is required");
  }

  // Validate date range if provided
  if (requestData.visitStartDate && requestData.visitEndDate) {
    const startDate = new Date(requestData.visitStartDate);
    const endDate = new Date(requestData.visitEndDate);
    const currentDate = new Date();

    if (startDate < currentDate) {
      throw new Error("Visit start date cannot be in the past");
    }

    if (endDate < startDate) {
      throw new Error("Visit end date cannot be before start date");
    }

    const timeDifference = endDate.getTime() - startDate.getTime();
    const dayDifference = timeDifference / (1000 * 3600 * 24);
    if (dayDifference !== 4) {
      throw new Error("Visit date range must be exactly 5 days");
    }
  }

  // Validate irrigation timing if irrigation source is 'Yes'
  if (requestData.irrigationSource === 'Yes' && !requestData.irrigationTiming) {
    throw new Error("Irrigation timing is required when irrigation source is Yes");
  }

  // Transform frontend data to match API expectations
  const apiData = {
    irrigationSource: requestData.irrigationSource,
    irrigationTiming: requestData.irrigationTiming,
    soilTesting: requestData.soilTesting,
    visitStartDate: requestData.visitStartDate,
    visitEndDate: requestData.visitEndDate,
    evaluationPurpose: requestData.evaluationPurpose,
    priority: requestData.priority,
    notes: requestData.notes,
    location: requestData.location,
    certified_valuation_requested: requestData.certifiedValuationRequested,
    property_details: {
      farm_size: requestData.farmSize,
      crop_types: requestData.cropTypes,
      current_irrigation_system: requestData.currentIrrigationSystem,
      soil_type: requestData.soilType,
      water_access: requestData.waterAccess
    }
  };

  const response = await apiClient.put(`/service-requests/property-evaluation/${requestId}`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Approve a property evaluation request (Admin only)
 */
export async function approvePropertyEvaluationRequest(requestId: string, approvalData: PropertyApprovalInput = {}): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  const apiData = {
    agent_id: approvalData.agent_id,
    scheduled_date: approvalData.scheduled_date,
    cost_estimate: approvalData.cost_estimate,
    notes: approvalData.notes,
    evaluation_type: approvalData.evaluation_type,
    specialist_required: approvalData.specialist_required || false
  };

  const response = await apiClient.put(`/service-requests/${requestId}/approve-property-evaluation`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Reject a property evaluation request (Admin only)
 */
export async function rejectPropertyEvaluationRequest(requestId: string, rejectionData: RejectionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!rejectionData || !rejectionData.rejection_reason) {
    throw new Error("Rejection reason is required");
  }

  const apiData = {
    rejection_reason: rejectionData.rejection_reason,
    notes: rejectionData.notes
  };

  const response = await apiClient.put(`/service-requests/${requestId}/reject`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Assign agent to property evaluation request (Admin only)
 */
export async function assignAgentToPropertyEvaluation(requestId: string, agentData: PropertyAssignInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!agentData || !agentData.agent_id) {
    throw new Error("Agent ID is required");
  }

  const apiData = {
    agent_id: agentData.agent_id,
    assignment_notes: agentData.notes,
    expected_completion_date: agentData.expected_completion_date
  };

  const response = await apiClient.put(`/service-requests/${requestId}/assign`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Start property evaluation (Agent only)
 */
export async function startPropertyEvaluation(requestId: string, startData: { notes?: string; actual_start_date?: string } = {}): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  const apiData = {
    start_notes: startData.notes,
    actual_start_date: startData.actual_start_date || new Date().toISOString()
  };

  const response = await apiClient.put(`/service-requests/${requestId}/start`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Complete property evaluation with report (Agent only)
 */
export async function completePropertyEvaluation(requestId: string, completionData: PropertyCompletionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!completionData || typeof completionData !== 'object') {
    throw new Error("Completion data is required");
  }

  const apiData = {
    completion_notes: completionData.notes,
    follow_up_required: completionData.followUpRequired || false,
    follow_up_date: completionData.followUpDate,
    attachments: completionData.attachments || [],
    evaluation_report: {
      soil_quality_rating: completionData.soilQualityRating,
      irrigation_assessment: completionData.irrigationAssessment,
      recommendations: completionData.recommendations,
      estimated_yield_potential: completionData.estimatedYieldPotential,
      required_improvements: completionData.requiredImprovements,
      cost_estimates: completionData.costEstimates,
      soil_test_results: completionData.soilTestResults,
      water_quality_analysis: completionData.waterQualityAnalysis,
      crop_suitability: completionData.cropSuitability,
      risk_factors: completionData.riskFactors
    }
  };

  const response = await apiClient.put(`/service-requests/${requestId}/complete-property-evaluation`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Submit evaluation report feedback (Farmer only)
 */
export async function submitEvaluationFeedback(requestId: string, feedbackData: EvaluationFeedbackInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!feedbackData || typeof feedbackData !== 'object') {
    throw new Error("Feedback data is required");
  }
  
  if (feedbackData.overall_rating === undefined || feedbackData.overall_rating === null) {
    throw new Error("Overall rating is required");
  }

  const apiData = {
    rating: feedbackData.overall_rating,
    comment: feedbackData.additional_comments,
    farmer_satisfaction: feedbackData.report_clarity,
    agent_professionalism: feedbackData.agent_professionalism,
    service_quality: feedbackData.recommendations_usefulness,
    would_recommend: feedbackData.would_recommend,
    submitted_at: new Date().toISOString()
  };

  const response = await apiClient.post(`/service-requests/${requestId}/feedback`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Get property evaluation statistics (Admin only)
 */
export async function getPropertyEvaluationStats(options: ServiceRequestListOptions = {}): Promise<PropertyEvaluationStats | { stats: Record<string, never> }> {
  try {
    const params: Record<string, unknown> = {};
    if (options.date_from) params.date_from = options.date_from;
    if (options.date_to) params.date_to = options.date_to;
    if (options.agent_id) params.agent_id = options.agent_id;
    if (options.province) params.province = options.province;
    
    const response = await apiClient.get('/service-requests/property-evaluation/stats', { params });
    return extractData<PropertyEvaluationStats>(response);
  } catch (error) {
    const err = error as RequestError;
    console.error('API Error in getPropertyEvaluationStats:', err.response?.status, err.message);
    
    if (err.response?.status === 404) {
      console.warn('Property evaluation stats endpoint not found. Using fallback data.');
      return { stats: {} };
    }
    
    throw error;
  }
}

/**
 * Schedule property evaluation visit (Agent only)
 */
export async function scheduleEvaluationVisit(requestId: string, scheduleData: VisitScheduleInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!scheduleData || !scheduleData.visit_date || !scheduleData.visit_time) {
    throw new Error("Visit date and time are required");
  }

  const apiData = {
    visit_date: scheduleData.visit_date,
    visit_time: scheduleData.visit_time,
    estimated_duration: scheduleData.estimated_duration,
    preparation_notes: scheduleData.preparation_notes,
    farmer_instructions: scheduleData.farmer_instructions
  };

  const response = await apiClient.put(`/service-requests/${requestId}/schedule-visit`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Reschedule property evaluation visit
 */
export async function rescheduleEvaluationVisit(requestId: string, rescheduleData: VisitRescheduleInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!rescheduleData || !rescheduleData.new_visit_date || !rescheduleData.reason) {
    throw new Error("New visit date and reason are required");
  }

  const apiData = {
    new_visit_date: rescheduleData.new_visit_date,
    new_visit_time: rescheduleData.new_visit_time,
    reason: rescheduleData.reason,
    rescheduled_by: rescheduleData.rescheduled_by,
    farmer_notified: rescheduleData.farmer_notified || false
  };

  const response = await apiClient.put(`/service-requests/${requestId}/reschedule-visit`, apiData);
  return extractData<ServiceRequest>(response);
}

/**
 * Cancel property evaluation request
 */
export async function cancelPropertyEvaluationRequest(requestId: string, cancellationData: CancellationInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }
  
  if (!cancellationData || !cancellationData.cancellation_reason) {
    throw new Error("Cancellation reason is required");
  }

  const apiData = {
    cancellation_reason: cancellationData.cancellation_reason,
    cancelled_by: cancellationData.cancelled_by,
    refund_applicable: cancellationData.refund_applicable || false
  };

  const response = await apiClient.put(`/service-requests/${requestId}/cancel`, apiData);
  return extractData<ServiceRequest>(response);
}

// =============================================================================
// PEST MANAGEMENT REQUEST FUNCTIONS
// =============================================================================

/**
 * Create a new pest management request (Farmers only)
 */
export async function createPestManagementRequest(requestData: PestManagementInput): Promise<ServiceRequest> {
  try {
    
    // Validate required fields according to API specification
    if (!requestData || typeof requestData !== 'object') {
      throw new Error('Request data is required and must be an object');
    }

    // Validate service_type
    if (!requestData.service_type || requestData.service_type !== 'pest_control') {
      throw new Error('service_type is required and must equal "pest_control"');
    }

    // Validate required string fields
    if (!requestData.title || requestData.title.length > 200) {
      throw new Error('title is required and must not exceed 200 characters');
    }

    if (!requestData.description || requestData.description.length > 1000) {
      throw new Error('description is required and must not exceed 1000 characters');
    }

    // Validate location
    if (!requestData.location || !requestData.location.province) {
      throw new Error('location.province is required');
    }

    // Validate pest_management_details
    if (!requestData.pest_management_details) {
      throw new Error('pest_management_details is required');
    }

    const pestDetails = requestData.pest_management_details;
    
    // Validate pests_diseases array
    if (!pestDetails.pests_diseases || !Array.isArray(pestDetails.pests_diseases) || pestDetails.pests_diseases.length === 0) {
      throw new Error('pest_management_details.pests_diseases is required and must be a non-empty array');
    }

    // Validate each pest/disease entry
    for (const pest of pestDetails.pests_diseases) {
      if (!pest.name) {
        throw new Error('Each pest/disease must have a name');
      }
    }

    // Validate required pest management fields
    if (!pestDetails.first_noticed || pestDetails.first_noticed.length > 500) {
      throw new Error('pest_management_details.first_noticed is required and must not exceed 500 characters');
    }

    if (!pestDetails.damage_observed) {
      throw new Error('pest_management_details.damage_observed is required');
    }

    if (!pestDetails.damage_details || pestDetails.damage_details.length > 1000) {
      throw new Error('pest_management_details.damage_details is required and must not exceed 1000 characters');
    }

    if (!pestDetails.control_methods_tried || pestDetails.control_methods_tried.length > 1000) {
      throw new Error('pest_management_details.control_methods_tried is required and must not exceed 1000 characters');
    }

    if (!pestDetails.severity_level || !['low', 'medium', 'high', 'critical'].includes(pestDetails.severity_level)) {
      throw new Error('pest_management_details.severity_level is required and must be one of: low, medium, high, critical');
    }

    // Validate farmer_info
    if (!requestData.farmer_info) {
      throw new Error('farmer_info is required');
    }

    const farmerInfo = requestData.farmer_info;
    if (!farmerInfo.name) {
      throw new Error('farmer_info.name is required');
    }

    if (!farmerInfo.phone) {
      throw new Error('farmer_info.phone is required');
    }

    if (!farmerInfo.location) {
      throw new Error('farmer_info.location is required');
    }

    // Validate priority if provided
    if (requestData.priority && !['low', 'medium', 'high', 'urgent'].includes(requestData.priority)) {
      throw new Error('priority must be one of: low, medium, high, urgent');
    }

    const response = await apiClient.post('/service-requests/pest-management', requestData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('❌ Error creating pest management request:', error);
    throw error;
  }
}

/**
 * Get all pest management requests with role-based filtering
 */
export async function listPestManagementRequests(options: ServiceRequestListOptions = {}): Promise<ServiceRequestListResponse> {
  try {
    console.log('🔄 Fetching pest management requests...');
    
    const params: Record<string, unknown> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;
    if (options.priority) params.priority = options.priority;
    if (options.severity_level) params.severity_level = options.severity_level;
    if (options.farmer_id) params.farmer_id = options.farmer_id;
    
    console.log('📤 Request params:', params);
    
    const response = await apiClient.get<ServiceRequestListResponse>('/service-requests/pest-management', { params });
    console.log('📥 Pest management requests response:', response);
    
    // Handle different response structures from the API
    if (response.data) {
      console.log('📊 Response data structure:', {
        type: typeof response.data,
        hasSuccess: 'success' in response.data,
        hasMessage: 'message' in response.data,
        hasData: 'data' in response.data,
        isArray: Array.isArray(response.data),
        keys: Object.keys(response.data),
        dataLength: response.data.data ? response.data.data.length : 'N/A'
      });
      
      return response.data;
    }
    
    return { 
      success: false, 
      data: [], 
      message: 'No data received from server',
      total: 0
    };
    
  } catch (error) {
    const err = error as RequestError;
    console.error('❌ Error fetching pest management requests:', error);
    console.error('Error details:', {
      message: err.message,
      status: err.response?.status,
      statusText: err.response?.statusText,
      data: err.response?.data,
      url: err.config?.url
    });
    
    // Return consistent error structure instead of throwing for better UI handling
    if (err.response?.status === 404) {
      return { 
        success: false, 
        data: [], 
        message: 'Pest management requests endpoint not found',
        total: 0
      };
    }
    
    if (err.response?.status === 500) {
      return { 
        success: false, 
        data: [], 
        message: 'Server error occurred',
        total: 0
      };
    }
    
    throw new Error(`Failed to fetch pest management requests: ${err.message}`);
  }
}

/**
 * Get pest management request by ID
 */
export async function getPestManagementRequestById(requestId: string): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }
  
  try {
    const response = await apiClient.get(`/service-requests/${requestId}`);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error fetching pest management request:', error);
    throw error;
  }
}

/**
 * Approve a pest management request (Admin only)
 */
export async function approvePestManagementRequest(requestId: string, approvalData: ApprovalInput = {}): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }

  try {
    const response = await apiClient.put(`/service-requests/${requestId}/approve-pest-management`, approvalData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error approving pest management request:', error);
    throw error;
  }
}

/**
 * Reject a pest management request (Admin only)
 */
export async function rejectPestManagementRequest(requestId: string, rejectionData: RejectionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }

  if (!rejectionData || !rejectionData.rejection_reason) {
    throw new Error('Rejection reason is required');
  }

  try {
    const response = await apiClient.put(`/service-requests/${requestId}/reject`, rejectionData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error rejecting pest management request:', error);
    throw error;
  }
}

/**
 * Assign agent to pest management request (Admin only)
 */
export async function assignAgentToPestManagement(requestId: string, agentData: AssignAgentInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }

  if (!agentData || !agentData.agent_id) {
    throw new Error('Agent ID is required');
  }

  try {
    const response = await apiClient.put(`/service-requests/${requestId}/assign`, agentData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error assigning agent to pest management request:', error);
    throw error;
  }
}

/**
 * Start pest management treatment (Agent only)
 */
export async function startPestManagementTreatment(requestId: string, startData: StartInput = {}): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }

  try {
    const response = await apiClient.put(`/service-requests/${requestId}/start`, startData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error starting pest management treatment:', error);
    throw error;
  }
}

/**
 * Complete pest management treatment with report (Agent only)
 */
export async function completePestManagementTreatment(requestId: string, completionData: CompletionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }

  if (!completionData || typeof completionData !== 'object') {
    throw new Error('Completion data is required');
  }

  try {
    const response = await apiClient.put(`/service-requests/${requestId}/complete-pest-management`, completionData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error completing pest management treatment:', error);
    throw error;
  }
}

/**
 * Submit pest management feedback (Farmer only)
 */
export async function submitPestManagementFeedback(requestId: string, feedbackData: FeedbackInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }

  if (!feedbackData || typeof feedbackData !== 'object') {
    throw new Error('Feedback data is required');
  }

  if (feedbackData.rating === undefined || feedbackData.rating === null) {
    throw new Error('Rating is required');
  }

  try {
    const response = await apiClient.post(`/service-requests/${requestId}/feedback`, feedbackData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error submitting pest management feedback:', error);
    throw error;
  }
}

/**
 * Cancel pest management request
 */
export async function cancelPestManagementRequest(requestId: string, cancellationData?: { notes?: string; [field: string]: unknown }): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error('Request ID is required');
  }

  try {
    const response = await apiClient.put(`/service-requests/${requestId}/cancel`, cancellationData);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    console.error('Error cancelling pest management request:', error);
    throw error;
  }
}

// Helper function to get all service requests from different endpoints
export async function getAllServiceRequests(options: ServiceRequestListOptions = {}) {
  const results: {
    regular: LegacyServiceRequest[];
    harvest: LegacyServiceRequest[];
    propertyEvaluation: LegacyServiceRequest[];
    pestManagement: LegacyServiceRequest[];
    errors: { type: string; error: string }[];
  } = {
    regular: [],
    harvest: [],
    propertyEvaluation: [],
    pestManagement: [],
    errors: []
  };

  // Try to get property evaluation requests (replacing regular service requests)
  try {
    results.regular = await listServiceRequests(options);
  } catch (error) {
    const err = error as RequestError;
    console.error('Failed to fetch property evaluation requests:', err.message);
    results.errors.push({ type: 'regular', error: err.message });
  }

  // Try to get harvest requests
  try {
    const harvestResponse = await listHarvestRequests(options);
    // Untyped fallback chain kept as it was: the envelope's data, else the body itself.
    results.harvest = (harvestResponse?.data || harvestResponse || []) as LegacyServiceRequest[];
  } catch (error) {
    const err = error as RequestError;
    console.error('Failed to fetch harvest requests:', err.message);
    results.errors.push({ type: 'harvest', error: err.message });
  }

  // Try to get property evaluation requests (for consistency)
  try {
    results.propertyEvaluation = await getPropertyEvaluationRequests(options);
  } catch (error) {
    const err = error as RequestError;
    console.error('Failed to fetch property evaluation requests:', err.message);
    results.errors.push({ type: 'propertyEvaluation', error: err.message });
  }

  // Try to get pest management requests
  try {
    const pestResponse = await listPestManagementRequests(options);
    results.pestManagement = (pestResponse?.data || pestResponse || []) as LegacyServiceRequest[];
  } catch (error) {
    const err = error as RequestError;
    console.error('Failed to fetch pest management requests:', err.message);
    results.errors.push({ type: 'pestManagement', error: err.message });
  }

  // Combine all requests with proper formatting
  const allRequests = [
    ...(results.regular || []).map(req => ({
      ...req,
      service_type: 'property_evaluation',
      type: 'Property Evaluation',
      farmerName: populatedFarmer(req.farmer_id)?.full_name || req.farmerName,
      farmerPhone: populatedFarmer(req.farmer_id)?.phone || req.farmerPhone,
      farmerEmail: populatedFarmer(req.farmer_id)?.email || req.farmerEmail,
      farmerLocation: req.location ? 
        `${req.location.street_address || ''}, ${req.location.city || ''}, ${req.location.province || ''}`.replace(/^,\s*|,\s*$/g, '') 
        : req.farmerLocation || 'N/A',
      submittedAt: req.created_at || req.submittedAt,
      visitStartDate: req.visitStartDate || req.visit_start_date,
      visitEndDate: req.visitEndDate || req.visit_end_date,
      irrigationSource: req.irrigationSource || req.irrigation_source,
      irrigationTiming: req.irrigationTiming || req.irrigation_timing,
      soilTesting: req.soilTesting || req.soil_testing,
      evaluationPurpose: req.evaluationPurpose || req.evaluation_purpose,
      priority: req.priority || 'medium',
      notes: req.notes || ''
    })),
    ...(results.harvest || []).map(req => ({
      ...req,
      service_type: 'harvest',
      type: 'Harvesting Day',
      farmerName: populatedFarmer(req.farmer_id)?.full_name || req.farmerName,
      farmerPhone: populatedFarmer(req.farmer_id)?.phone || req.farmerPhone,
      farmerEmail: populatedFarmer(req.farmer_id)?.email || req.farmerEmail,
      farmerLocation: req.location ? 
        `${req.location.village || ''}, ${req.location.cell || ''}, ${req.location.sector || ''}, ${req.location.district || ''}, ${req.location.province || ''}`.replace(/^,\s*|,\s*$/g, '') 
        : req.farmerLocation || 'N/A',
      submittedAt: req.created_at || req.submittedAt,
      workersNeeded: req.workersNeeded || req.harvest_details?.workers_needed,
      equipmentNeeded: req.equipmentNeeded || req.harvest_details?.equipment_needed,
      treesToHarvest: req.treesToHarvest || req.harvest_details?.trees_to_harvest,
      harvestDateFrom: req.harvestDateFrom || req.harvest_details?.harvest_date_from,
      harvestDateTo: req.harvestDateTo || req.harvest_details?.harvest_date_to,
      hassBreakdown: req.hassBreakdown || req.harvest_details?.hass_breakdown,
      harvestImages: req.harvestImages || req.harvest_details?.harvest_images,
      priority: req.priority || 'medium',
      notes: req.notes || ''
    })),
    ...(results.propertyEvaluation || []).map(req => ({
      ...req,
      service_type: 'property_evaluation',
      type: 'Property Evaluation',
      farmerName: populatedFarmer(req.farmer_id)?.full_name || req.farmerName,
      farmerPhone: populatedFarmer(req.farmer_id)?.phone || req.farmerPhone,
      farmerEmail: populatedFarmer(req.farmer_id)?.email || req.farmerEmail,
      farmerLocation: req.location ? 
        `${req.location.street_address || ''}, ${req.location.city || ''}, ${req.location.province || ''}`.replace(/^,\s*|,\s*$/g, '') 
        : req.farmerLocation || 'N/A',
      submittedAt: req.created_at || req.submittedAt,
      visitStartDate: req.visitStartDate || req.visit_start_date,
      visitEndDate: req.visitEndDate || req.visit_end_date,
      irrigationSource: req.irrigationSource || req.irrigation_source,
      irrigationTiming: req.irrigationTiming || req.irrigation_timing,
      soilTesting: req.soilTesting || req.soil_testing,
      evaluationPurpose: req.evaluationPurpose || req.evaluation_purpose,
      priority: req.priority || 'medium',
      notes: req.notes || ''
    })),
    ...(results.pestManagement || []).map(req => ({
      ...req,
      service_type: 'pest_management',
      type: 'Pest Management',
      farmerName: populatedFarmer(req.farmer_id)?.full_name || req.farmerName,
      farmerPhone: populatedFarmer(req.farmer_id)?.phone || req.farmerPhone,
      farmerEmail: populatedFarmer(req.farmer_id)?.email || req.farmerEmail,
      farmerLocation: req.location ? 
        `${req.location.street_address || ''}, ${req.location.city || ''}, ${req.location.province || ''}`.replace(/^,\s*|,\s*$/g, '') 
        : req.farmerLocation || 'N/A',
      submittedAt: req.created_at || req.submittedAt,
      pestType: req.pest_type || req.pestType,
      affectedArea: req.affected_area || req.affectedArea,
      severityLevel: req.severity_level || req.severityLevel,
      treatmentMethod: req.treatment_method || req.treatmentMethod,
      estimatedCost: req.estimated_cost || req.estimatedCost,
      priority: req.priority || 'medium',
      notes: req.notes || req.description || ''
    }))
  ];

  return {
    data: allRequests,
    errors: results.errors,
    totalRequests: allRequests.length,
    summary: {
      regular: results.regular?.length || 0,
      harvest: results.harvest?.length || 0,
      propertyEvaluation: results.propertyEvaluation?.length || 0,
      pestManagement: results.pestManagement?.length || 0
    }
  };
}

// HARVESTING PLAN REQUEST FUNCTIONS
// =============================================================================

// Create harvesting plan request
export async function createHarvestingPlanRequest(planData: HarvestingPlanInput): Promise<ServiceRequest> {
  // Validate required fields
  if (!planData || typeof planData !== 'object') {
    throw new Error("Harvesting plan data is required");
  }
  
  if (!planData.plannedHarvestDate) {
    throw new Error("Planned harvest date is required");
  }
  
  if (!planData.estimatedYield) {
    throw new Error("Estimated yield is required");
  }
  
  if (!planData.farmSize) {
    throw new Error("Farm size is required");
  }
  
  if (!planData.laborRequirement) {
    throw new Error("Labor requirement is required");
  }
  
  if (!planData.marketTarget) {
    throw new Error("Market target is required");
  }
  
  if (!planData.location) {
    throw new Error("Location is required");
  }
  
  const response = await apiClient.post('/service-requests/harvesting-plan', planData);
  return extractData<ServiceRequest>(response);
}

// Get all harvesting plan requests
export async function getHarvestingPlanRequests(options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  const params: Record<string, unknown> = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  if (options.status) params.status = options.status;
  if (options.priority) params.priority = options.priority;
  if (options.farmer_id) params.farmer_id = options.farmer_id;

  const response = await apiClient.get('/service-requests/harvesting-plan', { params });
  return extractData<ServiceRequest[]>(response);
}

// Get the authenticated agent's assigned harvesting plan requests
export async function getHarvestingPlanRequestsForCurrentAgent(options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  try {
    const params: Record<string, unknown> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;

    const response = await apiClient.get('/service-requests/harvesting-plan/agent/me', { params });
    return extractData<ServiceRequest[]>(response);
  } catch (error) {
    const err = error as RequestError;
    console.error('API Error in getHarvestingPlanRequestsForCurrentAgent:', err.response?.status, err.message);

    if (err.response?.status === 404) {
      console.warn('Harvesting plan agent/me endpoint not found. Using fallback data.');
      return [];
    }

    throw error;
  }
}

// Approve harvesting plan request (Admin only)
export async function approveHarvestingPlanRequest(requestId: string, approvalData: ApprovalInput = {}): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  const response = await apiClient.put(`/service-requests/${requestId}/approve-harvesting-plan`, approvalData);
  return extractData<ServiceRequest>(response);
}

// Complete harvesting plan request (Admin/Agent)
export async function completeHarvestingPlanRequest(requestId: string, completionData?: CompletionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  const response = await apiClient.put(`/service-requests/${requestId}/complete-harvesting-plan`, completionData);
  return extractData<ServiceRequest>(response);
}

// IPM ROUTINE REQUEST FUNCTIONS
// =============================================================================

// Create IPM routine request
export async function createIPMRoutineRequest(ipmData: IPMRoutineInput): Promise<ServiceRequest> {
  // Validate required fields
  if (!ipmData || typeof ipmData !== 'object') {
    throw new Error("IPM routine data is required");
  }
  
  if (!ipmData.scheduledDate) {
    throw new Error("Scheduled date is required");
  }
  
  if (!ipmData.farmSize) {
    throw new Error("Farm size is required");
  }
  
  if (!ipmData.pestType || ipmData.pestType.length === 0) {
    throw new Error("At least one pest type is required");
  }
  
  if (!ipmData.ipmMethod || ipmData.ipmMethod.length === 0) {
    throw new Error("At least one IPM method is required");
  }
  
  if (!ipmData.laborRequired) {
    throw new Error("Labor requirement is required");
  }
  
  if (!ipmData.targetArea) {
    throw new Error("Target area is required");
  }
  
  if (!ipmData.location) {
    throw new Error("Location is required");
  }
  
  const response = await apiClient.post('/service-requests/ipm-routine', ipmData);
  return extractData<ServiceRequest>(response);
}

// Get all IPM routine requests
export async function getIPMRoutineRequests(options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  const params: Record<string, unknown> = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;
  if (options.status) params.status = options.status;
  if (options.priority) params.priority = options.priority;
  if (options.farmer_id) params.farmer_id = options.farmer_id;

  const response = await apiClient.get('/service-requests/ipm-routine', { params });
  return extractData<ServiceRequest[]>(response);
}

// Get the authenticated agent's assigned IPM routine requests
export async function getIPMRoutineRequestsForCurrentAgent(options: ServiceRequestListOptions = {}): Promise<ServiceRequest[]> {
  try {
    const params: Record<string, unknown> = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;

    const response = await apiClient.get('/service-requests/ipm-routine/agent/me', { params });
    return extractData<ServiceRequest[]>(response);
  } catch (error) {
    const err = error as RequestError;
    console.error('API Error in getIPMRoutineRequestsForCurrentAgent:', err.response?.status, err.message);

    if (err.response?.status === 404) {
      console.warn('IPM routine agent/me endpoint not found. Using fallback data.');
      return [];
    }

    throw error;
  }
}

// Approve IPM routine request (Admin only)
export async function approveIPMRoutineRequest(requestId: string, approvalData: ApprovalInput = {}): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  const response = await apiClient.put(`/service-requests/${requestId}/approve-ipm-routine`, approvalData);
  return extractData<ServiceRequest>(response);
}

// Complete IPM routine request (Admin/Agent)
export async function completeIPMRoutineRequest(requestId: string, completionData?: CompletionInput): Promise<ServiceRequest> {
  if (!requestId) {
    throw new Error("Request ID is required");
  }

  const response = await apiClient.put(`/service-requests/${requestId}/complete-ipm-routine`, completionData);
  return extractData<ServiceRequest>(response);
}


// =============================================================================
// ADMIN: per-type paginated list + type-aware approve/complete
// (used by src/Pages/Admin/ServiceRequests.jsx)
// =============================================================================

// UI type key -> { list path segment, approve/complete endpoint suffix }
interface AdminEndpoints {
  list: string;
  approve: string;
  complete: string;
}

export const ADMIN_SERVICE_TYPE_ENDPOINTS = {
  harvest: { list: 'harvest', approve: 'approve-harvest', complete: 'complete-harvest' },
  pest_control: { list: 'pest-management', approve: 'approve-pest-management', complete: 'complete-pest-management' },
  property_evaluation: { list: 'property-evaluation', approve: 'approve-property-evaluation', complete: 'complete-property-evaluation' },
  harvesting_plan: { list: 'harvesting-plan', approve: 'approve-harvesting-plan', complete: 'complete-harvesting-plan' },
  ipm_routine: { list: 'ipm-routine', approve: 'approve-ipm-routine', complete: 'complete-ipm-routine' },
} satisfies Record<string, AdminEndpoints>;

/** UI type keys the admin page can list, approve and complete. */
export type AdminServiceType = keyof typeof ADMIN_SERVICE_TYPE_ENDPOINTS;

/** Lookup by any string: callers may pass a type this map does not know. */
const ENDPOINTS_BY_TYPE: Partial<Record<string, AdminEndpoints>> = ADMIN_SERVICE_TYPE_ENDPOINTS;

const adminEndpoints = (type: string): AdminEndpoints => {
  const ep = ENDPOINTS_BY_TYPE[type];
  if (!ep) throw new Error(`Unknown service type: ${type}`);
  return ep;
};

// Returns { data, pagination } for one service type (admin sees all requests).
export async function listServiceRequestsByType(type: AdminServiceType | string, options: ServiceRequestListOptions = {}): Promise<ServiceRequestPage> {
  const params: Record<string, unknown> = {};
  (['page', 'limit', 'status', 'priority'] as const).forEach((k) => {
    if (options[k]) params[k] = options[k];
  });
  if (options.escalated) params.escalated = 'true';
  const response = await apiClient.get(`/service-requests/${adminEndpoints(type).list}`, { params });
  const body: Partial<ApiEnvelope<ServiceRequest[]>> = response.data || {};
  return {
    data: Array.isArray(body.data) ? body.data : [],
    pagination: (body.meta?.pagination as ListPagination | undefined) || { page: 1, totalPages: 1, total: 0 },
  };
}

// Body: { agent_id?, scheduled_date?, cost_estimate?, notes? }
export async function approveServiceRequestByType(requestId: string, type: AdminServiceType | string, approvalData: ApprovalInput = {}): Promise<ServiceRequest> {
  if (!requestId) throw new Error('Request ID is required');
  const response = await apiClient.put(`/service-requests/${requestId}/${adminEndpoints(type).approve}`, approvalData);
  return extractData<ServiceRequest>(response);
}

// Body: { completion_notes? }
export async function completeServiceRequestByType(requestId: string, type: AdminServiceType | string, completionData: CompletionInput = {}): Promise<ServiceRequest> {
  if (!requestId) throw new Error('Request ID is required');
  const response = await apiClient.put(`/service-requests/${requestId}/${adminEndpoints(type).complete}`, completionData);
  return extractData<ServiceRequest>(response);
}

// Body: { start_notes? }
export async function startServiceRequest(requestId: string, startData: StartInput = {}): Promise<ServiceRequest> {
  if (!requestId) throw new Error('Request ID is required');
  const response = await apiClient.put(`/service-requests/${requestId}/start`, startData);
  return extractData<ServiceRequest>(response);
}

// Admin: reject a pending/approved request of any type. Body: { rejection_reason }
export async function rejectServiceRequest(requestId: string, rejectionReason: string): Promise<ServiceRequest> {
  if (!requestId) throw new Error('Request ID is required');
  if (!rejectionReason?.trim()) throw new Error('Rejection reason is required');
  const response = await apiClient.put(`/service-requests/${requestId}/reject`, { rejection_reason: rejectionReason.trim() });
  return extractData<ServiceRequest>(response);
}

// Agent takes an unassigned request (PUT /service-requests/:id/claim)
export async function claimServiceRequest(id: string): Promise<ServiceRequest> {
  if (!id) throw new Error('Request ID is required');
  try {
    const response = await apiClient.put(`/service-requests/${id}/claim`);
    return extractData<ServiceRequest>(response);
  } catch (error) {
    const err = error as RequestError;
    throw new Error(err.response?.data?.message || err.message || 'Could not claim this request');
  }
}
