import apiClient from './apiClient';
import { call, callPage, cleanParams, toApiError, type CodedApiError } from './apiCall';
import { sha256Blob, readSlice } from '../utils/sha256';

/**
 * Farm media (dash-api /api/media): resumable uploads, assets and their
 * derivatives, short-lived playback URLs, retention and the access log.
 * Types mirror dash-api src/routes/media/index.ts and src/services/media.ts
 * (presentAsset, sessionStatus).
 *
 * Visibility is enforced by the API: security footage (camera/nvr) only for
 * admins and the farm owner; other media also for VBAs serving the farm.
 */

type Timestamp = string;

export type MediaKind = 'video' | 'image';
export type MediaSource = 'camera' | 'nvr' | 'drone' | 'manual';
export type MediaStatus = 'stored' | 'processing' | 'ready' | 'quarantined' | 'retention_deleted';
export type RetentionClass = 'standard' | 'incident' | 'archive';
export type Variant = 'thumbnail' | 'playback' | 'low' | 'original';

export interface MediaDerivative {
  id: string;
  type: 'thumbnail' | 'playback' | 'low' | string;
  mimetype: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  checksum_sha256: string;
  created_at: Timestamp;
}

/** media.quarantined.v1 {reason, detail} or the upload-time checksum failure. */
export interface ProcessingError {
  reason?: string;
  detail?: unknown;
  [key: string]: unknown;
}

export interface MediaAsset {
  id: string;
  farm_id: string;
  farm_name?: string;
  kind: MediaKind;
  source_type: MediaSource;
  camera_id: string | null;
  camera_name: string | null;
  mission_id: string | null;
  original_filename: string;
  mimetype: string;
  size_bytes: number;
  checksum_sha256: string;
  checksum_verified: boolean;
  processing_status: MediaStatus | 'uploading';
  processing_error: ProcessingError | null;
  retention_class: RetentionClass;
  expires_at: Timestamp | null;
  deleted_at: Timestamp | null;
  capture_start: Timestamp;
  capture_end: Timestamp | null;
  upload_started_at: Timestamp;
  upload_completed_at: Timestamp | null;
  uploaded_by: string | null;
  gateway_id: string | null;
  container: string | null;
  codec: string | null;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  exif_captured_at: string | null;
  processed_at: Timestamp | null;
  reprocess_count: number;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** camera or nvr source: admin and farm owner only. */
  security_footage: boolean;
  geotag: { latitude: number; longitude: number; altitude_m: number | null } | null;
  derivatives: MediaDerivative[];
  available_variants: Variant[];
}

