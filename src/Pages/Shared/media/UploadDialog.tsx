import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Upload, Pause, X, CheckCircle2 } from 'lucide-react';
import {
  ResumableUpload, UploadCancelled, UploadPaused, MAX_UPLOAD_BYTES, formatBytes, localUploadStore, uploadKey,
  type MediaAsset, type MediaSource, type UploadMeta, type UploadProgress,
} from '../../../services/mediaService';
import { listCameras, type Camera } from '../../../services/cameraService';
import { listMissions, type Mission } from '../../../services/droneService';
import type { CodedApiError } from '../../../services/apiCall';
import { useToast } from '../../../components/Ui/useToast';
import { Button, Dialog, Field, inputClass } from '../../../components/Ui/kit';
import { toLocalInput } from '../iot/iotLogic';
import { MEDIA_UPLOAD_STATES } from '../drone/droneLogic';
import RoleFarmSelect from './RoleFarmSelect';
import { SOURCE_LABEL, UPLOAD_SOURCES, kindOfMime, mimeOf, type MediaRole } from './mediaLogic';

export interface UploadTarget {
  farm_id?: string;
  source_type?: MediaSource;
  mission_id?: string;
  camera_id?: string;
}

const PHASE_LABEL: Record<UploadProgress['phase'], string> = {
  hashing: 'Checking the file (checksum)…',
  starting: 'Starting the upload…',
  uploading: 'Uploading…',
  completing: 'Finishing…',
  done: 'Uploaded',
  error: 'Upload failed',
  cancelled: 'Cancelled',
  paused: 'Paused',
};

/**
 * Upload one photo or video through the resumable upload API. Large files are
 * sent in parts; if the connection drops, choosing the same file again resumes
 * where it stopped (this browser remembers the session for a day).
 */
