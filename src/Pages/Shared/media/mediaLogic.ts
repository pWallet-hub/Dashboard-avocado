/**
 * Pure helpers for the media, camera and security screens: status display,
 * who may do what (mirrors dash-api RBAC "Media, cameras and security events"),
 * write-only credential form → request body, and security-event wording.
 * No React here so it is unit-tested.
 */
import type { Tone } from '../../../components/Ui/kit';
import type { MediaAsset, MediaKind, MediaSource, MediaStatus, RetentionClass } from '../../../services/mediaService';
import type { ReviewStatus, SecretFields } from '../../../services/cameraService';
import { EVENT_TYPES } from '../../../services/cameraService';

export type MediaRole = 'admin' | 'agent' | 'farmer';
export type FormErrors = Record<string, string>;

// ── Roles ───────────────────────────────────────────────────────────────────

/** Sources each role may upload (dash-api POST /media/upload-sessions). */
export const UPLOAD_SOURCES: Record<MediaRole, MediaSource[]> = {
  admin: ['manual', 'drone', 'camera', 'nvr'],
  agent: ['manual', 'drone'],
  farmer: ['manual'],
};
export const canUpload = (role: MediaRole, source: MediaSource) => UPLOAD_SOURCES[role].includes(source);

/** Cameras, NVRs, security events and camera footage: admin and farm owner only. VBAs never. */
export const canSeeSecurity = (role: MediaRole) => role === 'admin' || role === 'farmer';
/** Sources shown in the media filter for a role (agents never see camera/NVR footage). */
export const viewableSources = (role: MediaRole): MediaSource[] =>
  canSeeSecurity(role) ? ['manual', 'drone', 'camera', 'nvr'] : ['manual', 'drone'];
export const canManageMedia = (role: MediaRole) => role === 'admin';

// ── Display ─────────────────────────────────────────────────────────────────

export const SOURCE_LABEL: Record<MediaSource, string> = {
  manual: 'Manual upload',
  drone: 'Drone',
  camera: 'Camera',
  nvr: 'NVR recording',
};

export const MEDIA_STATUS: Record<MediaStatus | 'uploading', { tone: Tone; label: string; help: string }> = {
  uploading: { tone: 'slate', label: 'Uploading', help: 'The upload has not finished yet' },
  stored: { tone: 'blue', label: 'Stored', help: 'Received and kept safely; waiting for processing' },
  processing: { tone: 'blue', label: 'Processing', help: 'Checking the file and making previews' },
  ready: { tone: 'brand', label: 'Ready', help: 'Checked and ready to view' },
  quarantined: { tone: 'rose', label: 'Quarantined', help: 'Held back: the file failed a check' },
  retention_deleted: { tone: 'slate', label: 'Deleted (retention)', help: 'Removed when its retention period ended' },
};

export const RETENTION: Record<RetentionClass, { tone: Tone; label: string; help: string }> = {
  standard: { tone: 'slate', label: 'Standard', help: 'Deleted when it expires' },
  incident: { tone: 'amber', label: 'Incident evidence', help: 'Kept as evidence of a reviewed incident' },
  archive: { tone: 'blue', label: 'Archive', help: 'Kept long term' },
};

const REASONS: Record<string, string> = {
  checksum_mismatch: 'The file did not match its checksum (damaged or changed during upload)',
  unsupported_format: 'The file format is not supported',
  decode_failed: 'The file could not be read',
  too_large: 'The file is too large',
  malware: 'The file was flagged by the virus scan',
};

/** Human reason a quarantined asset was held back; null when not quarantined. */
export function quarantineReason(a: Pick<MediaAsset, 'processing_status' | 'processing_error'>): string | null {
  if (a.processing_status !== 'quarantined') return null;
  const reason = a.processing_error?.reason;
  if (typeof reason === 'string' && reason) return REASONS[reason] ?? reason.replace(/_/g, ' ');
  return 'No reason was recorded';
}

/** Server variant names for display. */
export const VARIANT_LABEL: Record<string, string> = {
  thumbnail: 'Thumbnail', playback: 'Playback (web video)', low: 'Low resolution', original: 'Original',
};

/** The variant to show in the viewer, or null when nothing can be shown (deleted, quarantined, not ready). */
export function viewVariant(a: Pick<MediaAsset, 'kind' | 'available_variants' | 'processing_status'>, role: MediaRole): 'playback' | 'low' | 'original' | null {
  if (a.processing_status === 'retention_deleted' || a.processing_status === 'uploading') return null;
  const has = (v: string) => a.available_variants.includes(v as never);
  if (a.kind === 'video' && has('playback')) return 'playback';
  if (a.kind === 'image' && has('low')) return 'low';
  // The API lists no 'original' for quarantined media, but still serves it to admins (for inspection).
  if (a.processing_status === 'quarantined') return role === 'admin' ? 'original' : null;
  return has('original') ? 'original' : null;
}

/** "1:05:09", "4:12"; '—' when unknown (never 0:00 for missing data). */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '—';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** video/* → video, image/* → image, else null (not accepted). */
export function kindOfMime(mime: string | null | undefined): MediaKind | null {
  const m = (mime || '').toLowerCase();
  if (/^video\/[a-z0-9.+-]+$/.test(m)) return 'video';
  if (/^image\/[a-z0-9.+-]+$/.test(m)) return 'image';
  return null;
}

