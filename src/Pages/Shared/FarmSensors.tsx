import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Radio, RefreshCw, Activity, AlertTriangle, BatteryLow, Battery, Signal, Router, Wifi, WifiOff, Clock, CircleDashed,
  CheckCircle2, MapPin, Cpu, BellRing, RadioTower,
} from 'lucide-react';
import { listMyFarms, listFarms } from '../../services/farmsService';
import {
  getFarmOverview, FRESHNESS, freshnessOf, ago, formatMetric, metricLabel, metricOrder, METRICS,
  type Device, type FarmOverview, type Freshness, type Gateway, type GatewayConnection, type LatestReading,
} from '../../services/iotService';
import type { ApiError } from '../../services/apiClient';
import {
  Page, PageHeader, Card, Badge, Button, StatCard, EmptyState, Spinner, ErrorState, Dialog, inputClass,
  type IconType, type Tone,
} from '../../components/Ui/kit';
import DeviceHistory from './iot/DeviceHistory';
import AlertsPanel from './iot/AlertsPanel';
import { calibrationMarker, rawValueNote, deviceCalibrationSummary, formatPacketLoss, packetLossTone, canSeeRules } from './iot/iotLogic';
import { formatDate } from '../Farmer/farmerShared';

/** inputClass is full width; swap in a fixed width for inline filters. */
// Literal class names so Tailwind generates them.
const WIDTHS = { 'w-56': 'w-full sm:w-56', 'w-64': 'w-full sm:w-64' };
const sized = (w: keyof typeof WIDTHS) => inputClass.replace('w-full', WIDTHS[w]);

export type Role = 'admin' | 'agent' | 'farmer';

/** The farm fields this page reads from the farms API. */
interface FarmOption {
  id: string;
  farmName?: string;
  farm_name?: string;
  farmerName?: string;
  archived_at?: string | null;
}

const REFRESH_MS = 60_000;

const FRESHNESS_ICON: Record<Freshness, IconType> = { FRESH: CheckCircle2, DELAYED: Clock, STALE: Clock, OFFLINE: WifiOff, NO_DATA: CircleDashed };

/** Freshness is never colour alone: icon + label + tone. */
export function FreshnessBadge({ freshness }: { freshness: Freshness }) {
  const f = FRESHNESS[freshness];
  const Icon = FRESHNESS_ICON[freshness];
  return (
    <span title={f.help}>
      <Badge tone={f.tone} className="gap-1">
        <Icon className="h-3.5 w-3.5" /> {f.label}
      </Badge>
    </span>
  );
}

const GATEWAY: Record<GatewayConnection, { tone: Tone; label: string; icon: IconType }> = {
  ONLINE: { tone: 'brand', label: 'Online', icon: Wifi },
  OFFLINE: { tone: 'rose', label: 'Offline', icon: WifiOff },
  NO_DATA: { tone: 'slate', label: 'Not connected yet', icon: CircleDashed },
};

function GatewayRow({ g }: { g: Gateway }) {
  const s = GATEWAY[g.state?.status || 'NO_DATA'];
  const queued = g.state?.health?.queue_depth ?? 0;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><Router className="h-5 w-5" /></div>
        <div>
          <p className="font-medium text-slate-900">{g.name}</p>
          <p className="text-xs text-slate-500">
            {g.serial}
            {g.state?.last_batch_at && <> · last upload {ago(g.state.last_batch_at)}</>}
            {queued > 0 && <> · {queued} readings waiting to upload</>}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        {g.status === 'pending' && <Badge tone="amber">Needs key</Badge>}
        <Badge tone={s.tone} className="gap-1"><s.icon className="h-3.5 w-3.5" /> {s.label}</Badge>
      </div>
    </li>
  );
}

/** Shown value plus its calibration marker; the raw sensor value as secondary text when calibrated. */
function ReadingValue({ r, size = 'lg' }: { r: LatestReading; size?: 'lg' | 'sm' }) {
  const marker = calibrationMarker(r.calibration_status);
  const rawNote = rawValueNote(r.metric, r.value, r.raw_value, r.calibration_status);
  const title = marker ? marker.help : rawNote ? `Calibrated value; ${rawNote}` : undefined;
  return (
    <dd title={title}>
      <span className={size === 'lg' ? 'text-lg font-semibold text-slate-900' : 'font-medium text-slate-900'}>{formatMetric(r.metric, r.value)}</span>
      {marker && <Badge tone={marker.tone} className="ml-1 align-middle">{marker.label}</Badge>}
      {rawNote && <span className="block text-xs text-slate-400">{rawNote}</span>}
    </dd>
  );
}

