import { describe, it, expect } from 'vitest';
import {
  missionActions, formatMoney, parseMoney, quoteBody, preflightBody, emptyPreflight, flightLogBody, emptyFlightLog, correctionForm,
  flightLogChains, findingReviewBody, transitionMessage, splitIds, eventLabel,
} from './droneLogic';
import { TRANSITIONS, type Mission, type MissionStatus } from '../../../services/droneService';

const mission = (status: MissionStatus, over: Partial<Mission> = {}) =>
  ({ status, allowed_transitions: TRANSITIONS[status], owner_consent_at: null, requested_by: 'vba-1', ...over }) as Mission;

describe('missionActions', () => {
  it('gives admins the operations step for each status', () => {
    expect(missionActions(mission('requested'), 'admin', 'adm')).toEqual(['review', 'authorize', 'cancel']);
    expect(missionActions(mission('technically_reviewed'), 'admin', 'adm')).toEqual(['quote', 'authorize', 'cancel']);
    expect(missionActions(mission('quoted'), 'admin', 'adm')).toEqual(['deposit', 'authorize', 'cancel']);
    expect(missionActions(mission('deposit_paid'), 'admin', 'adm')).toEqual(['schedule', 'authorize', 'cancel']);
    expect(missionActions(mission('scheduled'), 'admin', 'adm')).toEqual(['authorize', 'preflight', 'cancel']);
    expect(missionActions(mission('pre_flight_approved'), 'admin', 'adm')).toEqual(['start', 'cancel']);
    expect(missionActions(mission('in_progress'), 'admin', 'adm')).toEqual(['flight_log', 'upload_media', 'media_uploaded', 'cancel']);
    expect(missionActions(mission('processing'), 'admin', 'adm')).toEqual(['flight_log', 'upload_media', 'finding', 'review_complete', 'reflight', 'cancel']);
    expect(missionActions(mission('reviewed'), 'admin', 'adm')).toEqual(['flight_log', 'upload_media', 'finding', 'deliver', 'reflight', 'cancel']);
    expect(missionActions(mission('delivered'), 'admin', 'adm')).toEqual(['flight_log', 'accept', 'reflight']);
    expect(missionActions(mission('reflight_required'), 'admin', 'adm')).toEqual(['schedule', 'flight_log', 'cancel']);
    expect(missionActions(mission('accepted'), 'admin', 'adm')).toEqual(['flight_log']);
    expect(missionActions(mission('cancelled'), 'admin', 'adm')).toEqual([]);
  });

  it('hides authorize once consent is recorded', () => {
    expect(missionActions(mission('scheduled', { owner_consent_at: '2026-12-01T00:00:00Z' }), 'admin', 'adm')).not.toContain('authorize');
    expect(missionActions(mission('scheduled', { owner_consent_at: '2026-12-01T00:00:00Z' }), 'farmer', 'f')).toEqual([]);
  });

  it('lets the farm owner authorize, accept and cancel early only', () => {
    expect(missionActions(mission('requested'), 'farmer', 'f')).toEqual(['authorize', 'cancel']);
    expect(missionActions(mission('quoted'), 'farmer', 'f')).toEqual(['authorize', 'cancel']);
    expect(missionActions(mission('deposit_paid'), 'farmer', 'f')).toEqual(['authorize']);
    expect(missionActions(mission('delivered'), 'farmer', 'f')).toEqual(['accept']);
    expect(missionActions(mission('in_progress'), 'farmer', 'f')).toEqual([]);
  });

  it('lets a VBA cancel only its own early request and upload drone media', () => {
    expect(missionActions(mission('requested'), 'agent', 'vba-1')).toEqual(['cancel']);
    expect(missionActions(mission('requested'), 'agent', 'vba-2')).toEqual([]);
    expect(missionActions(mission('deposit_paid'), 'agent', 'vba-1')).toEqual([]);
    expect(missionActions(mission('in_progress'), 'agent', 'vba-2')).toEqual(['upload_media']);
    expect(missionActions(mission('delivered'), 'agent', 'vba-1')).toEqual([]);
  });

  it('follows the server allowed_transitions over the local table', () => {
    // e.g. a stale list: the server says nothing is allowed.
    expect(missionActions(mission('requested', { allowed_transitions: [] }), 'admin', 'adm')).toEqual(['authorize']);
  });
});

describe('money', () => {
  it('formats minor units; missing is a dash, never 0', () => {
    expect(formatMoney(150000, 'RWF')).toBe('150,000 RWF');
    expect(formatMoney(0, 'RWF')).toBe('0 RWF');
    expect(formatMoney(null, 'RWF')).toBe('—');
    expect(formatMoney(undefined)).toBe('—');
    expect(formatMoney(1234, 'USD')).toBe('12.34 USD');
    expect(formatMoney(5000, null)).toBe('5,000 RWF');
  });

  it('parses typed amounts to whole minor units', () => {
    expect(parseMoney('150,000')).toBe(150000);
    expect(parseMoney(' 50 000 ')).toBe(50000);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('12.5')).toBeNaN();
    expect(parseMoney('-5')).toBeNaN();
    expect(parseMoney('12.34', 'USD')).toBe(1234);
  });

  it('builds the quote body with deposit ≤ amount', () => {
    expect(quoteBody({ amount: '150000', deposit: '50000' }).body).toEqual({ amount_minor: 150000, deposit_minor: 50000, currency: 'RWF' });
    expect(quoteBody({ amount: '100', deposit: '200' }).errors.deposit).toMatch(/exceed/);
    expect(quoteBody({ amount: '', deposit: '' }).errors).toMatchObject({ amount: 'Required' });
    expect(quoteBody({ amount: '100', deposit: '0' }).body?.deposit_minor).toBe(0);
  });
});