export interface MediaParams {
  farm_id?: string;
  camera_id?: string;
  mission_id?: string;
  kind?: MediaKind;
  source_type?: MediaSource;
  status?: MediaStatus;
  /** ISO; filters capture_start. */
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface MediaUrl {
  url: string;
  variant: Variant;
  expires_at: Timestamp;
}

export interface AccessLogEntry {
  id: string;
  asset_id: string;
  user_id: string | null;
  /** url_issued | retention_changed | reprocess */
  action: string;
  variant: string | null;
  detail: Record<string, unknown> | null;
  ip: string | null;
  created_at: Timestamp;
}

export interface RetentionChange {
  retention_class: RetentionClass;
  /** undefined keeps, null = never expires. */
  expires_at?: string | null;
  reason: string;
}

// ── Assets ──────────────────────────────────────────────────────────────────

/** Newest capture first; meta.pagination. */
export const listMedia = (params: MediaParams = {}) =>
  callPage<MediaAsset>(() => apiClient.get('/media', { params: cleanParams(params) }), 'Failed to load media');
export const getMedia = (id: string) => call<MediaAsset>(() => apiClient.get(`/media/${id}`), 'Failed to load media');
/**
 * Signed link valid ≤ 5 minutes: fetch right before showing or playing.
 * 409 = that variant is not ready (or quarantined), 410 = deleted.
 */
export const getMediaUrl = (id: string, variant?: Variant) =>
  call<MediaUrl>(() => apiClient.get(`/media/${id}/url`, { params: variant ? { variant } : {} }), 'Failed to get a playback link');
export const reprocessMedia = (id: string) =>
  call<{ queued: boolean; asset: MediaAsset }>(() => apiClient.post(`/media/${id}/reprocess`), 'Failed to queue reprocessing');
export const setRetention = (id: string, body: RetentionChange) =>
  call<MediaAsset>(() => apiClient.post(`/media/${id}/retention`, body), 'Failed to change retention');
export const getAccessLog = (id: string) => call<AccessLogEntry[]>(() => apiClient.get(`/media/${id}/access-log`), 'Failed to load the access log');

// ── Upload sessions ─────────────────────────────────────────────────────────

export interface UploadSessionCreate {
  farm_id: string;
  kind: MediaKind;
  mimetype: string;
  filename: string;
  size_bytes: number;
  /** Lowercase hex. */
  sha256: string;
  capture_start: string;
  capture_end?: string;
  source_type: MediaSource;
  camera_id?: string;
  mission_id?: string;
}

export interface UploadSession {
  session_id: string;
  asset_id: string;
  part_size: number;
  part_count: number;
  expires_at: Timestamp;
}

export interface UploadSessionStatus extends UploadSession {
  status: 'uploading' | 'completed' | 'aborted' | 'expired' | 'failed';
  received_parts: number[];
  bytes_received: number;
  size_bytes: number;
  completed_at: Timestamp | null;
  error: unknown;
}

/** The calls the uploader makes; injectable so the uploader is tested without a server. */
export interface UploadTransport {
  createSession(body: UploadSessionCreate): Promise<UploadSession>;
  getSession(id: string): Promise<UploadSessionStatus>;
  /** Raw bytes of part n (1-based). onProgress: bytes of this part sent so far. */
  putPart(id: string, n: number, data: Blob, opts: { onProgress?: (sent: number) => void; signal?: AbortSignal }): Promise<void>;
  complete(id: string): Promise<MediaAsset>;
  abort(id: string): Promise<void>;
}

/** Parts can be large on a slow farm connection: far longer than the default 90 s timeout. */
const PART_TIMEOUT_MS = 15 * 60_000;

export const apiTransport: UploadTransport = {
  createSession: (body) => call<UploadSession>(() => apiClient.post('/media/upload-sessions', body), 'Failed to start the upload'),
  getSession: (id) => call<UploadSessionStatus>(() => apiClient.get(`/media/upload-sessions/${id}`), 'Failed to load the upload'),
  putPart: async (id, n, data, { onProgress, signal }) => {
    await call<unknown>(() => apiClient.put(`/media/upload-sessions/${id}/parts/${n}`, data, {
      headers: { 'Content-Type': 'application/octet-stream' },
      timeout: PART_TIMEOUT_MS,
      signal,
      onUploadProgress: onProgress ? (e) => onProgress(e.loaded) : undefined,
    }), `Failed to upload part ${n}`);
  },
  complete: (id) => call<MediaAsset>(() => apiClient.post(`/media/upload-sessions/${id}/complete`), 'Failed to finish the upload'),
  abort: async (id) => { await call<unknown>(() => apiClient.delete(`/media/upload-sessions/${id}`), 'Failed to cancel the upload'); },
};

// ── Resumable uploader ──────────────────────────────────────────────────────

/** Largest file the browser uploader accepts; the API default (MEDIA_MAX_BYTES) is the same. */
export const MAX_UPLOAD_BYTES = 4 * 1024 ** 3;

/** [start, end) byte range of part n (1-based). Every part is part_size except the last. */
export function partRange(n: number, partSize: number, size: number): { start: number; end: number } {
  const start = (n - 1) * partSize;
  return { start, end: Math.min(size, start + partSize) };
}

export const partCount = (size: number, partSize: number) => Math.max(1, Math.ceil(size / partSize));

/** Part numbers still to send, ascending, skipping those the server already holds. */
export function partsToSend(count: number, received: Iterable<number> = []): number[] {
  const have = new Set(received);
  const out: number[] = [];
  for (let n = 1; n <= count; n++) if (!have.has(n)) out.push(n);
  return out;
}

/** Bytes the server already holds for these parts. */
export function bytesOf(parts: Iterable<number>, partSize: number, size: number): number {
  let t = 0;
  for (const n of parts) {
    const r = partRange(n, partSize, size);
    if (r.end > r.start) t += r.end - r.start;
  }
  return t;
}

/** Network errors, timeouts, 408/429 and 5xx are worth retrying; other 4xx are not. */
export function isRetryable(error: unknown): boolean {
  const status = (error as CodedApiError | null)?.status;
  if (status === undefined || status === null) return true;
  return status === 408 || status === 429 || status >= 500;
}

export interface RetryOptions {
  retries: number;
  /** Delay before attempt k (1-based retry number). */
  delayMs: (attempt: number) => number;
  sleep?: (ms: number) => Promise<void>;
  shouldRetry?: (error: unknown) => boolean;
  /** Stop retrying when true (cancelled). */
  stopped?: () => boolean;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** fn, retried up to `retries` times on retryable errors with the given back-off. */
export async function withRetry<T>(fn: () => Promise<T>, o: RetryOptions): Promise<T> {
  const sleep = o.sleep ?? defaultSleep;
  const should = o.shouldRetry ?? isRetryable;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= o.retries || !should(error) || o.stopped?.()) throw error;
      await sleep(o.delayMs(attempt + 1));
      if (o.stopped?.()) throw error;
    }
  }
}