export default function UploadDialog({ role, target = {}, defaultFarmId, onClose, onUploaded }: {
  role: MediaRole;
  /** Pre-selected farm the user may still change. */
  defaultFarmId?: string;
  /** Fixed values (e.g. the mission page fixes farm, source and mission). */
  target?: UploadTarget;
  onClose: () => void;
  onUploaded: (asset: MediaAsset) => void;
}) {
  const toast = useToast();
  const sources = UPLOAD_SOURCES[role];
  const [farmId, setFarmId] = useState(target.farm_id || defaultFarmId || '');
  const [source, setSource] = useState<MediaSource>(target.source_type || sources[0]);
  const [missionId, setMissionId] = useState(target.mission_id || '');
  const [cameraId, setCameraId] = useState(target.camera_id || '');
  const [file, setFile] = useState<File | null>(null);
  const [captureStart, setCaptureStart] = useState('');
  const [captureEnd, setCaptureEnd] = useState('');
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [cameras, setCameras] = useState<Camera[]>([]);
  const upload = useRef<ResumableUpload | null>(null);
  const busy = !!progress && ['hashing', 'starting', 'uploading', 'completing'].includes(progress.phase);

  // Pick the missions/cameras the chosen source needs.
  useEffect(() => {
    if (!farmId || target.mission_id || source !== 'drone') { setMissions([]); return; }
    listMissions({ farm_id: farmId, limit: 100 })
      .then((p) => setMissions(p.data.filter((m) => MEDIA_UPLOAD_STATES.includes(m.status))))
      .catch(() => setMissions([]));
  }, [farmId, source, target.mission_id]);
  useEffect(() => {
    if (!farmId || target.camera_id || (source !== 'camera' && source !== 'nvr') || role !== 'admin') { setCameras([]); return; }
    listCameras({ farm_id: farmId }).then((c) => setCameras(c.filter((x) => x.status !== 'revoked'))).catch(() => setCameras([]));
  }, [farmId, source, target.camera_id, role]);

  // Leaving the page mid-upload: pause, so the same file resumes later.
  useEffect(() => () => upload.current?.pause(), []);

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setFile(f);
    setError(null);
    setProgress(null);
    if (f) {
      if (!captureStart) setCaptureStart(toLocalInput(new Date(f.lastModified || Date.now())));
      if (localUploadStore.get(uploadKey(f, meta(f)))) toast.info('An earlier upload of this file was found; it will resume where it stopped.');
    }
  };

  function meta(f: File): UploadMeta {
    const mimetype = mimeOf(f);
    return {
      farm_id: farmId, source_type: source, kind: kindOfMime(mimetype) || 'image', mimetype,
      capture_start: captureStart ? new Date(captureStart).toISOString() : new Date(f.lastModified || Date.now()).toISOString(),
      ...(captureEnd ? { capture_end: new Date(captureEnd).toISOString() } : {}),
      ...(source === 'drone' && missionId ? { mission_id: missionId } : {}),
      ...((source === 'camera' || source === 'nvr') && cameraId ? { camera_id: cameraId } : {}),
    };
  }

  const problem = (): string | null => {
    if (!farmId) return 'Choose the farm';
    if (!file) return 'Choose a photo or video';
    if (!kindOfMime(mimeOf(file))) return 'Only photos (image/*) and videos (video/*) can be uploaded';
    if (file.size > MAX_UPLOAD_BYTES) return `The file is ${formatBytes(file.size)}; the limit is ${formatBytes(MAX_UPLOAD_BYTES)}`;
    if (source === 'drone' && !missionId) return 'Choose the drone mission these files belong to';
    if (source === 'camera' && !cameraId) return 'Choose the camera';
    if (captureEnd && captureStart && new Date(captureEnd) < new Date(captureStart)) return 'The end of the recording is before its start';
    return null;
  };

  const start = async () => {
    const p = problem();
    if (p) { setError(p); return; }
    setError(null);
    const up = new ResumableUpload(file!, meta(file!), { onProgress: setProgress });
    upload.current = up;
    try {
      const asset = await up.start();
      toast.success(`${file!.name} uploaded; it is being processed`);
      onUploaded(asset);
    } catch (e) {
      if (e instanceof UploadCancelled) toast.info('Upload cancelled');
      else if (e instanceof UploadPaused) toast.info('Upload paused. Choose the same file again to resume.');
      else setError((e as CodedApiError).message);
    } finally {
      upload.current = null;
    }
  };

  const close = () => {
    if (busy) upload.current?.pause();
    onClose();
  };

  const pct = progress && progress.total ? Math.floor((progress.loaded / progress.total) * 100) : 0;
  const locked = busy || progress?.phase === 'done';

  return (
    <Dialog open title="Upload photo or video" subtitle="Large videos are sent in parts and resume after a dropped connection." onClose={close} size="lg"
      footer={busy ? (
        <>
          <Button variant="secondary" icon={Pause} onClick={() => upload.current?.pause()}>Pause</Button>
          <Button variant="danger" icon={X} onClick={() => upload.current?.cancel()}>Cancel upload</Button>
        </>
      ) : (
        <>
          <Button variant="secondary" onClick={close}>{progress?.phase === 'done' ? 'Close' : 'Cancel'}</Button>
          {progress?.phase !== 'done' && (
            <Button icon={Upload} onClick={start}>{progress?.phase === 'paused' || progress?.phase === 'error' ? 'Resume upload' : 'Upload'}</Button>
          )}
        </>
      )}>
      <div className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {!target.farm_id && (
          <Field label="Farm" required>
            <fieldset disabled={locked}><RoleFarmSelect role={role} value={farmId} onChange={setFarmId} /></fieldset>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {!target.source_type && sources.length > 1 && (
            <Field label="Source" required>
              <select className={inputClass} value={source} disabled={locked} onChange={(e) => setSource(e.target.value as MediaSource)}>
                {sources.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
              </select>
            </Field>
          )}
          {source === 'drone' && !target.mission_id && (
            <Field label="Drone mission" required hint={farmId && !missions.length ? 'No mission on this farm is taking media now (it must have started).' : undefined}>
              <select className={inputClass} value={missionId} disabled={locked} onChange={(e) => setMissionId(e.target.value)}>
                <option value="">Choose…</option>
                {missions.map((m) => <option key={m.id} value={m.id}>{m.mission_number} · {m.request_type}</option>)}
              </select>
            </Field>
          )}
          {(source === 'camera' || source === 'nvr') && !target.camera_id && (
            <Field label="Camera" required={source === 'camera'} hint={source === 'nvr' ? 'Optional for NVR recordings' : undefined}>
              <select className={inputClass} value={cameraId} disabled={locked} onChange={(e) => setCameraId(e.target.value)}>
                <option value="">Choose…</option>
                {cameras.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.serial})</option>)}
              </select>
            </Field>
          )}
        </div>

        <Field label="File" required hint={`Photos and videos up to ${formatBytes(MAX_UPLOAD_BYTES)}.`}>
          <input type="file" accept="video/*,image/*" disabled={locked} onChange={pickFile}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-700" />
        </Field>
        {file && <p className="text-xs text-slate-500">{file.name} · {formatBytes(file.size)} · {mimeOf(file) || 'unknown type'}</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Taken / recording started" required hint="Defaults to the file's date">
            <input type="datetime-local" className={inputClass} value={captureStart} disabled={locked} onChange={(e) => setCaptureStart(e.target.value)} />
          </Field>
          <Field label="Recording ended" hint="Videos only; optional">
            <input type="datetime-local" className={inputClass} value={captureEnd} disabled={locked} onChange={(e) => setCaptureEnd(e.target.value)} />
          </Field>
        </div>

        {progress && (
          <div className="space-y-1" aria-live="polite">
            <div className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                {progress.phase === 'done' && <CheckCircle2 className="h-4 w-4 text-brand-600" />}
                {PHASE_LABEL[progress.phase]}{progress.resumed && progress.phase === 'uploading' ? ' (resumed)' : ''}
              </span>
              <span className="text-slate-500">
                {formatBytes(progress.loaded)} of {formatBytes(progress.total)} · {pct} %
                {progress.part_count ? ` · part ${Math.min(progress.part_count, (progress.parts_done ?? 0) + (progress.phase === 'uploading' ? 1 : 0))} of ${progress.part_count}` : ''}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full transition-all ${progress.phase === 'error' ? 'bg-rose-500' : progress.phase === 'hashing' ? 'bg-blue-500' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} />
            </div>
            {progress.note && <p className="text-xs text-amber-700">{progress.note}</p>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
