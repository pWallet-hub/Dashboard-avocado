import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  missionApi, listPilots, listAircraft, FINDING_TYPES, FOLLOW_UPS,
  type Aircraft, type Finding, type FindingType, type FollowUp, type MissionDetail, type Pilot,
} from '../../../services/droneService';
import { listMedia, type MediaAsset } from '../../../services/mediaService';
import type { CodedApiError } from '../../../services/apiCall';
import { Button, Dialog, Field, inputClass, textareaClass, type ButtonVariant } from '../../../components/Ui/kit';
import {
  ACTION_LABEL, PREFLIGHT_CHECKS, canOpenWorkOrder, emptyFlightLog, emptyPreflight, findingReviewBody, flightLogBody, formatMoney,
  preflightBody, quoteBody, transitionMessage, type FindingReviewForm, type FlightLogForm, type FormErrors, type MissionAction, type PreflightForm,
} from './droneLogic';

type InputEvent = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

/** Run an action; map 400 field errors and 409 transition errors to the form. */
async function run(
  fn: () => Promise<MissionDetail>,
  setErrors: (e: FormErrors) => void,
  setApiError: (m: string | null) => void,
): Promise<MissionDetail | null> {
  setApiError(null);
  try {
    return await fn();
  } catch (e) {
    const err = e as CodedApiError;
    setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])));
    if (!err.fields?.length) setApiError(transitionMessage(err));
    return null;
  }
}

function Shell({ title, subtitle, onClose, onSubmit, saving, submitLabel, variant, apiError, children, size = 'lg' }: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  onSubmit: () => void;
  saving: boolean;
  submitLabel: string;
  variant?: ButtonVariant;
  apiError: string | null;
  children?: ReactNode;
  size?: 'md' | 'lg' | 'xl';
}) {
  return (
    <Dialog open title={title} subtitle={subtitle} onClose={onClose} size={size}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={variant} onClick={onSubmit} loading={saving}>{submitLabel}</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        {children}
      </div>
    </Dialog>
  );
}

interface Props {
  mission: MissionDetail;
  onClose: () => void;
  onDone: (m: MissionDetail, message: string) => void;
}

/**
 * The simple transitions: a note or reason, a quote, a deposit reference, a
 * schedule, a technical review, a finding. Pre-flight, flight logs and
 * finding reviews have their own dialogs below.
 */
