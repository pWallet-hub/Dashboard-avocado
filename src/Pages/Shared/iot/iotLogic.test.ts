import { describe, it, expect } from 'vitest';
import {
  calibrationBody, emptyCalibrationForm, previewGainOffset, calibrationMarker, isUncalibrated, rawValueNote, deviceCalibrationSummary,
  formatPacketLoss, packetLossTone, maintenanceBody, ruleBody, emptyRuleForm, ruleToForm, groupRules, ruleCondition,
  canAcknowledge, canCreateWorkOrder, canSeeRules, canEditRules,
  type CalibrationForm, type RuleForm,
} from './iotLogic';
import { toRows } from './chartRows';
import type { AlertRule, Device, LatestReading } from '../../../services/iotService';

const cal = (over: Partial<CalibrationForm>): CalibrationForm => ({ ...emptyCalibrationForm('soil_vwc'), reference_method: 'gravimetric_sample', ...over });
const NOW = new Date('2026-12-08T10:00:00Z');

describe('calibrationBody', () => {
  it('maps a single reference point', () => {
    const { body, errors } = calibrationBody(cal({ mode: 'single', reference_value: '0.31', raw_at_reference: '0.27' }), NOW);
    expect(errors).toEqual({});
    expect(body).toEqual({ metric: 'soil_vwc', probe: '', reference_method: 'gravimetric_sample', reference_value: 0.31, raw_at_reference: 0.27 });
  });

  it('maps gain/offset; offset optional, gain 0 refused', () => {
    expect(calibrationBody(cal({ mode: 'gain', gain: '1.05' }), NOW).body).toMatchObject({ gain: 1.05 });
    expect(calibrationBody(cal({ mode: 'gain', gain: '1.05' }), NOW).body).not.toHaveProperty('offset');
    expect(calibrationBody(cal({ mode: 'gain', gain: '2', offset: '-0.5' }), NOW).body).toMatchObject({ gain: 2, offset: -0.5 });
    expect(calibrationBody(cal({ mode: 'gain', gain: '0' }), NOW).errors.gain).toMatch(/0/);
    expect(calibrationBody(cal({ mode: 'gain', gain: '' }), NOW).errors.gain).toBe('Required');
  });

  it('sends exactly one style of values', () => {
    const { body } = calibrationBody(cal({ mode: 'two_point', gain: '3', reference_value: '1', raw_at_reference: '1', ref1: '0.1', raw1: '0.12', ref2: '0.4', raw2: '0.38' }), NOW);
    expect(body).toMatchObject({ points: [{ reference: 0.1, raw: 0.12 }, { reference: 0.4, raw: 0.38 }] });
    expect(body).not.toHaveProperty('gain');
    expect(body).not.toHaveProperty('reference_value');
  });

  it('rejects two points with equal raw values or equal references', () => {
    expect(calibrationBody(cal({ mode: 'two_point', ref1: '1', raw1: '2', ref2: '3', raw2: '2' }), NOW).errors.raw2).toBeDefined();
    expect(calibrationBody(cal({ mode: 'two_point', ref1: '1', raw1: '2', ref2: '1', raw2: '3' }), NOW).errors.ref2).toBeDefined();
  });

  it('refuses health metrics, a missing method, bad probes and non-numbers', () => {
    const r = calibrationBody(cal({ metric: 'battery_mv', reference_method: '', probe: 'a b', mode: 'single', reference_value: 'x', raw_at_reference: '1' }), NOW);
    expect(Object.keys(r.errors).sort()).toEqual(['metric', 'probe', 'reference_method', 'reference_value']);
    expect(r.body).toBeNull();
    expect(calibrationBody(cal({ reference_method: 'x'.repeat(61), reference_value: '1', raw_at_reference: '1' }), NOW).errors.reference_method).toBeDefined();
  });

  it('requires expires_at after valid_from (or after now)', () => {
    const base = { mode: 'single' as const, reference_value: '1', raw_at_reference: '1' };
    expect(calibrationBody(cal({ ...base, valid_from: '2026-12-10T00:00', expires_at: '2026-12-09T00:00' }), NOW).errors.expires_at).toBeDefined();
    expect(calibrationBody(cal({ ...base, expires_at: '2020-01-01T00:00' }), NOW).errors.expires_at).toBeDefined();
    const ok = calibrationBody(cal({ ...base, valid_from: '2026-12-01T00:00', expires_at: '2027-12-01T00:00', notes: ' lab ' }), NOW).body!;
    expect(ok.valid_from).toBe(new Date('2026-12-01T00:00').toISOString());
    expect(ok.expires_at).toBe(new Date('2027-12-01T00:00').toISOString());
    expect(ok.notes).toBe('lab');
  });

  it('previews the gain/offset the API will compute', () => {
    expect(previewGainOffset(cal({ mode: 'single', reference_value: '0.31', raw_at_reference: '0.27' }))).toEqual({ gain: 1, offset: 0.04 });
    expect(previewGainOffset(cal({ mode: 'two_point', ref1: '0', raw1: '1', ref2: '10', raw2: '6' }))).toEqual({ gain: 2, offset: -2 });
    expect(previewGainOffset(cal({ mode: 'two_point', ref1: '0', raw1: '1', ref2: '10', raw2: '1' }))).toBeNull();
    expect(previewGainOffset(cal({ mode: 'gain', gain: '' }))).toBeNull();
  });
});

