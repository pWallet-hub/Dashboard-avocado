import apiClient from './apiClient';
import { call, callPage, cleanParams } from './apiCall';
import type { Tone } from '../components/Ui/kit';

/**
 * Farm security: cameras, NVRs (dash-api /api/cameras, /api/nvrs) and
 * security events (/api/security-events). Types mirror dash-api
 * src/routes/cameras.ts, src/services/cameras.ts and src/routes/securityEvents.ts.
 *
 * Admins read and write everything; farm owners read their own farm and review
 * its events; VBAs have no access (403). Stream URLs and credentials are
 * write-only: the API only says whether they are set (has_stream_url / has_credentials).
 */

type Timestamp = string;

export type CameraStatus = 'commissioning' | 'active' | 'offline' | 'revoked';

export const PURPOSE_ZONES = [
  { id: 'entrance', label: 'Entrance' },
  { id: 'store', label: 'Store' },
  { id: 'perimeter', label: 'Perimeter' },
  { id: 'field', label: 'Field' },
  { id: 'nursery', label: 'Nursery' },
  { id: 'packhouse', label: 'Packhouse' },
  { id: 'office', label: 'Office' },
  { id: 'other', label: 'Other' },
] as const;
export type PurposeZone = (typeof PURPOSE_ZONES)[number]['id'];

export const PROTOCOLS = [
  { id: 'onvif', label: 'ONVIF' },
  { id: 'rtsp', label: 'RTSP' },
  { id: 'vendor', label: 'Vendor app / cloud' },
  { id: 'other', label: 'Other' },
] as const;
export type Protocol = (typeof PROTOCOLS)[number]['id'];

export const RECORDING_MODES = [
  { id: 'continuous', label: 'Continuous' },
  { id: 'motion', label: 'On motion' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'snapshot', label: 'Snapshots only' },
  { id: 'off', label: 'Off' },
] as const;
export type RecordingMode = (typeof RECORDING_MODES)[number]['id'];

export const CAMERA_STATUS: Record<CameraStatus, { tone: Tone; label: string; help: string }> = {
  commissioning: { tone: 'blue', label: 'Being installed', help: 'Registered; not yet activated' },
  active: { tone: 'brand', label: 'Online', help: 'Active and sending heartbeats' },
  offline: { tone: 'rose', label: 'Offline', help: 'No heartbeat from the farm gateway for this camera' },
  revoked: { tone: 'slate', label: 'Revoked', help: 'Taken out of service' },
};

export const zoneLabel = (z: string | null | undefined) => PURPOSE_ZONES.find((x) => x.id === z)?.label ?? (z || '—');
export const recordingLabel = (m: string | null | undefined) => RECORDING_MODES.find((x) => x.id === m)?.label ?? (m || '—');
export const protocolLabel = (p: string | null | undefined) => PROTOCOLS.find((x) => x.id === p)?.label ?? (p || '—');

export interface Camera {
  id: string;
  serial: string;
  name: string;
  vendor: string | null;
  model: string | null;
  protocol: Protocol | string;
  onvif_profile: string | null;
  farm_id: string;
  farm_name?: string;
  gateway_id: string | null;
  gateway_name: string | null;
  gateway_serial: string | null;
  nvr_id: string | null;
  nvr_name: string | null;
  purpose_zone: PurposeZone | string;
  zone_label: string | null;
  recording_mode: RecordingMode | string;
  snapshot_interval_s: number | null;
  retention_days: number;
  latitude: number | null;
  longitude: number | null;
  status: CameraStatus;
  last_seen_at: Timestamp | null;
  /** From the latest edge heartbeat; null = unknown. */
  recording: boolean | null;
  storage_free_gb: number | null;
  offline_since: Timestamp | null;
  notes: string | null;
  activated_at: Timestamp | null;
  revoked_at: Timestamp | null;
  revoked_reason: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  has_stream_url: boolean;
  has_credentials: boolean;
  /** Admins only. */
  created_by?: string;
  activated_by?: string | null;
  revoked_by?: string | null;
}

export interface Nvr {
  id: string;
  serial: string;
  name: string;
  vendor: string | null;
  model: string | null;
  farm_id: string;
  farm_name?: string;
  gateway_id: string | null;
  gateway_name: string | null;
  gateway_serial: string | null;
  storage_capacity_gb: number | null;
  status: CameraStatus;
  last_seen_at: Timestamp | null;
  notes: string | null;
  revoked_at: Timestamp | null;
  revoked_reason: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  camera_count?: number;
  has_stream_url: boolean;
  has_credentials: boolean;
}

/**
 * Write-only secrets in a create/update body. stream_url: string sets, null clears,
 * absent keeps. username+password: both strings set, both null clear, absent keeps.
 */
export interface SecretFields {
  stream_url?: string | null;
  username?: string | null;
  password?: string | null;
}

export interface CameraBody extends SecretFields {
  farm_id?: string;
  serial?: string;
  name?: string;
  vendor?: string | null;
  model?: string | null;
  protocol?: string;
  onvif_profile?: string | null;
  purpose_zone?: string;
  zone_label?: string | null;
  recording_mode?: string;
  snapshot_interval_s?: number | null;
  retention_days?: number;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  gateway_id?: string | null;
  nvr_id?: string | null;
}

