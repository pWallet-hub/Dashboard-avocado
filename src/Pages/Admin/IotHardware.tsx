import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Cpu, Router, Plus, RefreshCw, KeyRound, Ban, CheckCircle2, Pencil, Radio, SlidersHorizontal, Replace, Wrench, BellRing } from 'lucide-react';
import {
  listGateways, listDevices, createGateway, updateGateway, revokeGateway, createDevice, updateDevice, activateDevice, revokeDevice,
  freshnessOf, ago, DEVICE_TYPES,
  type Device, type DeviceCreate, type DeviceStatus, type DeviceType, type DeviceUpdate, type Gateway, type GatewayCreate,
  type GatewayStatus, type GatewayUpdate,
} from '../../services/iotService';
import type { ApiError } from '../../services/apiClient';
import { useToast } from '../../components/Ui/useToast';
import {
  Page, PageHeader, Card, Badge, Button, Field, inputClass, textareaClass, EmptyState, Spinner, ErrorState, Dialog, Table, Td, Tabs,
  type Tone,
} from '../../components/Ui/kit';
import { FreshnessBadge } from '../Shared/FarmSensors';
import FarmSelect from '../Shared/iot/FarmSelect';
import { deviceCalibrationSummary, formatPacketLoss, packetLossTone } from '../Shared/iot/iotLogic';
import { CalibrationDialog, ReplaceDialog, WaiverDialog } from './iot/DeviceDialogs';
import MaintenanceLog from './iot/MaintenanceLog';

const STATUS_TONE: Record<GatewayStatus | DeviceStatus, Tone> = { pending: 'amber', active: 'brand', revoked: 'slate', commissioning: 'blue' };
const STATUS_LABEL: Record<GatewayStatus | DeviceStatus, string> = { pending: 'Needs key', active: 'Active', revoked: 'Revoked', commissioning: 'Being installed' };

const fieldError = (err: ApiError | null, field: string) => err?.fields?.find((f) => f.field === field)?.message;

type InputEvent = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

interface GatewayDialogProps {
  gateway?: Gateway;
  farmId: string;
  onClose: () => void;
  onSaved: () => void;
}

function GatewayDialog({ gateway, farmId, onClose, onSaved }: GatewayDialogProps) {
  const toast = useToast();
  const [form, setForm] = useState({
    farm_id: farmId || '', serial: '', name: gateway?.name || '', public_key: '',
    firmware_version: gateway?.firmware_version || '', notes: gateway?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const set = (k: keyof typeof form) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (gateway) {
        const body: GatewayUpdate = { name: form.name, firmware_version: form.firmware_version || null, notes: form.notes || null };
        if (form.public_key.trim()) body.public_key = form.public_key.trim();
        await updateGateway(gateway.id, body);
        toast.success(form.public_key.trim() ? 'Key saved; the gateway can now send data' : 'Gateway updated');
      } else {
        const body: GatewayCreate = { farm_id: form.farm_id, serial: form.serial.trim(), name: form.name.trim() };
        if (form.public_key.trim()) body.public_key = form.public_key.trim();
        if (form.firmware_version) body.firmware_version = form.firmware_version;
        if (form.notes) body.notes = form.notes;
        await createGateway(body);
        toast.success('Gateway registered');
      }
      onSaved();
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open title={gateway ? `Edit ${gateway.name}` : 'Register gateway'} onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{gateway ? 'Save' : 'Register'}</Button></>}>
      <div className="space-y-4">
        {error && !error.fields && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error.message}</p>}
        {!gateway && (
          <>
            <Field label="Farm" required hint={fieldError(error, 'farm_id')}>
              <FarmSelect value={form.farm_id} onChange={(id) => setForm((f) => ({ ...f, farm_id: id }))} />
            </Field>
            <Field label="Serial number" required hint={fieldError(error, 'serial') || 'As printed on the gateway, e.g. GW-0001'}>
              <input className={inputClass} value={form.serial} onChange={set('serial')} />
            </Field>
          </>
        )}
        <Field label="Name" required hint={fieldError(error, 'name')}>
          <input className={inputClass} value={form.name} onChange={set('name')} placeholder="e.g. Main gateway, near the store" />
        </Field>
        <Field label={gateway?.has_public_key ? 'Replace public key' : 'Public key'}
          hint={fieldError(error, 'public_key') || (gateway?.has_public_key
            ? `Current key fingerprint ${gateway.public_key_fingerprint}. Paste a new key only to rotate it; the old key stops working at once.`
            : 'Shown by the gateway on first start. Without it the gateway is registered but cannot send data.')}>
          <input className={inputClass + ' font-mono'} value={form.public_key} onChange={set('public_key')} placeholder="base64, 44 characters" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Firmware version"><input className={inputClass} value={form.firmware_version} onChange={set('firmware_version')} /></Field>
        </div>
        <Field label="Notes"><textarea className={textareaClass} value={form.notes} onChange={set('notes')} /></Field>
      </div>
    </Dialog>
  );
}

