/// <reference types="node" />
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import {
  ResumableUpload, UploadCancelled, UploadPaused, memoryUploadStore, partRange, partCount, partsToSend, bytesOf, missingParts, isRetryable, withRetry,
  uploadKey, formatBytes,
  type MediaAsset, type UploadFile, type UploadMeta, type UploadProgress, type UploadSessionCreate, type UploadSessionStatus, type UploadTransport,
} from './mediaService';
import { Sha256, sha256Blob, toHex } from '../utils/sha256';
import type { CodedApiError } from './apiCall';

const nodeSha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const bytes = (n: number, seed = 7) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 0xff);

/** A File-like blob: name + lastModified. */
const fileOf = (data: Uint8Array, name = 'clip.mp4', type = 'video/mp4'): UploadFile =>
  Object.assign(new Blob([data], { type }), { name, lastModified: 1700000000000 });

const META: UploadMeta = { farm_id: 'farm-1', kind: 'video', capture_start: '2026-12-01T08:00:00.000Z', source_type: 'drone', mission_id: 'm-1' };

const apiError = (status: number | undefined, code?: string, details?: unknown): CodedApiError =>
  Object.assign(new Error(code || `HTTP ${status}`), { status, code, details });

const asset = (id: string) => ({ id, processing_status: 'processing' }) as unknown as MediaAsset;

/** In-memory server for the upload-session API. */
function fakeServer(partSize: number) {
  const sessions = new Map<string, { body: UploadSessionCreate; parts: Map<number, Uint8Array>; status: UploadSessionStatus['status'] }>();
  let seq = 0;
  const calls: string[] = [];
  const t: UploadTransport & { calls: string[]; sessions: typeof sessions; failPut?: (n: number, attempt: number) => unknown; attempts: Map<number, number>; dropOnComplete?: number[] } = {
    calls,
    sessions,
    attempts: new Map(),
    async createSession(body) {
      calls.push('create');
      const id = `s${++seq}`;
      sessions.set(id, { body, parts: new Map(), status: 'uploading' });
      return { session_id: id, asset_id: `a${seq}`, part_size: partSize, part_count: partCount(body.size_bytes, partSize), expires_at: '2026-12-09T00:00:00Z' };
    },
    async getSession(id) {
      calls.push(`get:${id}`);
      const s = sessions.get(id);
      if (!s || s.status === 'aborted') throw apiError(404);
      return {
        session_id: id, asset_id: `a${id.slice(1)}`, status: s.status, received_parts: [...s.parts.keys()].sort((a, b) => a - b),
        bytes_received: 0, size_bytes: s.body.size_bytes, part_size: partSize, part_count: partCount(s.body.size_bytes, partSize),
        expires_at: '', completed_at: null, error: null,
      };
    },
    async putPart(id, n, data, { onProgress }) {
      const a = (t.attempts.get(n) ?? 0) + 1;
      t.attempts.set(n, a);
      calls.push(`put:${n}`);
      const fail = t.failPut?.(n, a);
      if (fail) throw fail;
      const s = sessions.get(id)!;
      const buf = new Uint8Array(await data.arrayBuffer());
      const count = partCount(s.body.size_bytes, partSize);
      const expected = n < count ? partSize : s.body.size_bytes - (count - 1) * partSize;
      if (buf.length !== expected) throw apiError(422, 'PART_SIZE_MISMATCH');
      s.parts.set(n, buf);
      onProgress?.(buf.length);
    },
    async complete(id) {
      calls.push('complete');
      const s = sessions.get(id)!;
      if (t.dropOnComplete?.length) {
        const drop = t.dropOnComplete;
        t.dropOnComplete = undefined;
        drop.forEach((n) => s.parts.delete(n));
        throw apiError(409, 'PARTS_MISSING', { missing_parts: drop });
      }
      const count = partCount(s.body.size_bytes, partSize);
      const missing = partsToSend(count, s.parts.keys());
      if (missing.length) throw apiError(409, 'PARTS_MISSING', { missing_parts: missing });
      const all = new Uint8Array(s.body.size_bytes);
      for (let n = 1; n <= count; n++) all.set(s.parts.get(n)!, (n - 1) * partSize);
      if (nodeSha(all) !== s.body.sha256) {
        s.status = 'failed';
        throw apiError(422, 'CHECKSUM_MISMATCH');
      }
      s.status = 'completed';
      return asset(`a${id.slice(1)}`);
    },
    async abort(id) {
      calls.push(`abort:${id}`);
      const s = sessions.get(id);
      if (s) s.status = 'aborted';
    },
  };
  return t;
}

