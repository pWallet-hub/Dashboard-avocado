import { Cctv, CircleDashed, Wifi, WifiOff, Ban } from 'lucide-react';
import { CAMERA_STATUS, zoneLabel, recordingLabel, type Camera, type CameraStatus } from '../../../services/cameraService';
import { ago } from '../../../services/iotService';
import { Badge, EmptyState, Table, Td, type IconType } from '../../../components/Ui/kit';

const ICON: Record<CameraStatus, IconType> = { commissioning: CircleDashed, active: Wifi, offline: WifiOff, revoked: Ban };

/** Status with icon + label + tone (never colour alone). */
export function CameraStatusBadge({ status }: { status: CameraStatus }) {
  const s = CAMERA_STATUS[status] ?? CAMERA_STATUS.commissioning;
  const Icon = ICON[status] ?? CircleDashed;
  return <span title={s.help}><Badge tone={s.tone} className="gap-1"><Icon className="h-3.5 w-3.5" /> {s.label}</Badge></span>;
}

/** "Offline since 3 h ago", "Last seen 2 min ago", "Never seen". */
export function cameraSeen(c: Pick<Camera, 'status' | 'last_seen_at' | 'offline_since'>): string {
  if (c.status === 'offline' && c.offline_since) return `Offline since ${ago(c.offline_since)}`;
  return c.last_seen_at ? `Last seen ${ago(c.last_seen_at)}` : 'Never seen';
}

/** "Recording", "Not recording", '—' when the heartbeat did not say. */
export const recordingState = (r: boolean | null | undefined) => (r === null || r === undefined ? '—' : r ? 'Recording' : 'Not recording');

/** Read-only camera status table (farm owner view). */
export function CameraTable({ cameras }: { cameras: Camera[] }) {
  if (!cameras.length) {
    return <EmptyState icon={Cctv} title="No cameras" description="Cameras are installed and registered by the pWallet team." />;
  }
  return (
    <Table head={['Camera', 'Purpose', 'Status', 'Seen', 'Recording', 'Free storage', 'Keeps footage']}>
      {cameras.map((c) => (
        <tr key={c.id}>
          <Td>
            <p className="font-medium text-slate-900">{c.name}</p>
            <p className="text-xs text-slate-500">{c.serial}{c.zone_label ? ` · ${c.zone_label}` : ''}{c.farm_name ? ` · ${c.farm_name}` : ''}</p>
          </Td>
          <Td>{zoneLabel(c.purpose_zone)}<p className="text-xs text-slate-500">{recordingLabel(c.recording_mode)}</p></Td>
          <Td><CameraStatusBadge status={c.status} /></Td>
          <Td>{c.status === 'revoked' ? '—' : cameraSeen(c)}</Td>
          <Td>{recordingState(c.recording)}</Td>
          <Td>{c.storage_free_gb === null || c.storage_free_gb === undefined ? '—' : `${c.storage_free_gb.toFixed(1)} GB`}</Td>
          <Td>{c.retention_days} days</Td>
        </tr>
      ))}
    </Table>
  );
}