describe('calibration markers', () => {
  it('marks uncalibrated and expired values, not calibrated or health ones', () => {
    expect(calibrationMarker('missing')?.label).toBe('Uncalibrated');
    expect(calibrationMarker('expired')?.label).toBe('Calibration expired');
    expect(calibrationMarker('pending')?.label).toBe('Calibration pending');
    expect(calibrationMarker('applied')).toBeNull();
    expect(calibrationMarker('not_required')).toBeNull();
    expect(calibrationMarker(undefined)).toBeNull();
    expect(isUncalibrated('expired')).toBe(true);
    expect(isUncalibrated('applied')).toBe(false);
  });

  it('shows the raw value only beside a calibrated value that differs', () => {
    expect(rawValueNote('soil_vwc', '0.31', '0.27', 'applied')).toBe('raw 27.0 %');
    expect(rawValueNote('soil_vwc', '0.27', '0.27', 'applied')).toBeNull();
    expect(rawValueNote('soil_vwc', '0.27', '0.27', 'missing')).toBeNull();
    expect(rawValueNote('soil_vwc', '0.27', undefined, 'applied')).toBeNull();
  });

  const reading = (metric: string, calibration_status: LatestReading['calibration_status']): LatestReading =>
    ({ metric, probe: '', value: '1', raw_value: '1', calibration_status, unit: '', observed_at: '', received_at: '', quality_flags: [] });
  const dev = (latest: LatestReading[], over: Partial<Device> = {}) =>
    ({ latest, calibration: [], calibration_waived_reason: null, ...over }) as Pick<Device, 'latest' | 'calibration' | 'calibration_waived_reason'>;

  it('summarises a device by its worst current reading, ignoring health metrics', () => {
    expect(deviceCalibrationSummary(dev([reading('soil_vwc', 'applied'), reading('soil_temp', 'expired')])).label).toBe('Expired');
    expect(deviceCalibrationSummary(dev([reading('soil_vwc', 'missing')])).label).toBe('Uncalibrated');
    expect(deviceCalibrationSummary(dev([reading('soil_vwc', 'missing')], { calibration_waived_reason: 'factory' })).label).toBe('Waived');
    expect(deviceCalibrationSummary(dev([reading('soil_vwc', 'applied'), reading('battery_mv', 'not_required')])).label).toBe('Calibrated');
    expect(deviceCalibrationSummary(dev([reading('battery_mv', 'not_required')])).label).toBe('None');
    expect(deviceCalibrationSummary(dev([])).label).toBe('None');
  });
});

