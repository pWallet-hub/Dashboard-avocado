import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { RefreshCw, Archive, History, MapPin } from 'lucide-react';
import {
  getMedia, getAccessLog, reprocessMedia, setRetention, formatBytes,
  type AccessLogEntry, type MediaAsset, type RetentionClass,
} from '../../../services/mediaService';
import type { CodedApiError } from '../../../services/apiCall';
import { useToast } from '../../../components/Ui/useToast';
import { useConfirm } from '../../../components/Ui/useConfirm';
import { Badge, Button, Dialog, EmptyState, ErrorState, Field, Spinner, Table, Td, Tabs, inputClass, textareaClass } from '../../../components/Ui/kit';
import { formatDate } from '../../Farmer/farmerShared';
import { MediaStatusBadge, MediaViewer } from './MediaView';
import { RETENTION, SOURCE_LABEL, VARIANT_LABEL, canManageMedia, formatDuration, quarantineReason, type MediaRole } from './mediaLogic';

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0">
    <dt className="text-slate-500">{label}</dt>
    <dd className="text-right text-slate-800">{children}</dd>
  </div>
);

const ACTION_LABEL: Record<string, string> = { url_issued: 'Viewed / link issued', retention_changed: 'Retention changed', reprocess: 'Reprocessed' };

