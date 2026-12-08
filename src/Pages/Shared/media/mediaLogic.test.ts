import { describe, it, expect } from 'vitest';
import {
  secretBody, emptySecretForm, secretState, reviewLabel, REVIEW_LABEL, eventTitle, formatConfidence, canReviewEvent, reviewBody,
  quarantineReason, viewVariant, formatDuration, kindOfMime, mimeOf, canUpload, canSeeSecurity, viewableSources, UPLOAD_SOURCES,
  type SecretForm,
} from './mediaLogic';
import type { MediaAsset } from '../../../services/mediaService';

const form = (over: Partial<SecretForm>): SecretForm => ({ ...emptySecretForm(), ...over });

describe('credential form → request body', () => {
  it('keep sends nothing (stored secrets stay as they are)', () => {
    const { body, errors } = secretBody(form({ stream_url: 'rtsp://typed-but-kept', username: 'u', password: 'p' }));
    expect(errors).toEqual({});
    expect(body).toEqual({});
    expect(body).not.toHaveProperty('stream_url');
    expect(body).not.toHaveProperty('username');
  });

  it('set sends the new values', () => {
    const { body, errors } = secretBody(form({ url_mode: 'set', stream_url: ' rtsp://192.168.1.20:554/stream1 ', cred_mode: 'set', username: ' admin ', password: ' s3cret ' }));
    expect(errors).toEqual({});
    expect(body).toEqual({ stream_url: 'rtsp://192.168.1.20:554/stream1', username: 'admin', password: ' s3cret ' });
  });

  it('clear sends null (both username and password together)', () => {
    expect(secretBody(form({ url_mode: 'clear', cred_mode: 'clear' })).body).toEqual({ stream_url: null, username: null, password: null });
  });

  it('validates set values', () => {
    expect(secretBody(form({ url_mode: 'set', stream_url: '' })).errors.stream_url).toBeDefined();
    expect(secretBody(form({ url_mode: 'set', stream_url: '192.168.1.20/stream' })).errors.stream_url).toMatch(/URL/);
    const r = secretBody(form({ cred_mode: 'set', username: 'admin', password: '' }));
    expect(r.errors.password).toBeDefined();
    expect(r.body).not.toHaveProperty('username');
  });

  it('never shows a stored value', () => {
    expect(secretState(true)).toBe('Set (hidden)');
    expect(secretState(false)).toBe('Not set');
  });
});

describe('security event wording', () => {
  it('labels a detection as suggested, never as confirmed', () => {
    expect(reviewLabel('suggested').label).toBe('Suggested event');
    expect(reviewLabel('suggested').label).not.toMatch(/confirm/i);
    expect(reviewLabel('confirmed').label).toBe('Confirmed event');
    expect(reviewLabel('escalated').label).toBe('Escalated event');
    expect(reviewLabel('dismissed').label).toBe('Dismissed');
    // Unknown or missing status falls back to the cautious wording.
    expect(reviewLabel(undefined)).toBe(REVIEW_LABEL.suggested);
    expect(reviewLabel('weird')).toBe(REVIEW_LABEL.suggested);
  });

  it('titles a suggested event as possible, with confidence when known', () => {
    expect(eventTitle({ event_type: 'person', review_status: 'suggested', confidence: 0.823 })).toBe('Possible person (82 % confidence)');
    expect(eventTitle({ event_type: 'vehicle', review_status: 'suggested', confidence: null })).toBe('Possible vehicle');
    expect(eventTitle({ event_type: 'person', review_status: 'confirmed', confidence: 0.9 })).toBe('Person');
    expect(formatConfidence(null)).toBeNull();
    expect(formatConfidence(0)).toBe('0 %');
  });

  it('only suggested events can be reviewed, only by admin or the farm owner', () => {
    expect(canReviewEvent('farmer', { review_status: 'suggested' })).toBe(true);
    expect(canReviewEvent('admin', { review_status: 'suggested' })).toBe(true);
    expect(canReviewEvent('agent', { review_status: 'suggested' })).toBe(false);
    expect(canReviewEvent('admin', { review_status: 'confirmed' })).toBe(false);
  });

  it('builds the review body', () => {
    expect(reviewBody({ decision: '', resolution: '', create_work_order: false }).errors).toMatchObject({ decision: expect.any(String), resolution: expect.any(String) });
    expect(reviewBody({ decision: 'dismissed', resolution: 'Goat', create_work_order: true }).errors.create_work_order).toBeDefined();
    expect(reviewBody({ decision: 'escalated', resolution: ' Gate forced ', create_work_order: true }).body)
      .toEqual({ decision: 'escalated', resolution: 'Gate forced', create_work_order: true });
    expect(reviewBody({ decision: 'confirmed', resolution: 'ok', create_work_order: false }).body).toEqual({ decision: 'confirmed', resolution: 'ok' });
  });
});

describe('roles', () => {
  it('mirrors the upload rules of the API', () => {
    expect(UPLOAD_SOURCES.farmer).toEqual(['manual']);
    expect(canUpload('agent', 'drone')).toBe(true);
    expect(canUpload('agent', 'camera')).toBe(false);
    expect(canUpload('admin', 'nvr')).toBe(true);
  });
  it('keeps agents away from security footage', () => {
    expect(canSeeSecurity('agent')).toBe(false);
    expect(viewableSources('agent')).toEqual(['manual', 'drone']);
    expect(viewableSources('farmer')).toContain('camera');
  });
});

describe('media display', () => {
  const a = (over: Partial<MediaAsset>) => ({ kind: 'video', available_variants: [], processing_status: 'ready', processing_error: null, ...over }) as MediaAsset;

  it('explains quarantine', () => {
    expect(quarantineReason(a({ processing_status: 'quarantined', processing_error: { reason: 'checksum_mismatch' } }))).toMatch(/checksum/);
    expect(quarantineReason(a({ processing_status: 'quarantined', processing_error: { reason: 'odd_thing' } }))).toBe('odd thing');
    expect(quarantineReason(a({ processing_status: 'quarantined' }))).toBe('No reason was recorded');
    expect(quarantineReason(a({ processing_status: 'ready' }))).toBeNull();
  });

  it('picks the variant to view', () => {
    expect(viewVariant(a({ available_variants: ['thumbnail', 'playback', 'original'] }), 'farmer')).toBe('playback');
    expect(viewVariant(a({ kind: 'image', available_variants: ['low', 'original'] }), 'farmer')).toBe('low');
    expect(viewVariant(a({ processing_status: 'processing', available_variants: ['original'] }), 'agent')).toBe('original');
    expect(viewVariant(a({ processing_status: 'quarantined', available_variants: ['original'] }), 'farmer')).toBeNull();
    expect(viewVariant(a({ processing_status: 'quarantined', available_variants: [] }), 'admin')).toBe('original');
    expect(viewVariant(a({ processing_status: 'quarantined', available_variants: [] }), 'farmer')).toBeNull();
    expect(viewVariant(a({ processing_status: 'retention_deleted', available_variants: ['original'] }), 'admin')).toBeNull();
  });

  it('formats duration, never 0:00 for unknown', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(252)).toBe('4:12');
    expect(formatDuration(3909)).toBe('1:05:09');
  });

  it('detects kind and mimetype', () => {
    expect(kindOfMime('video/mp4')).toBe('video');
    expect(kindOfMime('image/jpeg')).toBe('image');
    expect(kindOfMime('application/pdf')).toBeNull();
    expect(mimeOf({ type: '', name: 'DJI_0001.MP4' })).toBe('video/mp4');
    expect(mimeOf({ type: 'image/PNG', name: 'x' })).toBe('image/png');
  });
});
