import { useEffect, useRef, useState } from 'react';
import { Film, Image as ImageIcon, Play, ShieldAlert, Trash2, Loader2, ExternalLink } from 'lucide-react';
import { getMediaUrl, type MediaAsset, type Variant } from '../../../services/mediaService';
import type { CodedApiError } from '../../../services/apiCall';
import { Badge, Button } from '../../../components/Ui/kit';
import { MEDIA_STATUS, quarantineReason, viewVariant, type MediaRole } from './mediaLogic';

/** Processing status, never colour alone. */
export function MediaStatusBadge({ asset }: { asset: Pick<MediaAsset, 'processing_status' | 'processing_error'> }) {
  const s = MEDIA_STATUS[asset.processing_status] ?? MEDIA_STATUS.stored;
  const reason = quarantineReason(asset);
  return (
    <span title={reason ? `${s.help}: ${reason}` : s.help}>
      <Badge tone={s.tone} className="gap-1">
        {asset.processing_status === 'quarantined' && <ShieldAlert className="h-3.5 w-3.5" />}
        {asset.processing_status === 'retention_deleted' && <Trash2 className="h-3.5 w-3.5" />}
        {s.label}
      </Badge>
    </span>
  );
}

const urlError = (e: CodedApiError) =>
  e.status === 410 ? 'This media was deleted.' : e.status === 409 ? `Not available yet: ${e.message}` : e.message;

/**
 * Thumbnail through a fresh signed link (valid ≤ 5 minutes; the loaded image
 * stays on screen). Falls back to an icon when there is no thumbnail.
 */
export function MediaThumb({ asset, className = 'h-36' }: { asset: MediaAsset; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const hasThumb = asset.available_variants.includes('thumbnail') && asset.processing_status !== 'retention_deleted';

  useEffect(() => {
    if (!hasThumb) return undefined;
    let cancelled = false;
    const load = () => getMediaUrl(asset.id, 'thumbnail').then((u) => { if (!cancelled) setUrl(u.url); }).catch(() => { if (!cancelled) setFailed(true); });
    // Only ask for a link once the card is on screen.
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { load(); return () => { cancelled = true; }; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); };
  }, [asset.id, hasThumb]);

  const Icon = asset.kind === 'video' ? Film : ImageIcon;
  return (
    <div ref={ref} className={`relative flex w-full items-center justify-center overflow-hidden bg-slate-100 text-slate-400 ${className}`}>
      {url && !failed
        ? <img src={url} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
        : <Icon className="h-8 w-8" />}
      {asset.kind === 'video' && url && !failed && (
        <span className="absolute inset-0 flex items-center justify-center"><Play className="h-8 w-8 text-white drop-shadow" /></span>
      )}
    </div>
  );
}

/**
 * Secure player: asks the API for a short-lived signed link right before
 * playing. When the link expires mid-video (the browser fetches more ranges
 * later), a fresh link is fetched once and playback continues where it was.
 */
export function MediaViewer({ asset, role }: { asset: MediaAsset; role: MediaRole }) {
  const variant = viewVariant(asset, role);
  const [src, setSrc] = useState<{ url: string; variant: Variant } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const resumeAt = useRef<number | null>(null);
  const refreshed = useRef(0);

  useEffect(() => { setSrc(null); setError(null); refreshed.current = 0; }, [asset.id]);

  const open = async (v: Variant | null = variant) => {
    if (!v) return;
    setLoading(true);
    setError(null);
    try {
      const u = await getMediaUrl(asset.id, v);
      setSrc({ url: u.url, variant: u.variant });
    } catch (e) {
      setError(urlError(e as CodedApiError));
    } finally {
      setLoading(false);
    }
  };

  const onVideoError = () => {
    if (refreshed.current >= 2) { setError('The video could not be played. Try again or download the original.'); return; }
    refreshed.current += 1;
    resumeAt.current = videoRef.current?.currentTime ?? null;
    open(src?.variant ?? variant);
  };

  const openOriginal = async () => {
    try {
      const u = await getMediaUrl(asset.id, 'original');
      window.open(u.url, '_blank', 'noopener');
    } catch (e) {
      setError(urlError(e as CodedApiError));
    }
  };

  if (asset.processing_status === 'retention_deleted') {
    return <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">This media was deleted when its retention period ended.</p>;
  }
  if (!variant) {
    return (
      <p className="rounded-xl bg-rose-50 px-4 py-6 text-center text-sm text-rose-700">
        {asset.processing_status === 'quarantined' ? `Quarantined: ${quarantineReason(asset)}. Only an administrator can open the original.` : 'Nothing to show yet.'}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex min-h-[12rem] items-center justify-center overflow-hidden rounded-xl bg-slate-900">
        {src ? (
          asset.kind === 'video' ? (
            <video ref={videoRef} key={src.url} src={src.url} controls autoPlay playsInline className="max-h-[60vh] w-full"
              onLoadedMetadata={() => { if (resumeAt.current !== null && videoRef.current) { videoRef.current.currentTime = resumeAt.current; resumeAt.current = null; } }}
              onError={onVideoError} />
          ) : (
            <img src={src.url} alt={asset.original_filename} className="max-h-[60vh] w-auto" onError={() => setError('The image could not be loaded. Try again.')} />
          )
        ) : (
          <Button onClick={() => open()} loading={loading} icon={asset.kind === 'video' ? Play : ImageIcon}>
            {asset.kind === 'video' ? 'Play' : 'Show image'}
          </Button>
        )}
      </div>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        {loading && src && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {src && <span>Showing the {src.variant} version through a private link that expires within 5 minutes. Every link is logged.</span>}
        {(asset.available_variants.includes('original') || (asset.processing_status === 'quarantined' && role === 'admin')) && (
          <Button size="sm" variant="ghost" icon={ExternalLink} onClick={openOriginal}>Open original</Button>
        )}
      </div>
    </div>
  );
}