describe('packet loss', () => {
  it('shows unknown as a dash, never 0', () => {
    expect(formatPacketLoss(null)).toBe('—');
    expect(formatPacketLoss(undefined)).toBe('—');
    expect(formatPacketLoss(0)).toBe('0.0 %');
    expect(formatPacketLoss(12.34)).toBe('12.3 %');
    expect(packetLossTone(null)).toBe('slate');
    expect(packetLossTone(2)).toBe('brand');
    expect(packetLossTone(8)).toBe('amber');
    expect(packetLossTone(25)).toBe('rose');
  });
});

describe('maintenanceBody', () => {
  const base = { target: 'd:dev-1', type: 'inspection' as const, finding: 'Enclosure wet', action_taken: '', performed_at: '2026-12-08T08:00', next_action_at: '' };
  it('maps a device entry', () => {
    const { body } = maintenanceBody(base, new Date('2026-12-08T12:00'));
    expect(body).toEqual({ device_id: 'dev-1', type: 'inspection', finding: 'Enclosure wet', performed_at: new Date('2026-12-08T08:00').toISOString() });
  });
  it('maps a gateway entry with next action', () => {
    const { body } = maintenanceBody({ ...base, target: 'g:gw-1', next_action_at: '2027-01-01T00:00', action_taken: 'dried' }, new Date('2026-12-08T12:00'));
    expect(body).toMatchObject({ gateway_id: 'gw-1', action_taken: 'dried' });
    expect(body).not.toHaveProperty('device_id');
  });
  it('requires hardware, a finding and a past date', () => {
    const { errors } = maintenanceBody({ ...base, target: '', finding: ' ', performed_at: '2026-12-09T08:00' }, new Date('2026-12-08T12:00'));
    expect(Object.keys(errors).sort()).toEqual(['finding', 'performed_at', 'target']);
    expect(maintenanceBody({ ...base, performed_at: '' }).errors.performed_at).toBeDefined();
  });
});

