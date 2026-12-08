import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Cctv, HardDrive, Plus, RefreshCw, Pencil, Ban, CheckCircle2, ShieldAlert, Images } from 'lucide-react';
import {
  listCameras, listNvrs, activateCamera, activateNvr, zoneLabel, recordingLabel,
  type Camera, type CameraStatus, type Nvr,
} from '../../services/cameraService';
import type { CodedApiError } from '../../services/apiCall';
import { useToast } from '../../components/Ui/useToast';
import { Page, PageHeader, Card, Badge, Button, EmptyState, Spinner, ErrorState, Table, Td, Tabs, inputClass } from '../../components/Ui/kit';
import FarmSelect from '../Shared/iot/FarmSelect';
import { CameraStatusBadge, cameraSeen, recordingState } from '../Shared/security/CameraStatus';
import { secretState } from '../Shared/media/mediaLogic';
import { CameraDialog, NvrDialog, RevokeEquipmentDialog } from './cameras/CameraDialogs';

const sized = inputClass.replace('w-full', 'w-full sm:w-44');
const STATUSES: CameraStatus[] = ['commissioning', 'active', 'offline', 'revoked'];

type DialogState =
  | { type: 'camera'; item?: Camera }
  | { type: 'nvr'; item?: Nvr }
  | { type: 'revoke'; kind: 'camera' | 'nvr'; item: Camera | Nvr };

const Secrets = ({ url, creds }: { url: boolean; creds: boolean }) => (
  <div className="space-y-0.5 text-xs text-slate-500">
    <p>Stream: <Badge tone={url ? 'brand' : 'slate'}>{secretState(url)}</Badge></p>
    <p>Login: <Badge tone={creds ? 'brand' : 'slate'}>{secretState(creds)}</Badge></p>
  </div>
);

