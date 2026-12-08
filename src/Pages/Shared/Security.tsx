import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldAlert, Cctv, Film, RefreshCw, Plus, Eye, ClipboardList, Clock } from 'lucide-react';
import {
  listCameras, listSecurityEvents, zoneLabel, EVENT_TYPES,
  type Camera, type ReviewStatus, type SecurityEvent,
} from '../../services/cameraService';
import type { MediaSource } from '../../services/mediaService';
import type { Pagination as PageInfo } from '../../services/apiClient';
import {
  Page, PageHeader, Card, Badge, Button, EmptyState, ErrorState, Pagination, Spinner, Tabs, StatCard, inputClass,
} from '../../components/Ui/kit';
import { formatDate } from '../Farmer/farmerShared';
import RoleFarmSelect from './media/RoleFarmSelect';
import MediaGrid from './media/MediaGrid';
import MediaDetailDialog from './media/MediaDetailDialog';
import { CameraTable } from './security/CameraStatus';
import { ReviewEventDialog, ReportEventDialog } from './security/EventDialogs';
import { canReviewEvent, eventTitle, reviewLabel, REVIEW_LABEL } from './media/mediaLogic';

const zoneOf = (e: SecurityEvent) => (e.purpose_zone ? zoneLabel(e.purpose_zone) : null);

const sized = inputClass.replace('w-full', 'w-full sm:w-44');
type SecurityRole = 'admin' | 'farmer';
type Tab = 'events' | 'cameras' | 'footage';

function EventRow({ e, role, onReview, onFootage }: { e: SecurityEvent; role: SecurityRole; onReview: () => void; onFootage: () => void }) {
  const l = reviewLabel(e.review_status);
  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span title={l.help}><Badge tone={l.tone}>{l.label}</Badge></span>
          <p className="font-medium text-slate-900">{eventTitle(e)}</p>
        </div>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{formatDate(e.observed_at, true)}</span>
          <span>· {e.camera_name ? `${e.camera_name}${zoneOf(e) ? ` (${zoneOf(e)})` : ''}` : 'No camera'}</span>
          <span>· {e.farm_name}</span>
          <span>· {e.source === 'manual' ? 'Reported manually' : 'Automatic detection'}</span>
        </p>
        {e.description && <p className="text-sm text-slate-600">{e.description}</p>}
        {e.review_status !== 'suggested' && (
          <p className="text-xs text-slate-600">
            Reviewed {formatDate(e.reviewed_at, true)}{e.resolution ? `: ${e.resolution}` : ''}
            {e.service_request_id && <span className="ml-1 inline-flex items-center gap-1 text-brand-700"><ClipboardList className="h-3 w-3" />follow-up request opened</span>}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        {e.media_asset_id && <Button size="sm" variant="secondary" icon={Film} onClick={onFootage}>Footage</Button>}
        {canReviewEvent(role, e) && <Button size="sm" icon={Eye} onClick={onReview}>Review</Button>}
      </div>
    </li>
  );
}

function EventsTab({ role, farmId, refreshKey, onCount }: { role: SecurityRole; farmId: string; refreshKey: number; onCount: (n: number) => void }) {
  const [status, setStatus] = useState<ReviewStatus | 'all'>('suggested');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState<{ loading: boolean; error: string | null; rows: SecurityEvent[]; pagination: Partial<PageInfo> }>({ loading: true, error: null, rows: [], pagination: {} });
  const [reviewing, setReviewing] = useState<SecurityEvent | null>(null);
  const [footage, setFootage] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);

  useEffect(() => { setPage(1); }, [status, type, farmId]);
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await listSecurityEvents({ farm_id: farmId || undefined, status, event_type: type || undefined, page, limit: 25 });
      setState({ loading: false, error: null, rows: r.data, pagination: r.pagination });
      if (status === 'suggested') onCount(r.pagination.total ?? r.data.length);
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, [farmId, status, type, page, onCount]);
  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <select className={sized} value={status} onChange={(e) => setStatus(e.target.value as ReviewStatus | 'all')} aria-label="Review status">
            <option value="suggested">To review ({REVIEW_LABEL.suggested.label.toLowerCase()}s)</option>
            <option value="confirmed">{REVIEW_LABEL.confirmed.label}s</option>
            <option value="escalated">{REVIEW_LABEL.escalated.label}s</option>
            <option value="dismissed">{REVIEW_LABEL.dismissed.label}</option>
            <option value="all">All events</option>
          </select>
          <select className={sized} value={type} onChange={(e) => setType(e.target.value)} aria-label="Event type">
            <option value="">All types</option>
            {EVENT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        {role === 'admin' && <Button icon={Plus} variant="secondary" onClick={() => setReporting(true)}>Report event</Button>}
      </div>
      <Card padded={false}>
        {state.loading && !state.rows.length ? <Spinner /> : state.error ? <ErrorState message={state.error} onRetry={load} /> : state.rows.length ? (
          <ul className="divide-y divide-slate-100">
            {state.rows.map((e) => (
              <EventRow key={e.id} e={e} role={role} onReview={() => setReviewing(e)} onFootage={() => setFootage(e.media_asset_id)} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={ShieldAlert} title={status === 'suggested' ? 'Nothing to review' : 'No events'}
            description={status === 'suggested' ? 'Camera detections appear here as suggested events for you to confirm or dismiss.' : 'No events match these filters.'} />
        )}
        {(state.pagination.totalPages ?? 1) > 1 && <Pagination page={page} totalPages={state.pagination.totalPages} total={state.pagination.total} onChange={setPage} />}
      </Card>
      {reviewing && <ReviewEventDialog event={reviewing} role={role} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); load(); }} />}
      {footage && <MediaDetailDialog assetId={footage} role={role} onClose={() => setFootage(null)} />}
      {reporting && <ReportEventDialog farmId={farmId} onClose={() => setReporting(false)} onDone={() => { setReporting(false); load(); }} />}
    </>
  );
}

