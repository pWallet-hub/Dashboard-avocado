/**
 * Pure helpers for the drone screens: which mission actions a user may take
 * (allowed_transitions from the API + role rules from dash-api RBAC "Drone
 * operations"), money in minor units, and form → request body mapping with
 * the API's validation. No React here so it is unit-tested.
 */
import type { Tone } from '../../../components/Ui/kit';
import type {
  FindingReviewBody, FlightLogBody, FollowUp, Mission, MissionStatus, PreflightBody,
} from '../../../services/droneService';
import { FOLLOW_UPS } from '../../../services/droneService';

export type DroneRole = 'admin' | 'agent' | 'farmer';
export type FormErrors = Record<string, string>;

// ── Status display ──────────────────────────────────────────────────────────

export const MISSION_STATUS: Record<MissionStatus, { label: string; tone: Tone; help: string }> = {
  requested: { label: 'Requested', tone: 'blue', help: 'Waiting for technical review' },
  technically_reviewed: { label: 'Reviewed', tone: 'blue', help: 'Technically reviewed; a quote follows' },
  quoted: { label: 'Quoted', tone: 'amber', help: 'Quote sent; waiting for the deposit' },
  deposit_paid: { label: 'Deposit paid', tone: 'blue', help: 'Ready to schedule a pilot and aircraft' },
  scheduled: { label: 'Scheduled', tone: 'blue', help: 'Flight booked; pre-flight checks before launch' },
  pre_flight_approved: { label: 'Cleared to fly', tone: 'brand', help: 'Pre-flight checks passed' },
  in_progress: { label: 'Flying', tone: 'brand', help: 'The flight is under way' },
  media_uploaded: { label: 'Media uploaded', tone: 'blue', help: 'Flight media received' },
  processing: { label: 'Processing', tone: 'blue', help: 'Media are processed and findings reviewed' },
  reviewed: { label: 'Results reviewed', tone: 'blue', help: 'Ready to deliver to the farm' },
  delivered: { label: 'Delivered', tone: 'amber', help: 'Results delivered; waiting for the farm to accept' },
  accepted: { label: 'Accepted', tone: 'brand', help: 'The farm accepted the results' },
  reflight_required: { label: 'Reflight needed', tone: 'amber', help: 'The flight must be repeated' },
  cancelled: { label: 'Cancelled', tone: 'slate', help: 'The mission was cancelled' },
};

export const missionStatus = (s: string) => MISSION_STATUS[s as MissionStatus] ?? { label: s, tone: 'slate' as Tone, help: '' };

/** The main path, for the progress stepper. */
export const MISSION_STEPS: MissionStatus[] = [
  'requested', 'technically_reviewed', 'quoted', 'deposit_paid', 'scheduled', 'pre_flight_approved', 'in_progress',
  'media_uploaded', 'processing', 'reviewed', 'delivered', 'accepted',
];

// ── Money ───────────────────────────────────────────────────────────────────

/** Decimal places of the minor unit; RWF has none (1 minor unit = 1 RWF). */
const EXPONENT: Record<string, number> = { RWF: 0, USD: 2, EUR: 2, KES: 2, UGX: 0, TZS: 2 };

/** "125,000 RWF" from integer minor units; '—' when missing (never "0 RWF"). */
export function formatMoney(minor: number | null | undefined, currency: string | null | undefined = 'RWF'): string {
  if (minor === null || minor === undefined || !Number.isFinite(minor)) return '—';
  const cur = (currency || 'RWF').toUpperCase();
  const exp = EXPONENT[cur] ?? 2;
  const major = minor / 10 ** exp;
  return `${major.toLocaleString('en-US', { minimumFractionDigits: exp, maximumFractionDigits: exp })} ${cur}`;
}