/** Admin: register cameras and NVRs, assign the farm gateway, activate, revoke. */
export default function Cameras() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const farmId = params.get('farm') || '';
  const status = (params.get('status') || '') as CameraStatus | '';
  const [tab, setTab] = useState<'cameras' | 'nvrs'>('cameras');
  const [state, setState] = useState<{ loading: boolean; error: string | null; cameras: Camera[]; nvrs: Nvr[] }>({ loading: true, error: null, cameras: [], nvrs: [] });
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const setParam = (k: string) => (v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const q = { farm_id: farmId || undefined, status: status || undefined };
      const [cameras, nvrs] = await Promise.all([listCameras(q), listNvrs(q)]);
      setState({ loading: false, error: null, cameras, nvrs });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, [farmId, status]);
  useEffect(() => { load(); }, [load]);

  const activate = async (kind: 'camera' | 'nvr', item: Camera | Nvr) => {
    setBusy(item.id);
    try {
      await (kind === 'camera' ? activateCamera : activateNvr)(item.id);
      toast.success(`${item.name} activated`);
      load();
    } catch (e) {
      const err = e as CodedApiError;
      toast.error(err.message);
      if (kind === 'camera' && err.status === 409 && /gateway/i.test(err.message)) setDialog({ type: 'camera', item: item as Camera });
    } finally {
      setBusy(null);
    }
  };

  const closeAndReload = () => { setDialog(null); load(); };
  const offline = state.cameras.filter((c) => c.status === 'offline').length;

  return (
    <Page>
      <PageHeader icon={Cctv} title="Cameras & NVRs"
        subtitle="Security cameras and recorders on farms. Stream URLs and logins are write-only: once saved they are never shown again."
        actions={<>
          <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
          <Link to="/dashboard/admin/security"><Button variant="secondary" icon={ShieldAlert}>Security events</Button></Link>
        </>} />

      <div className="flex flex-wrap items-end gap-2">
        <FarmSelect value={farmId} onChange={setParam('farm')} allowAll />
        <select className={sized} value={status} onChange={(e) => setParam('status')(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s === 'active' ? 'Online' : s === 'commissioning' ? 'Being installed' : s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>
      </div>

      {offline > 0 && (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{offline} camera{offline === 1 ? ' is' : 's are'} offline. Check power, cabling and the farm gateway.</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: 'cameras', label: 'Cameras', icon: Cctv, count: state.cameras.length },
          { id: 'nvrs', label: 'NVRs', icon: HardDrive, count: state.nvrs.length },
        ]} />
        {tab === 'cameras'
          ? <Button icon={Plus} onClick={() => setDialog({ type: 'camera' })}>Register camera</Button>
          : <Button icon={Plus} onClick={() => setDialog({ type: 'nvr' })}>Register NVR</Button>}
      </div>

      <Card padded={false}>
        {state.loading ? <Spinner /> : state.error ? <ErrorState message={state.error} onRetry={load} /> : tab === 'cameras' ? (
          state.cameras.length ? (
            <Table head={['Camera', 'Farm', 'Purpose', 'Status', 'Health', 'Gateway / NVR', 'Secrets', '']}>
              {state.cameras.map((c) => (
                <tr key={c.id}>
                  <Td>
                    <p className="font-medium text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">{c.serial}{c.vendor ? ` · ${c.vendor}` : ''}{c.model ? ` ${c.model}` : ''}</p>
                  </Td>
                  <Td>{c.farm_name}</Td>
                  <Td>{zoneLabel(c.purpose_zone)}{c.zone_label ? <p className="text-xs text-slate-500">{c.zone_label}</p> : null}</Td>
                  <Td>
                    <CameraStatusBadge status={c.status} />
                    {c.status === 'revoked' && c.revoked_reason && <p className="mt-1 max-w-[12rem] truncate text-xs text-slate-500" title={c.revoked_reason}>{c.revoked_reason}</p>}
                  </Td>
                  <Td className="text-xs">
                    {c.status === 'revoked' ? '—' : <>
                      <p>{cameraSeen(c)}</p>
                      <p className="text-slate-500">{recordingState(c.recording)} · {recordingLabel(c.recording_mode)} · keeps {c.retention_days} d</p>
                      {c.storage_free_gb !== null && <p className="text-slate-500">{c.storage_free_gb.toFixed(1)} GB free</p>}
                    </>}
                  </Td>
                  <Td className="text-xs">
                    <p>{c.gateway_name ? `${c.gateway_name} (${c.gateway_serial})` : <span className="text-amber-700">No gateway</span>}</p>
                    {c.nvr_name && <p className="text-slate-500">NVR {c.nvr_name}</p>}
                  </Td>
                  <Td><Secrets url={c.has_stream_url} creds={c.has_credentials} /></Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Link to={`/dashboard/admin/media?camera=${c.id}&farm=${c.farm_id}`}><Button size="sm" variant="ghost" icon={Images}>Footage</Button></Link>
                      {c.status !== 'revoked' && <>
                        {c.status === 'commissioning' && (
                          <Button size="sm" variant="secondary" icon={CheckCircle2} loading={busy === c.id} onClick={() => activate('camera', c)}
                            title={c.gateway_id ? 'Start monitoring heartbeats' : 'Assign a farm gateway first'}>Activate</Button>
                        )}
                        <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ type: 'camera', item: c })}>Edit</Button>
                        <Button size="sm" variant="ghost" icon={Ban} onClick={() => setDialog({ type: 'revoke', kind: 'camera', item: c })}>Revoke</Button>
                      </>}
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
          ) : <EmptyState icon={Cctv} title="No cameras" description="Register a camera, assign the farm gateway, then activate it." />
        ) : state.nvrs.length ? (
          <Table head={['NVR', 'Farm', 'Status', 'Cameras', 'Storage', 'Gateway', 'Secrets', '']}>
            {state.nvrs.map((n) => (
              <tr key={n.id}>
                <Td><p className="font-medium text-slate-900">{n.name}</p><p className="text-xs text-slate-500">{n.serial}{n.vendor ? ` · ${n.vendor}` : ''}</p></Td>
                <Td>{n.farm_name}</Td>
                <Td><CameraStatusBadge status={n.status} /></Td>
                <Td>{n.camera_count ?? '—'}</Td>
                <Td>{n.storage_capacity_gb === null ? '—' : `${n.storage_capacity_gb} GB`}</Td>
                <Td>{n.gateway_name ? `${n.gateway_name} (${n.gateway_serial})` : '—'}</Td>
                <Td><Secrets url={n.has_stream_url} creds={n.has_credentials} /></Td>
                <Td className="text-right">
                  {n.status !== 'revoked' && (
                    <div className="flex justify-end gap-1">
                      {n.status === 'commissioning' && (
                        <Button size="sm" variant="secondary" icon={CheckCircle2} loading={busy === n.id} onClick={() => activate('nvr', n)}>Activate</Button>
                      )}
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ type: 'nvr', item: n })}>Edit</Button>
                      <Button size="sm" variant="ghost" icon={Ban} onClick={() => setDialog({ type: 'revoke', kind: 'nvr', item: n })}>Revoke</Button>
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={HardDrive} title="No NVRs" description="Register a network video recorder if the farm records locally." />}
      </Card>

      {dialog?.type === 'camera' && <CameraDialog camera={dialog.item} farmId={farmId} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.type === 'nvr' && <NvrDialog nvr={dialog.item} farmId={farmId} onClose={() => setDialog(null)} onSaved={closeAndReload} />}
      {dialog?.type === 'revoke' && <RevokeEquipmentDialog item={dialog.item} kind={dialog.kind} onClose={() => setDialog(null)} onDone={closeAndReload} />}
    </Page>
  );
}
