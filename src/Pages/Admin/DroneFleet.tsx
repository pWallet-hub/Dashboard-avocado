import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plane, UserRound, Plus, Pencil, Trash2, RefreshCw, KeyRound, ClipboardList } from 'lucide-react';
import {
  listAircraft, createAircraft, updateAircraft, deleteAircraft, listPilots, createPilot, updatePilot, deletePilot,
  type Aircraft, type AircraftBody, type AircraftStatus, type Pilot, type PilotBody, type PilotStatus,
} from '../../services/droneService';
import { listUsers, type User } from '../../services/usersService';
import type { CodedApiError } from '../../services/apiCall';
import { useToast } from '../../components/Ui/useToast';
import { useConfirm } from '../../components/Ui/useConfirm';
import {
  Page, PageHeader, Card, Badge, Button, Dialog, EmptyState, ErrorState, Field, Spinner, Table, Td, Tabs, inputClass, textareaClass, type Tone,
} from '../../components/Ui/kit';
import { formatDate } from '../Farmer/farmerShared';
import { splitIds } from '../Shared/drone/droneLogic';
import { secretState, type FormErrors, type SecretMode } from '../Shared/media/mediaLogic';

type InputEvent = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;
const apiFieldErrors = (e: CodedApiError): FormErrors => Object.fromEntries((e.fields || []).map((f) => [f.field, f.message]));
const text = (v: string) => (v.trim() ? v.trim() : null);
const dateOnly = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');

