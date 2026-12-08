import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plane, Plus, RefreshCw, ChevronRight } from 'lucide-react';
import { listMissions, createMission, REQUEST_TYPES, type Mission, type MissionStatus, type RequestType } from '../../services/droneService';
import type { Pagination as PageInfo } from '../../services/apiClient';
import type { CodedApiError } from '../../services/apiCall';
import { useToast } from '../../components/Ui/useToast';
import {
  Page, PageHeader, Card, Badge, Button, Dialog, EmptyState, ErrorState, Field, Pagination, Spinner, Table, Td, inputClass, textareaClass,
} from '../../components/Ui/kit';
import { formatDate } from '../Farmer/farmerShared';
import RoleFarmSelect from './media/RoleFarmSelect';
import { MISSION_STATUS, formatMoney, missionStatus, type DroneRole, type FormErrors } from './drone/droneLogic';

const sized = inputClass.replace('w-full', 'w-full sm:w-48');
const requestLabel = (t: string) => REQUEST_TYPES.find((r) => r.id === t)?.label ?? t;

export function MissionStatusBadge({ status }: { status: MissionStatus }) {
  const s = missionStatus(status);
  return <span title={s.help}><Badge tone={s.tone}>{s.label}</Badge></span>;
}

function RequestDialog({ role, farmId, onClose, onCreated }: { role: DroneRole; farmId: string; onClose: () => void; onCreated: (m: Mission) => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    farm_id: farmId, request_type: 'survey' as RequestType, purpose: '', requested_outcome: '', area_description: '', planned_altitude_m: '', sensor_package: '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    const errs: FormErrors = {};
    if (!form.farm_id) errs.farm_id = 'Choose the farm';
    if (!form.purpose.trim()) errs.purpose = 'Say what the flight is for';
    const alt = form.planned_altitude_m.trim() ? Number(form.planned_altitude_m) : undefined;
    if (alt !== undefined && (!Number.isFinite(alt) || alt <= 0 || alt > 500)) errs.planned_altitude_m = 'Metres, 1–500';
    setErrors(errs);
    setApiError(null);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const m = await createMission({
        farm_id: form.farm_id, request_type: form.request_type, purpose: form.purpose.trim(),
        ...(form.requested_outcome.trim() ? { requested_outcome: form.requested_outcome.trim() } : {}),
        ...(form.area_description.trim() ? { area_description: form.area_description.trim() } : {}),
        ...(form.sensor_package.trim() ? { sensor_package: form.sensor_package.trim() } : {}),
        ...(alt !== undefined ? { planned_altitude_m: alt } : {}),
      });
      toast.success(`Mission ${m.mission_number} requested. Operations will review it and send a quote.`);
      onCreated(m);
    } catch (e) {
      const err = e as CodedApiError;
      setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])));
      if (!err.fields?.length) setApiError(err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog open title="Request a drone mission" onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>Request</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        <Field label="Farm" required hint={errors.farm_id || (role === 'agent' ? 'Farms in your territory' : undefined)}>
          <RoleFarmSelect role={role} value={form.farm_id} onChange={(id) => setForm((f) => ({ ...f, farm_id: id }))} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" required>
            <select className={inputClass} value={form.request_type} onChange={set('request_type')}>
              {REQUEST_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Planned altitude (m)" hint={errors.planned_altitude_m || 'Optional; the engineer decides'}>
            <input type="number" min="1" max="500" className={inputClass} value={form.planned_altitude_m} onChange={set('planned_altitude_m')} />
          </Field>
        </div>
        <Field label="Purpose" required hint={errors.purpose}>
          <textarea className={textareaClass} value={form.purpose} onChange={set('purpose')} maxLength={2000} placeholder="e.g. Check tree health in the lower block after the hail" />
        </Field>
        <Field label="What result do you need?" hint={errors.requested_outcome}>
          <textarea className={textareaClass} value={form.requested_outcome} onChange={set('requested_outcome')} maxLength={2000} placeholder="e.g. Map of stressed trees" />
        </Field>
        <Field label="Area to fly" hint={errors.area_description}>
          <input className={inputClass} value={form.area_description} onChange={set('area_description')} maxLength={1000} placeholder="e.g. Whole farm, or the 2 ha below the road" />
        </Field>
        <Field label="Camera / sensor" hint={errors.sensor_package}>
          <input className={inputClass} value={form.sensor_package} onChange={set('sensor_package')} maxLength={200} placeholder="e.g. RGB, multispectral" />
        </Field>
        <p className="text-xs text-slate-500">The farm owner must authorize the flight before it takes place. A quote and deposit come first.</p>
      </div>
    </Dialog>
  );
}