function PacketLoss({ pct }: { pct: number | null | undefined }) {
  const unknown = pct === null || pct === undefined;
  return (
    <span className={`inline-flex items-center gap-1 ${!unknown && packetLossTone(pct) === 'rose' ? 'font-medium text-rose-700' : !unknown && packetLossTone(pct) === 'amber' ? 'text-amber-700' : ''}`}
      title={unknown ? 'Packet loss unknown' : 'Share of expected radio packets not received in the last 24 h'}>
      <RadioTower className="h-3.5 w-3.5" /> {unknown ? '— loss' : `${formatPacketLoss(pct)} loss`}
    </span>
  );
}

function DeviceCard({ d, onOpen }: { d: Device; onOpen: (d: Device) => void }) {
  const freshness = freshnessOf(d);
  const current = freshness === 'FRESH' || freshness === 'DELAYED';
  const env = (d.latest || []).filter((r) => !METRICS[r.metric]?.health).sort((a, b) => metricOrder(a.metric) - metricOrder(b.metric));
  const state = d.state;
  const battery = state?.battery_mv;
  const low = state?.battery_state === 'LOW';
  return (
    <button type="button" onClick={() => onOpen(d)}
      className="flex w-full flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-brand-300 hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{d.name}</p>
          <p className="truncate text-xs text-slate-500">
            {d.zone_label ? <><MapPin className="mr-0.5 inline h-3 w-3" />{d.zone_label} · </> : null}{d.serial}
          </p>
        </div>
        <FreshnessBadge freshness={freshness} />
      </div>

      {env.length ? (
        <dl className={`mt-4 grid grid-cols-2 gap-x-4 gap-y-3 ${current ? '' : 'opacity-60'}`}>
          {env.slice(0, 4).map((r) => (
            <div key={`${r.metric}-${r.probe}`}>
              <dt className="text-xs text-slate-500">{metricLabel(r.metric)}{r.probe ? ` (${r.probe})` : ''}</dt>
              <ReadingValue r={r} />
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-4 text-sm text-slate-500">No readings received yet.</p>
      )}
      {!current && env.length > 0 && (
        <p className="mt-2 text-xs text-amber-700">Last values from {ago(d.state?.last_observed_at)}, not current.</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {d.state?.last_observed_at ? ago(d.state.last_observed_at) : 'never'}</span>
        {battery && (
          <span className={`inline-flex items-center gap-1 ${low ? 'font-medium text-rose-700' : ''}`}>
            {low ? <BatteryLow className="h-3.5 w-3.5" /> : <Battery className="h-3.5 w-3.5" />}
            {formatMetric('battery_mv', battery)}{low ? ' · low' : ''}
          </span>
        )}
        {state?.rssi_dbm && <span className="inline-flex items-center gap-1"><Signal className="h-3.5 w-3.5" /> {formatMetric('rssi_dbm', state.rssi_dbm)}</span>}
        {d.status !== 'revoked' && <PacketLoss pct={d.packet_loss_pct ?? state?.packet_loss_pct} />}
        {d.status === 'commissioning' && <Badge tone="blue">Being installed</Badge>}
      </div>
    </button>
  );
}

function DeviceDialog({ device, onClose }: { device: Device; onClose: () => void }) {
  const freshness = freshnessOf(device);
  const env = (device.latest || []).filter((r) => !METRICS[r.metric]?.health).sort((a, b) => metricOrder(a.metric) - metricOrder(b.metric));
  const cal = deviceCalibrationSummary(device);
  const loss = device.packet_loss_pct ?? device.state?.packet_loss_pct;
  return (
    <Dialog open title={device.name} subtitle={`${device.serial}${device.zone_label ? ` · ${device.zone_label}` : ''}`} onClose={onClose} size="xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <FreshnessBadge freshness={freshness} />
          <span>{FRESHNESS[freshness].help}.</span>
          {device.state?.last_observed_at && <span>Last reading {formatDate(device.state.last_observed_at, true)}.</span>}
        </div>
        {device.status === 'commissioning' && (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
            This device is still being installed. Its readings are recorded but it does not raise alerts until the installation is accepted.
          </p>
        )}
        {env.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            {env.map((r) => (
              <div key={`${r.metric}-${r.probe}`}>
                <dt className="text-xs text-slate-500">{metricLabel(r.metric)}{r.probe ? ` (${r.probe})` : ''}</dt>
                <ReadingValue r={r} size="sm" />
              </div>
            ))}
          </dl>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1" title={cal.help}>Calibration <Badge tone={cal.tone}>{cal.label}</Badge></span>
          <span className="inline-flex items-center gap-1">
            Packet loss (24 h){' '}
            {loss === null || loss === undefined
              ? <span title="Unknown">—</span>
              : <Badge tone={packetLossTone(loss)}>{formatPacketLoss(loss)}</Badge>}
            {device.state?.seq_expected_24h ? <span className="text-xs text-slate-500">({device.state.seq_received_24h ?? '—'} of {device.state.seq_expected_24h} received)</span> : null}
          </span>
        </div>
        {(device.calibration || []).length > 0 && (
          <ul className="space-y-0.5 text-xs text-slate-500">
            {device.calibration!.map((c) => (
              <li key={c.id}>
                {metricLabel(c.metric)}{c.probe ? ` (probe ${c.probe})` : ''}: v{c.version}, {c.reference_method}, from {formatDate(c.valid_from)}
                {c.expires_at ? `, expires ${formatDate(c.expires_at)}` : ''}
              </li>
            ))}
          </ul>
        )}
        <DeviceHistory device={device} />
      </div>
    </Dialog>
  );
}

interface FarmPickerProps {
  role: Role;
  farmId: string | null;
  onChange: (id: string) => void;
}

function FarmPicker({ role, farmId, onChange }: FarmPickerProps) {
  const [farms, setFarms] = useState<FarmOption[] | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load: Promise<FarmOption[]> = role === 'farmer'
      ? listMyFarms()
      : listFarms({ limit: 50, search: search || undefined }).then((r: { data: FarmOption[] }) => r.data);
    const timer = setTimeout(() => {
      load.then((list) => {
        if (cancelled) return;
        setFarms(list.filter((f) => !f.archived_at));
        setError(null);
      }).catch((e: Error) => { if (!cancelled) setError(e); });
    }, role === 'farmer' ? 0 : 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [role, search]);

  useEffect(() => {
    if (!farmId && farms?.length) onChange(farms[0].id);
  }, [farms, farmId, onChange]);

  if (error) return <p className="text-sm text-rose-700">{error.message}</p>;
  if (!farms) return <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-100" />;
  if (role === 'farmer' && farms.length <= 1) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {role !== 'farmer' && (
        <input className={sized('w-56')} placeholder="Search farms…" value={search} onChange={(e) => setSearch(e.target.value)} />
      )}
      <select className={sized('w-64')} value={farmId || ''} onChange={(e) => onChange(e.target.value)} aria-label="Farm">
        {!farms.some((f) => f.id === farmId) && farmId && <option value={farmId}>Selected farm</option>}
        {farms.map((f) => (
          <option key={f.id} value={f.id}>{f.farmName || f.farm_name}{role !== 'farmer' && f.farmerName ? ` — ${f.farmerName}` : ''}</option>
        ))}
      </select>
    </div>
  );
}

/** Farm sensors: live state of a farm's gateways and devices, with history per device. */
interface LoadState {
  loading: boolean;
  error: ApiError | null;
  data: FarmOverview | null;
}

export default function FarmSensors({ role = 'farmer' }: { role?: Role }) {
  const [params, setParams] = useSearchParams();
  const farmId = params.get('farm');
  const setFarmId = useCallback((id: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('farm', id); return n; }, { replace: true }), [setParams]);
  const [state, setState] = useState<LoadState>({ loading: false, error: null, data: null });
  const [open, setOpen] = useState<Device | null>(null);
  // Bumped on every overview load so the alerts panel refreshes with it.
  const [tick, setTick] = useState(0);

  const load = useCallback(async (quiet = false) => {
    if (!farmId) return;
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await getFarmOverview(farmId);
      setState({ loading: false, error: null, data });
      setTick((n) => n + 1);
    } catch (error) {
      setState((s) => ({ loading: false, error: quiet && s.data ? null : (error as ApiError), data: quiet ? s.data : null }));
    }
  }, [farmId]);

  useEffect(() => {
    setState({ loading: true, error: null, data: null });
    load();
    const t = setInterval(() => load(true), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  const data = state.data;
  const attention = data ? data.summary.delayed + data.summary.stale + data.summary.offline : 0;
  const devices = useMemo(() => {
    const rank: Record<Freshness, number> = { OFFLINE: 0, STALE: 1, DELAYED: 2, NO_DATA: 3, FRESH: 4 };
    return [...(data?.devices || [])].sort((a, b) => rank[freshnessOf(a)] - rank[freshnessOf(b)] || a.name.localeCompare(b.name));
  }, [data]);

  return (
    <Page>
      <PageHeader
        icon={Radio}
        title="Farm Sensors"
        subtitle="Soil and weather stations on the farm. Values refresh every minute; missing data is shown as missing, never as zero."
        actions={
          <>
            <FarmPicker role={role} farmId={farmId} onChange={setFarmId} />
            <Button variant="secondary" icon={RefreshCw} onClick={() => load()} loading={state.loading && !!data}>Refresh</Button>
            {canSeeRules(role) && (
              <Link to={`/dashboard/${role}/alert-rules`}><Button variant="secondary" icon={BellRing}>Alert rules</Button></Link>
            )}
            {role === 'admin' && (
              <Link to={`/dashboard/admin/iot-hardware${farmId ? `?farm=${farmId}` : ''}`}>
                <Button variant="secondary" icon={Cpu}>Manage hardware</Button>
              </Link>
            )}
          </>
        }
      />

      {!farmId ? (
        <Card><EmptyState icon={Radio} title="No farm selected" description={role === 'farmer' ? 'Add your farm first under My Farms.' : 'Choose a farm to see its sensors.'} /></Card>
      ) : state.loading && !data ? (
        <Spinner label="Loading sensors…" />
      ) : state.error ? (
        <Card><ErrorState message={state.error.message} onRetry={() => load()} /></Card>
      ) : data && !data.devices.length && !data.gateways.length ? (
        <Card>
          <EmptyState icon={Radio} title="No sensors on this farm yet"
            description={role === 'farmer'
              ? 'Sensors are installed by the pWallet field team. Ask your VBA or request a service to get soil and weather monitoring.'
              : 'No gateway or device is registered for this farm.'}
            action={role === 'admin' ? <Link to={`/dashboard/admin/iot-hardware?farm=${farmId}`}><Button icon={Cpu}>Register hardware</Button></Link> : null} />
        </Card>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard label="Sensors" value={data.summary.devices} icon={Activity} tone="slate" hint={data.summary.no_data ? `${data.summary.no_data} not reporting yet` : undefined} />
            <StatCard label="Live" value={data.summary.fresh} icon={CheckCircle2} tone="brand" hint="Reporting on schedule" />
            <StatCard label="Need attention" value={attention} icon={AlertTriangle} tone={attention ? 'amber' : 'slate'}
              hint={attention ? `${data.summary.offline} offline · ${data.summary.stale + data.summary.delayed} late` : 'All reporting'} />
            <StatCard label="Low battery" value={data.summary.low_battery} icon={BatteryLow} tone={data.summary.low_battery ? 'rose' : 'slate'} />
          </div>

          <AlertsPanel farmId={farmId} role={role} refreshKey={tick} />

          {devices.length > 0 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {devices.map((d) => <DeviceCard key={d.id} d={d} onOpen={setOpen} />)}
            </div>
          )}

          {data.gateways.length > 0 && (
            <Card title="Gateways" subtitle="Each gateway collects readings from the stations by radio and uploads them. If its internet drops, it keeps the readings and sends them later.">
              <ul className="divide-y divide-slate-100">{data.gateways.map((g) => <GatewayRow key={g.id} g={g} />)}</ul>
            </Card>
          )}
          <p className="text-xs text-slate-400">Updated {formatDate(data.server_time, true)}</p>
        </>
      ) : null}

      {open && <DeviceDialog device={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