const AIRCRAFT_TONE: Record<AircraftStatus, Tone> = { active: 'brand', maintenance: 'amber', retired: 'slate' };
const PILOT_TONE: Record<PilotStatus, Tone> = { active: 'brand', suspended: 'amber', retired: 'slate' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function AircraftDialog({ aircraft, onClose, onSaved }: { aircraft?: Aircraft; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    serial: aircraft?.serial || '', name: aircraft?.name || '', manufacturer: aircraft?.manufacturer || '', model: aircraft?.model || '',
    regulatory_identifier: aircraft?.regulatory_identifier || '', firmware_version: aircraft?.firmware_version || '',
    battery_ids: (aircraft?.battery_ids || []).join(', '), status: aircraft?.status || 'active' as AircraftStatus,
    maintenance_due_at: dateOnly(aircraft?.maintenance_due_at), notes: aircraft?.notes || '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    const errs: FormErrors = {};
    if (!form.serial.trim()) errs.serial = 'Required';
    if (!form.name.trim()) errs.name = 'Required';
    const batteries = splitIds(form.battery_ids);
    if (batteries.length > 20) errs.battery_ids = 'At most 20 batteries';
    setErrors(errs);
    setApiError(null);
    if (Object.keys(errs).length) return;
    const body: AircraftBody = {
      serial: form.serial.trim(), name: form.name.trim(), manufacturer: text(form.manufacturer), model: text(form.model),
      regulatory_identifier: text(form.regulatory_identifier), firmware_version: text(form.firmware_version), battery_ids: batteries,
      status: form.status, maintenance_due_at: form.maintenance_due_at ? new Date(form.maintenance_due_at).toISOString() : null, notes: text(form.notes),
    };
    setSaving(true);
    try {
      if (aircraft) await updateAircraft(aircraft.id, body);
      else await createAircraft(body);
      toast.success(aircraft ? 'Aircraft updated' : 'Aircraft registered');
      onSaved();
    } catch (e) {
      const err = e as CodedApiError;
      setErrors(apiFieldErrors(err));
      if (!err.fields?.length) setApiError(err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog open title={aircraft ? `Edit ${aircraft.name}` : 'Register aircraft'} onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{aircraft ? 'Save' : 'Register'}</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Serial number" required hint={errors.serial}><input className={inputClass} value={form.serial} onChange={set('serial')} /></Field>
          <Field label="Name" required hint={errors.name}><input className={inputClass} value={form.name} onChange={set('name')} /></Field>
          <Field label="Manufacturer"><input className={inputClass} value={form.manufacturer} onChange={set('manufacturer')} /></Field>
          <Field label="Model"><input className={inputClass} value={form.model} onChange={set('model')} /></Field>
          <Field label="Registration (RCAA) id" hint={errors.regulatory_identifier}><input className={inputClass} value={form.regulatory_identifier} onChange={set('regulatory_identifier')} /></Field>
          <Field label="Firmware"><input className={inputClass} value={form.firmware_version} onChange={set('firmware_version')} /></Field>
          <Field label="Batteries" hint={errors.battery_ids || 'Ids separated by commas, e.g. B1, B2, B3'}>
            <input className={inputClass} value={form.battery_ids} onChange={set('battery_ids')} />
          </Field>
          <Field label="Status">
            <select className={inputClass} value={form.status} onChange={set('status')}>
              {(['active', 'maintenance', 'retired'] as const).map((s) => <option key={s} value={s}>{cap(s)}</option>)}
            </select>
          </Field>
          <Field label="Maintenance due" hint={errors.maintenance_due_at}>
            <input type="date" className={inputClass} value={form.maintenance_due_at} onChange={set('maintenance_due_at')} />
          </Field>
        </div>
        <Field label="Notes"><textarea className={textareaClass} value={form.notes} onChange={set('notes')} /></Field>
      </div>
    </Dialog>
  );
}

function PilotDialog({ pilot, existing, onClose, onSaved }: { pilot?: Pilot; existing: Pilot[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [form, setForm] = useState({
    user_id: '', licence_mode: 'keep' as SecretMode, licence_reference: '', licence_expires_at: dateOnly(pilot?.licence_expires_at),
    qualification: pilot?.qualification || '', status: pilot?.status || 'active' as PilotStatus, notes: pilot?.notes || '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (pilot) return;
    const taken = new Set(existing.map((p) => p.user_id));
    Promise.all([listUsers({ role: 'agent', status: 'active', limit: 200 }), listUsers({ role: 'admin', status: 'active', limit: 200 })])
      .then(([a, b]) => setUsers([...b, ...a].filter((u) => !taken.has(u.id))))
      .catch(() => setUsers([]));
  }, [pilot, existing]);

  const save = async () => {
    const errs: FormErrors = {};
    if (!pilot && !form.user_id) errs.user_id = 'Choose the staff member';
    if (form.licence_mode === 'set' && !form.licence_reference.trim()) errs.licence_reference = 'Enter the licence number, or keep the current one';
    setErrors(errs);
    setApiError(null);
    if (Object.keys(errs).length) return;
    const body: PilotBody = {
      licence_expires_at: form.licence_expires_at ? new Date(form.licence_expires_at).toISOString() : null,
      qualification: text(form.qualification), status: form.status, notes: text(form.notes),
      ...(form.licence_mode === 'set' ? { licence_reference: form.licence_reference.trim() } : form.licence_mode === 'clear' ? { licence_reference: null } : {}),
    };
    setSaving(true);
    try {
      if (pilot) await updatePilot(pilot.id, body);
      else await createPilot({ ...body, user_id: form.user_id });
      toast.success(pilot ? 'Pilot updated' : 'Pilot registered');
      onSaved();
    } catch (e) {
      const err = e as CodedApiError;
      setErrors(apiFieldErrors(err));
      if (!err.fields?.length) setApiError(err.message);
      setSaving(false);
    }
  };

  const hasLicence = !!pilot?.has_licence_reference;
  return (
    <Dialog open title={pilot ? `Edit pilot ${pilot.full_name ?? ''}` : 'Register pilot'} onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{pilot ? 'Save' : 'Register'}</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        {!pilot && (
          <Field label="Staff member" required hint={errors.user_id || 'An active administrator or VBA'}>
            <select className={inputClass} value={form.user_id} onChange={set('user_id')}>
              <option value="">Choose…</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.role === 'agent' ? 'VBA' : 'admin'}) · {u.email}</option>)}
            </select>
          </Field>
        )}
        <div className="space-y-2 rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm text-slate-700"><KeyRound className="h-4 w-4" /> Licence number: <Badge tone={hasLicence ? 'brand' : 'slate'}>{secretState(hasLicence)}</Badge></span>
            <div className="flex gap-3 text-sm" role="radiogroup" aria-label="Licence number">
              {(hasLicence ? [['keep', 'Keep current'], ['set', 'Replace'], ['clear', 'Clear']] : [['keep', 'Leave unset'], ['set', 'Set']]).map(([id, label]) => (
                <label key={id} className="inline-flex items-center gap-1.5">
                  <input type="radio" name="licence_mode" checked={form.licence_mode === id} onChange={() => setForm((f) => ({ ...f, licence_mode: id as SecretMode }))} /> {label}
                </label>
              ))}
            </div>
          </div>
          {form.licence_mode === 'set' && (
            <Field label="New licence number" hint={errors.licence_reference || 'Stored encrypted; never shown again'}>
              <input className={inputClass} value={form.licence_reference} onChange={set('licence_reference')} autoComplete="off" />
            </Field>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Licence expires" hint={errors.licence_expires_at || 'Pilots cannot be scheduled past this date'}>
            <input type="date" className={inputClass} value={form.licence_expires_at} onChange={set('licence_expires_at')} />
          </Field>
          <Field label="Status">
            <select className={inputClass} value={form.status} onChange={set('status')}>
              {(['active', 'suspended', 'retired'] as const).map((s) => <option key={s} value={s}>{cap(s)}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Qualification" hint={errors.qualification}><input className={inputClass} value={form.qualification} onChange={set('qualification')} placeholder="e.g. RCAA remote pilot, multirotor" /></Field>
        <Field label="Notes"><textarea className={textareaClass} value={form.notes} onChange={set('notes')} /></Field>
      </div>
    </Dialog>
  );
}

type DialogState = { type: 'aircraft'; item?: Aircraft } | { type: 'pilot'; item?: Pilot };

/** Admin: drone aircraft and pilots. Records used by a mission are retired, not deleted. */
export default function DroneFleet() {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<'aircraft' | 'pilots'>('aircraft');
  const [state, setState] = useState<{ loading: boolean; error: string | null; aircraft: Aircraft[]; pilots: Pilot[] }>({ loading: true, error: null, aircraft: [], pilots: [] });
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const [aircraft, pilots] = await Promise.all([listAircraft(), listPilots()]);
      setState({ loading: false, error: null, aircraft, pilots });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async (kind: 'aircraft' | 'pilot', id: string, name: string) => {
    if (!(await confirm(`Delete ${name}? Only records never used by a mission can be deleted; otherwise set the status to retired.`, { title: 'Delete', confirmLabel: 'Delete' }))) return;
    try {
      await (kind === 'aircraft' ? deleteAircraft : deletePilot)(id);
      toast.success(`${name} deleted`);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const closeAndReload = () => { setDialog(null); load(); };
  const due = (a: Aircraft) => !!a.maintenance_due_at && new Date(a.maintenance_due_at).getTime() <= Date.now();

  return (
    <Page>
      <PageHeader icon={Plane} title="Drone Fleet" subtitle="Aircraft and pilots available for missions. Licence numbers are write-only."
        actions={<>
          <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
          <Link to="/dashboard/admin/drone-missions"><Button variant="secondary" icon={ClipboardList}>Missions</Button></Link>
        </>} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: 'aircraft', label: 'Aircraft', icon: Plane, count: state.aircraft.length },
          { id: 'pilots', label: 'Pilots', icon: UserRound, count: state.pilots.length },
        ]} />
        {tab === 'aircraft'
          ? <Button icon={Plus} onClick={() => setDialog({ type: 'aircraft' })}>Register aircraft</Button>
          : <Button icon={Plus} onClick={() => setDialog({ type: 'pilot' })}>Register pilot</Button>}
      </div>
      <Card padded={false}>
        {state.loading ? <Spinner /> : state.error ? <ErrorState message={state.error} onRetry={load} /> : tab === 'aircraft' ? (
          state.aircraft.length ? (
            <Table head={['Aircraft', 'Registration', 'Batteries', 'Status', 'Maintenance due', '']}>
              {state.aircraft.map((a) => (
                <tr key={a.id}>
                  <Td><p className="font-medium text-slate-900">{a.name}</p><p className="text-xs text-slate-500">{a.serial}{a.manufacturer ? ` · ${a.manufacturer}` : ''}{a.model ? ` ${a.model}` : ''}</p></Td>
                  <Td>{a.regulatory_identifier || '—'}</Td>
                  <Td className="max-w-[14rem] truncate text-xs">{a.battery_ids.length ? a.battery_ids.join(', ') : '—'}</Td>
                  <Td><Badge tone={AIRCRAFT_TONE[a.status]}>{cap(a.status)}</Badge></Td>
                  <Td>{a.maintenance_due_at ? <>{formatDate(a.maintenance_due_at)}{due(a) && <Badge tone="rose" className="ml-1">Due</Badge>}</> : '—'}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ type: 'aircraft', item: a })}>Edit</Button>
                      <Button size="sm" variant="ghost" icon={Trash2} onClick={() => remove('aircraft', a.id, a.name)}>Delete</Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
          ) : <EmptyState icon={Plane} title="No aircraft" description="Register the drones missions can be flown with." />
        ) : state.pilots.length ? (
          <Table head={['Pilot', 'Qualification', 'Licence', 'Status', '']}>
            {state.pilots.map((p) => (
              <tr key={p.id}>
                <Td><p className="font-medium text-slate-900">{p.full_name ?? '—'}</p><p className="text-xs text-slate-500">{p.email}{p.phone ? ` · ${p.phone}` : ''}</p></Td>
                <Td>{p.qualification || '—'}</Td>
                <Td>
                  <Badge tone={p.has_licence_reference ? 'brand' : 'slate'}>{p.has_licence_reference ? 'Number on file' : 'No number'}</Badge>
                  <p className="mt-1 text-xs text-slate-500">
                    {p.licence_expires_at ? `Expires ${formatDate(p.licence_expires_at)}` : 'No expiry recorded'}
                    {!p.licence_valid && <Badge tone="rose" className="ml-1">Expired</Badge>}
                  </p>
                </Td>
                <Td><Badge tone={PILOT_TONE[p.status]}>{cap(p.status)}</Badge></Td>
                <Td className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ type: 'pilot', item: p })}>Edit</Button>
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => remove('pilot', p.id, p.full_name ?? 'pilot')}>Delete</Button>
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={UserRound} title="No pilots" description="Register staff (administrators or VBAs) who fly missions." />}
      </Card>
      {dialog?.type === 'aircraft' && <AircraftDialog aircraft={dialog.item} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.type === 'pilot' && <PilotDialog pilot={dialog.item} existing={state.pilots} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
    </Page>
  );
}