/** Text typed by a user ("125,000", "125 000") → integer minor units. null when empty, NaN when invalid. */
export function parseMoney(text: string, currency = 'RWF'): number | null {
  const s = text.replace(/[\s,]/g, '');
  if (s === '') return null;
  const exp = EXPONENT[currency] ?? 2;
  const re = exp === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${exp}})?$`);
  if (!re.test(s)) return NaN;
  const n = Math.round(Number(s) * 10 ** exp);
  return Number.isSafeInteger(n) && n <= 2_000_000_000 ? n : NaN;
}

export function quoteBody(f: { amount: string; deposit: string }): { body?: { amount_minor: number; deposit_minor: number; currency: 'RWF' }; errors: FormErrors } {
  const errors: FormErrors = {};
  const amount = parseMoney(f.amount);
  const deposit = parseMoney(f.deposit);
  if (amount === null) errors.amount = 'Required';
  else if (Number.isNaN(amount)) errors.amount = 'Whole RWF, e.g. 150000';
  if (deposit === null) errors.deposit = 'Required (0 for no deposit)';
  else if (Number.isNaN(deposit)) errors.deposit = 'Whole RWF, e.g. 50000';
  if (!errors.amount && !errors.deposit && (deposit as number) > (amount as number)) errors.deposit = 'The deposit cannot exceed the amount';
  if (Object.keys(errors).length) return { errors };
  return { body: { amount_minor: amount as number, deposit_minor: deposit as number, currency: 'RWF' }, errors };
}

// ── Actions ─────────────────────────────────────────────────────────────────

export type MissionAction =
  | 'review' | 'quote' | 'deposit' | 'schedule' | 'authorize' | 'preflight' | 'start' | 'flight_log' | 'upload_media' | 'media_uploaded'
  | 'finding' | 'review_complete' | 'deliver' | 'accept' | 'reflight' | 'cancel';

export const ACTION_LABEL: Record<MissionAction, string> = {
  review: 'Technical review',
  quote: 'Send quote',
  deposit: 'Record deposit',
  schedule: 'Schedule flight',
  authorize: 'Authorize flight',
  preflight: 'Pre-flight check',
  start: 'Launch',
  flight_log: 'Record flight log',
  upload_media: 'Upload media',
  media_uploaded: 'Mark media uploaded',
  finding: 'Add finding',
  review_complete: 'Complete review',
  deliver: 'Deliver results',
  accept: 'Accept results',
  reflight: 'Require reflight',
  cancel: 'Cancel mission',
};

/** Consent can be recorded until the flight is cleared (dash-api CONSENT_STATES). */
const CONSENT_STATES: MissionStatus[] = ['requested', 'technically_reviewed', 'quoted', 'deposit_paid', 'scheduled'];
/** Farm owner / requesting VBA may cancel only early on (dash-api OWNER_CANCEL_STATES). */
const OWNER_CANCEL_STATES: MissionStatus[] = ['requested', 'technically_reviewed', 'quoted'];
/** Flight logs once started (dash-api AFTER_START). */
const AFTER_START: MissionStatus[] = ['in_progress', 'media_uploaded', 'processing', 'reviewed', 'delivered', 'accepted', 'reflight_required'];
/** Drone media may be added in these states (dash-api DRONE_UPLOAD_STATUSES). */
export const MEDIA_UPLOAD_STATES: MissionStatus[] = ['in_progress', 'media_uploaded', 'processing', 'reviewed'];

type MissionLike = Pick<Mission, 'status' | 'allowed_transitions' | 'owner_consent_at' | 'requested_by'>;

/**
 * Actions to offer, in workflow order. Transitions come from the server's
 * allowed_transitions; role rules mirror dash-api (admin does all operations;
 * the farm owner authorizes, accepts and cancels early; a VBA cancels its own
 * early request and uploads drone media). Farmers only ever see their own
 * farm's missions, so a farmer here is the owner.
 */
export function missionActions(m: MissionLike, role: DroneRole, userId: string | null): MissionAction[] {
  const allowed = new Set(m.allowed_transitions ?? []);
  const admin = role === 'admin';
  const out: MissionAction[] = [];
  const add = (a: MissionAction, ok: boolean) => { if (ok) out.push(a); };

  add('review', admin && m.status === 'requested' && allowed.has('technically_reviewed'));
  add('quote', admin && allowed.has('quoted'));
  add('deposit', admin && allowed.has('deposit_paid'));
  add('schedule', admin && allowed.has('scheduled'));
  add('authorize', (admin || role === 'farmer') && CONSENT_STATES.includes(m.status) && !m.owner_consent_at);
  add('preflight', admin && m.status === 'scheduled');
  add('start', admin && m.status === 'pre_flight_approved' && allowed.has('in_progress'));
  add('flight_log', admin && AFTER_START.includes(m.status));
  add('upload_media', (admin || role === 'agent') && MEDIA_UPLOAD_STATES.includes(m.status));
  add('media_uploaded', admin && m.status === 'in_progress' && allowed.has('media_uploaded'));
  add('finding', admin && (m.status === 'processing' || m.status === 'reviewed'));
  add('review_complete', admin && m.status === 'processing' && allowed.has('reviewed'));
  add('deliver', admin && allowed.has('delivered'));
  add('accept', (admin || role === 'farmer') && allowed.has('accepted'));
  add('reflight', admin && allowed.has('reflight_required'));
  const earlyCancel = OWNER_CANCEL_STATES.includes(m.status)
    && (role === 'farmer' || (role === 'agent' && !!userId && m.requested_by === userId));
  add('cancel', allowed.has('cancelled') && (admin || earlyCancel));
  return out;
}

/** Message for a 409 transition error: the server's, plus what is allowed now. */
export function transitionMessage(e: { message: string; current_status?: string; allowed?: string[] }): string {
  if (!e.current_status) return e.message;
  const now = missionStatus(e.current_status).label;
  const next = (e.allowed ?? []).map((s) => missionStatus(s).label);
  return `${e.message}. The mission is now "${now}"${next.length ? `; it can move to: ${next.join(', ')}` : ''}. Reload to see the latest.`;
}

// ── Pre-flight ──────────────────────────────────────────────────────────────

export const PREFLIGHT_CHECKS = [
  { id: 'owner_authorization_confirmed', label: 'Farm owner authorization confirmed' },
  { id: 'privacy_check', label: 'Privacy check done (neighbours, homes, people)' },
  { id: 'airspace_check', label: 'Airspace clear / permission in place' },
  { id: 'weather_ok', label: 'Weather within limits' },
  { id: 'equipment_ok', label: 'Aircraft, controller and payload checked' },
] as const;
type CheckId = (typeof PREFLIGHT_CHECKS)[number]['id'];

export type PreflightForm = Record<CheckId, boolean> & { battery_ids: string; wind_ms: string; notes: string };

export const emptyPreflight = (): PreflightForm => ({
  owner_authorization_confirmed: false, privacy_check: false, airspace_check: false, weather_ok: false, equipment_ok: false,
  battery_ids: '', wind_ms: '', notes: '',
});

/** "B1, B2 B3" → ['B1','B2','B3']. */
export const splitIds = (text: string) => [...new Set(text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean))];

/** A failed check is still recorded (append-only); the API then keeps the mission scheduled. */
export function preflightBody(f: PreflightForm): { body?: PreflightBody; errors: FormErrors; failed: string[] } {
  const errors: FormErrors = {};
  const batteries = splitIds(f.battery_ids);
  if (!batteries.length) errors.battery_ids = 'List the batteries for this flight';
  else if (batteries.length > 12) errors.battery_ids = 'At most 12 batteries';
  else if (batteries.some((b) => b.length > 64)) errors.battery_ids = 'Battery ids are at most 64 characters';
  let wind: number | undefined;
  if (f.wind_ms.trim()) {
    wind = Number(f.wind_ms);
    if (!Number.isFinite(wind) || wind < 0 || wind > 100) errors.wind_ms = 'Wind in m/s, 0–100';
  }
  if (f.notes.length > 2000) errors.notes = 'At most 2000 characters';
  const failed = PREFLIGHT_CHECKS.filter((c) => !f[c.id]).map((c) => c.label);
  if (Object.keys(errors).length) return { errors, failed };
  return {
    body: {
      owner_authorization_confirmed: f.owner_authorization_confirmed, privacy_check: f.privacy_check, airspace_check: f.airspace_check,
      weather_ok: f.weather_ok, equipment_ok: f.equipment_ok, battery_ids: batteries,
      ...(wind !== undefined ? { weather_snapshot: { wind_ms: wind } } : {}),
      ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
    },
    errors,
    failed,
  };
}

// ── Flight logs ─────────────────────────────────────────────────────────────

export interface FlightLogForm {
  takeoff_at: string;
  landing_at: string;
  takeoff_latitude: string;
  takeoff_longitude: string;
  landing_latitude: string;
  landing_longitude: string;
  battery_ids: string;
  incident_notes: string;
  notes: string;
  /** Set when correcting an earlier log. */
  corrects_log_id: string;
  correction_reason: string;
}

export const emptyFlightLog = (): FlightLogForm => ({
  takeoff_at: '', landing_at: '', takeoff_latitude: '', takeoff_longitude: '', landing_latitude: '', landing_longitude: '',
  battery_ids: '', incident_notes: '', notes: '', corrects_log_id: '', correction_reason: '',
});

/** datetime-local value of an ISO time (local), '' when empty. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A correction starts from the log it corrects. */
export function correctionForm(log: {
  id: string; takeoff_at: string; landing_at: string | null; takeoff_latitude: number | null; takeoff_longitude: number | null;
  landing_latitude: number | null; landing_longitude: number | null; battery_ids: string[]; incident_notes: string | null; notes: string | null;
}): FlightLogForm {
  const s = (v: number | null) => (v === null || v === undefined ? '' : String(v));
  return {
    takeoff_at: isoToLocalInput(log.takeoff_at), landing_at: isoToLocalInput(log.landing_at),
    takeoff_latitude: s(log.takeoff_latitude), takeoff_longitude: s(log.takeoff_longitude),
    landing_latitude: s(log.landing_latitude), landing_longitude: s(log.landing_longitude),
    battery_ids: log.battery_ids.join(', '), incident_notes: log.incident_notes ?? '', notes: log.notes ?? '',
    corrects_log_id: log.id, correction_reason: '',
  };
}

const coord = (text: string, limit: number): number | null => {
  if (!text.trim()) return null;
  const n = Number(text);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : NaN;
};

export function flightLogBody(f: FlightLogForm): { body?: FlightLogBody; errors: FormErrors } {
  const errors: FormErrors = {};
  const takeoff = f.takeoff_at ? new Date(f.takeoff_at) : null;
  const landing = f.landing_at ? new Date(f.landing_at) : null;
  if (!takeoff) errors.takeoff_at = 'Required';
  else if (Number.isNaN(takeoff.getTime())) errors.takeoff_at = 'Invalid time';
  if (landing && Number.isNaN(landing.getTime())) errors.landing_at = 'Invalid time';
  else if (landing && takeoff && landing < takeoff) errors.landing_at = 'Landing cannot be before take-off';
  const coords: Record<string, number | null> = {};
  for (const [k, lim] of [['takeoff_latitude', 90], ['takeoff_longitude', 180], ['landing_latitude', 90], ['landing_longitude', 180]] as const) {
    const v = coord(f[k], lim);
    if (Number.isNaN(v)) errors[k] = `Must be between -${lim} and ${lim}`;
    else coords[k] = v;
  }
  const batteries = splitIds(f.battery_ids);
  if (batteries.length > 12) errors.battery_ids = 'At most 12 batteries';
  const correcting = !!f.corrects_log_id;
  if (correcting && !f.correction_reason.trim()) errors.correction_reason = 'Say what was wrong in the earlier entry';
  if (Object.keys(errors).length) return { errors };
  const body: FlightLogBody = { takeoff_at: takeoff!.toISOString() };
  if (landing) body.landing_at = landing.toISOString();
  for (const [k, v] of Object.entries(coords)) if (v !== null) (body as unknown as Record<string, number>)[k] = v;
  if (batteries.length) body.battery_ids = batteries;
  if (f.incident_notes.trim()) body.incident_notes = f.incident_notes.trim();
  if (f.notes.trim()) body.notes = f.notes.trim();
  if (correcting) {
    body.corrects_log_id = f.corrects_log_id;
    body.correction_reason = f.correction_reason.trim();
  }
  return { body, errors };
}

/** Chain of versions for display: current logs first, each with the older entries it replaced. */
export function flightLogChains<T extends { id: string; corrects_log_id: string | null; is_current: boolean }>(logs: T[]): T[][] {
  const byId = new Map(logs.map((l) => [l.id, l]));
  return logs.filter((l) => l.is_current).map((cur) => {
    const chain = [cur];
    let prev = cur.corrects_log_id ? byId.get(cur.corrects_log_id) : undefined;
    while (prev && chain.length < 50) {
      chain.push(prev);
      prev = prev.corrects_log_id ? byId.get(prev.corrects_log_id) : undefined;
    }
    return chain;
  });
}

// ── Findings ────────────────────────────────────────────────────────────────

export interface FindingReviewForm {
  decision: 'approved' | 'rejected' | '';
  follow_up_type: FollowUp | '';
  note: string;
  create_work_order: boolean;
}

export const canOpenWorkOrder = (followUp: string) => FOLLOW_UPS.some((f) => f.id === followUp && f.workOrder);

export function findingReviewBody(f: FindingReviewForm): { body?: FindingReviewBody; errors: FormErrors } {
  const errors: FormErrors = {};
  if (!f.decision) errors.decision = 'Choose approve or reject';
  if (f.decision === 'approved' && !f.follow_up_type) errors.follow_up_type = 'Choose a follow-up';
  if (f.create_work_order && (f.decision !== 'approved' || !canOpenWorkOrder(f.follow_up_type))) {
    errors.create_work_order = 'A work order needs an approved finding with a field visit, repair or pest case';
  }
  if (f.note.length > 2000) errors.note = 'At most 2000 characters';
  if (Object.keys(errors).length || !f.decision) return { errors };
  return {
    body: {
      decision: f.decision,
      ...(f.follow_up_type ? { follow_up_type: f.follow_up_type } : {}),
      ...(f.note.trim() ? { note: f.note.trim() } : {}),
      ...(f.create_work_order ? { create_work_order: true } : {}),
    },
    errors,
  };
}

// ── Timeline ────────────────────────────────────────────────────────────────

const EVENT_LABEL: Record<string, string> = {
  request: 'Mission requested',
  review: 'Technical review',
  quote: 'Quote sent',
  deposit: 'Deposit recorded',
  schedule: 'Flight scheduled',
  authorize: 'Farm owner authorized the flight',
  preflight: 'Pre-flight check passed',
  preflight_failed: 'Pre-flight check not passed',
  start: 'Launched',
  flight_log: 'Flight log recorded',
  flight_log_correction: 'Flight log corrected',
  media_uploaded: 'Media marked uploaded',
  processing: 'Processing started',
  finding: 'Finding added',
  finding_review: 'Finding reviewed',
  review_complete: 'Results reviewed',
  deliver: 'Results delivered',
  accept: 'Results accepted',
  reflight: 'Reflight required',
  cancel: 'Mission cancelled',
};

export const eventLabel = (action: string, detail?: Record<string, unknown> | null) => {
  if (action === 'authorize' && detail?.on_behalf) return 'Authorization recorded by admin for the farm owner';
  return EVENT_LABEL[action] ?? action.replace(/_/g, ' ');
};