interface DeviceDialogProps {
  device?: Device;
  gateways: Gateway[];
  onClose: () => void;
  onSaved: () => void;
}

function DeviceDialog({ device, gateways, onClose, onSaved }: DeviceDialogProps) {
  const toast = useToast();
  const [form, setForm] = useState({
    gateway_id: device?.gateway_id || gateways.find((g) => g.status !== 'revoked')?.id || '',
    serial: '', name: device?.name || '', device_type: (device?.device_type || 'soil_station') as DeviceType,
    mesh_node_id: device?.mesh_node_id || '', zone_label: device?.zone_label || '',
    interval_min: String(Math.round((device?.report_interval_seconds || 900) / 60)),
    // Text inputs hold strings; empty means "not set".
    low_battery_mv: device ? String(device.low_battery_mv ?? '') : '3300',
    latitude: String(device?.latitude ?? ''), longitude: String(device?.longitude ?? ''),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const set = (k: keyof typeof form) => (e: InputEvent) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const num = (v: string) => (v.trim() === '' ? null : Number(v));

  const save = async () => {
    setSaving(true);
    setError(null);
    const body: DeviceUpdate = {
      name: form.name.trim(),
      mesh_node_id: form.mesh_node_id.trim() || null,
      zone_label: form.zone_label.trim() || null,
      report_interval_seconds: Math.round(Number(form.interval_min) * 60),
      low_battery_mv: num(form.low_battery_mv),
      latitude: num(form.latitude),
      longitude: num(form.longitude),
    };
    try {
      if (device) {
        await updateDevice(device.id, body);
        toast.success('Device updated');
      } else {
        const create: DeviceCreate = { ...body, name: form.name.trim(), serial: form.serial.trim(), gateway_id: form.gateway_id, device_type: form.device_type };
        await createDevice(create);
        toast.success('Device registered. Power it on; accept the installation after its first reading arrives.');
      }
      onSaved();
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open title={device ? `Edit ${device.name}` : 'Register device'} onClose={onClose} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{device ? 'Save' : 'Register'}</Button></>}>
      <div className="space-y-4">
        {error && !error.fields && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error.message}</p>}
        {!device && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Gateway" required hint={fieldError(error, 'gateway_id') || 'The device belongs to this gateway\'s farm'}>
              <select className={inputClass} value={form.gateway_id} onChange={set('gateway_id')}>
                {gateways.filter((g) => g.status !== 'revoked').map((g) => <option key={g.id} value={g.id}>{g.name} ({g.farm_name})</option>)}
              </select>
            </Field>
            <Field label="Type">
              <select className={inputClass} value={form.device_type} onChange={set('device_type')}>
                {DEVICE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="Serial number" required hint={fieldError(error, 'serial')}>
              <input className={inputClass} value={form.serial} onChange={set('serial')} />
            </Field>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required hint={fieldError(error, 'name')}>
            <input className={inputClass} value={form.name} onChange={set('name')} placeholder="e.g. Block A soil station" />
          </Field>
          <Field label="Mesh node id" hint={fieldError(error, 'mesh_node_id') || 'The radio id the gateway hears, e.g. !a1b2c3d4'}>
            <input className={inputClass + ' font-mono'} value={form.mesh_node_id} onChange={set('mesh_node_id')} />
          </Field>
          <Field label="Zone / block"><input className={inputClass} value={form.zone_label} onChange={set('zone_label')} /></Field>
          <Field label="Reports every (minutes)" hint={fieldError(error, 'report_interval_seconds') || 'Used to decide when data is late. Default 15.'}>
            <input type="number" min="1" max="1440" className={inputClass} value={form.interval_min} onChange={set('interval_min')} />
          </Field>
          <Field label="Low battery alert below (mV)" hint={fieldError(error, 'low_battery_mv') || 'Leave empty for no battery alerts'}>
            <input type="number" className={inputClass} value={form.low_battery_mv} onChange={set('low_battery_mv')} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Latitude" hint={fieldError(error, 'latitude')}><input type="number" step="any" className={inputClass} value={form.latitude} onChange={set('latitude')} /></Field>
            <Field label="Longitude" hint={fieldError(error, 'longitude')}><input type="number" step="any" className={inputClass} value={form.longitude} onChange={set('longitude')} /></Field>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

type RevokeKind = 'gateway' | 'device';

interface RevokeDialogProps {
  item: Gateway | Device;
  kind: RevokeKind;
  onClose: () => void;
  onDone: () => void;
}

function RevokeDialog({ item, kind, onClose, onDone }: RevokeDialogProps) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setSaving(true);
    try {
      await (kind === 'gateway' ? revokeGateway : revokeDevice)(item.id, reason.trim());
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
        <p>
          {kind === 'gateway'
            ? 'The engine refuses this gateway from its next upload. Readings already received are kept.'
            : 'Readings from this device are refused from the next upload. Readings already received are kept.'}
          {' '}This cannot be undone; a replacement is registered as new hardware.
        </p>
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
        <Field label="Reason" required><textarea className={textareaClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Stolen, damaged, replaced by ST-0012" /></Field>
      </div>
    </Dialog>
  );
}

/** Admin: register and manage gateways and sensor devices. */
type DialogState =
  | { type: 'gateway'; item?: Gateway }
  | { type: 'device'; item?: Device }
  | { type: 'revoke'; kind: RevokeKind; item: Gateway | Device }
  | { type: 'calibration'; item: Device }
  | { type: 'replace'; item: Device }
  | { type: 'waiver'; item: Device; message: string };

interface LoadState {
  loading: boolean;
  error: ApiError | null;
  gateways: Gateway[];
  devices: Device[];
}

export default function IotHardware() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const farmId = params.get('farm') || '';
  const [tab, setTab] = useState<'devices' | 'gateways' | 'maintenance'>('devices');
  const [state, setState] = useState<LoadState>({ loading: true, error: null, gateways: [], devices: [] });
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const setFarm = (id: string) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('farm', id); else n.delete('farm'); return n; }, { replace: true });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const q = farmId ? { farm_id: farmId } : {};
      const [gateways, devices] = await Promise.all([listGateways(q), listDevices(q)]);
      setState({ loading: false, error: null, gateways, devices });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error: error as ApiError }));
    }
  }, [farmId]);

  useEffect(() => { load(); }, [load]);

  const activate = async (d: Device) => {
    setBusy(d.id);
    try {
      await activateDevice(d.id);
      toast.success(`${d.name} accepted; it now raises offline and battery alerts`);
      load();
    } catch (e) {
      const err = e as ApiError;
      // No calibration recorded: offer a waiver (or calibrating first) instead of a dead end.
      if (err.status === 409 && /calibrat/i.test(err.message)) setDialog({ type: 'waiver', item: d, message: err.message });
      else toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const closeAndReload = () => { setDialog(null); load(); };
  const { gateways, devices } = state;
  const usableGateways = gateways.filter((g) => g.status !== 'revoked');

  return (
    <Page>
      <PageHeader icon={Cpu} title="IoT Hardware"
        subtitle="Gateways and sensor stations installed on farms. Register hardware here; readings arrive through the data engine."
        actions={
          <>
            <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
            {farmId && <Link to={`/dashboard/admin/sensors?farm=${farmId}`}><Button variant="secondary" icon={Radio}>View sensors</Button></Link>}
            <Link to="/dashboard/admin/alert-rules"><Button variant="secondary" icon={BellRing}>Alert rules</Button></Link>
          </>
        } />

      <FarmSelect value={farmId} onChange={setFarm} allowAll />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: 'devices', label: 'Devices', icon: Cpu, count: devices.length },
          { id: 'gateways', label: 'Gateways', icon: Router, count: gateways.length },
          { id: 'maintenance', label: 'Maintenance log', icon: Wrench },
        ]} />
        {tab === 'maintenance' ? null : tab === 'gateways'
          ? <Button icon={Plus} onClick={() => setDialog({ type: 'gateway' })}>Register gateway</Button>
          : <Button icon={Plus} onClick={() => setDialog({ type: 'device' })} disabled={!usableGateways.length}
              title={usableGateways.length ? undefined : 'Register a gateway first'}>Register device</Button>}
      </div>

      {tab === 'maintenance' ? (
        state.error ? <Card><ErrorState message={state.error.message} onRetry={load} /></Card>
          : <MaintenanceLog farmId={farmId} devices={devices} gateways={gateways} />
      ) : <Card padded={false}>
        {state.loading ? <Spinner /> : state.error ? <ErrorState message={state.error.message} onRetry={load} /> : tab === 'gateways' ? (
          gateways.length ? (
            <Table head={['Gateway', 'Farm', 'Status', 'Key', 'Last upload', '']}>
              {gateways.map((g) => (
                <tr key={g.id}>
                  <Td><p className="font-medium text-slate-900">{g.name}</p><p className="text-xs text-slate-500">{g.serial}</p></Td>
                  <Td>{g.farm_name}</Td>
                  <Td><Badge tone={STATUS_TONE[g.status]}>{STATUS_LABEL[g.status]}</Badge></Td>
                  <Td className="font-mono text-xs">{g.public_key_fingerprint || '—'}</Td>
                  <Td>{g.state?.last_batch_at ? ago(g.state.last_batch_at) : 'never'}</Td>
                  <Td className="text-right">
                    {g.status !== 'revoked' && (
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" icon={g.has_public_key ? Pencil : KeyRound} onClick={() => setDialog({ type: 'gateway', item: g })}>
                          {g.has_public_key ? 'Edit' : 'Add key'}
                        </Button>
                        <Button size="sm" variant="ghost" icon={Ban} onClick={() => setDialog({ type: 'revoke', kind: 'gateway', item: g })}>Revoke</Button>
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          ) : <EmptyState icon={Router} title="No gateways" description="Register the farm's gateway first, then its sensor stations." />
        ) : devices.length ? (
          <Table head={['Device', 'Gateway', 'Status', 'Data', 'Calibration', 'Packet loss 24 h', 'Last reading', '']}>
            {devices.map((d) => {
              const cal = deviceCalibrationSummary(d);
              const replaced = d.replaces_device_id ? devices.find((x) => x.id === d.replaces_device_id) : undefined;
              return (
              <tr key={d.id}>
                <Td>
                  <p className="font-medium text-slate-900">{d.name}</p>
                  <p className="text-xs text-slate-500">{d.serial}{d.mesh_node_id ? ` · ${d.mesh_node_id}` : ''}{d.zone_label ? ` · ${d.zone_label}` : ''}</p>
                  {d.replaces_device_id && <p className="text-xs text-slate-500">Replaces {replaced ? replaced.serial : 'an earlier device'}</p>}
                </Td>
                <Td>{d.gateway_name}</Td>
                <Td><Badge tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status]}</Badge></Td>
                <Td>{d.status === 'revoked' ? '—' : <FreshnessBadge freshness={freshnessOf(d)} />}</Td>
                <Td>
                  <button type="button" title={`${cal.help}. Open calibration history`} onClick={() => setDialog({ type: 'calibration', item: d })}>
                    <Badge tone={cal.tone}>{cal.label}</Badge>
                  </button>
                </Td>
                <Td>
                  {d.status === 'revoked' || d.packet_loss_pct === null || d.packet_loss_pct === undefined
                    ? <span className="text-slate-400" title="Unknown">—</span>
                    : <span title={d.state?.seq_expected_24h ? `${d.state.seq_received_24h ?? '—'} of ${d.state.seq_expected_24h} expected packets received` : undefined}>
                        <Badge tone={packetLossTone(d.packet_loss_pct)}>{formatPacketLoss(d.packet_loss_pct)}</Badge>
                      </span>}
                </Td>
                <Td>{d.state?.last_observed_at ? ago(d.state.last_observed_at) : 'never'}</Td>
                <Td className="text-right">
                  {d.status !== 'revoked' && (
                    <div className="flex justify-end gap-1">
                      {d.status === 'commissioning' && (
                        <Button size="sm" variant="secondary" icon={CheckCircle2} loading={busy === d.id} onClick={() => activate(d)}
                          disabled={!d.state?.last_received_at} title={d.state?.last_received_at ? 'Accept the installation' : 'Waiting for the first reading'}>
                          Accept installation
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" icon={SlidersHorizontal} onClick={() => setDialog({ type: 'calibration', item: d })}>Calibrate</Button>
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ type: 'device', item: d })}>Edit</Button>
                      <Button size="sm" variant="ghost" icon={Replace} onClick={() => setDialog({ type: 'replace', item: d })}>Replace</Button>
                      <Button size="sm" variant="ghost" icon={Ban} onClick={() => setDialog({ type: 'revoke', kind: 'device', item: d })}>Revoke</Button>
                    </div>
                  )}
                </Td>
              </tr>
              );
            })}
          </Table>
        ) : <EmptyState icon={Cpu} title="No devices" description={usableGateways.length ? 'Register the sensor stations behind this farm\'s gateway.' : 'Register a gateway first.'} />}
      </Card>}

      {dialog?.type === 'gateway' && <GatewayDialog gateway={dialog.item} farmId={farmId} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.type === 'device' && <DeviceDialog device={dialog.item} gateways={gateways} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.type === 'revoke' && <RevokeDialog item={dialog.item} kind={dialog.kind} onClose={() => setDialog(null)} onDone={closeAndReload} />}
      {dialog?.type === 'calibration' && <CalibrationDialog device={dialog.item} canEdit onClose={() => setDialog(null)} onSaved={load} />}
      {dialog?.type === 'replace' && <ReplaceDialog device={dialog.item} onClose={() => setDialog(null)} onDone={closeAndReload} />}
      {dialog?.type === 'waiver' && (
        <WaiverDialog device={dialog.item} message={dialog.message} onClose={() => setDialog(null)} onDone={closeAndReload}
          onCalibrate={() => setDialog({ type: 'calibration', item: dialog.item })} />
      )}
    </Page>
  );
}
