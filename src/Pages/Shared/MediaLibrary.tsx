import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Images, Upload, RefreshCw } from 'lucide-react';
import type { MediaKind, MediaParams, MediaSource, MediaStatus } from '../../services/mediaService';
import { Page, PageHeader, Card, Button, inputClass } from '../../components/Ui/kit';
import RoleFarmSelect from './media/RoleFarmSelect';
import MediaGrid from './media/MediaGrid';
import UploadDialog from './media/UploadDialog';
import { MEDIA_STATUS, SOURCE_LABEL, viewableSources, type MediaRole } from './media/mediaLogic';

const sized = inputClass.replace('w-full', 'w-full sm:w-44');
const STATUSES: MediaStatus[] = ['ready', 'processing', 'stored', 'quarantined', 'retention_deleted'];

const SUBTITLE: Record<MediaRole, string> = {
  admin: 'Every photo and video: manual uploads, drone flights and camera footage. Viewing is logged.',
  agent: 'Photos and videos from farms you serve (field uploads and drone flights). Camera footage is private to the farm owner.',
  farmer: 'Your uploads and your farms\' media, including footage from your cameras. Only you and administrators can see camera footage.',
};

/** Media library: filters (in the URL), thumbnail grid, secure viewer, upload. */
export default function MediaLibrary({ role }: { role: MediaRole }) {
  const [params, setParams] = useSearchParams();
  const [uploading, setUploading] = useState(false);
  const [tick, setTick] = useState(0);
  const get = (k: string) => params.get(k) || '';
  const set = (k: string) => (v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  const filters: MediaParams = useMemo(() => ({
    farm_id: get('farm') || undefined,
    source_type: (get('source') as MediaSource) || undefined,
    kind: (get('kind') as MediaKind) || undefined,
    status: (get('status') as MediaStatus) || undefined,
    mission_id: get('mission') || undefined,
    camera_id: get('camera') || undefined,
    from: get('from') ? new Date(get('from')).toISOString() : undefined,
    to: get('to') ? new Date(`${get('to')}T23:59:59`).toISOString() : undefined,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [params]);

  return (
    <Page>
      <PageHeader icon={Images} title="Farm Media" subtitle={SUBTITLE[role]}
        actions={<>
          <Button variant="secondary" icon={RefreshCw} onClick={() => setTick((n) => n + 1)}>Refresh</Button>
          <Button icon={Upload} onClick={() => setUploading(true)}>Upload</Button>
        </>} />

      <div className="flex flex-wrap items-end gap-2">
        <RoleFarmSelect role={role} value={get('farm')} onChange={set('farm')} allowAll />
        <select className={sized} value={get('source')} onChange={(e) => set('source')(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {viewableSources(role).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
        </select>
        <select className={sized} value={get('kind')} onChange={(e) => set('kind')(e.target.value)} aria-label="Kind">
          <option value="">Photos and videos</option>
          <option value="image">Photos</option>
          <option value="video">Videos</option>
        </select>
        <select className={sized} value={get('status')} onChange={(e) => set('status')(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{MEDIA_STATUS[s].label}</option>)}
        </select>
        <label className="text-xs text-slate-500">From<input type="date" className={sized} value={get('from')} onChange={(e) => set('from')(e.target.value)} /></label>
        <label className="text-xs text-slate-500">To<input type="date" className={sized} value={get('to')} onChange={(e) => set('to')(e.target.value)} /></label>
        {(get('mission') || get('camera')) && (
          <Button size="sm" variant="ghost" onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.delete('mission'); n.delete('camera'); return n; })}>
            Clear {get('mission') ? 'mission' : 'camera'} filter
          </Button>
        )}
      </div>

      <Card padded={false}>
        <MediaGrid role={role} params={filters} refreshKey={tick} />
      </Card>

      {uploading && (
        <UploadDialog role={role} defaultFarmId={get('farm') || undefined} onClose={() => setUploading(false)}
          onUploaded={() => { setTick((n) => n + 1); }} />
      )}
    </Page>
  );
}
