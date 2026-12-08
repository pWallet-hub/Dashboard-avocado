import { useEffect, useState, type ChangeEvent } from 'react';
import { KeyRound } from 'lucide-react';
import {
  createCamera, updateCamera, createNvr, updateNvr, revokeCamera, revokeNvr, listNvrs, PROTOCOLS, PURPOSE_ZONES, RECORDING_MODES,
  type Camera, type CameraBody, type Nvr, type NvrBody,
} from '../../../services/cameraService';
import { listGateways, type Gateway } from '../../../services/iotService';
import type { CodedApiError } from '../../../services/apiCall';
import { useToast } from '../../../components/Ui/useToast';
import { Badge, Button, Dialog, Field, inputClass, textareaClass } from '../../../components/Ui/kit';
import FarmSelect from '../../Shared/iot/FarmSelect';
import { emptySecretForm, secretBody, secretState, type FormErrors, type SecretForm, type SecretMode } from '../../Shared/media/mediaLogic';

type InputEvent = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;
const apiFieldErrors = (e: CodedApiError): FormErrors => Object.fromEntries((e.fields || []).map((f) => [f.field, f.message]));

function ModePicker({ value, onChange, isSet, name }: { value: SecretMode; onChange: (m: SecretMode) => void; isSet: boolean; name: string }) {
  const options: { id: SecretMode; label: string }[] = isSet
    ? [{ id: 'keep', label: 'Keep current' }, { id: 'set', label: 'Replace' }, { id: 'clear', label: 'Clear' }]
    : [{ id: 'keep', label: 'Leave unset' }, { id: 'set', label: 'Set' }];
  return (
    <div className="flex flex-wrap gap-3 text-sm" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <label key={o.id} className="inline-flex items-center gap-1.5">
          <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} /> {o.label}
        </label>
      ))}
    </div>
  );
}

/**
 * Write-only secrets: the API never returns them, so the form only says
 * whether one is stored and offers keep / replace / clear. Typed values are
 * sent once and never shown again.
 */
export function SecretInputs({ form, setForm, hasUrl, hasCreds, errors, urlLabel = 'Stream URL' }: {
  form: SecretForm;
  setForm: (f: SecretForm) => void;
  hasUrl: boolean;
  hasCreds: boolean;
  errors: FormErrors;
  urlLabel?: string;
}) {
  const set = (k: keyof SecretForm) => (e: InputEvent) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <KeyRound className="h-4 w-4" /> Connection secrets <span className="font-normal text-slate-500">(stored encrypted; never shown again)</span>
      </p>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-slate-700">{urlLabel}: <Badge tone={hasUrl ? 'brand' : 'slate'}>{secretState(hasUrl)}</Badge></span>
          <ModePicker name="url_mode" value={form.url_mode} isSet={hasUrl} onChange={(m) => setForm({ ...form, url_mode: m })} />
        </div>
        {form.url_mode === 'set' && (
          <Field label={`New ${urlLabel.toLowerCase()}`} hint={errors.stream_url || 'e.g. rtsp://192.168.1.20:554/stream1'}>
            <input className={inputClass + ' font-mono'} value={form.stream_url} onChange={set('stream_url')} autoComplete="off" spellCheck={false} />
          </Field>
        )}
        {form.url_mode === 'clear' && <p className="text-xs text-amber-700">The stored {urlLabel.toLowerCase()} will be removed.</p>}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-slate-700">Username and password: <Badge tone={hasCreds ? 'brand' : 'slate'}>{secretState(hasCreds)}</Badge></span>
          <ModePicker name="cred_mode" value={form.cred_mode} isSet={hasCreds} onChange={(m) => setForm({ ...form, cred_mode: m })} />
        </div>
        {form.cred_mode === 'set' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Username" hint={errors.username}>
              <input className={inputClass} value={form.username} onChange={set('username')} autoComplete="off" />
            </Field>
            <Field label="Password" hint={errors.password}>
              <input type="password" className={inputClass} value={form.password} onChange={set('password')} autoComplete="new-password" />
            </Field>
          </div>
        )}
        {form.cred_mode === 'clear' && <p className="text-xs text-amber-700">The stored username and password will be removed.</p>}
      </div>
    </div>
  );
}

const text = (v: string) => (v.trim() ? v.trim() : null);
const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));

/** Gateways and NVRs of a farm, for the selects. */
function useFarmHardware(farmId: string) {
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [nvrs, setNvrs] = useState<Nvr[]>([]);
  useEffect(() => {
    if (!farmId) { setGateways([]); setNvrs([]); return; }
    listGateways({ farm_id: farmId }).then((g) => setGateways(g.filter((x) => x.status !== 'revoked'))).catch(() => setGateways([]));
    listNvrs({ farm_id: farmId }).then((n) => setNvrs(n.filter((x) => x.status !== 'revoked'))).catch(() => setNvrs([]));
  }, [farmId]);
  return { gateways, nvrs };
}

