import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import {
  listCalibrations, createCalibration, replaceDevice, activateDevice, METRICS, metricLabel, metricOrder,
  type Calibration, type Device,
} from '../../../services/iotService';
import type { ApiError } from '../../../services/apiClient';
import { useToast } from '../../../components/Ui/useToast';
import { Badge, Button, Dialog, EmptyState, ErrorState, Field, Spinner, Table, Td, Tabs, inputClass, textareaClass } from '../../../components/Ui/kit';
import { formatDate } from '../../Farmer/farmerShared';
import {
  REFERENCE_METHODS, calibrationBody, emptyCalibrationForm, previewGainOffset,
  type CalibrationForm, type CalibrationMode, type FormErrors,
} from '../../Shared/iot/iotLogic';

type InputEvent = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

const apiFieldErrors = (err: ApiError): FormErrors =>
  Object.fromEntries((err.fields || []).map((f) => [f.field, f.message]));

/** Environment metrics, those this device reports first. */
function calibratableMetrics(device: Device): string[] {
  const all = Object.keys(METRICS).filter((m) => !METRICS[m]?.health);
  const reported = new Set((device.latest || []).map((r) => r.metric));
  return all.sort((a, b) => Number(reported.has(b)) - Number(reported.has(a)) || metricOrder(a) - metricOrder(b));
}

const expired = (c: Calibration) => !!c.expires_at && new Date(c.expires_at).getTime() <= Date.now();

interface CalibrationDialogProps {
  device: Device;
  /** Admins record calibrations; others only read the history. */
  canEdit: boolean;
  onClose: () => void;
  /** Called after a calibration is recorded. */
  onSaved?: () => void;
}

