import { useEffect, useState } from 'react';
import { createSecurityEvent, listCameras, reviewSecurityEvent, EVENT_TYPES, type Camera, type SecurityEvent, type SecurityEventType } from '../../../services/cameraService';
import { getMedia, type MediaAsset } from '../../../services/mediaService';
import type { CodedApiError } from '../../../services/apiCall';
import { useToast } from '../../../components/Ui/useToast';
import { Badge, Button, Dialog, Field, Spinner, inputClass, textareaClass } from '../../../components/Ui/kit';
import { formatDate } from '../../Farmer/farmerShared';
import FarmSelect from '../iot/FarmSelect';
import { toLocalInput } from '../iot/iotLogic';
import { MediaViewer } from '../media/MediaView';
import { eventTitle, reviewBody, reviewLabel, type FormErrors, type MediaRole, type ReviewForm } from '../media/mediaLogic';

/** Footage attached to an event, loaded on demand. */
function EventFootage({ assetId, role }: { assetId: string; role: MediaRole }) {
  const [asset, setAsset] = useState<MediaAsset | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getMedia(assetId).then(setAsset).catch((e: Error) => setError(e.message)); }, [assetId]);
  if (error) return <p className="text-sm text-rose-700">{error}</p>;
  if (!asset) return <Spinner label="Loading footage…" />;
  return <MediaViewer asset={asset} role={role} />;
}

const DECISIONS = [
  { id: 'dismissed', label: 'Dismiss', help: 'Nothing of concern (animal, wind, shadow, staff…)' },
  { id: 'confirmed', label: 'Confirm', help: 'It happened; footage is kept as incident evidence' },
  { id: 'escalated', label: 'Escalate', help: 'Confirm and alert administrators for urgent follow-up' },
] as const;

/** Review a suggested event: look at the footage, then confirm, dismiss or escalate. */
export function ReviewEventDialog({ event, role, onClose, onDone }: { event: SecurityEvent; role: MediaRole; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState<ReviewForm>({ decision: '', resolution: '', create_work_order: false });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const label = reviewLabel(event.review_status);

  const submit = async () => {
    const { body, errors: errs } = reviewBody(form);
    setErrors(errs);
    setApiError(null);
    if (!body) return;
    setSaving(true);
    try {
      await reviewSecurityEvent(event.id, body);
      toast.success('Review recorded');
      onDone();
    } catch (e) {
      const err = e as CodedApiError;
      setApiError(err.status === 409 ? `${err.message}. Someone else reviewed it first; reload the list.` : err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog open title={eventTitle(event)} subtitle={`${event.camera_name ?? 'No camera'} · ${event.farm_name} · ${formatDate(event.observed_at, true)}`}
      onClose={onClose} size="xl"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>Record review</Button></>}>
      <div className="space-y-4">
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Badge tone={label.tone} className="mr-2">{label.label}</Badge>{label.help} Do not treat it as an accusation.
        </p>
        {event.description && <p className="text-sm text-slate-700">{event.description}</p>}
        {event.media_asset_id
          ? <EventFootage assetId={event.media_asset_id} role={role} />
          : <p className="text-sm text-slate-500">No footage is attached to this event.</p>}
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-slate-700">Decision <span className="text-rose-600">*</span></legend>
          {DECISIONS.map((d) => (
            <label key={d.id} className="flex items-start gap-2 text-sm">
              <input type="radio" name="decision" className="mt-1" checked={form.decision === d.id}
                onChange={() => setForm((f) => ({ ...f, decision: d.id, create_work_order: d.id === 'dismissed' ? false : f.create_work_order }))} />
              <span><span className="font-medium text-slate-800">{d.label}</span> <span className="text-slate-500">— {d.help}</span></span>
            </label>
          ))}
          {errors.decision && <p className="text-xs text-rose-700">{errors.decision}</p>}
        </fieldset>
        <Field label="What did you find?" required hint={errors.resolution}>
          <textarea className={textareaClass} value={form.resolution} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, resolution: e.target.value }))} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.create_work_order} disabled={form.decision === 'dismissed'}
            onChange={(e) => setForm((f) => ({ ...f, create_work_order: e.target.checked }))} />
          Open a follow-up service request
        </label>
        {errors.create_work_order && <p className="text-xs text-rose-700">{errors.create_work_order}</p>}
      </div>
    </Dialog>
  );
}

/** Admin: record an event reported by phone, a guard, etc. It starts as a suggested event like any other. */
export function ReportEventDialog({ farmId, onClose, onDone }: { farmId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ farm_id: farmId, event_type: 'person' as SecurityEventType, observed_at: toLocalInput(), camera_id: '', description: '' });
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!form.farm_id) { setCameras([]); return; }
    listCameras({ farm_id: form.farm_id }).then(setCameras).catch(() => setCameras([]));
  }, [form.farm_id]);

  const submit = async () => {
    const errs: FormErrors = {};
    if (!form.farm_id) errs.farm_id = 'Choose the farm';
    if (!form.observed_at) errs.observed_at = 'Required';
    setErrors(errs);
    setApiError(null);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await createSecurityEvent({
        farm_id: form.farm_id, event_type: form.event_type, observed_at: new Date(form.observed_at).toISOString(),
        ...(form.camera_id ? { camera_id: form.camera_id } : {}), ...(form.description.trim() ? { description: form.description.trim() } : {}),
      });
      toast.success('Event recorded for review');
      onDone();
    } catch (e) {
      const err = e as CodedApiError;
      setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])));
      if (!err.fields?.length) setApiError(err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog open title="Report a security event" onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>Record</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        <Field label="Farm" required hint={errors.farm_id}><FarmSelect value={form.farm_id} onChange={(id) => setForm((f) => ({ ...f, farm_id: id, camera_id: '' }))} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type" required hint={errors.event_type}>
            <select className={inputClass} value={form.event_type} onChange={(e) => setForm((f) => ({ ...f, event_type: e.target.value as SecurityEventType }))}>
              {EVENT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="When" required hint={errors.observed_at}>
            <input type="datetime-local" className={inputClass} value={form.observed_at} onChange={(e) => setForm((f) => ({ ...f, observed_at: e.target.value }))} />
          </Field>
          <Field label="Camera" hint={errors.camera_id}>
            <select className={inputClass} value={form.camera_id} onChange={(e) => setForm((f) => ({ ...f, camera_id: e.target.value }))}>
              <option value="">None</option>
              {cameras.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description" hint={errors.description}>
          <textarea className={textareaClass} value={form.description} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
        </Field>
      </div>
    </Dialog>
  );
}