export type UploadPhase = 'hashing' | 'starting' | 'uploading' | 'completing' | 'done' | 'error' | 'cancelled' | 'paused';

export interface UploadProgress {
  phase: UploadPhase;
  /** Bytes hashed (hashing) or held by the server (uploading). */
  loaded: number;
  total: number;
  /** Parts done / all parts, once the session is known. */
  parts_done?: number;
  part_count?: number;
  /** True when an earlier upload of this file was picked up again. */
  resumed?: boolean;
  /** Retry in progress: "Part 3 failed, retrying (2 of 4)". */
  note?: string;
}

/** Remembered between page loads so an interrupted upload resumes. */
export interface StoredUpload {
  session_id: string;
  asset_id: string;
  sha256: string;
  part_size: number;
  part_count: number;
}

export interface UploadStore {
  get(key: string): StoredUpload | null;
  set(key: string, value: StoredUpload): void;
  remove(key: string): void;
}

export const localUploadStore: UploadStore = {
  get: (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') as StoredUpload | null;
    } catch {
      return null;
    }
  },
  set: (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full: no resume */ } },
  remove: (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

export const memoryUploadStore = (): UploadStore => {
  const m = new Map<string, StoredUpload>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, remove: (k) => { m.delete(k); } };
};

/** The file plus what the session needs; the uploader adds size, sha256 and filename. */
export type UploadMeta = Omit<UploadSessionCreate, 'size_bytes' | 'sha256' | 'filename' | 'mimetype'> & { mimetype?: string };

/** A File, or any Blob with a name (tests). */
export type UploadFile = Blob & { name: string; lastModified?: number };

/** Identifies "the same upload" across page loads: same target and same file. */
export const uploadKey = (file: UploadFile, meta: UploadMeta) =>
  ['media-upload:v1', meta.farm_id, meta.source_type, meta.mission_id || meta.camera_id || '', file.name, file.size, file.lastModified ?? ''].join(':');

export interface UploaderOptions {
  transport?: UploadTransport;
  store?: UploadStore;
  hash?: (file: Blob, onProgress: (n: number) => void, signal: AbortSignal) => Promise<string>;
  /** Retries per part (and per complete call) on network/5xx errors. */
  retries?: number;
  retryDelayMs?: (attempt: number) => number;
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (p: UploadProgress) => void;
}

/** Thrown when the user cancels. */
export class UploadCancelled extends Error {
  constructor() {
    super('Upload cancelled');
    this.name = 'UploadCancelled';
  }
}

/** Thrown when the user pauses: the session is kept and the same file resumes later. */
export class UploadPaused extends Error {
  constructor() {
    super('Upload paused');
    this.name = 'UploadPaused';
  }
}

const MAX_MISSING_ROUNDS = 3;