export function ActionDialog({ mission, action, onClose, onDone }: Props & { action: MissionAction }) {
  const [form, setForm] = useState<Record<string, string>>({
    planned_altitude_m: mission.planned_altitude_m !== null ? String(mission.planned_altitude_m) : '',
    sensor_package: mission.sensor_package ?? '', expected_deliverables: mission.expected_deliverables ?? '',
    finding_type: 'pest', confidence: '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pilots, setPilots] = useState<Pilot[]>([]);
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const set = (k: string) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const v = (k: string) => form[k] ?? '';
  const id = mission.id;

  useEffect(() => {
    if (action === 'schedule') {
      listPilots().then((p) => setPilots(p.filter((x) => x.status === 'active'))).catch(() => setPilots([]));
      listAircraft('active').then(setAircraft).catch(() => setAircraft([]));
    }
    if (action === 'finding') listMedia({ mission_id: id, limit: 100 }).then((r) => setMedia(r.data)).catch(() => setMedia([]));
  }, [action, id]);

  const opt = (k: string) => (v(k).trim() ? v(k).trim() : undefined);
  const need = (k: string, label = 'Required') => { if (!v(k).trim()) { setErrors({ [k]: label }); return false; } return true; };

  const submit = async () => {
    setErrors({});
    let call: (() => Promise<MissionDetail>) | null = null;
    switch (action) {
      case 'review': {
        const alt = opt('planned_altitude_m');
        if (alt !== undefined && !(Number(alt) > 0 && Number(alt) <= 500)) { setErrors({ planned_altitude_m: 'Metres, 1–500' }); return; }
        call = () => missionApi.review(id, {
          notes: opt('notes'), expected_deliverables: opt('expected_deliverables'), sensor_package: opt('sensor_package'),
          ...(alt !== undefined ? { planned_altitude_m: Number(alt) } : {}),
        });
        break;
      }
      case 'quote': {
        const q = quoteBody({ amount: v('amount'), deposit: v('deposit') });
        if (!q.body) { setErrors(q.errors); return; }
        call = () => missionApi.quote(id, q.body!);
        break;
      }
      case 'deposit':
        if (!need('reference', 'Enter the payment reference')) return;
        call = () => missionApi.deposit(id, { reference: v('reference').trim() });
        break;
      case 'schedule': {
        const errs: FormErrors = {};
        if (!v('pilot_id')) errs.pilot_id = 'Choose a pilot';
        if (!v('aircraft_id')) errs.aircraft_id = 'Choose an aircraft';
        if (!v('scheduled_at')) errs.scheduled_at = 'Choose the date and time';
        if (Object.keys(errs).length) { setErrors(errs); return; }
        call = () => missionApi.schedule(id, { pilot_id: v('pilot_id'), aircraft_id: v('aircraft_id'), scheduled_at: new Date(v('scheduled_at')).toISOString() });
        break;
      }
      case 'authorize': call = () => missionApi.authorize(id, { note: opt('note') }); break;
      case 'start': call = () => missionApi.start(id); break;
      case 'media_uploaded': call = () => missionApi.mediaUploaded(id); break;
      case 'finding': {
        if (!need('description', 'Describe what the imagery shows')) return;
        const conf = opt('confidence');
        if (conf !== undefined && !(Number(conf) >= 0 && Number(conf) <= 100)) { setErrors({ confidence: '0–100 %' }); return; }
        const lat = opt('latitude');
        const lng = opt('longitude');
        call = () => missionApi.finding(id, {
          finding_type: v('finding_type') as FindingType, description: v('description').trim(),
          ...(v('media_asset_id') ? { media_asset_id: v('media_asset_id') } : {}),
          ...(conf !== undefined ? { confidence: Number(conf) / 100 } : {}),
          ...(opt('model_version') ? { model_version: opt('model_version') } : {}),
          ...(lat !== undefined && lng !== undefined ? { latitude: Number(lat), longitude: Number(lng) } : {}),
        });
        break;
      }
      case 'review_complete': call = () => missionApi.reviewComplete(id, { note: opt('note') }); break;
      case 'deliver': call = () => missionApi.deliver(id, { note: opt('note') }); break;
      case 'accept': call = () => missionApi.accept(id, { note: opt('note') }); break;
      case 'reflight':
        if (!need('reason', 'Say why the flight must be repeated')) return;
        call = () => missionApi.reflight(id, { reason: v('reason').trim() });
        break;
      case 'cancel':
        if (!need('reason', 'Say why the mission is cancelled')) return;
        call = () => missionApi.cancel(id, { reason: v('reason').trim() });
        break;
      default:
        return;
    }
    setSaving(true);
    const m = await run(call, setErrors, setApiError);
    setSaving(false);
    if (m) onDone(m, `${ACTION_LABEL[action]}: done`);
  };

  const note = (label = 'Note', hint?: string) => (
    <Field label={label} hint={errors.note || hint}><textarea className={textareaClass} value={v('note')} onChange={set('note')} maxLength={2000} /></Field>
  );
  const reason = (hint: string) => (
    <Field label="Reason" required hint={errors.reason || hint}><textarea className={textareaClass} value={v('reason')} onChange={set('reason')} maxLength={2000} /></Field>
  );

  let body: ReactNode = null;
  let variant: ButtonVariant | undefined;
  switch (action) {
    case 'review':
      body = (<>
        <Field label="Technical notes" hint={errors.notes}><textarea className={textareaClass} value={v('notes')} onChange={set('notes')} maxLength={4000} placeholder="Airspace, obstacles, take-off point, permissions needed…" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Planned altitude (m)" hint={errors.planned_altitude_m}><input type="number" className={inputClass} value={v('planned_altitude_m')} onChange={set('planned_altitude_m')} /></Field>
          <Field label="Sensor package" hint={errors.sensor_package}><input className={inputClass} value={v('sensor_package')} onChange={set('sensor_package')} /></Field>
        </div>
        <Field label="Expected deliverables" hint={errors.expected_deliverables}><textarea className={textareaClass} value={v('expected_deliverables')} onChange={set('expected_deliverables')} maxLength={2000} /></Field>
      </>);
      break;
    case 'quote': {
      const q = quoteBody({ amount: v('amount'), deposit: v('deposit') });
      body = (<>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (RWF)" required hint={errors.amount || errors.amount_minor}><input inputMode="numeric" className={inputClass} value={v('amount')} onChange={set('amount')} placeholder="e.g. 150000" /></Field>
          <Field label="Deposit (RWF)" required hint={errors.deposit || errors.deposit_minor}><input inputMode="numeric" className={inputClass} value={v('deposit')} onChange={set('deposit')} placeholder="e.g. 50000" /></Field>
        </div>
        <p className="text-sm text-slate-600">{q.body ? `Quote ${formatMoney(q.body.amount_minor)}, deposit ${formatMoney(q.body.deposit_minor)}. The farm owner is notified.` : 'Whole Rwandan francs.'}</p>
      </>);
      break;
    }
    case 'deposit':
      body = <Field label="Payment reference" required hint={errors.reference || `Deposit due: ${formatMoney(mission.deposit_minor, mission.currency)}`}><input className={inputClass} value={v('reference')} onChange={set('reference')} placeholder="e.g. MoMo transaction id" /></Field>;
      break;
    case 'schedule':
      body = (<>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pilot" required hint={errors.pilot_id || 'Active pilots; the licence must be valid on the flight date'}>
            <select className={inputClass} value={v('pilot_id')} onChange={set('pilot_id')}>
              <option value="">Choose…</option>
              {pilots.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.licence_valid ? '' : ' (licence expired)'}</option>)}
            </select>
          </Field>
          <Field label="Aircraft" required hint={errors.aircraft_id}>
            <select className={inputClass} value={v('aircraft_id')} onChange={set('aircraft_id')}>
              <option value="">Choose…</option>
              {aircraft.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.serial})</option>)}
            </select>
          </Field>
        </div>
        <Field label="Flight date and time" required hint={errors.scheduled_at}><input type="datetime-local" className={inputClass} value={v('scheduled_at')} onChange={set('scheduled_at')} /></Field>
        {!mission.owner_consent_at && <p className="text-sm text-amber-700">The farm owner has not authorized the flight yet; they are asked to when it is scheduled.</p>}
      </>);
      break;
    case 'authorize':
      body = (<>
        <p className="text-sm text-slate-700">
          You allow pWallet to fly a drone over <b>{mission.farm_name}</b>
          {mission.scheduled_at ? ` on ${new Date(mission.scheduled_at).toLocaleString()}` : ' once it is scheduled'} for: {mission.purpose}
        </p>
        <p className="text-xs text-slate-500">Images are used for this mission and shared only with you and the pWallet team. Without your authorization the flight cannot take off.</p>
        {note('Note (optional)')}
      </>);
      break;
    case 'start':
      body = <p className="text-sm text-slate-700">Pre-flight checks passed. Record the launch: the mission moves to “Flying”.</p>;
      break;
    case 'media_uploaded':
      body = <p className="text-sm text-slate-700">Confirm all flight media are uploaded ({mission.media_summary.total} file{mission.media_summary.total === 1 ? '' : 's'} so far). The mission then moves to processing; more media can still be added while processing.</p>;
      break;
    case 'finding':
      body = (<>
        <p className="text-xs text-slate-500">A finding is evidence for a field check, not a diagnosis. Each one is reviewed before the results are delivered.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" required>
            <select className={inputClass} value={v('finding_type')} onChange={set('finding_type')}>
              {FINDING_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Image / video" hint={errors.media_asset_id}>
            <select className={inputClass} value={v('media_asset_id')} onChange={set('media_asset_id')}>
              <option value="">None</option>
              {media.map((a) => <option key={a.id} value={a.id}>{a.original_filename}</option>)}
            </select>
          </Field>
          <Field label="Confidence (%)" hint={errors.confidence || 'For model detections; empty for manual'}><input type="number" min="0" max="100" className={inputClass} value={v('confidence')} onChange={set('confidence')} /></Field>
          <Field label="Model version" hint={errors.model_version}><input className={inputClass} value={v('model_version')} onChange={set('model_version')} /></Field>
          <Field label="Latitude" hint={errors.latitude}><input type="number" step="any" className={inputClass} value={v('latitude')} onChange={set('latitude')} /></Field>
          <Field label="Longitude" hint={errors.longitude}><input type="number" step="any" className={inputClass} value={v('longitude')} onChange={set('longitude')} /></Field>
        </div>
        <Field label="Description" required hint={errors.description}><textarea className={textareaClass} value={v('description')} onChange={set('description')} maxLength={4000} /></Field>
      </>);
      break;
    case 'review_complete': body = note('Review note', 'Every finding must be reviewed and every file processed first'); break;
    case 'deliver': body = note('Message to the farm (optional)'); break;
    case 'accept': body = (<><p className="text-sm text-slate-700">Accept the delivered results. If something is wrong, contact operations instead: they can order a reflight.</p>{note('Comment (optional)')}</>); break;
    case 'reflight': body = reason('Shown on the mission timeline'); variant = 'danger'; break;
    case 'cancel': body = reason('Shown on the mission timeline'); variant = 'danger'; break;
    default: break;
  }

  return (
    <Shell title={`${ACTION_LABEL[action]} · ${mission.mission_number}`} onClose={onClose} onSubmit={submit} saving={saving}
      submitLabel={ACTION_LABEL[action]} variant={variant} apiError={apiError}>
      {body}
    </Shell>
  );
}