/** History of calibration versions for a device, and (admin) a form to record a new one. */
export function CalibrationDialog({ device, canEdit, onClose, onSaved }: CalibrationDialogProps) {
  const toast = useToast();
  const metrics = useMemo(() => calibratableMetrics(device), [device]);
  const [rows, setRows] = useState<Calibration[] | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<CalibrationForm>(() => emptyCalibrationForm(metrics[0]));
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    listCalibrations(device.id).then(setRows).catch((e: ApiError) => setLoadError(e));
  }, [device.id]);
  useEffect(() => { load(); }, [load]);

  const set = (k: keyof CalibrationForm) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const preview = previewGainOffset(form);

  const save = async () => {
    const { body, errors: errs } = calibrationBody(form);
    setErrors(errs);
    setApiError(null);
    if (!body) return;
    setSaving(true);
    try {
      const c = await createCalibration(device.id, body);
      toast.success(`Calibration v${c.version} recorded${c.recalibration_queued ? '; existing readings are being recalculated' : ''}`);
      setAdding(false);
      setForm(emptyCalibrationForm(form.metric));
      load();
      onSaved?.();
    } catch (e) {
      const err = e as ApiError;
      setErrors(apiFieldErrors(err));
      if (!err.fields?.length) setApiError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const num = (k: keyof CalibrationForm, label: string, hint?: string) => (
    <Field label={label} required={k !== 'offset'} hint={errors[k] || hint}>
      <input type="number" step="any" className={inputClass} value={form[k]} onChange={set(k)} />
    </Field>
  );

  return (
    <Dialog open title={`Calibration · ${device.name}`} subtitle={`${device.serial}. Calibrated value = raw × gain + offset. Raw readings are always kept.`}
      onClose={onClose} size="xl"
      footer={adding
        ? <><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button onClick={save} loading={saving}>Record calibration</Button></>
        : <Button variant="secondary" onClick={onClose}>Close</Button>}>
      <div className="space-y-5">
        {device.calibration_waived_reason && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">Accepted without calibration: {device.calibration_waived_reason}</p>
        )}
        {!adding && canEdit && device.status !== 'revoked' && (
          <Button icon={Plus} onClick={() => setAdding(true)}>New calibration</Button>
        )}

        {adding && (
          <div className="space-y-4 rounded-xl border border-slate-200 p-4">
            {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Measurement" required hint={errors.metric}>
                <select className={inputClass} value={form.metric} onChange={set('metric')}>
                  {metrics.map((m) => <option key={m} value={m}>{metricLabel(m)} ({m})</option>)}
                </select>
              </Field>
              <Field label="Probe" hint={errors.probe || 'Empty = every probe of this device'}>
                <input className={inputClass + ' font-mono'} value={form.probe} onChange={set('probe')} placeholder="e.g. 30cm" />
              </Field>
              <Field label="Reference method" required hint={errors.reference_method || 'How the true value was measured'}>
                <input className={inputClass} list="cal-methods" value={form.reference_method} onChange={set('reference_method')} maxLength={60} />
                <datalist id="cal-methods">{REFERENCE_METHODS.map((m) => <option key={m} value={m} />)}</datalist>
              </Field>
            </div>

            <Tabs<CalibrationMode> value={form.mode} onChange={(mode) => { setForm((f) => ({ ...f, mode })); setErrors({}); }} tabs={[
              { id: 'single', label: 'Single reference point' },
              { id: 'two_point', label: 'Two-point' },
              { id: 'gain', label: 'Gain / offset' },
            ]} />

            {form.mode === 'single' && (
              <div className="grid gap-4 sm:grid-cols-2">
                {num('reference_value', 'Reference value', 'The true value, e.g. from a soil sample')}
                {num('raw_at_reference', 'Sensor raw value at that moment')}
              </div>
            )}
            {form.mode === 'two_point' && (
              <div className="grid gap-4 sm:grid-cols-4">
                {num('ref1', 'Point 1 reference')}
                {num('raw1', 'Point 1 raw')}
                {num('ref2', 'Point 2 reference')}
                {num('raw2', 'Point 2 raw')}
              </div>
            )}
            {form.mode === 'gain' && (
              <div className="grid gap-4 sm:grid-cols-2">
                {num('gain', 'Gain', 'Multiplier, not 0')}
                {num('offset', 'Offset', 'Added after the gain; empty = 0')}
              </div>
            )}
            {errors.points && <p className="text-sm text-rose-700">{errors.points}</p>}
            <p className="text-sm text-slate-600">
              {preview
                ? <>Result: calibrated = raw × <span className="font-mono">{preview.gain}</span> {preview.offset < 0 ? '−' : '+'} <span className="font-mono">{Math.abs(preview.offset)}</span></>
                : 'Fill in the values to see the resulting gain and offset.'}
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Valid from" hint={errors.valid_from || 'Empty = now. Readings from this time on are recalculated.'}>
                <input type="datetime-local" className={inputClass} value={form.valid_from} onChange={set('valid_from')} />
              </Field>
              <Field label="Expires" hint={errors.expires_at || 'Empty = does not expire. After this, readings are marked “calibration expired”.'}>
                <input type="datetime-local" className={inputClass} value={form.expires_at} onChange={set('expires_at')} />
              </Field>
            </div>
            <Field label="Notes" hint={errors.notes}><textarea className={textareaClass} value={form.notes} onChange={set('notes')} /></Field>
          </div>
        )}

        {loadError ? <ErrorState message={loadError.message} onRetry={load} /> : !rows ? <Spinner /> : rows.length ? (
          <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
            <Table head={['Measurement', 'Probe', 'Version', 'Gain', 'Offset', 'Method', 'Valid from', 'Expires', 'Notes']}>
              {rows.map((c) => (
                <tr key={c.id}>
                  <Td>{metricLabel(c.metric)}</Td>
                  <Td className="font-mono text-xs">{c.probe || 'all'}</Td>
                  <Td>v{c.version}</Td>
                  <Td className="font-mono text-xs">{c.gain}</Td>
                  <Td className="font-mono text-xs">{c.offset}</Td>
                  <Td>
                    {c.reference_method}
                    {c.reference_value !== null && <p className="text-xs text-slate-500">ref {c.reference_value} at raw {c.raw_at_reference ?? '—'}</p>}
                  </Td>
                  <Td>{formatDate(c.valid_from, true)}</Td>
                  <Td>{c.expires_at ? <>{formatDate(c.expires_at)}{expired(c) && <Badge tone="rose" className="ml-1">Expired</Badge>}</> : 'never'}</Td>
                  <Td className="max-w-xs whitespace-normal text-xs text-slate-500">{c.notes || ''}</Td>
                </tr>
              ))}
            </Table>
          </div>
        ) : <EmptyState icon={SlidersHorizontal} title="No calibrations" description="Readings from this device are shown raw and marked uncalibrated." />}
      </div>
    </Dialog>
  );
}

/** Swap broken hardware: revoke this device and register its replacement in commissioning. */
export function ReplaceDialog({ device, onClose, onDone }: { device: Device; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ serial: '', mesh_node_id: '', name: device.name, reason: '' });
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fieldError = (f: string) => error?.fields?.find((x) => x.field === f)?.message;

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await replaceDevice(device.id, {
        serial: form.serial.trim(), reason: form.reason.trim(),
        ...(form.mesh_node_id.trim() ? { mesh_node_id: form.mesh_node_id.trim() } : {}),
        ...(form.name.trim() && form.name.trim() !== device.name ? { name: form.name.trim() } : {}),
      });
      toast.success(`${device.name} replaced by ${res.device.serial}. Calibrate the new device, then accept its installation.`);
      onDone();
    } catch (e) {
      setError(e as ApiError);
      setSaving(false);
    }
  };

  return (
    <Dialog open title={`Replace ${device.name}`} onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" onClick={submit} loading={saving} disabled={!form.serial.trim() || !form.reason.trim()}>Replace device</Button></>}>
      <div className="space-y-4 text-sm text-slate-600">
        <p>
          {device.serial} is revoked and the new hardware is registered behind the same gateway, with the same zone, position, type,
          reporting interval and battery threshold. A replacement entry is added to the maintenance log. Calibrations are not copied:
          the new device needs its own calibration (or a waiver) before its installation is accepted.
        </p>
        {error && !error.fields?.length && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error.message}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New serial number" required hint={fieldError('serial')}>
            <input className={inputClass} value={form.serial} onChange={set('serial')} />
          </Field>
          <Field label="New mesh node id" hint={fieldError('mesh_node_id') || 'The radio id of the new hardware, e.g. !a1b2c3d4'}>
            <input className={inputClass + ' font-mono'} value={form.mesh_node_id} onChange={set('mesh_node_id')} />
          </Field>
          <Field label="Name" hint={fieldError('name') || 'Kept from the old device unless changed'}>
            <input className={inputClass} value={form.name} onChange={set('name')} />
          </Field>
        </div>
        <Field label="Reason" required hint={fieldError('reason')}>
          <textarea className={textareaClass} value={form.reason} onChange={set('reason')} placeholder="e.g. Probe cable cut, water in enclosure" />
        </Field>
      </div>
    </Dialog>
  );
}

/**
 * The device has no calibration: accept anyway with a stated reason (e.g.
 * factory-calibrated), or go record a calibration first.
 */
export function WaiverDialog({ device, message, onClose, onDone, onCalibrate }: {
  device: Device;
  message: string;
  onClose: () => void;
  onDone: () => void;
  onCalibrate: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await activateDevice(device.id, reason.trim());
      toast.success(`${device.name} accepted without calibration; it now raises offline and battery alerts`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };
  return (
    <Dialog open title={`Accept ${device.name} without calibration?`} onClose={onClose}
      footer={<>
        <Button variant="secondary" onClick={onCalibrate}>Record a calibration instead</Button>
        <Button onClick={submit} loading={saving} disabled={!reason.trim() || reason.trim().length > 500}>Accept with waiver</Button>
      </>}>
      <div className="space-y-3 text-sm text-slate-600">
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">{message}</p>
        <p>Its readings will be shown raw and marked “uncalibrated” until a calibration is recorded.</p>
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
        <Field label="Why no calibration is needed" required hint="Max 500 characters">
          <textarea className={textareaClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Factory-calibrated sensor, certificate on file" />
        </Field>
      </div>
    </Dialog>
  );
}