/**
 * One file → one media asset over the resumable upload API.
 *
 * 1. sha256 of the file, read in chunks (or reused from an interrupted upload);
 * 2. resume the stored session (GET: skip received_parts) or create one;
 * 3. PUT each missing part (exactly part_size bytes, the last one the rest), retrying network/5xx errors;
 * 4. complete; on 409 PARTS_MISSING send details.missing_parts again and retry;
 *    on 422 CHECKSUM_MISMATCH forget the session (the file changed: start over).
 *
 * cancel() stops at once and DELETEs the session.
 */
export class ResumableUpload {
  readonly key: string;
  private transport: UploadTransport;
  private store: UploadStore;
  private controller = new AbortController();
  private sessionId: string | null = null;
  private cancelled = false;
  private paused = false;
  private retries: number;
  private progress: UploadProgress;

  constructor(private file: UploadFile, private meta: UploadMeta, private opts: UploaderOptions = {}) {
    this.transport = opts.transport ?? apiTransport;
    this.store = opts.store ?? localUploadStore;
    this.retries = opts.retries ?? 4;
    this.key = uploadKey(file, meta);
    this.progress = { phase: 'hashing', loaded: 0, total: file.size };
  }

  private emit(p: Partial<UploadProgress>) {
    this.progress = { ...this.progress, ...p };
    this.opts.onProgress?.(this.progress);
  }

  private check() {
    if (this.cancelled) throw new UploadCancelled();
    if (this.paused) throw new UploadPaused();
  }

  private retry<T>(fn: () => Promise<T>, label?: string): Promise<T> {
    let attempt = 0;
    return withRetry(async () => {
      attempt++;
      if (attempt > 1 && label) this.emit({ note: `${label} failed, retrying (${attempt - 1} of ${this.retries})` });
      const r = await fn();
      if (attempt > 1) this.emit({ note: undefined });
      return r;
    }, {
      retries: this.retries,
      delayMs: this.opts.retryDelayMs ?? ((a) => Math.min(30_000, 1000 * 2 ** (a - 1))),
      sleep: this.opts.sleep,
      stopped: () => this.cancelled || this.paused,
    });
  }

  private async hash(): Promise<string> {
    this.emit({ phase: 'hashing', loaded: 0, total: this.file.size });
    const onProgress = (n: number) => this.emit({ loaded: n });
    const sha = this.opts.hash
      ? await this.opts.hash(this.file, onProgress, this.controller.signal)
      : await sha256Blob(this.file, { onProgress, signal: this.controller.signal });
    return sha.toLowerCase();
  }

  /** The stored session if the server still has it open; else null. */
  private async resumeStored(stored: StoredUpload): Promise<{ received: number[]; completed: boolean } | null> {
    try {
      const s = await this.retry(() => this.transport.getSession(stored.session_id));
      if (s.status === 'completed') return { received: [], completed: true };
      if (s.status !== 'uploading' || s.part_size !== stored.part_size || s.part_count !== stored.part_count) return null;
      return { received: s.received_parts, completed: false };
    } catch (error) {
      if ((error as CodedApiError).status === 404) return null;
      throw error;
    }
  }

  async start(): Promise<MediaAsset> {
    try {
      return await this.run();
    } catch (error) {
      if (this.cancelled || error instanceof UploadCancelled) {
        this.emit({ phase: 'cancelled', note: undefined });
        throw new UploadCancelled();
      }
      if (this.paused || error instanceof UploadPaused) {
        this.emit({ phase: 'paused', note: undefined });
        throw new UploadPaused();
      }
      this.emit({ phase: 'error', note: undefined });
      throw error;
    }
  }