function RetentionForm({ asset, onSaved }: { asset: MediaAsset; onSaved: (a: MediaAsset) => void }) {
  const toast = useToast();
  const [cls, setCls] = useState<RetentionClass>(asset.retention_class);
  const [expiry, setExpiry] = useState<'keep' | 'never' | 'date'>('keep');
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!reason.trim()) { setError('A reason is required'); return; }
    if (expiry === 'date' && !date) { setError('Choose the new expiry date'); return; }
    setSaving(true);
    setError(null);
    try {
      const a = await setRetention(asset.id, {
        retention_class: cls, reason: reason.trim(),
        ...(expiry === 'never' ? { expires_at: null } : expiry === 'date' ? { expires_at: new Date(date).toISOString() } : {}),
      });
      toast.success('Retention updated');
      setReason('');
      onSaved(a);
    } catch (e) {
      setError((e as CodedApiError).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="text-sm font-medium text-slate-800">Change retention</p>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Class">
          <select className={inputClass} value={cls} onChange={(e) => setCls(e.target.value as RetentionClass)}>
            {(Object.keys(RETENTION) as RetentionClass[]).map((c) => <option key={c} value={c}>{RETENTION[c].label}</option>)}
          </select>
        </Field>
        <Field label="Expiry">
          <select className={inputClass} value={expiry} onChange={(e) => setExpiry(e.target.value as typeof expiry)}>
            <option value="keep">Keep current ({asset.expires_at ? formatDate(asset.expires_at) : 'never'})</option>
            <option value="never">Never expires</option>
            <option value="date">New date…</option>
          </select>
        </Field>
        {expiry === 'date' && (
          <Field label="Expires on"><input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        )}
      </div>
      <Field label="Reason" required hint="Recorded in the access log">
        <textarea className={textareaClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="e.g. Evidence for police case RIB/2026/123" />
      </Field>
      <div className="flex justify-end"><Button icon={Archive} onClick={save} loading={saving}>Save retention</Button></div>
    </div>
  );
}

function AccessLog({ assetId }: { assetId: string }) {
  const [rows, setRows] = useState<AccessLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { setError(null); getAccessLog(assetId).then(setRows).catch((e: Error) => setError(e.message)); }, [assetId]);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!rows) return <Spinner />;
  if (!rows.length) return <EmptyState icon={History} title="No access yet" description="Every playback link, retention change and reprocess is listed here." />;
  return (
    <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200">
      <Table head={['When', 'Action', 'Variant', 'User', 'IP', 'Detail']}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td>{formatDate(r.created_at, true)}</Td>
            <Td>{ACTION_LABEL[r.action] ?? r.action}</Td>
            <Td>{r.variant ?? '—'}</Td>
            <Td className="font-mono text-xs">{r.user_id ? r.user_id.slice(0, 8) : 'system'}</Td>
            <Td className="font-mono text-xs">{r.ip ?? '—'}</Td>
            <Td className="max-w-xs whitespace-normal text-xs text-slate-500">
              {typeof r.detail?.reason === 'string' ? r.detail.reason : r.detail ? JSON.stringify(r.detail) : ''}
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

/** One media asset: secure viewer, facts, derivatives; admins also reprocess, retention and access log. */
export default function MediaDetailDialog({ assetId, role, onClose, onChanged }: {
  assetId: string;
  role: MediaRole;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const admin = canManageMedia(role);
  const [asset, setAsset] = useState<MediaAsset | null>(null);
  const [error, setError] = useState<CodedApiError | null>(null);
  const [tab, setTab] = useState<'details' | 'retention' | 'log'>('details');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getMedia(assetId).then(setAsset).catch((e: CodedApiError) => setError(e));
  }, [assetId]);
  useEffect(() => { load(); }, [load]);

  const changed = (a: MediaAsset) => { setAsset(a); onChanged?.(); };

  const reprocess = async () => {
    if (!asset || !(await confirm('Process this file again? Previews are rebuilt from the original.', { title: 'Reprocess media', danger: false, confirmLabel: 'Reprocess' }))) return;
    setBusy(true);
    try {
      const r = await reprocessMedia(asset.id);
      toast[r.queued ? 'success' : 'info'](r.queued ? 'Reprocessing queued' : 'The processing engine is not available; the file stays stored');
      changed(r.asset);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const qr = asset ? quarantineReason(asset) : null;
  return (
    <Dialog open title={asset?.original_filename || 'Media'} subtitle={asset ? `${asset.farm_name ?? ''} · ${SOURCE_LABEL[asset.source_type]}` : undefined}
      onClose={onClose} size="xl"
      footer={<>
        {admin && asset && !['retention_deleted'].includes(asset.processing_status) && (
          <Button variant="secondary" icon={RefreshCw} onClick={reprocess} loading={busy}>Reprocess</Button>
        )}
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </>}>
      {error ? <ErrorState message={error.status === 404 ? 'This media does not exist or you may not see it.' : error.message} onRetry={load} />
        : !asset ? <Spinner /> : (
          <div className="space-y-4">
            {admin && (
              <Tabs value={tab} onChange={setTab} tabs={[
                { id: 'details', label: 'Details' }, { id: 'retention', label: 'Retention', icon: Archive }, { id: 'log', label: 'Access log', icon: History },
              ]} />
            )}
            {tab === 'details' && (
              <>
                <MediaViewer asset={asset} role={role} />
                {qr && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Quarantined: {qr}</p>}
                {asset.security_footage && (
                  <p className="text-xs text-slate-500">Security footage: visible only to administrators and the farm owner. Viewing is logged.</p>
                )}
                <div className="grid gap-6 md:grid-cols-2">
                  <dl>
                    <Row label="Status"><MediaStatusBadge asset={asset} /></Row>
                    <Row label="Captured">{formatDate(asset.capture_start, true)}{asset.capture_end ? ` – ${formatDate(asset.capture_end, true)}` : ''}</Row>
                    {asset.exif_captured_at && <Row label="Camera clock (EXIF)">{asset.exif_captured_at}</Row>}
                    <Row label="Uploaded">{asset.upload_completed_at ? formatDate(asset.upload_completed_at, true) : '—'}</Row>
                    {asset.camera_name && <Row label="Camera">{asset.camera_name}</Row>}
                    <Row label="Size">{formatBytes(asset.size_bytes)}</Row>
                    <Row label="Type">{asset.mimetype}{asset.codec ? ` · ${asset.codec}` : ''}</Row>
                    {asset.kind === 'video' && <Row label="Duration">{formatDuration(asset.duration_seconds)}</Row>}
                    <Row label="Resolution">{asset.width && asset.height ? `${asset.width} × ${asset.height}` : '—'}</Row>
                    <Row label="Location">
                      {asset.geotag
                        ? <a className="inline-flex items-center gap-1 text-brand-700 hover:underline" target="_blank" rel="noreferrer"
                            href={`https://www.openstreetmap.org/?mlat=${asset.geotag.latitude}&mlon=${asset.geotag.longitude}#map=17/${asset.geotag.latitude}/${asset.geotag.longitude}`}>
                            <MapPin className="h-3.5 w-3.5" />{asset.geotag.latitude.toFixed(5)}, {asset.geotag.longitude.toFixed(5)}
                            {asset.geotag.altitude_m !== null ? ` · ${Math.round(asset.geotag.altitude_m)} m` : ''}
                          </a>
                        : 'No geotag'}
                    </Row>
                  </dl>
                  <dl>
                    <Row label="Retention"><Badge tone={RETENTION[asset.retention_class].tone}>{RETENTION[asset.retention_class].label}</Badge></Row>
                    <Row label="Expires">{asset.expires_at ? formatDate(asset.expires_at) : 'Never'}</Row>
                    <Row label="Checksum">
                      <span className="font-mono text-xs" title={asset.checksum_sha256}>{asset.checksum_sha256.slice(0, 12)}…</span>{' '}
                      <Badge tone={asset.checksum_verified ? 'brand' : 'slate'}>{asset.checksum_verified ? 'verified' : 'not verified yet'}</Badge>
                    </Row>
                    {asset.processed_at && <Row label="Processed">{formatDate(asset.processed_at, true)}</Row>}
                    {asset.reprocess_count > 0 && <Row label="Reprocessed">{asset.reprocess_count}×</Row>}
                    <Row label="Versions">
                      {asset.available_variants.length ? asset.available_variants.map((v) => VARIANT_LABEL[v] ?? v).join(', ') : 'None available'}
                    </Row>
                  </dl>
                </div>
                {asset.derivatives.length > 0 && (
                  <div className="rounded-xl border border-slate-200">
                    <Table head={['Derivative', 'Type', 'Size', 'Resolution', 'Made']}>
                      {asset.derivatives.map((d) => (
                        <tr key={d.id}>
                          <Td>{VARIANT_LABEL[d.type] ?? d.type}</Td>
                          <Td>{d.mimetype}</Td>
                          <Td>{formatBytes(d.size_bytes)}</Td>
                          <Td>{d.width && d.height ? `${d.width} × ${d.height}` : '—'}</Td>
                          <Td>{formatDate(d.created_at, true)}</Td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                )}
                {admin && asset.processing_error && (
                  <details className="text-xs text-slate-500">
                    <summary className="cursor-pointer">Processing error detail</summary>
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-3">{JSON.stringify(asset.processing_error, null, 2)}</pre>
                  </details>
                )}
              </>
            )}
            {tab === 'retention' && admin && (
              asset.processing_status === 'retention_deleted' || asset.deleted_at
                ? <p className="text-sm text-slate-600">This media was already deleted.</p>
                : <RetentionForm asset={asset} onSaved={changed} />
            )}
            {tab === 'log' && admin && <AccessLog assetId={asset.id} />}
          </div>
        )}
    </Dialog>
  );
}