const SUBTITLE: Record<DroneRole, string> = {
  admin: 'Every mission: technical review, quote, scheduling, pre-flight, flight logs, findings and delivery.',
  agent: 'Drone missions for farms in your territory. Request a mission for a farmer and follow its progress.',
  farmer: 'Request a drone flight over your farm, authorize it, and accept the results.',
};

/** Drone missions list with filters and the request form. */
export default function DroneMissions({ role }: { role: DroneRole }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const farmId = params.get('farm') || '';
  const status = (params.get('status') || '') as MissionStatus | '';
  const [page, setPage] = useState(1);
  const [state, setState] = useState<{ loading: boolean; error: string | null; rows: Mission[]; pagination: Partial<PageInfo> }>({ loading: true, error: null, rows: [], pagination: {} });
  const [requesting, setRequesting] = useState(false);
  const setParam = (k: string) => (v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  useEffect(() => { setPage(1); }, [farmId, status]);
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await listMissions({ farm_id: farmId || undefined, status: status || undefined, page, limit: 20 });
      setState({ loading: false, error: null, rows: r.data, pagination: r.pagination });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, [farmId, status, page]);
  useEffect(() => { load(); }, [load]);

  const base = `/dashboard/${role}/drone-missions`;
  return (
    <Page>
      <PageHeader icon={Plane} title="Drone Missions" subtitle={SUBTITLE[role]}
        actions={<>
          <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
          {role === 'admin' && <Link to="/dashboard/admin/drone-fleet"><Button variant="secondary" icon={Plane}>Fleet</Button></Link>}
          <Button icon={Plus} onClick={() => setRequesting(true)}>Request mission</Button>
        </>} />
      <div className="flex flex-wrap gap-2">
        <RoleFarmSelect role={role} value={farmId} onChange={setParam('farm')} allowAll />
        <select className={sized} value={status} onChange={(e) => setParam('status')(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {(Object.keys(MISSION_STATUS) as MissionStatus[]).map((s) => <option key={s} value={s}>{MISSION_STATUS[s].label}</option>)}
        </select>
      </div>
      <Card padded={false}>
        {state.loading && !state.rows.length ? <Spinner /> : state.error ? <ErrorState message={state.error} onRetry={load} /> : state.rows.length ? (
          <Table head={['Mission', 'Farm', 'Type', 'Status', 'Owner consent', 'Flight', 'Quote', '']}>
            {state.rows.map((m) => (
              <tr key={m.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`${base}/${m.id}`)}>
                <Td><p className="font-medium text-slate-900">{m.mission_number}</p><p className="text-xs text-slate-500">Requested {formatDate(m.created_at)}</p></Td>
                <Td>{m.farm_name ?? '—'}</Td>
                <Td>{requestLabel(m.request_type)}</Td>
                <Td><MissionStatusBadge status={m.status} /></Td>
                <Td>{m.owner_consent_at ? <Badge tone="brand">Given</Badge> : ['accepted', 'cancelled'].includes(m.status) ? '—' : <Badge tone="amber">Not yet</Badge>}</Td>
                <Td>{m.scheduled_at ? formatDate(m.scheduled_at, true) : '—'}</Td>
                <Td>{formatMoney(m.quote_amount_minor, m.currency)}</Td>
                <Td className="text-right"><ChevronRight className="inline h-4 w-4 text-slate-400" /></Td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={Plane} title="No missions" description="Request a drone mission to survey, inspect or map a farm." />}
        {(state.pagination.totalPages ?? 1) > 1 && <Pagination page={page} totalPages={state.pagination.totalPages} total={state.pagination.total} onChange={setPage} />}
      </Card>
      {requesting && <RequestDialog role={role} farmId={farmId} onClose={() => setRequesting(false)} onCreated={(m) => navigate(`${base}/${m.id}`)} />}
    </Page>
  );
}
