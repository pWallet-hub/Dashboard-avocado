import { useCallback, useEffect, useState } from 'react';
import { Images, Clock } from 'lucide-react';
import { listMedia, formatBytes, type MediaAsset, type MediaParams } from '../../../services/mediaService';
import type { Pagination as PageInfo } from '../../../services/apiClient';
import { Badge, EmptyState, ErrorState, Pagination, Spinner } from '../../../components/Ui/kit';
import { formatDate } from '../../Farmer/farmerShared';
import { MediaStatusBadge, MediaThumb } from './MediaView';
import MediaDetailDialog from './MediaDetailDialog';
import { RETENTION, SOURCE_LABEL, formatDuration, type MediaRole } from './mediaLogic';

const PAGE_SIZE = 24;

/** A card per asset: thumbnail, status, capture time. Click opens the detail dialog. */
export function MediaCard({ asset, onOpen }: { asset: MediaAsset; onOpen: (a: MediaAsset) => void }) {
  return (
    <button type="button" onClick={() => onOpen(asset)}
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:border-brand-300 hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      <MediaThumb asset={asset} />
      <div className="space-y-1 p-3">
        <p className="truncate text-sm font-medium text-slate-900" title={asset.original_filename}>{asset.original_filename}</p>
        <p className="truncate text-xs text-slate-500">
          {asset.farm_name ? `${asset.farm_name} · ` : ''}{SOURCE_LABEL[asset.source_type]}{asset.camera_name ? ` · ${asset.camera_name}` : ''}
        </p>
        <p className="flex items-center gap-1 text-xs text-slate-500">
          <Clock className="h-3 w-3" />{formatDate(asset.capture_start, true)}
          {asset.kind === 'video' && asset.duration_seconds !== null ? ` · ${formatDuration(asset.duration_seconds)}` : ''}
          {` · ${formatBytes(asset.size_bytes)}`}
        </p>
        <div className="flex flex-wrap gap-1 pt-1">
          <MediaStatusBadge asset={asset} />
          {asset.retention_class !== 'standard' && <Badge tone={RETENTION[asset.retention_class].tone}>{RETENTION[asset.retention_class].label}</Badge>}
        </div>
      </div>
    </button>
  );
}

/** Paginated media grid for the given filters. Bump refreshKey to reload. */
export default function MediaGrid({ role, params, refreshKey = 0, emptyText }: {
  role: MediaRole;
  params: MediaParams;
  refreshKey?: number;
  emptyText?: string;
}) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<{ loading: boolean; error: string | null; rows: MediaAsset[]; pagination: Partial<PageInfo> }>(
    { loading: true, error: null, rows: [], pagination: {} });
  const [open, setOpen] = useState<string | null>(null);
  const key = JSON.stringify(params);

  useEffect(() => { setPage(1); }, [key]);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await listMedia({ ...(JSON.parse(key) as MediaParams), page, limit: PAGE_SIZE });
      setState({ loading: false, error: null, rows: r.data, pagination: r.pagination });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, [key, page]);

  useEffect(() => { load(); }, [load, refreshKey]);

  if (state.loading && !state.rows.length) return <Spinner label="Loading media…" />;
  if (state.error) return <ErrorState message={state.error} onRetry={load} />;
  return (
    <>
      {state.rows.length ? (
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {state.rows.map((a) => <MediaCard key={a.id} asset={a} onOpen={(x) => setOpen(x.id)} />)}
        </div>
      ) : <EmptyState icon={Images} title="No media" description={emptyText || 'Nothing matches these filters.'} />}
      {(state.pagination.totalPages ?? 1) > 1 && (
        <Pagination page={page} totalPages={state.pagination.totalPages} total={state.pagination.total} onChange={setPage} />
      )}
      {open && <MediaDetailDialog assetId={open} role={role} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