const noSleep = () => Promise.resolve();

describe('sha256', () => {
  it('matches the FIPS test vectors', () => {
    expect(new Sha256().update(new Uint8Array()).hex()).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(new Sha256().update(new TextEncoder().encode('abc')).hex()).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(new Sha256().update(new TextEncoder().encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).hex())
      .toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });

  it('gives the same lowercase hex however the input is split', () => {
    for (const n of [55, 56, 63, 64, 65, 119, 120, 1000, 4097]) {
      const data = bytes(n);
      const h = new Sha256();
      for (let i = 0; i < n; i += 13) h.update(data.subarray(i, i + 13));
      const hex = h.hex();
      expect(hex).toBe(nodeSha(data));
      expect(hex).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('hashes a Blob chunk by chunk with progress', async () => {
    const data = bytes(10_000);
    const seen: number[] = [];
    expect(await sha256Blob(new Blob([data]), { chunkSize: 4096, onProgress: (n) => seen.push(n) })).toBe(nodeSha(data));
    expect(seen).toEqual([4096, 8192, 10_000]);
    expect(toHex(Uint8Array.from([0, 15, 255]))).toBe('000fff');
  });
});

describe('part slicing', () => {
  it('cuts exactly part_size parts, the last one the remainder', () => {
    expect(partCount(25, 10)).toBe(3);
    expect(partCount(20, 10)).toBe(2);
    expect(partCount(1, 10)).toBe(1);
    expect(partRange(1, 10, 25)).toEqual({ start: 0, end: 10 });
    expect(partRange(2, 10, 25)).toEqual({ start: 10, end: 20 });
    expect(partRange(3, 10, 25)).toEqual({ start: 20, end: 25 });
    expect(partRange(2, 10, 20)).toEqual({ start: 10, end: 20 });
  });

  it('skips received parts and counts their bytes', () => {
    expect(partsToSend(5, [1, 3])).toEqual([2, 4, 5]);
    expect(partsToSend(3)).toEqual([1, 2, 3]);
    expect(partsToSend(3, [1, 2, 3])).toEqual([]);
    expect(bytesOf([1, 3], 10, 25)).toBe(15);
  });

  it('reads missing_parts defensively', () => {
    expect(missingParts({ missing_parts: [3, 1, 3, 9, 0, 'x'] }, 5)).toEqual([1, 3]);
    expect(missingParts(undefined, 3)).toEqual([1, 2, 3]);
  });

  it('formats sizes, never inventing a value', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(4 * 1024 ** 3)).toBe('4.0 GB');
    expect(formatBytes(null)).toBe('—');
  });
});

describe('withRetry', () => {
  it('retries network and 5xx errors, not 4xx', async () => {
    expect(isRetryable(apiError(undefined))).toBe(true);
    expect(isRetryable(apiError(503))).toBe(true);
    expect(isRetryable(apiError(429))).toBe(true);
    expect(isRetryable(apiError(422))).toBe(false);
    expect(isRetryable(apiError(404))).toBe(false);

    let n = 0;
    const delays: number[] = [];
    const r = await withRetry(async () => { if (++n < 3) throw apiError(502); return 'ok'; },
      { retries: 4, delayMs: (a) => a * 100, sleep: async (ms) => { delays.push(ms); } });
    expect(r).toBe('ok');
    expect(delays).toEqual([100, 200]);

    let m = 0;
    await expect(withRetry(async () => { m++; throw apiError(400); }, { retries: 4, delayMs: () => 0, sleep: noSleep })).rejects.toThrow();
    expect(m).toBe(1);

    let k = 0;
    await expect(withRetry(async () => { k++; throw apiError(500); }, { retries: 2, delayMs: () => 0, sleep: noSleep })).rejects.toThrow();
    expect(k).toBe(3);
  });
});

describe('ResumableUpload', () => {
  it('hashes, creates a session with lowercase sha256 and uploads every part', async () => {
    const data = bytes(25);
    const server = fakeServer(10);
    const progress: UploadProgress[] = [];
    const up = new ResumableUpload(fileOf(data), META, { transport: server, store: memoryUploadStore(), sleep: noSleep, onProgress: (p) => progress.push(p) });
    const a = await up.start();
    expect(a.id).toBe('a1');
    const s = server.sessions.get('s1')!;
    expect(s.body).toMatchObject({ farm_id: 'farm-1', kind: 'video', mimetype: 'video/mp4', filename: 'clip.mp4', size_bytes: 25, sha256: nodeSha(data), source_type: 'drone', mission_id: 'm-1' });
    expect(server.calls).toEqual(['create', 'put:1', 'put:2', 'put:3', 'complete']);
    expect(progress.map((p) => p.phase)).toContain('hashing');
    expect(progress.at(-1)).toMatchObject({ phase: 'done', loaded: 25, total: 25 });
    const uploading = progress.filter((p) => p.phase === 'uploading').map((p) => p.loaded);
    expect(uploading).toEqual([...uploading].sort((x, y) => x - y));
  });

  it('resumes a stored session, skipping the parts the server already has', async () => {
    const data = bytes(35);
    const file = fileOf(data);
    const server = fakeServer(10);
    const store = memoryUploadStore();
    // First attempt dies on part 3 (non-retryable so it stops at once).
    server.failPut = (n) => (n === 3 ? apiError(400, 'BOOM') : undefined);
    await expect(new ResumableUpload(file, META, { transport: server, store, sleep: noSleep }).start()).rejects.toThrow();
    expect(store.get(uploadKey(file, META))).toMatchObject({ session_id: 's1', sha256: nodeSha(data) });

    server.failPut = undefined;
    server.calls.length = 0;
    const hash = vi.fn();
    const progress: UploadProgress[] = [];
    const a = await new ResumableUpload(file, META, { transport: server, store, sleep: noSleep, hash, onProgress: (p) => progress.push(p) }).start();
    expect(a.id).toBe('a1');
    expect(hash).not.toHaveBeenCalled(); // checksum reused from the stored upload
    expect(server.calls).toEqual(['get:s1', 'put:3', 'put:4', 'complete']);
    expect(progress.some((p) => p.resumed)).toBe(true);
    expect(store.get(uploadKey(file, META))).toBeNull();
  });

  it('starts a new session when the stored one is gone (404)', async () => {
    const data = bytes(12);
    const file = fileOf(data);
    const server = fakeServer(10);
    const store = memoryUploadStore();
    store.set(uploadKey(file, META), { session_id: 'gone', asset_id: 'x', sha256: nodeSha(data), part_size: 10, part_count: 2 });
    await new ResumableUpload(file, META, { transport: server, store, sleep: noSleep }).start();
    expect(server.calls).toEqual(['get:gone', 'create', 'put:1', 'put:2', 'complete']);
  });

  it('retries a failing part with back-off and reports it', async () => {
    const server = fakeServer(10);
    server.failPut = (n, attempt) => (n === 2 && attempt <= 2 ? apiError(undefined) : undefined);
    const notes: string[] = [];
    const delays: number[] = [];
    await new ResumableUpload(fileOf(bytes(25)), META, {
      transport: server, store: memoryUploadStore(), sleep: async (ms) => { delays.push(ms); }, retryDelayMs: (a) => a * 10,
      onProgress: (p) => { if (p.note) notes.push(p.note); },
    }).start();
    expect(server.attempts.get(2)).toBe(3);
    expect(delays).toEqual([10, 20]);
    expect(notes[0]).toMatch(/Part 2 failed, retrying/);
  });

  it('gives up after the retry limit', async () => {
    const server = fakeServer(10);
    server.failPut = () => apiError(503);
    await expect(new ResumableUpload(fileOf(bytes(5)), META, { transport: server, store: memoryUploadStore(), sleep: noSleep, retries: 2 }).start())
      .rejects.toMatchObject({ status: 503 });
    expect(server.attempts.get(1)).toBe(3);
  });

  it('re-sends the parts complete reports missing, then completes', async () => {
    const server = fakeServer(10);
    server.dropOnComplete = [2];
    const a = await new ResumableUpload(fileOf(bytes(25)), META, { transport: server, store: memoryUploadStore(), sleep: noSleep }).start();
    expect(a.id).toBe('a1');
    expect(server.calls).toEqual(['create', 'put:1', 'put:2', 'put:3', 'complete', 'put:2', 'complete']);
  });

  it('forgets the session on a checksum mismatch so the next try starts over', async () => {
    const file = fileOf(bytes(15));
    const server = fakeServer(10);
    const store = memoryUploadStore();
    const up = new ResumableUpload(file, META, { transport: server, store, sleep: noSleep, hash: async () => 'A'.repeat(64) });
    await expect(up.start()).rejects.toThrow(/checksum/i);
    expect(server.sessions.get('s1')!.body.sha256).toBe('a'.repeat(64));
    expect(store.get(uploadKey(file, META))).toBeNull();
  });

  it('cancel stops the upload and deletes the session', async () => {
    const server = fakeServer(10);
    const store = memoryUploadStore();
    const file = fileOf(bytes(35));
    let up: ResumableUpload | null = null;
    const origPut = server.putPart.bind(server);
    server.putPart = async (id, n, data, o) => {
      if (n === 2) await up!.cancel();
      return origPut(id, n, data, o);
    };
    up = new ResumableUpload(file, META, { transport: server, store, sleep: noSleep });
    await expect(up.start()).rejects.toBeInstanceOf(UploadCancelled);
    expect(server.calls).toContain('abort:s1');
    expect(server.calls).not.toContain('complete');
    expect(store.get(uploadKey(file, META))).toBeNull();
  });

  it('pause keeps the session so the same file resumes', async () => {
    const server = fakeServer(10);
    const store = memoryUploadStore();
    const file = fileOf(bytes(35));
    let up: ResumableUpload | null = null;
    const origPut = server.putPart.bind(server);
    server.putPart = async (id, n, data, o) => {
      await origPut(id, n, data, o);
      if (n === 2) up!.pause();
    };
    up = new ResumableUpload(file, META, { transport: server, store, sleep: noSleep });
    await expect(up.start()).rejects.toBeInstanceOf(UploadPaused);
    expect(server.calls).not.toContain('abort:s1');
    expect(store.get(uploadKey(file, META))?.session_id).toBe('s1');

    server.putPart = origPut;
    server.calls.length = 0;
    await new ResumableUpload(file, META, { transport: server, store, sleep: noSleep }).start();
    expect(server.calls).toEqual(['get:s1', 'put:3', 'put:4', 'complete']);
  });

  it('refuses empty files', async () => {
    await expect(new ResumableUpload(fileOf(new Uint8Array()), META, { transport: fakeServer(10), store: memoryUploadStore() }).start()).rejects.toThrow(/empty/);
  });
});