describe('ruleBody', () => {
  const form = (over: Partial<RuleForm>): RuleForm => ({ ...emptyRuleForm(), title: 'Soil too dry', threshold: '0.2', ...over });

  it('maps a below rule', () => {
    const { body, errors } = ruleBody(form({ rule_key: 'soil-dry' }), true);
    expect(errors).toEqual({});
    expect(body).toEqual({
      rule_key: 'soil-dry', farm_id: null, device_type: null, metric: 'soil_vwc', probe: null, rule_type: 'below', threshold: 0.2,
      consecutive: 2, window_hours: null, priority: 'P2', title: 'Soil too dry', description: null,
    });
  });

  it('requires a threshold for below/above and refuses health metrics there', () => {
    expect(ruleBody(form({ rule_type: 'above', threshold: '' }), true).errors.threshold).toBeDefined();
    expect(ruleBody(form({ metric: 'rssi_dbm' }), true).errors.metric).toBeDefined();
  });

  it('flatline sends no threshold even if one was typed', () => {
    const { body } = ruleBody(form({ rule_type: 'flatline', threshold: '5', window_hours: '6' }), true);
    expect(body).toMatchObject({ threshold: null, window_hours: 6 });
  });

  it('battery_runout needs battery_mv and a sane floor (or none)', () => {
    expect(ruleBody(form({ rule_type: 'battery_runout', threshold: '' }), true).errors.metric).toBeDefined();
    expect(ruleBody(form({ rule_type: 'battery_runout', metric: 'battery_mv', threshold: '30000' }), true).errors.threshold).toBeDefined();
    expect(ruleBody(form({ rule_type: 'battery_runout', metric: 'battery_mv', threshold: '', window_hours: '72' }), true).body)
      .toMatchObject({ metric: 'battery_mv', threshold: null, window_hours: 72 });
  });

  it('validates key, counts, title and never sends rule_key on edit', () => {
    const r = ruleBody(form({ rule_key: 'Bad Key', consecutive: '0', window_hours: '1000', title: '' }), true);
    expect(Object.keys(r.errors).sort()).toEqual(['consecutive', 'rule_key', 'title', 'window_hours']);
    expect(ruleBody(form({ rule_key: 'soil-dry' }), false).body).not.toHaveProperty('rule_key');
  });

  const rule = (over: Partial<AlertRule>): AlertRule => ({
    id: 'r', rule_key: 'k', version: 1, status: 'active', farm_id: null, farm_name: null, device_type: null, metric: 'soil_vwc', probe: null,
    rule_type: 'below', threshold: '0.200000', consecutive: 2, window_hours: null, priority: 'P2', title: 'Dry', description: null,
    approved_by: null, approved_at: null, created_by: 'u', created_at: '', updated_at: '', ...over,
  });

  it('round-trips a stored rule through the form', () => {
    expect(ruleBody(ruleToForm(rule({})), false).body).toMatchObject({ threshold: 0.2, metric: 'soil_vwc', consecutive: 2 });
  });

  it('describes and groups rules by key with active first', () => {
    expect(ruleCondition(rule({}))).toBe('Soil moisture below 20.0 % for 2 readings in a row');
    const fams = groupRules([
      rule({ id: 'a1', rule_key: 'a', version: 1, status: 'retired', title: 'A' }),
      rule({ id: 'b1', rule_key: 'b', version: 1, status: 'active', title: 'B' }),
      rule({ id: 'b2', rule_key: 'b', version: 2, status: 'draft', title: 'B2' }),
    ]);
    expect(fams.map((f) => f.rule_key)).toEqual(['b', 'a']);
    expect(fams[0].versions.map((v) => v.version)).toEqual([2, 1]);
    expect(fams[0].draft?.id).toBe('b2');
    expect(fams[0].title).toBe('B');
  });
});

describe('role visibility', () => {
  it('matches the API', () => {
    expect([canAcknowledge('admin'), canAcknowledge('farmer'), canAcknowledge('agent')]).toEqual([true, true, false]);
    expect([canCreateWorkOrder('admin'), canCreateWorkOrder('agent'), canCreateWorkOrder('farmer')]).toEqual([true, true, false]);
    expect([canSeeRules('agent'), canSeeRules('farmer'), canEditRules('agent'), canEditRules('admin')]).toEqual([true, false, false, true]);
  });
});

describe('toRows calibration', () => {
  const t = (min: number) => new Date(Date.UTC(2026, 11, 7, 6, 0) + min * 60000).toISOString();
  it('marks raw readings that are not calibrated and keeps the raw value', () => {
    const rows = toRows([
      { t: t(0), probe: '', value: '0.31', raw_value: '0.27', calibration_status: 'applied' },
      { t: t(15), probe: '', value: '0.28', raw_value: '0.28', calibration_status: 'missing' },
    ], { raw: true, intervalMs: 15 * 60000 });
    expect(rows[0]).toMatchObject({ avg: 0.31, raw: 0.27, uncalibrated: 0, uncalMark: null });
    expect(rows[1]).toMatchObject({ avg: 0.28, uncalibrated: 1, uncalMark: 0.28 });
  });
  it('marks buckets with uncalibrated readings', () => {
    const rows = toRows([
      { t: t(0), probe: '', min: '0.2', avg: '0.25', max: '0.3', count: 4, uncalibrated_count: 0 },
      { t: t(60), probe: '', min: '0.2', avg: '0.22', max: '0.3', count: 4, uncalibrated_count: 3 },
    ], { raw: false, bucketMs: 3600e3 });
    expect(rows.map((r) => r.uncalMark)).toEqual([null, 0.22]);
    expect(rows[1].uncalibrated).toBe(3);
  });
});