/** Mimetype from the file, falling back to its extension (some browsers leave type empty). */
export function mimeOf(file: { type: string; name: string }): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo', webm: 'video/webm', ts: 'video/mp2t',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff', dng: 'image/x-adobe-dng', heic: 'image/heic',
  };
  return map[ext] || '';
}

// ── Write-only credentials ──────────────────────────────────────────────────

/** keep = leave what is stored (or nothing, on create); set = send a new value; clear = remove. */
export type SecretMode = 'keep' | 'set' | 'clear';

export interface SecretForm {
  url_mode: SecretMode;
  stream_url: string;
  cred_mode: SecretMode;
  username: string;
  password: string;
}

export const emptySecretForm = (): SecretForm => ({ url_mode: 'keep', stream_url: '', cred_mode: 'keep', username: '', password: '' });

/**
 * The secret part of a camera/NVR body. Values are never read back from the API,
 * so 'keep' omits the field entirely; 'clear' sends null; 'set' sends the value.
 */
export function secretBody(f: SecretForm): { body: SecretFields; errors: FormErrors } {
  const body: SecretFields = {};
  const errors: FormErrors = {};
  if (f.url_mode === 'set') {
    const url = f.stream_url.trim();
    if (!url) errors.stream_url = 'Enter the stream URL, or keep the current one';
    else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) errors.stream_url = 'Must be a URL such as rtsp://192.168.1.20:554/stream1';
    else if (url.length > 1000) errors.stream_url = 'At most 1000 characters';
    else body.stream_url = url;
  } else if (f.url_mode === 'clear') {
    body.stream_url = null;
  }
  if (f.cred_mode === 'set') {
    if (!f.username.trim()) errors.username = 'Username is required';
    else if (f.username.length > 200) errors.username = 'At most 200 characters';
    if (!f.password) errors.password = 'Password is required';
    else if (f.password.length > 200) errors.password = 'At most 200 characters';
    if (!errors.username && !errors.password) {
      body.username = f.username.trim();
      body.password = f.password;
    }
  } else if (f.cred_mode === 'clear') {
    body.username = null;
    body.password = null;
  }
  return { body, errors };
}

/** Status line for a write-only secret: never the value, only whether one is stored. */
export const secretState = (isSet: boolean) => (isSet ? 'Set (hidden)' : 'Not set');

// ── Security events ─────────────────────────────────────────────────────────

/**
 * Wording for a review status. A detection is a *suggested* event until a person
 * reviews it; it is never shown as confirmed.
 */
export const REVIEW_LABEL: Record<ReviewStatus, { label: string; tone: Tone; help: string }> = {
  suggested: { label: 'Suggested event', tone: 'amber', help: 'Automatic detection, not confirmed. Review the footage and confirm or dismiss it.' },
  confirmed: { label: 'Confirmed event', tone: 'rose', help: 'A reviewer confirmed this happened' },
  escalated: { label: 'Escalated event', tone: 'rose', help: 'Confirmed and escalated for follow-up' },
  dismissed: { label: 'Dismissed', tone: 'slate', help: 'A reviewer found nothing of concern' },
};

/** Label for an event; unknown statuses fall back to "Suggested event" (never to confirmed). */
export const reviewLabel = (status: string | null | undefined) =>
  REVIEW_LABEL[(status as ReviewStatus)] ?? REVIEW_LABEL.suggested;

export const eventTypeLabel = (t: string | null | undefined) => EVENT_TYPES.find((e) => e.id === t)?.label ?? (t || 'Event');

/** "Possible person (82 % confidence)"; manual reports have no confidence. */
export function eventTitle(e: { event_type: string; review_status: string; confidence: number | null }): string {
  const type = eventTypeLabel(e.event_type);
  const pct = formatConfidence(e.confidence);
  return e.review_status === 'suggested' ? `Possible ${type.toLowerCase()}${pct ? ` (${pct} confidence)` : ''}` : type;
}

/** "82 %"; null when unknown (never "0 %"). */
export function formatConfidence(c: number | null | undefined): string | null {
  if (c === null || c === undefined || !Number.isFinite(c)) return null;
  return `${Math.round(c * 100)} %`;
}

export const canReviewEvent = (role: MediaRole, e: { review_status: string }) => canSeeSecurity(role) && e.review_status === 'suggested';

export interface ReviewForm {
  decision: 'confirmed' | 'dismissed' | 'escalated' | '';
  resolution: string;
  create_work_order: boolean;
}

export function reviewBody(f: ReviewForm): { body?: { decision: 'confirmed' | 'dismissed' | 'escalated'; resolution: string; create_work_order?: boolean }; errors: FormErrors } {
  const errors: FormErrors = {};
  if (!f.decision) errors.decision = 'Choose a decision';
  const resolution = f.resolution.trim();
  if (!resolution) errors.resolution = 'Say what you found';
  else if (resolution.length > 2000) errors.resolution = 'At most 2000 characters';
  if (f.create_work_order && f.decision === 'dismissed') errors.create_work_order = 'A dismissed event does not open a work order';
  if (Object.keys(errors).length || !f.decision) return { errors };
  return { body: { decision: f.decision, resolution, ...(f.create_work_order ? { create_work_order: true } : {}) }, errors };
}
