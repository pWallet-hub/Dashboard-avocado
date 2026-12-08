import apiClient from './apiClient';
import { call, callPage, cleanParams } from './apiCall';

/**
 * Drone operations (dash-api /api/drone): aircraft and pilots (admin), and
 * missions with their state machine. Types mirror dash-api
 * src/routes/drone/{fleet,missions,stateMachine}.ts.
 *
 * Transition errors are 409 with code ILLEGAL_TRANSITION, current_status and
 * allowed[] (see CodedApiError). Money is integer minor units (RWF: 1 = 1 RWF).
 */

type Timestamp = string;

export type MissionStatus =
  | 'requested' | 'technically_reviewed' | 'quoted' | 'deposit_paid' | 'scheduled' | 'pre_flight_approved' | 'in_progress'
  | 'media_uploaded' | 'processing' | 'reviewed' | 'delivered' | 'accepted' | 'reflight_required' | 'cancelled';

/** Mirror of dash-api TRANSITIONS (used for display; the server's allowed_transitions decides). */
export const TRANSITIONS: Record<MissionStatus, MissionStatus[]> = {
  requested: ['technically_reviewed', 'cancelled'],
  technically_reviewed: ['quoted', 'cancelled'],
  quoted: ['deposit_paid', 'cancelled'],
  deposit_paid: ['scheduled', 'cancelled'],
  scheduled: ['pre_flight_approved', 'cancelled'],
  pre_flight_approved: ['in_progress', 'cancelled'],
  in_progress: ['media_uploaded', 'cancelled'],
  media_uploaded: ['processing', 'cancelled'],
  processing: ['reviewed', 'reflight_required', 'cancelled'],
  reviewed: ['delivered', 'reflight_required', 'cancelled'],
  delivered: ['accepted', 'reflight_required'],
  accepted: [],
  reflight_required: ['scheduled', 'cancelled'],
  cancelled: [],
};

export const REQUEST_TYPES = [
  { id: 'survey', label: 'Farm survey' },
  { id: 'inspection', label: 'Inspection' },
  { id: 'mapping', label: 'Mapping' },
  { id: 'crop_health', label: 'Crop health' },
  { id: 'irrigation', label: 'Irrigation' },
  { id: 'other', label: 'Other' },
] as const;
export type RequestType = (typeof REQUEST_TYPES)[number]['id'];

export const FINDING_TYPES = [
  { id: 'pest', label: 'Pest' },
  { id: 'disease', label: 'Disease' },
  { id: 'water_stress', label: 'Water stress' },
  { id: 'nutrient', label: 'Nutrient' },
  { id: 'damage', label: 'Damage' },
  { id: 'infrastructure', label: 'Infrastructure' },
  { id: 'boundary', label: 'Boundary' },
  { id: 'other', label: 'Other' },
] as const;
export type FindingType = (typeof FINDING_TYPES)[number]['id'];

export const FOLLOW_UPS = [
  { id: 'visit', label: 'Field visit', workOrder: true },
  { id: 'repair', label: 'Repair', workOrder: true },
  { id: 'pest_case', label: 'Pest case', workOrder: true },
  { id: 'observation', label: 'Observation only', workOrder: false },
  { id: 'none', label: 'No follow-up', workOrder: false },
] as const;
export type FollowUp = (typeof FOLLOW_UPS)[number]['id'];

export type AircraftStatus = 'active' | 'maintenance' | 'retired';
export type PilotStatus = 'active' | 'suspended' | 'retired';

