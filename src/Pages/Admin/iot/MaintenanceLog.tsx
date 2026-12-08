import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Plus, RefreshCw, Wrench } from 'lucide-react';
import {
  listMaintenance, createMaintenance, MAINTENANCE_TYPES,
  type Device, type Gateway, type Maintenance, type MaintenanceType,
} from '../../../services/iotService';
import type { ApiError } from '../../../services/apiClient';
import { useToast } from '../../../components/Ui/useToast';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Spinner, Table, Td, inputClass, textareaClass } from '../../../components/Ui/kit';
import { formatDate } from '../../Farmer/farmerShared';
import { maintenanceBody, toLocalInput, type FormErrors, type MaintenanceForm } from '../../Shared/iot/iotLogic';

// Literal class names so Tailwind generates them.
const sized = inputClass.replace('w-full', 'w-full sm:w-64');

const TYPE_LABEL: Record<string, string> = Object.fromEntries(MAINTENANCE_TYPES.map((t) => [t.id, t.label]));

/** "d:<id>" / "g:<id>" filter or target value. */
export type HardwareRef = string;

function HardwareOptions({ devices, gateways }: { devices: Device[]; gateways: Gateway[] }) {
  return (
    <>
      {devices.length > 0 && (
        <optgroup label="Devices">
          {devices.map((d) => <option key={d.id} value={`d:${d.id}`}>{d.name} ({d.serial}){d.status === 'revoked' ? ' · revoked' : ''}</option>)}
        </optgroup>
      )}
      {gateways.length > 0 && (
        <optgroup label="Gateways">
          {gateways.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.name} ({g.serial}){g.status === 'revoked' ? ' · revoked' : ''}</option>)}
        </optgroup>
      )}
    </>
  );
}

function MaintenanceDialog({ devices, gateways, target, onClose, onSaved }: {
  devices: Device[];
  gateways: Gateway[];
  target: HardwareRef;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<MaintenanceForm>({
    target, type: 'inspection', finding: '', action_taken: '', performed_at: toLocalInput(), next_action_at: '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof MaintenanceForm) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    const { body, errors: errs } = maintenanceBody(form);
    setErrors(errs);
    setApiError(null);
    if (!body) return;
    setSaving(true);
    try {
      await createMaintenance(body);
      toast.success('Maintenance recorded');
      onSaved();
    } catch (e) {
      const err = e as ApiError;
      setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field === 'device_id' ? 'target' : f.field, f.message])));
      if (!err.fields?.length) setApiError(err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog open title="Record maintenance" subtitle="The log is append-only: correct a wrong entry with a new one." onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>Record</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Hardware" required hint={errors.target}>
            <select className={inputClass} value={form.target} onChange={set('target')}>
              <option value="">Choose…</option>
              <HardwareOptions devices={devices} gateways={gateways} />
            </select>
          </Field>
          <Field label="Type" required hint={errors.type}>
            <select className={inputClass} value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as MaintenanceType }))}>
              {MAINTENANCE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Performed at" required hint={errors.performed_at}>
            <input type="datetime-local" className={inputClass} value={form.performed_at} max={toLocalInput()} onChange={set('performed_at')} />
          </Field>
          <Field label="Next action due" hint={errors.next_action_at || 'Optional, e.g. next battery change'}>
            <input type="datetime-local" className={inputClass} value={form.next_action_at} onChange={set('next_action_at')} />
          </Field>
        </div>
        <Field label="Finding" required hint={errors.finding}>
          <textarea className={textareaClass} value={form.finding} onChange={set('finding')} placeholder="What was found on site" />
        </Field>
        <Field label="Action taken" hint={errors.action_taken}>
          <textarea className={textareaClass} value={form.action_taken} onChange={set('action_taken')} />
        </Field>
      </div>
    </Dialog>
  );
}

/** Maintenance log for the selected farm (or all farms), filterable by device or gateway. */
export default function MaintenanceLog({ farmId, devices, gateways }: { farmId: string; devices: Device[]; gateways: Gateway[] }) {
  const [filter, setFilter] = useState<HardwareRef>('');
  const [rows, setRows] = useState<Maintenance[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [adding, setAdding] = useState(false);

  // A filter from another farm no longer applies.
  useEffect(() => { setFilter(''); }, [farmId]);

  const load = useCallback(async () => {
    setError(null);
    setRows(null);
    const params: Record<string, string> = {};
    if (farmId) params.farm_id = farmId;
    if (filter.startsWith('d:')) params.device_id = filter.slice(2);
    if (filter.startsWith('g:')) params.gateway_id = filter.slice(2);
    try {
      setRows(await listMaintenance(params));
    } catch (e) {
      setError(e as ApiError);
    }
  }, [farmId, filter]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select className={sized} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Hardware">
          <option value="">All hardware{farmId ? ' on this farm' : ''}</option>
          <HardwareOptions devices={devices} gateways={gateways} />
        </select>
        <div className="flex gap-2">
          <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
          <Button icon={Plus} onClick={() => setAdding(true)} disabled={!devices.length && !gateways.length}>Record maintenance</Button>
        </div>
      </div>
      <Card padded={false}>
        {error ? <ErrorState message={error.message} onRetry={load} /> : !rows ? <Spinner /> : rows.length ? (
          <Table head={['Performed', 'Type', 'Hardware', 'Farm', 'Finding / action', 'Next action']}>
            {rows.map((m) => (
              <tr key={m.id}>
                <Td>{formatDate(m.performed_at, true)}</Td>
                <Td><Badge tone={m.type === 'replacement' || m.type === 'decommission' ? 'amber' : 'slate'}>{TYPE_LABEL[m.type] || m.type}</Badge></Td>
                <Td>
                  {m.device_name && <p className="text-slate-900">{m.device_name} <span className="text-xs text-slate-500">{m.device_serial}</span></p>}
                  {m.gateway_name && <p className={m.device_name ? 'text-xs text-slate-500' : 'text-slate-900'}>Gateway {m.gateway_name} <span className="text-xs text-slate-500">{m.gateway_serial}</span></p>}
                </Td>
                <Td>{m.farm_name || '—'}</Td>
                <Td className="max-w-md whitespace-normal">
                  <p>{m.finding}</p>
                  {m.action_taken && <p className="mt-1 text-xs text-slate-500">Action: {m.action_taken}</p>}
                </Td>
                <Td>{m.next_action_at ? formatDate(m.next_action_at) : '—'}</Td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={Wrench} title="No maintenance recorded" description="Inspections, repairs, battery changes and replacements appear here." />}
      </Card>
      {adding && (
        <MaintenanceDialog devices={devices} gateways={gateways} target={filter} onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); load(); }} />
      )}
    </div>
  );
}