describe('preflightBody', () => {
  it('sends every checkbox and the batteries; reports failed checks', () => {
    const r = preflightBody({ ...emptyPreflight(), privacy_check: true, battery_ids: 'B1, B2 B2', wind_ms: '4.5', notes: ' calm ' });
    expect(r.body).toEqual({
      owner_authorization_confirmed: false, privacy_check: true, airspace_check: false, weather_ok: false, equipment_ok: false,
      battery_ids: ['B1', 'B2'], weather_snapshot: { wind_ms: 4.5 }, notes: 'calm',
    });
    expect(r.failed).toHaveLength(4);
    expect(preflightBody(emptyPreflight()).errors.battery_ids).toBeDefined();
    expect(splitIds('a;b,,c ')).toEqual(['a', 'b', 'c']);
  });
});

describe('flight logs', () => {
  it('maps a new log', () => {
    const r = flightLogBody({ ...emptyFlightLog(), takeoff_at: '2026-12-01T08:00', landing_at: '2026-12-01T08:25', takeoff_latitude: '-1.95', takeoff_longitude: '30.06', battery_ids: 'B1' });
    expect(r.errors).toEqual({});
    expect(r.body).toMatchObject({ takeoff_latitude: -1.95, takeoff_longitude: 30.06, battery_ids: ['B1'] });
    expect(r.body).not.toHaveProperty('corrects_log_id');
    expect(r.body).not.toHaveProperty('landing_latitude');
  });

  it('validates times and coordinates', () => {
    expect(flightLogBody(emptyFlightLog()).errors.takeoff_at).toBe('Required');
    expect(flightLogBody({ ...emptyFlightLog(), takeoff_at: '2026-12-01T09:00', landing_at: '2026-12-01T08:00' }).errors.landing_at).toBeDefined();
    expect(flightLogBody({ ...emptyFlightLog(), takeoff_at: '2026-12-01T09:00', takeoff_latitude: '95' }).errors.takeoff_latitude).toBeDefined();
  });

  it('a correction needs a reason and points at the log it corrects', () => {
    const log = {
      id: 'L1', takeoff_at: '2026-12-01T08:00:00.000Z', landing_at: null, takeoff_latitude: -1.9, takeoff_longitude: 30, landing_latitude: null,
      landing_longitude: null, battery_ids: ['B1', 'B2'], incident_notes: null, notes: 'n',
    };
    const f = correctionForm(log);
    expect(f.corrects_log_id).toBe('L1');
    expect(f.battery_ids).toBe('B1, B2');
    expect(flightLogBody(f).errors.correction_reason).toBeDefined();
    const r = flightLogBody({ ...f, correction_reason: 'Wrong take-off time' });
    expect(r.body).toMatchObject({ corrects_log_id: 'L1', correction_reason: 'Wrong take-off time', takeoff_latitude: -1.9 });
    expect(new Date(r.body!.takeoff_at).toISOString()).toBe('2026-12-01T08:00:00.000Z');
  });

  it('groups corrections under the current version', () => {
    const logs = [
      { id: 'a', corrects_log_id: null, is_current: false },
      { id: 'b', corrects_log_id: 'a', is_current: false },
      { id: 'c', corrects_log_id: 'b', is_current: true },
      { id: 'd', corrects_log_id: null, is_current: true },
    ];
    expect(flightLogChains(logs).map((c) => c.map((l) => l.id))).toEqual([['c', 'b', 'a'], ['d']]);
  });
});

describe('findings and messages', () => {
  it('builds a finding review body', () => {
    expect(findingReviewBody({ decision: 'approved', follow_up_type: '', note: '', create_work_order: false }).errors.follow_up_type).toBeDefined();
    expect(findingReviewBody({ decision: 'approved', follow_up_type: 'observation', note: '', create_work_order: true }).errors.create_work_order).toBeDefined();
    expect(findingReviewBody({ decision: 'approved', follow_up_type: 'pest_case', note: ' check row 4 ', create_work_order: true }).body)
      .toEqual({ decision: 'approved', follow_up_type: 'pest_case', note: 'check row 4', create_work_order: true });
    expect(findingReviewBody({ decision: 'rejected', follow_up_type: '', note: '', create_work_order: false }).body).toEqual({ decision: 'rejected' });
  });

  it('explains a 409 transition error with what is allowed now', () => {
    const m = transitionMessage({ message: 'A mission that is quoted cannot move to scheduled', current_status: 'quoted', allowed: ['deposit_paid', 'cancelled'] });
    expect(m).toMatch(/now "Quoted"/);
    expect(m).toMatch(/Deposit paid, Cancelled/);
    expect(transitionMessage({ message: 'Owner consent is already recorded' })).toBe('Owner consent is already recorded');
    expect(eventLabel('authorize', { on_behalf: true })).toMatch(/admin/);
  });
});
