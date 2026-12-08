import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CheckCheck, ClipboardList, ExternalLink } from 'lucide-react';
import {
  listAlerts, acknowledgeAlert, createWorkOrder, formatMetric, ago, PRIORITY,
  type IotAlert, type Priority,
} from '../../../services/iotService';
import type { ApiError } from '../../../services/apiClient';
import { useToast } from '../../../components/Ui/useToast';
import { Badge, Button, Card, Dialog, Field, Spinner, ErrorState, textareaClass } from '../../../components/Ui/kit';
import { formatDate } from '../../Farmer/farmerShared';
import type { Role } from '../FarmSensors';
import { canAcknowledge, canCreateWorkOrder } from './iotLogic';

/** Where each role sees service requests (no per-request deep link exists). */
const SERVICE_REQUESTS: Record<Role, string> = {
  admin: '/dashboard/admin/service-requests',
  agent: '/dashboard/agent/ServiceHistory',
  farmer: '/dashboard/farmer/my-service-requests',
};

export function PriorityBadge({ priority }: { priority: string }) {
  const p = PRIORITY[priority as Priority];
  return <Badge tone={p?.tone ?? 'slate'}>{p?.label ?? priority}</Badge>;
}

const PRIORITY_RANK: Record<string, number> = { P1: 0, P2: 1, P3: 2, P4: 3 };

type Action = { kind: 'ack' | 'work'; alert: IotAlert };

function ActionDialog({ action, onClose, onDone }: { action: Action; onClose: () => void; onDone: (a: IotAlert) => void }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ack = action.kind === 'ack';
  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      if (ack) {
        const a = await acknowledgeAlert(action.alert.id, note.trim() || undefined);
        toast.success('Alert acknowledged');
        onDone(a);
      } else {
        const res = await createWorkOrder(action.alert.id, note.trim() || undefined);
        toast.success(res.service_request.request_number ? `Work order ${res.service_request.request_number} created` : 'Work order created');
        onDone(res.alert);
      }
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };
  return (
    <Dialog open title={ack ? 'Acknowledge alert' : 'Create maintenance work order'} subtitle={action.alert.title} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{ack ? 'Acknowledge' : 'Create work order'}</Button></>}>
      <div className="space-y-3 text-sm text-slate-600">
        <p>
          {ack
            ? 'Acknowledging records that you have seen the alert. It stays open until the readings return to normal.'
            : 'A maintenance service request is opened for the farm with the alert details, and the farmer is notified.'}
        </p>
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
        <Field label="Note" hint="Optional">
          <textarea className={textareaClass} value={note} onChange={(e) => setNote(e.target.value)} maxLength={ack ? 1000 : 2000} />
        </Field>
      </div>
    </Dialog>
  );
}

function AlertRow({ a, role, onAction }: { a: IotAlert; role: Role; onAction: (x: Action) => void }) {
  const values = Array.isArray(a.detail?.values) ? a.detail!.values : [];
  const threshold = a.detail?.threshold;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <PriorityBadge priority={a.priority} />
          <p className="font-medium text-slate-900">{a.title}</p>
          {a.status === 'cleared' && <Badge tone="brand">Cleared</Badge>}
          {a.acknowledged_at && <Badge tone="slate">Acknowledged</Badge>}
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          {a.device_name ?? 'Sensor'}{a.device_serial ? ` (${a.device_serial})` : ''}{a.zone_label ? ` · ${a.zone_label}` : ''}
          {' · '}opened {ago(a.opened_at)} <span title={formatDate(a.opened_at, true)}>({formatDate(a.opened_at, true)})</span>
        </p>
        {(values.length > 0 || (threshold !== undefined && threshold !== null)) && (
          <p className="mt-0.5 text-xs text-slate-600">
            {values.length > 0 && <>Readings {values.map((v) => formatMetric(a.metric, v)).join(', ')}</>}
            {values.length > 0 && threshold !== undefined && threshold !== null && ' · '}
            {threshold !== undefined && threshold !== null && <>limit {formatMetric(a.metric, threshold)}</>}
          </p>
        )}
        {a.acknowledge_note && <p className="mt-0.5 text-xs text-slate-500">Note: {a.acknowledge_note}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-1">
        {a.service_request_id ? (
          <Link to={SERVICE_REQUESTS[role]} title="A maintenance work order exists for this alert">
            <Button size="sm" variant="secondary" icon={ExternalLink}>Work order</Button>
          </Link>
        ) : canCreateWorkOrder(role) && (
          <Button size="sm" variant="secondary" icon={ClipboardList} onClick={() => onAction({ kind: 'work', alert: a })}>Create work order</Button>
        )}
        {canAcknowledge(role) && !a.acknowledged_at && (
          <Button size="sm" variant="ghost" icon={CheckCheck} onClick={() => onAction({ kind: 'ack', alert: a })}>Acknowledge</Button>
        )}
      </div>
    </li>
  );
}

/** Open alerts on a farm, most urgent first. Renders nothing while there are none. */
export default function AlertsPanel({ farmId, role, refreshKey }: { farmId: string; role: Role; refreshKey?: number }) {
  const [alerts, setAlerts] = useState<IotAlert[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [action, setAction] = useState<Action | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await listAlerts({ farm_id: farmId, status: 'open' });
      setAlerts(list.sort((x, y) => (PRIORITY_RANK[x.priority] ?? 9) - (PRIORITY_RANK[y.priority] ?? 9) || y.opened_at.localeCompare(x.opened_at)));
      setError(null);
    } catch (e) {
      setError(e as ApiError);
    }
  }, [farmId]);

  useEffect(() => { setAlerts(null); }, [farmId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (error && !alerts) {
    return <Card title="Alerts"><ErrorState message={error.message} onRetry={load} /></Card>;
  }
  if (!alerts) return <Card title="Alerts"><Spinner label="Loading alerts…" /></Card>;
  if (!alerts.length) {
    return (
      <p className="inline-flex items-center gap-2 text-sm text-slate-500"><BellRing className="h-4 w-4" /> No open alerts on this farm.</p>
    );
  }
  return (
    <Card title={`Open alerts (${alerts.length})`} subtitle="Raised by the alert rules from calibrated readings. An alert clears by itself when readings return to normal.">
      <ul className="divide-y divide-slate-100">
        {alerts.map((a) => <AlertRow key={a.id} a={a} role={role} onAction={setAction} />)}
      </ul>
      {action && (
        <ActionDialog action={action} onClose={() => setAction(null)}
          onDone={(updated) => { setAction(null); setAlerts((list) => list?.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)) ?? null); }} />
      )}
    </Card>
  );
}