export function CameraDialog({ camera, farmId, onClose, onSaved }: { camera?: Camera; farmId: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    farm_id: camera?.farm_id || farmId || '', serial: camera?.serial || '', name: camera?.name || '',
    vendor: camera?.vendor || '', model: camera?.model || '', protocol: camera?.protocol || 'onvif', onvif_profile: camera?.onvif_profile || '',
    purpose_zone: camera?.purpose_zone || 'other', zone_label: camera?.zone_label || '', recording_mode: camera?.recording_mode || 'motion',
    snapshot_interval_s: String(camera?.snapshot_interval_s ?? ''), retention_days: String(camera?.retention_days ?? 30),
    latitude: String(camera?.latitude ?? ''), longitude: String(camera?.longitude ?? ''),
    gateway_id: camera?.gateway_id || '', nvr_id: camera?.nvr_id || '', notes: camera?.notes || '',
  });
  const [secrets, setSecrets] = useState<SecretForm>(emptySecretForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { gateways, nvrs } = useFarmHardware(form.farm_id);
  const set = (k: keyof typeof form) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    const s = secretBody(secrets);
    const errs: FormErrors = { ...s.errors };
    if (!camera && !form.farm_id) errs.farm_id = 'Choose the farm';
    if (!form.serial.trim()) errs.serial = 'Required';
    if (!form.name.trim()) errs.name = 'Required';
    const retention = Number(form.retention_days);
    if (!Number.isInteger(retention) || retention < 1 || retention > 3650) errs.retention_days = 'Whole days, 1–3650';
    setErrors(errs);
    setApiError(null);
    if (Object.keys(errs).length) return;
    const body: CameraBody = {
      serial: form.serial.trim(), name: form.name.trim(), vendor: text(form.vendor), model: text(form.model), protocol: form.protocol,
      onvif_profile: text(form.onvif_profile), purpose_zone: form.purpose_zone, zone_label: text(form.zone_label), recording_mode: form.recording_mode,
      snapshot_interval_s: num(form.snapshot_interval_s), retention_days: retention, latitude: num(form.latitude), longitude: num(form.longitude),
      gateway_id: form.gateway_id || null, nvr_id: form.nvr_id || null, notes: text(form.notes), ...s.body,
    };
    setSaving(true);
    try {
      if (camera) await updateCamera(camera.id, body);
      else await createCamera({ ...body, farm_id: form.farm_id });
      toast.success(camera ? 'Camera updated' : 'Camera registered. Assign the farm gateway, then activate it.');
      onSaved();
    } catch (e) {
      const err = e as CodedApiError;
      setErrors(apiFieldErrors(err));
      if (!err.fields?.length) setApiError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open title={camera ? `Edit ${camera.name}` : 'Register camera'} onClose={onClose} size="xl"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{camera ? 'Save' : 'Register'}</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        {!camera && (
          <Field label="Farm" required hint={errors.farm_id}>
            <FarmSelect value={form.farm_id} onChange={(id) => setForm((f) => ({ ...f, farm_id: id, gateway_id: '', nvr_id: '' }))} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Serial number" required hint={errors.serial}><input className={inputClass} value={form.serial} onChange={set('serial')} /></Field>
          <Field label="Name" required hint={errors.name}><input className={inputClass} value={form.name} onChange={set('name')} placeholder="e.g. Store door" /></Field>
          <Field label="Purpose" hint="Entrance and store cameras raise urgent (P1) offline alerts">
            <select className={inputClass} value={form.purpose_zone} onChange={set('purpose_zone')}>
              {PURPOSE_ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
            </select>
          </Field>
          <Field label="Zone / location label" hint={errors.zone_label}><input className={inputClass} value={form.zone_label} onChange={set('zone_label')} /></Field>
          <Field label="Vendor"><input className={inputClass} value={form.vendor} onChange={set('vendor')} /></Field>
          <Field label="Model"><input className={inputClass} value={form.model} onChange={set('model')} /></Field>
          <Field label="Protocol">
            <select className={inputClass} value={form.protocol} onChange={set('protocol')}>
              {PROTOCOLS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </Field>
          <Field label="ONVIF profile"><input className={inputClass} value={form.onvif_profile} onChange={set('onvif_profile')} placeholder="e.g. Profile S" /></Field>
          <Field label="Recording">
            <select className={inputClass} value={form.recording_mode} onChange={set('recording_mode')}>
              {RECORDING_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </Field>
          <Field label="Snapshot every (seconds)" hint={errors.snapshot_interval_s || 'Empty = no snapshots'}>
            <input type="number" min="0" max="86400" className={inputClass} value={form.snapshot_interval_s} onChange={set('snapshot_interval_s')} />
          </Field>
          <Field label="Keep footage (days)" required hint={errors.retention_days || 'Footage expires after this unless kept as incident evidence'}>
            <input type="number" min="1" max="3650" className={inputClass} value={form.retention_days} onChange={set('retention_days')} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Latitude" hint={errors.latitude}><input type="number" step="any" className={inputClass} value={form.latitude} onChange={set('latitude')} /></Field>
            <Field label="Longitude" hint={errors.longitude}><input type="number" step="any" className={inputClass} value={form.longitude} onChange={set('longitude')} /></Field>
          </div>
          <Field label="Farm gateway" hint={errors.gateway_id || 'Its edge agent uploads footage and heartbeats; required to activate'}>
            <select className={inputClass} value={form.gateway_id} onChange={set('gateway_id')}>
              <option value="">None</option>
              {gateways.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.serial})</option>)}
            </select>
          </Field>
          <Field label="Recorder (NVR)" hint={errors.nvr_id}>
            <select className={inputClass} value={form.nvr_id} onChange={set('nvr_id')}>
              <option value="">None</option>
              {nvrs.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.serial})</option>)}
            </select>
          </Field>
        </div>
        <SecretInputs form={secrets} setForm={setSecrets} hasUrl={!!camera?.has_stream_url} hasCreds={!!camera?.has_credentials} errors={errors} />
        <Field label="Notes"><textarea className={textareaClass} value={form.notes} onChange={set('notes')} /></Field>
      </div>
    </Dialog>
  );
}