/** Pre-flight checklist. Recorded even when a check fails (append-only); only a full pass clears the flight. */
export function PreflightDialog({ mission, onClose, onDone }: Props) {
  const [form, setForm] = useState<PreflightForm>(() => ({ ...emptyPreflight(), battery_ids: (mission.aircraft?.battery_ids || []).slice(0, 4).join(', ') }));
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const r = preflightBody(form);

  const submit = async () => {
    if (!r.body) { setErrors(r.errors); return; }
    setErrors({});
    setSaving(true);
    const m = await run(() => missionApi.preflight(mission.id, r.body!), setErrors, setApiError);
    setSaving(false);
    if (m) onDone(m, m.status === 'pre_flight_approved' ? 'Pre-flight approved: cleared to launch' : 'Pre-flight check recorded as not passed');
  };

  return (
    <Shell title={`Pre-flight check · ${mission.mission_number}`} subtitle={`${mission.pilot?.full_name ?? 'No pilot'} · ${mission.aircraft?.name ?? 'No aircraft'}`}
      onClose={onClose} onSubmit={submit} saving={saving} submitLabel="Record check" apiError={apiError}>
      {!mission.owner_consent_at && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">The farm owner has not authorized this flight. The check will be recorded but not passed.</p>
      )}
      <fieldset className="space-y-2">
        {PREFLIGHT_CHECKS.map((c) => (
          <label key={c.id} className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" checked={form[c.id]} onChange={(e) => setForm((f) => ({ ...f, [c.id]: e.target.checked }))} /> {c.label}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Batteries for this flight" required hint={errors.battery_ids || 'Ids separated by commas'}>
          <input className={inputClass} value={form.battery_ids} onChange={(e) => setForm((f) => ({ ...f, battery_ids: e.target.value }))} />
        </Field>
        <Field label="Wind (m/s)" hint={errors.wind_ms || 'Optional weather note'}>
          <input type="number" step="any" className={inputClass} value={form.wind_ms} onChange={(e) => setForm((f) => ({ ...f, wind_ms: e.target.value }))} />
        </Field>
      </div>
      <Field label="Notes" hint={errors.notes}><textarea className={textareaClass} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></Field>
      {r.failed.length > 0 && <p className="text-sm text-amber-700">Not ticked: {r.failed.join('; ')}. The flight will not be cleared.</p>}
      <p className="text-xs text-slate-500">Checks cannot be edited once recorded. Record a new check if something changes.</p>
    </Shell>
  );
}

/** New flight log, or a correction of an earlier one (a new row; the original is kept). */
export function FlightLogDialog({ mission, initial, onClose, onDone }: Props & { initial?: FlightLogForm }) {
  const [form, setForm] = useState<FlightLogForm>(() => initial ?? { ...emptyFlightLog(), battery_ids: (mission.preflight_checks.at(-1)?.battery_ids || []).join(', ') });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const correcting = !!form.corrects_log_id;
  const set = (k: keyof FlightLogForm) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    const r = flightLogBody(form);
    if (!r.body) { setErrors(r.errors); return; }
    setErrors({});
    setSaving(true);
    const m = await run(() => missionApi.flightLog(mission.id, r.body!), setErrors, setApiError);
    setSaving(false);
    if (m) onDone(m, correcting ? 'Correction recorded; the original entry is kept' : 'Flight log recorded');
  };

  const f = (k: keyof FlightLogForm, label: string, type = 'number') => (
    <Field label={label} hint={errors[k]}><input type={type} step="any" className={inputClass} value={form[k]} onChange={set(k)} /></Field>
  );
  return (
    <Shell title={`${correcting ? 'Correct flight log' : 'Flight log'} · ${mission.mission_number}`} size="xl"
      subtitle={correcting ? 'Flight logs cannot be edited. The correction is saved as a new entry that replaces the old one; both stay on record.' : 'One entry per flight (take-off to landing).'}
      onClose={onClose} onSubmit={submit} saving={saving} submitLabel={correcting ? 'Record correction' : 'Record flight'} apiError={apiError}>
      {correcting && (
        <Field label="What was wrong?" required hint={errors.correction_reason}>
          <textarea className={textareaClass} value={form.correction_reason} onChange={set('correction_reason')} maxLength={1000} />
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Take-off" required hint={errors.takeoff_at}><input type="datetime-local" className={inputClass} value={form.takeoff_at} onChange={set('takeoff_at')} /></Field>
        <Field label="Landing" hint={errors.landing_at}><input type="datetime-local" className={inputClass} value={form.landing_at} onChange={set('landing_at')} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        {f('takeoff_latitude', 'Take-off lat')}
        {f('takeoff_longitude', 'Take-off lng')}
        {f('landing_latitude', 'Landing lat')}
        {f('landing_longitude', 'Landing lng')}
      </div>
      <Field label="Batteries used" hint={errors.battery_ids || 'Ids separated by commas'}><input className={inputClass} value={form.battery_ids} onChange={set('battery_ids')} /></Field>
      <Field label="Incidents" hint={errors.incident_notes || 'Anything unusual: fly-away, hard landing, people or animals approached…'}>
        <textarea className={textareaClass} value={form.incident_notes} onChange={set('incident_notes')} maxLength={4000} />
      </Field>
      <Field label="Notes" hint={errors.notes}><textarea className={textareaClass} value={form.notes} onChange={set('notes')} maxLength={4000} /></Field>
    </Shell>
  );
}

/** Approve or reject a finding; an approved one can open a field work order. */
export function FindingReviewDialog({ mission, finding, onClose, onDone }: Props & { finding: Finding }) {
  const [form, setForm] = useState<FindingReviewForm>({ decision: '', follow_up_type: '', note: '', create_work_order: false });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    const r = findingReviewBody(form);
    if (!r.body) { setErrors(r.errors); return; }
    setErrors({});
    setSaving(true);
    const m = await run(() => missionApi.reviewFinding(mission.id, finding.id, r.body!), setErrors, setApiError);
    setSaving(false);
    if (m) onDone(m, `Finding ${r.body.decision}`);
  };
  return (
    <Shell title="Review finding" subtitle={`${FINDING_TYPES.find((t) => t.id === finding.finding_type)?.label ?? finding.finding_type}: ${finding.description}`}
      onClose={onClose} onSubmit={submit} saving={saving} submitLabel="Record review" apiError={apiError}>
      <p className="text-xs text-slate-500">A finding is evidence, not a diagnosis. Approving it means it is worth following up in the field.</p>
      <fieldset className="flex gap-4 text-sm">
        {(['approved', 'rejected'] as const).map((d) => (
          <label key={d} className="inline-flex items-center gap-1.5">
            <input type="radio" name="decision" checked={form.decision === d}
              onChange={() => setForm((f) => ({ ...f, decision: d, ...(d === 'rejected' ? { create_work_order: false } : {}) }))} />
            {d === 'approved' ? 'Approve' : 'Reject'}
          </label>
        ))}
      </fieldset>
      {errors.decision && <p className="text-xs text-rose-700">{errors.decision}</p>}
      {form.decision === 'approved' && (
        <Field label="Follow-up" required hint={errors.follow_up_type}>
          <select className={inputClass} value={form.follow_up_type}
            onChange={(e) => setForm((f) => ({ ...f, follow_up_type: e.target.value as FollowUp, create_work_order: canOpenWorkOrder(e.target.value) ? f.create_work_order : false }))}>
            <option value="">Choose…</option>
            {FOLLOW_UPS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
          </select>
        </Field>
      )}
      {form.decision === 'approved' && canOpenWorkOrder(form.follow_up_type) && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.create_work_order} onChange={(e) => setForm((f) => ({ ...f, create_work_order: e.target.checked }))} />
          Open a service request for the field team
        </label>
      )}
      {errors.create_work_order && <p className="text-xs text-rose-700">{errors.create_work_order}</p>}
      <Field label="Note" hint={errors.note}><textarea className={textareaClass} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} maxLength={2000} /></Field>
    </Shell>
  );
}