export interface NvrBody extends SecretFields {
  farm_id?: string;
  serial?: string;
  name?: string;
  vendor?: string | null;
  model?: string | null;
  storage_capacity_gb?: number | null;
  notes?: string | null;
  gateway_id?: string | null;
}

export interface CameraParams {
  farm_id?: string;
  status?: CameraStatus;
  gateway_id?: string;
}

export const listCameras = (params: CameraParams = {}) =>
  call<Camera[]>(() => apiClient.get('/cameras', { params: cleanParams(params) }), 'Failed to load cameras');
export const getCamera = (id: string) => call<Camera>(() => apiClient.get(`/cameras/${id}`), 'Failed to load camera');
export const createCamera = (body: CameraBody) => call<Camera>(() => apiClient.post('/cameras', body), 'Failed to register camera');
export const updateCamera = (id: string, body: CameraBody) => call<Camera>(() => apiClient.patch(`/cameras/${id}`, body), 'Failed to update camera');
/** 409 when no gateway is assigned. */
export const activateCamera = (id: string) => call<Camera>(() => apiClient.post(`/cameras/${id}/activate`), 'Failed to activate camera');
/** Stored stream URL and credentials are wiped. */
export const revokeCamera = (id: string, reason: string) =>
  call<Camera>(() => apiClient.post(`/cameras/${id}/revoke`, { reason }), 'Failed to revoke camera');

export const listNvrs = (params: { farm_id?: string; status?: CameraStatus } = {}) =>
  call<Nvr[]>(() => apiClient.get('/nvrs', { params: cleanParams(params) }), 'Failed to load NVRs');
export const createNvr = (body: NvrBody) => call<Nvr>(() => apiClient.post('/nvrs', body), 'Failed to register NVR');
export const updateNvr = (id: string, body: NvrBody) => call<Nvr>(() => apiClient.patch(`/nvrs/${id}`, body), 'Failed to update NVR');
export const activateNvr = (id: string) => call<Nvr>(() => apiClient.post(`/nvrs/${id}/activate`), 'Failed to activate NVR');
export const revokeNvr = (id: string, reason: string) => call<Nvr>(() => apiClient.post(`/nvrs/${id}/revoke`, { reason }), 'Failed to revoke NVR');

// ── Security events ─────────────────────────────────────────────────────────

export const EVENT_TYPES = [
  { id: 'motion', label: 'Motion' },
  { id: 'person', label: 'Person' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'animal', label: 'Animal' },
  { id: 'tamper', label: 'Camera tampering' },
  { id: 'offline', label: 'Camera offline' },
  { id: 'other', label: 'Other' },
] as const;
export type SecurityEventType = (typeof EVENT_TYPES)[number]['id'];
export type ReviewStatus = 'suggested' | 'confirmed' | 'dismissed' | 'escalated';
export type ReviewDecision = Exclude<ReviewStatus, 'suggested'>;

export interface SecurityEvent {
  id: string;
  farm_id: string;
  farm_name: string;
  camera_id: string | null;
  camera_name: string | null;
  camera_serial: string | null;
  purpose_zone: string | null;
  media_asset_id: string | null;
  media_asset: { id: string; kind: 'video' | 'image'; processing_status: string; retention_class: string } | null;
  event_type: SecurityEventType | string;
  /** 0..1 from the detector; null for manual reports. */
  confidence: number | null;
  observed_at: Timestamp;
  received_at: Timestamp;
  /** edge | manual */
  source: string;
  gateway_id: string | null;
  description: string | null;
  review_status: ReviewStatus;
  reviewed_by: string | null;
  reviewed_at: Timestamp | null;
  resolution: string | null;
  service_request_id: string | null;
  created_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Server wording; the UI derives its own from review_status. */
  label?: string;
}

export interface SecurityEventParams {
  farm_id?: string;
  status?: ReviewStatus | 'all';
  camera_id?: string;
  event_type?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface SecurityEventCreate {
  farm_id: string;
  event_type: SecurityEventType;
  observed_at: string;
  camera_id?: string;
  media_asset_id?: string;
  confidence?: number;
  description?: string;
}

export interface SecurityReview {
  decision: ReviewDecision;
  resolution: string;
  create_work_order?: boolean;
}

export const listSecurityEvents = (params: SecurityEventParams = {}) =>
  callPage<SecurityEvent>(() => apiClient.get('/security-events', { params: cleanParams(params) }), 'Failed to load security events');
export const getSecurityEvent = (id: string) => call<SecurityEvent>(() => apiClient.get(`/security-events/${id}`), 'Failed to load security event');
export const createSecurityEvent = (body: SecurityEventCreate) =>
  call<SecurityEvent>(() => apiClient.post('/security-events', body), 'Failed to record security event');
/** Admin or the farm owner; 409 when already reviewed. */
export const reviewSecurityEvent = (id: string, body: SecurityReview) =>
  call<SecurityEvent>(() => apiClient.post(`/security-events/${id}/review`, body), 'Failed to record the review');