export function NvrDialog({ nvr, farmId, onClose, onSaved }: { nvr?: Nvr; farmId: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    farm_id: nvr?.farm_id || farmId || '', serial: nvr?.serial || '', name: nvr?.name || '', vendor: nvr?.vendor || '', model: nvr?.model || '',
    storage_capacity_gb: String(nvr?.storage_capacity_gb ?? ''), gateway_id: nvr?.gateway_id || '', notes: nvr?.notes || '',
  });
  const [secrets, setSecrets] = useState<SecretForm>(emptySecretForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { gateways } = useFarmHardware(form.farm_id);
  const set = (k: keyof typeof form) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    const s = secretBody(secrets);
    const errs: FormErrors = { ...s.errors };
    if (!nvr && !form.farm_id) errs.farm_id = 'Choose the farm';
    if (!form.serial.trim()) errs.serial = 'Required';
    if (!form.name.trim()) errs.name = 'Required';
    setErrors(errs);
    setApiError(null);
    if (Object.keys(errs).length) return;
    const body: NvrBody = {
      serial: form.serial.trim(), name: form.name.trim(), vendor: text(form.vendor), model: text(form.model),
      storage_capacity_gb: num(form.storage_capacity_gb), gateway_id: form.gateway_id || null, notes: text(form.notes), ...s.body,
    };
    setSaving(true);
    try {
      if (nvr) await updateNvr(nvr.id, body);
      else await createNvr({ ...body, farm_id: form.farm_id });
      toast.success(nvr ? 'NVR updated' : 'NVR registered');
      onSaved();
    } catch (e) {
      const err = e as CodedApiError;
      setErrors(apiFieldErrors(err));
      if (!err.fields?.length) setApiError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open title={nvr ? `Edit ${nvr.name}` : 'Register NVR'} onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{nvr ? 'Save' : 'Register'}</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        {!nvr && (
          <Field label="Farm" required hint={errors.farm_id}>
            <FarmSelect value={form.farm_id} onChange={(id) => setForm((f) => ({ ...f, farm_id: id, gateway_id: '' }))} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Serial number" required hint={errors.serial}><input className={inputClass} value={form.serial} onChange={set('serial')} /></Field>
          <Field label="Name" required hint={errors.name}><input className={inputClass} value={form.name} onChange={set('name')} /></Field>
          <Field label="Vendor"><input className={inputClass} value={form.vendor} onChange={set('vendor')} /></Field>
          <Field label="Model"><input className={inputClass} value={form.model} onChange={set('model')} /></Field>
          <Field label="Storage (GB)" hint={errors.storage_capacity_gb}>
            <input type="number" min="0" step="any" className={inputClass} value={form.storage_capacity_gb} onChange={set('storage_capacity_gb')} />
          </Field>
          <Field label="Farm gateway" hint={errors.gateway_id}>
            <select className={inputClass} value={form.gateway_id} onChange={set('gateway_id')}>
              <option value="">None</option>
              {gateways.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.serial})</option>)}
            </select>
          </Field>
        </div>
        <SecretInputs form={secrets} setForm={setSecrets} hasUrl={!!nvr?.has_stream_url} hasCreds={!!nvr?.has_credentials} errors={errors} urlLabel="Endpoint URL" />
        <Field label="Notes"><textarea className={textareaClass} value={form.notes} onChange={set('notes')} /></Field>
      </div>
    </Dialog>
  );
}

export function RevokeEquipmentDialog({ item, kind, onClose, onDone }: { item: Camera | Nvr; kind: 'camera' | 'nvr'; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setSaving(true);
    try {
      await (kind === 'camera' ? revokeCamera : revokeNvr)(item.id, reason.trim());
      toast.success(`${item.name} revoked`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };
  return (
    <Dialog open title={`Revoke ${item.name}?`} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={submit} loading={saving} disabled={!reason.trim()}>Revoke</Button></>}>
      <div className="space-y-3 text-sm text-slate-600">
        <p>The gateway stops accepting footage and heartbeats for this {kind === 'camera' ? 'camera' : 'recorder'}, and its stored stream URL and credentials are erased. Footage already uploaded is kept. This cannot be undone.</p>
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
        <Field label="Reason" required><textarea className={textareaClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
      </div>
    </Dialog>
  );
}