function CamerasTab({ role, farmId, refreshKey }: { role: SecurityRole; farmId: string; refreshKey: number }) {
  const [state, setState] = useState<{ cameras: Camera[] | null; error: string | null }>({ cameras: null, error: null });
  const load = useCallback(() => {
    setState({ cameras: null, error: null });
    listCameras({ farm_id: farmId || undefined }).then((cameras) => setState({ cameras, error: null })).catch((e: Error) => setState({ cameras: null, error: e.message }));
  }, [farmId]);
  useEffect(() => { load(); }, [load, refreshKey]);
  const cams = state.cameras?.filter((c) => c.status !== 'revoked') ?? [];
  return (
    <>
      {state.cameras && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Cameras" value={cams.length} icon={Cctv} tone="slate" />
          <StatCard label="Online" value={cams.filter((c) => c.status === 'active').length} icon={Cctv} tone="brand" />
          <StatCard label="Offline" value={cams.filter((c) => c.status === 'offline').length} icon={Cctv} tone={cams.some((c) => c.status === 'offline') ? 'rose' : 'slate'} />
          <StatCard label="Being installed" value={cams.filter((c) => c.status === 'commissioning').length} icon={Cctv} tone="blue" />
        </div>
      )}
      <Card padded={false} title="Camera status" actions={role === 'admin' ? <Link to="/dashboard/admin/cameras"><Button size="sm" variant="secondary">Manage cameras</Button></Link> : undefined}>
        {state.error ? <ErrorState message={state.error} onRetry={load} /> : !state.cameras ? <Spinner /> : <CameraTable cameras={cams} />}
      </Card>
    </>
  );
}

/**
 * Farm security for admins and farm owners: suggested events to review,
 * camera status, and camera/NVR footage. VBAs have no access.
 */
export default function Security({ role }: { role: SecurityRole }) {
  const [params, setParams] = useSearchParams();
  const farmId = params.get('farm') || '';
  const tab = (params.get('tab') as Tab) || 'events';
  const [tick, setTick] = useState(0);
  const [toReview, setToReview] = useState<number | undefined>(undefined);
  const [footageSource, setFootageSource] = useState<MediaSource>('camera');
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  return (
    <Page>
      <PageHeader icon={ShieldAlert} title={role === 'admin' ? 'Security Events' : 'Farm Security'}
        subtitle="Camera detections are suggested events: someone must look at the footage and confirm or dismiss them. Footage is visible only to the farm owner and administrators."
        actions={<>
          <RoleFarmSelect role={role} value={farmId} onChange={(id) => set('farm', id)} allowAll />
          <Button variant="secondary" icon={RefreshCw} onClick={() => setTick((n) => n + 1)}>Refresh</Button>
        </>} />

      <Tabs<Tab> value={tab} onChange={(t) => set('tab', t === 'events' ? '' : t)} tabs={[
        { id: 'events', label: 'Events', icon: ShieldAlert, count: toReview },
        { id: 'cameras', label: 'Cameras', icon: Cctv },
        { id: 'footage', label: 'Footage', icon: Film },
      ]} />

      {tab === 'events' && <EventsTab role={role} farmId={farmId} refreshKey={tick} onCount={setToReview} />}
      {tab === 'cameras' && <CamerasTab role={role} farmId={farmId} refreshKey={tick} />}
      {tab === 'footage' && (
        <>
          <select className={sized} value={footageSource} onChange={(e) => setFootageSource(e.target.value as MediaSource)} aria-label="Footage source">
            <option value="camera">Camera clips</option>
            <option value="nvr">NVR recordings</option>
          </select>
          <Card padded={false}>
            <MediaGrid role={role} params={{ farm_id: farmId || undefined, source_type: footageSource }} refreshKey={tick}
              emptyText="Footage uploaded by the farm's cameras appears here." />
          </Card>
        </>
      )}
    </Page>
  );
}