  private async run(): Promise<MediaAsset> {
    const size = this.file.size;
    if (size < 1) throw new Error('The file is empty');
    if (size > MAX_UPLOAD_BYTES) throw new Error(`Files larger than ${formatBytes(MAX_UPLOAD_BYTES)} cannot be uploaded`);

    let stored = this.store.get(this.key);
    const sha256 = stored?.sha256 ?? (await this.hash());
    this.check();

    this.emit({ phase: 'starting', loaded: 0, total: size, note: undefined });
    let session: StoredUpload | null = null;
    let received: number[] = [];
    if (stored) {
      const r = await this.resumeStored(stored);
      this.check();
      if (r?.completed) {
        this.sessionId = stored.session_id;
        return this.finish(stored);
      }
      if (r) {
        session = stored;
        received = r.received;
        this.emit({ resumed: true });
      } else {
        this.store.remove(this.key);
        stored = null;
      }
    }
    if (!session) {
      const s = await this.transport.createSession({
        ...this.meta,
        mimetype: this.meta.mimetype || this.file.type,
        filename: this.file.name,
        size_bytes: size,
        sha256,
      });
      if (this.cancelled) {
        // Cancelled while the session was being created: discard it.
        await this.transport.abort(s.session_id).catch(() => undefined);
        throw new UploadCancelled();
      }
      session = { session_id: s.session_id, asset_id: s.asset_id, sha256, part_size: s.part_size, part_count: s.part_count };
      this.store.set(this.key, session);
    }
    this.sessionId = session.session_id;
    this.check();

    await this.sendParts(session, partsToSend(session.part_count, received), new Set(received));
    return this.finish(session);
  }

  private async sendParts(s: StoredUpload, parts: number[], done: Set<number>) {
    const size = this.file.size;
    const base = () => bytesOf(done, s.part_size, size);
    this.emit({ phase: 'uploading', loaded: base(), total: size, parts_done: done.size, part_count: s.part_count });
    for (const n of parts) {
      this.check();
      const { start, end } = partRange(n, s.part_size, size);
      // Read the part into memory once (≤ part_size) so retries resend the same bytes.
      const bytes = new Blob([await readSlice(this.file, start, end)]);
      this.check();
      const before = base();
      await this.retry(() => this.transport.putPart(s.session_id, n, bytes, {
        signal: this.controller.signal,
        onProgress: (sent) => this.emit({ loaded: before + Math.min(sent, end - start) }),
      }), `Part ${n}`);
      done.add(n);
      this.emit({ loaded: base(), parts_done: done.size });
    }
  }

  private async finish(s: StoredUpload): Promise<MediaAsset> {
    this.emit({ phase: 'completing', loaded: this.file.size, note: undefined });
    for (let round = 0; ; round++) {
      this.check();
      try {
        const asset = await this.retry(() => this.transport.complete(s.session_id));
        this.store.remove(this.key);
        this.emit({ phase: 'done', loaded: this.file.size });
        return asset;
      } catch (error) {
        const err = error as CodedApiError;
        if (err.code === 'PARTS_MISSING' && round < MAX_MISSING_ROUNDS) {
          const missing = missingParts(err.details, s.part_count);
          const done = new Set(partsToSend(s.part_count, missing));
          await this.sendParts(s, missing, done);
          this.emit({ phase: 'completing', loaded: this.file.size });
          continue;
        }
        if (err.code === 'CHECKSUM_MISMATCH' || err.status === 404) {
          // The session cannot finish: the file changed or the session expired. Start afresh next time.
          this.store.remove(this.key);
          if (err.code === 'CHECKSUM_MISMATCH') {
            throw Object.assign(toApiError(err, ''), {
              message: 'The uploaded file did not match its checksum (was it changed during the upload?). Choose the file again to start a new upload.',
            });
          }
        }
        throw err;
      }
    }
  }

  /** Stop now but keep the session: choosing the same file again resumes. */
  pause(): void {
    if (this.cancelled || this.paused) return;
    this.paused = true;
    this.controller.abort();
  }

  /** Stop now and discard the server-side session. */
  async cancel(): Promise<void> {
    if (this.cancelled) return;
    this.cancelled = true;
    this.controller.abort();
    this.store.remove(this.key);
    if (this.sessionId) {
      try {
        await this.transport.abort(this.sessionId);
      } catch {
        // Already complete or expired: nothing to clean up.
      }
    }
  }
}

/** details.missing_parts of a PARTS_MISSING error, validated; every part when absent. */
export function missingParts(details: unknown, count: number): number[] {
  const list = (details as { missing_parts?: unknown } | null)?.missing_parts;
  if (!Array.isArray(list)) return partsToSend(count);
  return [...new Set(list.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= count))].sort((a, b) => a - b);
}

/** "1.4 GB", "820 KB"; '—' when unknown. */
export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}
