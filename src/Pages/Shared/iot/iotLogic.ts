/**
 * Pure helpers for the IoT screens: form → request body mapping with the same
 * validation the API applies (dash-api src/routes/iot/*), and display rules
 * for calibration status and packet loss. No React here so it is unit-tested.
 */
import {
  METRICS, metricLabel, formatMetric,
  type AlertRule, type CalibrationCreate, type CalibrationStatus, type Device, type MaintenanceCreate, type MaintenanceType,
  type Priority, type RuleBody, type RuleType,
} from '../../../services/iotService';
import type { Tone } from '../../../components/Ui/kit';

export type FormErrors = Record<string, string>;

/** Largest magnitude the API's numeric(14,6) columns hold. */
const DECIMAL_LIMIT = 1e8;

/** A number from a text input; null when empty; NaN when not a usable number. */
export function parseDecimal(text: string): number | null {
  const s = text.trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && Math.abs(n) < DECIMAL_LIMIT ? n : NaN;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** datetime-local / date input value → ISO string; null when empty; undefined when invalid. */
export function inputToIso(text: string): string | null | undefined {
  if (!text.trim()) return null;
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Date → value for an <input type="datetime-local"> in local time. */
export function toLocalInput(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── Role visibility (mirrors the API's authorize() lists) ──────────────────

export type IotRole = 'admin' | 'agent' | 'farmer';
/** Admin or the farm owner (farmers only see their own farms). Agents get 403. */
export const canAcknowledge = (role: IotRole) => role === 'admin' || role === 'farmer';
/** Admin or a VBA serving the farm. Farmers get 403. */
export const canCreateWorkOrder = (role: IotRole) => role === 'admin' || role === 'agent';
/** Alert rules: admins edit, agents read, farmers do not see them. */
export const canSeeRules = (role: IotRole) => role === 'admin' || role === 'agent';
export const canEditRules = (role: IotRole) => role === 'admin';

// ── Calibration status ──────────────────────────────────────────────────────

/** Statuses where the shown value is the raw sensor value, not calibrated. */
export const UNCALIBRATED: CalibrationStatus[] = ['pending', 'missing', 'expired'];

export const isUncalibrated = (status: CalibrationStatus | null | undefined): boolean =>
  !!status && UNCALIBRATED.includes(status);

export interface Marker {
  label: string;
  tone: Tone;
  help: string;
}

/** The marker shown beside a value, or null when the value needs none (calibrated or device health). */
export function calibrationMarker(status: CalibrationStatus | null | undefined): Marker | null {
  switch (status) {
    case 'missing':
      return { label: 'Uncalibrated', tone: 'amber', help: 'No calibration recorded for this sensor; the raw sensor value is shown' };
    case 'expired':
      return { label: 'Calibration expired', tone: 'rose', help: 'The calibration has expired; the raw sensor value is shown until it is renewed' };
    case 'pending':
      return { label: 'Calibration pending', tone: 'blue', help: 'A calibration is being applied; the raw sensor value is shown for now' };
    default:
      return null;
  }
}

/** Secondary text: the raw value when it differs from the value shown. */
export function rawValueNote(metric: string, value: string | null | undefined, raw: string | null | undefined, status: CalibrationStatus | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (status !== 'applied') return null;
  if (value !== null && value !== undefined && Number(value) === Number(raw)) return null;
  return `raw ${formatMetric(metric, raw)}`;
}

export interface CalibrationSummary {
  label: string;
  tone: Tone;
  help: string;
}

/**
 * One badge per device: the worst calibration state among its current
 * (environment) readings, else whether it has calibrations or a waiver.
 */
export function deviceCalibrationSummary(d: Pick<Device, 'latest' | 'calibration' | 'calibration_waived_reason'>): CalibrationSummary {
  const statuses = (d.latest || []).filter((r) => !METRICS[r.metric]?.health).map((r) => r.calibration_status);
  const calibrations = d.calibration?.length ?? 0;
  const waived = d.calibration_waived_reason;
  if (statuses.includes('expired')) return { label: 'Expired', tone: 'rose', help: 'At least one calibration has expired' };
  if (statuses.includes('missing')) {
    return waived
      ? { label: 'Waived', tone: 'slate', help: `No calibration: ${waived}` }
      : { label: 'Uncalibrated', tone: 'amber', help: 'Some readings have no calibration' };
  }
  if (statuses.includes('pending')) return { label: 'Pending', tone: 'blue', help: 'Calibration is being applied to readings' };
  if (statuses.length && statuses.every((s) => s === 'applied' || s === 'not_required')) {
    return { label: 'Calibrated', tone: 'brand', help: `${calibrations} calibration${calibrations === 1 ? '' : 's'} in use` };
  }
  if (calibrations) return { label: `Calibrated (${calibrations})`, tone: 'brand', help: 'Calibration recorded; no readings to check yet' };
  if (waived) return { label: 'Waived', tone: 'slate', help: `No calibration: ${waived}` };
  return { label: 'None', tone: 'slate', help: 'No calibration recorded' };
}

// ── Packet loss ─────────────────────────────────────────────────────────────

/** "4.2 %", or "—" when unknown (never 0). */
export const formatPacketLoss = (pct: number | null | undefined): string =>
  pct === null || pct === undefined || !Number.isFinite(pct) ? '—' : `${pct.toFixed(1)} %`;

export const packetLossTone = (pct: number | null | undefined): Tone =>
  pct === null || pct === undefined ? 'slate' : pct >= 20 ? 'rose' : pct >= 5 ? 'amber' : 'brand';

// ── Calibration form ────────────────────────────────────────────────────────

export type CalibrationMode = 'gain' | 'single' | 'two_point';

export interface CalibrationForm {
  metric: string;
  probe: string;
  reference_method: string;
  mode: CalibrationMode;
  gain: string;
  offset: string;
  reference_value: string;
  raw_at_reference: string;
  ref1: string;
  raw1: string;
  ref2: string;
  raw2: string;
  /** datetime-local values; empty = now / never. */
  valid_from: string;
  expires_at: string;
  notes: string;
}

export const emptyCalibrationForm = (metric = 'soil_vwc'): CalibrationForm => ({
  metric, probe: '', reference_method: '', mode: 'single', gain: '', offset: '', reference_value: '', raw_at_reference: '',
  ref1: '', raw1: '', ref2: '', raw2: '', valid_from: '', expires_at: '', notes: '',
});

export const REFERENCE_METHODS = ['gravimetric_sample', 'reference_probe', 'lab', 'buffer_solution', 'factory'];

const PROBE = /^[A-Za-z0-9._-]{0,32}$/;

/** gain/offset the form will produce, for a live preview; null while incomplete. */
export function previewGainOffset(f: CalibrationForm): { gain: number; offset: number } | null {
  const n = (s: string) => parseDecimal(s);
  if (f.mode === 'gain') {
    const g = n(f.gain);
    const o = n(f.offset);
    if (g === null || Number.isNaN(g) || Number.isNaN(o as number)) return null;
    return { gain: g, offset: o ?? 0 };
  }
  if (f.mode === 'single') {
    const ref = n(f.reference_value);
    const raw = n(f.raw_at_reference);
    if (ref === null || raw === null || Number.isNaN(ref) || Number.isNaN(raw)) return null;
    return { gain: 1, offset: round6(ref - raw) };
  }
  const [r1, w1, r2, w2] = [f.ref1, f.raw1, f.ref2, f.raw2].map(n);
  if ([r1, w1, r2, w2].some((v) => v === null || Number.isNaN(v))) return null;
  if (w1 === w2) return null;
  const g = (r2! - r1!) / (w2! - w1!);
  return { gain: round6(g), offset: round6(r1! - g * w1!) };
}

/** Validate the form the way the API does and build the request body. */
export function calibrationBody(f: CalibrationForm, now: Date = new Date()): { body: CalibrationCreate | null; errors: FormErrors } {
  const errors: FormErrors = {};
  const info = METRICS[f.metric];
  if (!info) errors.metric = 'Choose a measurement';
  else if (info.health) errors.metric = `${metricLabel(f.metric)} is a device-health value and is not calibrated`;
  const probe = f.probe.trim();
  if (!PROBE.test(probe)) errors.probe = 'Up to 32 letters, digits, dot, dash or underscore; empty = every probe';
  const method = f.reference_method.trim();
  if (!method) errors.reference_method = 'Say how the reference was measured';
  else if (method.length > 60) errors.reference_method = 'At most 60 characters';

  const num = (field: keyof CalibrationForm, required: boolean): number | null => {
    const v = parseDecimal(f[field] as string);
    if (v === null) {
      if (required) errors[field] = 'Required';
      return null;
    }
    if (Number.isNaN(v)) {
      errors[field] = 'Enter a number';
      return null;
    }
    return v;
  };

  let values: Partial<CalibrationCreate> | null = null;
  if (f.mode === 'gain') {
    const gain = num('gain', true);
    const offset = num('offset', false);
    if (gain === 0) errors.gain = 'Gain cannot be 0';
    if (gain !== null && gain !== 0) values = offset === null ? { gain } : { gain, offset };
  } else if (f.mode === 'single') {
    const ref = num('reference_value', true);
    const raw = num('raw_at_reference', true);
    if (ref !== null && raw !== null) values = { reference_value: ref, raw_at_reference: raw };
  } else {
    const r1 = num('ref1', true);
    const w1 = num('raw1', true);
    const r2 = num('ref2', true);
    const w2 = num('raw2', true);
    if (w1 !== null && w2 !== null && w1 === w2) errors.raw2 = 'The two raw values must differ';
    else if (r1 !== null && r2 !== null && r1 === r2 && w1 !== null && w2 !== null) errors.ref2 = 'Equal references give gain 0; use two different reference points';
    else if (r1 !== null && w1 !== null && r2 !== null && w2 !== null) {
      values = { points: [{ reference: r1, raw: w1 }, { reference: r2, raw: w2 }] };
    }
  }

  const validFrom = inputToIso(f.valid_from);
  const expiresAt = inputToIso(f.expires_at);
  if (validFrom === undefined) errors.valid_from = 'Enter a valid date';
  if (expiresAt === undefined) errors.expires_at = 'Enter a valid date';
  if (expiresAt && validFrom !== undefined && new Date(expiresAt) <= (validFrom ? new Date(validFrom) : now)) {
    errors.expires_at = 'Must be after the valid-from date';
  }
  const notes = f.notes.trim();
  if (notes.length > 2000) errors.notes = 'At most 2000 characters';

  if (Object.keys(errors).length || !values) return { body: null, errors };
  const body = { metric: f.metric, probe, reference_method: method, ...values } as CalibrationCreate;
  if (validFrom) body.valid_from = validFrom;
  if (expiresAt) body.expires_at = expiresAt;
  if (notes) body.notes = notes;
  return { body, errors };
}

// ── Maintenance form ────────────────────────────────────────────────────────

export interface MaintenanceForm {
  /** "d:<device id>" or "g:<gateway id>". */
  target: string;
  type: MaintenanceType;
  finding: string;
  action_taken: string;
  performed_at: string;
  next_action_at: string;
}

export function maintenanceBody(f: MaintenanceForm, now: Date = new Date()): { body: MaintenanceCreate | null; errors: FormErrors } {
  const errors: FormErrors = {};
  const [kind, id] = [f.target.slice(0, 2), f.target.slice(2)];
  if (!id || (kind !== 'd:' && kind !== 'g:')) errors.target = 'Choose a device or gateway';
  const finding = f.finding.trim();
  if (!finding) errors.finding = 'Describe what was found';
  else if (finding.length > 2000) errors.finding = 'At most 2000 characters';
  const action = f.action_taken.trim();
  if (action.length > 2000) errors.action_taken = 'At most 2000 characters';
  const performed = inputToIso(f.performed_at);
  if (!performed) errors.performed_at = 'When was the work done?';
  // The API allows up to a day ahead for clock/time-zone skew; the form does not.
  else if (new Date(performed).getTime() > now.getTime() + 60_000) errors.performed_at = 'Cannot be in the future';
  const next = inputToIso(f.next_action_at);
  if (next === undefined) errors.next_action_at = 'Enter a valid date';
  if (Object.keys(errors).length) return { body: null, errors };
  const body: MaintenanceCreate = { type: f.type, finding, performed_at: performed! };
  if (kind === 'd:') body.device_id = id;
  else body.gateway_id = id;
  if (action) body.action_taken = action;
  if (next) body.next_action_at = next;
  return { body, errors };
}

// ── Alert rule form ─────────────────────────────────────────────────────────

export const RULE_TYPES: { id: RuleType; label: string; help: string }[] = [
  { id: 'below', label: 'Below a limit', help: 'Alert when calibrated readings fall below the threshold' },
  { id: 'above', label: 'Above a limit', help: 'Alert when calibrated readings rise above the threshold' },
  { id: 'flatline', label: 'Stuck value', help: 'Alert when a sensor repeats the same value for a number of hours' },
  { id: 'battery_runout', label: 'Battery running out', help: 'Alert when the battery trend reaches the floor within the horizon' },
];
export const PRIORITIES: Priority[] = ['P1', 'P2', 'P3', 'P4'];
const RULE_KEY = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const RULE_PROBE = /^[A-Za-z0-9._-]{1,32}$/;

export interface RuleForm {
  rule_key: string;
  farm_id: string;
  device_type: string;
  metric: string;
  probe: string;
  rule_type: RuleType;
  threshold: string;
  consecutive: string;
  window_hours: string;
  priority: Priority;
  title: string;
  description: string;
}

export const emptyRuleForm = (): RuleForm => ({
  rule_key: '', farm_id: '', device_type: '', metric: 'soil_vwc', probe: '', rule_type: 'below', threshold: '', consecutive: '2',
  window_hours: '', priority: 'P2', title: '', description: '',
});

export const ruleToForm = (r: AlertRule): RuleForm => ({
  rule_key: r.rule_key, farm_id: r.farm_id ?? '', device_type: r.device_type ?? '', metric: r.metric, probe: r.probe ?? '',
  rule_type: r.rule_type, threshold: r.threshold ?? '', consecutive: String(r.consecutive), window_hours: r.window_hours === null ? '' : String(r.window_hours),
  priority: r.priority, title: r.title, description: r.description ?? '',
});

/** Which parameters a rule type uses, for showing/hiding fields. */
export const ruleTypeFields = (t: RuleType) => ({
  threshold: t !== 'flatline',
  thresholdRequired: t === 'below' || t === 'above',
  window: t === 'flatline' || t === 'battery_runout',
});

const intIn = (text: string, min: number, max: number): number | null | typeof NaN => {
  const s = text.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
};

/**
 * Validate a rule form like the API (ruleFields in dash-api rules.ts) and
 * build the body. isNew: POST (may send rule_key); else PATCH (all fields,
 * never rule_key).
 */
export function ruleBody(f: RuleForm, isNew: boolean): { body: RuleBody | null; errors: FormErrors } {
  const errors: FormErrors = {};
  const key = f.rule_key.trim();
  if (isNew && key && !RULE_KEY.test(key)) errors.rule_key = '3–64 lowercase letters, digits, dot, dash or underscore, starting with a letter or digit';
  const info = METRICS[f.metric];
  if (!info) errors.metric = 'Choose a measurement';
  const probe = f.probe.trim();
  if (probe && !RULE_PROBE.test(probe)) errors.probe = 'Up to 32 letters, digits, dot, dash or underscore; empty = every probe';
  if (!RULE_TYPES.some((t) => t.id === f.rule_type)) errors.rule_type = 'Choose a rule type';
  if (!PRIORITIES.includes(f.priority)) errors.priority = 'Choose a priority';
  const title = f.title.trim();
  if (!title) errors.title = 'Required';
  else if (title.length > 150) errors.title = 'At most 150 characters';
  const description = f.description.trim();
  if (description.length > 1000) errors.description = 'At most 1000 characters';

  const consecutive = intIn(f.consecutive, 1, 100);
  if (Number.isNaN(consecutive)) errors.consecutive = 'A whole number from 1 to 100';
  const window = intIn(f.window_hours, 1, 720);
  if (Number.isNaN(window)) errors.window_hours = 'A whole number of hours from 1 to 720';

  let threshold = parseDecimal(f.threshold);
  if (Number.isNaN(threshold)) errors.threshold = 'Enter a number';
  switch (f.rule_type) {
    case 'below':
    case 'above':
      if (threshold === null) errors.threshold = `A threshold is required for "${f.rule_type}" rules`;
      if (info?.health) errors.metric = `${metricLabel(f.metric)} is a device-health value; use "Battery running out" for batteries`;
      break;
    case 'flatline':
      // The field is hidden; drop any value left from another type.
      threshold = null;
      break;
    case 'battery_runout':
      if (f.metric !== 'battery_mv') errors.metric = 'Battery rules use the battery voltage (battery_mv)';
      if (threshold !== null && !Number.isNaN(threshold) && (threshold <= 0 || threshold > 20000)) errors.threshold = 'Battery floor in mV, 1–20000 (empty = device setting)';
      break;
  }
  if (Object.keys(errors).length) return { body: null, errors };

  const fields = ruleTypeFields(f.rule_type);
  const body: RuleBody = {
    farm_id: f.farm_id || null,
    device_type: f.device_type || null,
    metric: f.metric,
    probe: probe || null,
    rule_type: f.rule_type,
    threshold: fields.threshold ? (threshold === null ? null : round6(threshold)) : null,
    window_hours: fields.window ? (window as number | null) : null,
    priority: f.priority,
    title,
    description: description || null,
  };
  if (consecutive !== null) body.consecutive = consecutive as number;
  if (isNew && key) body.rule_key = key;
  return { body, errors };
}

/** "Soil moisture below 20.0 % for 2 readings in a row". */
export function ruleCondition(r: Pick<AlertRule, 'metric' | 'probe' | 'rule_type' | 'threshold' | 'consecutive' | 'window_hours'>): string {
  const m = `${metricLabel(r.metric)}${r.probe ? ` (probe ${r.probe})` : ''}`;
  const times = `${r.consecutive} reading${r.consecutive === 1 ? '' : 's'} in a row`;
  switch (r.rule_type) {
    case 'below':
    case 'above':
      return `${m} ${r.rule_type} ${formatMetric(r.metric, r.threshold)} for ${times}`;
    case 'flatline':
      return `${m} unchanged${r.window_hours ? ` for ${r.window_hours} h` : ''}`;
    case 'battery_runout':
      return `Battery reaches ${r.threshold ? formatMetric('battery_mv', r.threshold) : 'the device low-battery level'}${r.window_hours ? ` within ${r.window_hours} h` : ''}`;
    default:
      return m;
  }
}

export interface RuleFamily {
  rule_key: string;
  /** Newest version first. */
  versions: AlertRule[];
  active: AlertRule | null;
  draft: AlertRule | null;
  /** Title of the active version, else the newest. */
  title: string;
}

/** Group versions by rule_key; families with an active version first, then by title. */
export function groupRules(rules: AlertRule[]): RuleFamily[] {
  const map = new Map<string, AlertRule[]>();
  for (const r of rules) map.set(r.rule_key, [...(map.get(r.rule_key) ?? []), r]);
  const families = [...map.entries()].map(([rule_key, list]) => {
    const versions = [...list].sort((a, b) => b.version - a.version);
    const active = versions.find((v) => v.status === 'active') ?? null;
    const draft = versions.find((v) => v.status === 'draft') ?? null;
    return { rule_key, versions, active, draft, title: (active ?? versions[0]).title };
  });
  const rank = (f: RuleFamily) => (f.active ? 0 : f.draft ? 1 : 2);
  return families.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}