export interface Aircraft {
  id: string;
  serial: string;
  name: string;
  manufacturer: string | null;
  model: string | null;
  regulatory_identifier: string | null;
  firmware_version: string | null;
  battery_ids: string[];
  status: AircraftStatus;
  maintenance_due_at: Timestamp | null;
  notes: string | null;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface AircraftBody {
  serial?: string;
  name?: string;
  manufacturer?: string | null;
  model?: string | null;
  regulatory_identifier?: string | null;
  firmware_version?: string | null;
  battery_ids?: string[];
  status?: AircraftStatus;
  maintenance_due_at?: string | null;
  notes?: string | null;
}

export interface Pilot {
  id: string;
  user_id: string;
  full_name?: string;
  email?: string;
  phone: string | null;
  has_licence_reference: boolean;
  licence_expires_at: Timestamp | null;
  licence_valid: boolean;
  qualification: string | null;
  status: PilotStatus;
  notes: string | null;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface PilotBody {
  user_id?: string;
  /** Write-only: string sets, null clears, absent keeps. */
  licence_reference?: string | null;
  licence_expires_at?: string | null;
  qualification?: string | null;
  status?: PilotStatus;
  notes?: string | null;
}

export interface MissionEvent {
  id: string;
  mission_id: string;
  action: string;
  from_status: MissionStatus | null;
  to_status: MissionStatus;
  actor_id: string;
  note: string | null;
  detail: Record<string, unknown> | null;
  created_at: Timestamp;
}

export interface PreflightCheck {
  id: string;
  mission_id: string;
  pilot_id: string | null;
  owner_authorization_confirmed: boolean;
  privacy_check: boolean;
  airspace_check: boolean;
  weather_ok: boolean;
  equipment_ok: boolean;
  battery_ids: string[];
  weather_snapshot: Record<string, unknown> | null;
  notes: string | null;
  passed: boolean;
  checked_by: string;
  created_at: Timestamp;
}

export interface FlightLog {
  id: string;
  mission_id: string;
  aircraft_id: string;
  pilot_id: string;
  takeoff_at: Timestamp;
  landing_at: Timestamp | null;
  takeoff_latitude: number | null;
  takeoff_longitude: number | null;
  landing_latitude: number | null;
  landing_longitude: number | null;
  flight_path: unknown;
  weather_snapshot: Record<string, unknown> | null;
  battery_ids: string[];
  incident_notes: string | null;
  notes: string | null;
  corrects_log_id: string | null;
  correction_reason: string | null;
  recorded_by: string;
  created_at: Timestamp;
  /** The newer row that corrects this one; null when this is current. */
  superseded_by_id: string | null;
  is_current: boolean;
}

export interface Finding {
  id: string;
  mission_id: string;
  media_asset_id: string | null;
  finding_type: FindingType | string;
  description: string;
  confidence: number | null;
  model_version: string | null;
  latitude: number | null;
  longitude: number | null;
  geometry: unknown;
  review_status: 'pending' | 'approved' | 'rejected';
  reviewed_by: string | null;
  reviewed_at: Timestamp | null;
  review_note: string | null;
  follow_up_type: FollowUp | null;
  service_request_id: string | null;
  created_by: string;
  created_at: Timestamp;
}

export interface Mission {
  id: string;
  mission_number: string;
  farm_id: string;
  farm_name?: string;
  requested_by: string;
  request_type: RequestType | string;
  purpose: string;
  requested_outcome: string | null;
  area_description: string | null;
  flight_boundary: unknown;
  planned_altitude_m: number | null;
  sensor_package: string | null;
  expected_deliverables: string | null;
  technical_notes: string | null;
  status: MissionStatus;
  quote_amount_minor: number | null;
  deposit_minor: number | null;
  currency: string | null;
  deposit_reference: string | null;
  deposit_paid_at: Timestamp | null;
  pilot_id: string | null;
  aircraft_id: string | null;
  scheduled_at: Timestamp | null;
  owner_consent_by: string | null;
  owner_consent_at: Timestamp | null;
  owner_consent_note: string | null;
  started_at: Timestamp | null;
  delivered_at: Timestamp | null;
  accepted_at: Timestamp | null;
  cancelled_at: Timestamp | null;
  cancel_reason: string | null;
  reflight_reason: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  allowed_transitions: MissionStatus[];
}

export interface MissionDetail extends Mission {
  pilot: Pilot | null;
  aircraft: Aircraft | null;
  events: MissionEvent[];
  preflight_checks: PreflightCheck[];
  flight_logs: FlightLog[];
  findings: Finding[];
  media_summary: { total: number; by_status: Record<string, number>; by_kind: Record<string, number> };
}

export interface MissionCreate {
  farm_id: string;
  request_type: RequestType;
  purpose: string;
  requested_outcome?: string;
  area_description?: string;
  planned_altitude_m?: number;
  sensor_package?: string;
}

export interface MissionParams {
  farm_id?: string;
  status?: MissionStatus;
  page?: number;
  limit?: number;
}

export interface PreflightBody {
  owner_authorization_confirmed: boolean;
  privacy_check: boolean;
  airspace_check: boolean;
  weather_ok: boolean;
  equipment_ok: boolean;
  battery_ids: string[];
  weather_snapshot?: Record<string, unknown>;
  notes?: string;
}

export interface FlightLogBody {
  takeoff_at: string;
  landing_at?: string | null;
  aircraft_id?: string;
  pilot_id?: string;
  takeoff_latitude?: number | null;
  takeoff_longitude?: number | null;
  landing_latitude?: number | null;
  landing_longitude?: number | null;
  battery_ids?: string[];
  incident_notes?: string;
  notes?: string;
  corrects_log_id?: string;
  correction_reason?: string;
}

export interface FindingBody {
  finding_type: FindingType;
  description: string;
  media_asset_id?: string;
  confidence?: number;
  model_version?: string;
  latitude?: number;
  longitude?: number;
}

export interface FindingReviewBody {
  decision: 'approved' | 'rejected';
  follow_up_type?: FollowUp;
  note?: string;
  create_work_order?: boolean;
}

// ── Fleet (admin) ───────────────────────────────────────────────────────────

export const listAircraft = (status?: AircraftStatus) =>
  call<Aircraft[]>(() => apiClient.get('/drone/aircraft', { params: status ? { status } : {} }), 'Failed to load aircraft');
export const createAircraft = (body: AircraftBody) => call<Aircraft>(() => apiClient.post('/drone/aircraft', body), 'Failed to register aircraft');
export const updateAircraft = (id: string, body: AircraftBody) =>
  call<Aircraft>(() => apiClient.patch(`/drone/aircraft/${id}`, body), 'Failed to update aircraft');
/** 409 when it was used by a mission or flight log (retire it instead). */
export const deleteAircraft = (id: string) => call<{ id: string }>(() => apiClient.delete(`/drone/aircraft/${id}`), 'Failed to delete aircraft');

export const listPilots = () => call<Pilot[]>(() => apiClient.get('/drone/pilots'), 'Failed to load pilots');
export const createPilot = (body: PilotBody) => call<Pilot>(() => apiClient.post('/drone/pilots', body), 'Failed to register pilot');
export const updatePilot = (id: string, body: PilotBody) => call<Pilot>(() => apiClient.patch(`/drone/pilots/${id}`, body), 'Failed to update pilot');
export const deletePilot = (id: string) => call<{ id: string }>(() => apiClient.delete(`/drone/pilots/${id}`), 'Failed to delete pilot');

// ── Missions ────────────────────────────────────────────────────────────────

export const listMissions = (params: MissionParams = {}) =>
  callPage<Mission>(() => apiClient.get('/drone/missions', { params: cleanParams(params) }), 'Failed to load missions');
export const getMission = (id: string) => call<MissionDetail>(() => apiClient.get(`/drone/missions/${id}`), 'Failed to load mission');
export const createMission = (body: MissionCreate) => call<MissionDetail>(() => apiClient.post('/drone/missions', body), 'Failed to request mission');

/** POST /drone/missions/:id/<path>; every action answers the updated mission detail. */
const act = (id: string, path: string, body: object = {}, fallback = 'Failed to update the mission') =>
  call<MissionDetail>(() => apiClient.post(`/drone/missions/${id}/${path}`, body), fallback);

export const missionApi = {
  review: (id: string, body: { notes?: string; planned_altitude_m?: number; sensor_package?: string; expected_deliverables?: string }) =>
    act(id, 'review', body, 'Failed to record the technical review'),
  quote: (id: string, body: { amount_minor: number; deposit_minor: number; currency: 'RWF' }) => act(id, 'quote', body, 'Failed to record the quote'),
  deposit: (id: string, body: { reference: string }) => act(id, 'deposit', body, 'Failed to record the deposit'),
  schedule: (id: string, body: { pilot_id: string; aircraft_id: string; scheduled_at: string }) => act(id, 'schedule', body, 'Failed to schedule'),
  authorize: (id: string, body: { note?: string }) => act(id, 'authorize', body, 'Failed to record the authorization'),
  preflight: (id: string, body: PreflightBody) => act(id, 'preflight', body, 'Failed to record the pre-flight check'),
  start: (id: string) => act(id, 'start', {}, 'Failed to start the mission'),
  flightLog: (id: string, body: FlightLogBody) => act(id, 'flight-logs', body, 'Failed to record the flight log'),
  mediaUploaded: (id: string) => act(id, 'media-uploaded', {}, 'Failed to mark media uploaded'),
  finding: (id: string, body: FindingBody) => act(id, 'findings', body, 'Failed to record the finding'),
  reviewFinding: (id: string, findingId: string, body: FindingReviewBody) =>
    act(id, `findings/${findingId}/review`, body, 'Failed to review the finding'),
  reviewComplete: (id: string, body: { note?: string }) => act(id, 'review-complete', body, 'Failed to complete the review'),
  deliver: (id: string, body: { note?: string }) => act(id, 'deliver', body, 'Failed to deliver'),
  accept: (id: string, body: { note?: string }) => act(id, 'accept', body, 'Failed to accept'),
  reflight: (id: string, body: { reason: string }) => act(id, 'reflight', body, 'Failed to request a reflight'),
  cancel: (id: string, body: { reason: string }) => act(id, 'cancel', body, 'Failed to cancel'),
};
