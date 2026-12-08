import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Plane, ArrowLeft, RefreshCw, CheckCircle2, XCircle, Circle, Upload, PencilLine, Eye, ClipboardList, History, MapPin, Images, AlertTriangle,
} from 'lucide-react';
import { getMission, FINDING_TYPES, FOLLOW_UPS, REQUEST_TYPES, type Finding, type FlightLog, type MissionDetail } from '../../services/droneService';
import type { CodedApiError } from '../../services/apiCall';
import { useToast } from '../../components/Ui/useToast';
import { Page, PageHeader, Card, Badge, Button, EmptyState, ErrorState, Spinner } from '../../components/Ui/kit';
import { currentUserId, formatDate } from '../Farmer/farmerShared';
import MediaGrid from './media/MediaGrid';
import UploadDialog from './media/UploadDialog';
import { MissionStatusBadge } from './DroneMissions';
import { ActionDialog, FindingReviewDialog, FlightLogDialog, PreflightDialog } from './drone/MissionDialogs';
import {
  ACTION_LABEL, MISSION_STEPS, PREFLIGHT_CHECKS, correctionForm, eventLabel, flightLogChains, formatMoney, missionActions, missionStatus,
  type DroneRole, type FlightLogForm, type MissionAction,
} from './drone/droneLogic';

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0">
    <dt className="shrink-0 text-slate-500">{label}</dt>
    <dd className="text-right text-slate-800">{children}</dd>
  </div>
);
const orDash = (v: ReactNode) => (v === null || v === undefined || v === '' ? '—' : v);

function Stepper({ m }: { m: MissionDetail }) {
  const at = MISSION_STEPS.indexOf(m.status);
  // Off the main path (reflight/cancelled): mark how far it had come from the timeline.
  const reached = at >= 0 ? at : Math.max(...m.events.map((e) => MISSION_STEPS.indexOf(e.from_status ?? 'requested')), 0);
  return (
    <ol className="flex flex-wrap gap-x-1 gap-y-2 text-xs">
      {MISSION_STEPS.map((s, i) => {
        const done = i < reached || (i === reached && at >= 0 && s === 'accepted');
        const current = i === at;
        return (
          <li key={s} className={`inline-flex items-center gap-1 rounded-full px-2 py-1 ${current ? 'bg-brand-600 text-white' : done ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500'}`}>
            {done ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}{missionStatus(s).label}
          </li>
        );
      })}
    </ol>
  );
}

function FlightLogs({ m, canCorrect, onCorrect }: { m: MissionDetail; canCorrect: boolean; onCorrect: (l: FlightLog) => void }) {
  const chains = flightLogChains(m.flight_logs);
  if (!chains.length) return <p className="text-sm text-slate-500">No flights recorded.</p>;
  const pilot = (id: string) => (m.pilot?.id === id ? m.pilot.full_name : null);
  const ac = (id: string) => (m.aircraft?.id === id ? m.aircraft.name : null);
  const line = (l: FlightLog) => (
    <>
      <p className="font-medium text-slate-900">
        {formatDate(l.takeoff_at, true)} → {l.landing_at ? formatDate(l.landing_at, true) : 'landing not recorded'}
      </p>
      <p className="text-xs text-slate-500">
        {[pilot(l.pilot_id), ac(l.aircraft_id), l.battery_ids.length ? `batteries ${l.battery_ids.join(', ')}` : null].filter(Boolean).join(' · ') || '—'}
        {l.takeoff_latitude !== null && l.takeoff_longitude !== null ? ` · take-off ${l.takeoff_latitude.toFixed(5)}, ${l.takeoff_longitude.toFixed(5)}` : ''}
      </p>
      {l.incident_notes && <p className="mt-1 flex items-start gap-1 text-sm text-rose-700"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{l.incident_notes}</p>}
      {l.notes && <p className="text-sm text-slate-600">{l.notes}</p>}
    </>
  );
  return (
    <ul className="space-y-3">
      {chains.map(([cur, ...older]) => (
        <li key={cur.id} className="rounded-xl border border-slate-200 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {line(cur)}
              {cur.corrects_log_id && <p className="mt-1 text-xs text-blue-700">Correction ({formatDate(cur.created_at, true)}): {cur.correction_reason}</p>}
            </div>
            {canCorrect && <Button size="sm" variant="ghost" icon={PencilLine} onClick={() => onCorrect(cur)}>Correct</Button>}
          </div>
          {older.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-xs text-slate-500">{older.length} earlier version{older.length === 1 ? '' : 's'} (kept on record)</summary>
              <ul className="mt-2 space-y-2 border-l-2 border-slate-200 pl-3 text-slate-500 line-through decoration-slate-300">
                {older.map((o) => <li key={o.id}>{line(o)}</li>)}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

const findingTone = (s: Finding['review_status']) => (s === 'approved' ? 'brand' : s === 'rejected' ? 'slate' : 'amber');

type DialogState =
  | { type: 'action'; action: MissionAction }
  | { type: 'preflight' }
  | { type: 'flight_log'; initial?: FlightLogForm }
  | { type: 'finding_review'; finding: Finding }
  | { type: 'upload' };

/** One mission: progress, workflow actions for this role, flight records, findings, media and timeline. */
export default function DroneMission({ role }: { role: DroneRole }) {
  const { id = '' } = useParams();
  const toast = useToast();
  const me = currentUserId();
  const [m, setM] = useState<MissionDetail | null>(null);
  const [error, setError] = useState<CodedApiError | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [mediaTick, setMediaTick] = useState(0);

  const load = useCallback(() => {
    setError(null);
    getMission(id).then(setM).catch((e: CodedApiError) => setError(e));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const done = (updated: { id: string } & Partial<MissionDetail>, message: string) => {
    setDialog(null);
    setM(updated as MissionDetail);
    toast.success(message);
  };

  const base = `/dashboard/${role}/drone-missions`;
  if (error) {
    return (
      <Page>
        <Link to={base} className="inline-flex items-center gap-1 text-sm text-brand-700"><ArrowLeft className="h-4 w-4" /> Missions</Link>
        <Card><ErrorState message={error.status === 404 ? 'This mission does not exist or is not on a farm you can see.' : error.message} onRetry={load} /></Card>
      </Page>
    );
  }
  if (!m) return <Spinner label="Loading mission…" />;

  const actions = missionActions(m, role, me);
  const admin = role === 'admin';
  const open = (a: MissionAction) => {
    if (a === 'preflight') setDialog({ type: 'preflight' });
    else if (a === 'flight_log') setDialog({ type: 'flight_log' });
    else if (a === 'upload_media') setDialog({ type: 'upload' });
    else setDialog({ type: 'action', action: a });
  };
  const primary = actions.filter((a) => a !== 'cancel' && a !== 'reflight');
  const pendingFindings = m.findings.filter((f) => f.review_status === 'pending').length;

  return (
    <Page>
      <Link to={base} className="inline-flex items-center gap-1 text-sm text-brand-700"><ArrowLeft className="h-4 w-4" /> Missions</Link>
      <PageHeader icon={Plane} title={<span className="inline-flex flex-wrap items-center gap-2">{m.mission_number} <MissionStatusBadge status={m.status} /></span>}
        subtitle={`${m.farm_name ?? ''} · ${REQUEST_TYPES.find((r) => r.id === m.request_type)?.label ?? m.request_type} · ${missionStatus(m.status).help}`}
        actions={<Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>} />

      <Card><Stepper m={m} /></Card>

      {m.status === 'cancelled' && <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">Cancelled {formatDate(m.cancelled_at, true)}: {m.cancel_reason || 'no reason recorded'}</p>}
      {m.status === 'reflight_required' && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Reflight needed: {m.reflight_reason || 'no reason recorded'}. The flight will be rescheduled.</p>}
      {role === 'farmer' && actions.includes('authorize') && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Your authorization is needed before the drone can fly over your farm.</p>
      )}
      {role === 'farmer' && actions.includes('accept') && (
        <p className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">The results are ready. Review the media and findings below, then accept them.</p>
      )}

      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {primary.map((a) => (
            <Button key={a} icon={a === 'upload_media' ? Upload : undefined} variant={a === primary[0] ? 'primary' : 'secondary'} onClick={() => open(a)}>
              {ACTION_LABEL[a]}{a === 'review_complete' && pendingFindings ? ` (${pendingFindings} finding${pendingFindings === 1 ? '' : 's'} pending)` : ''}
            </Button>
          ))}
          {actions.includes('reflight') && <Button variant="ghost" onClick={() => open('reflight')}>{ACTION_LABEL.reflight}</Button>}
          {actions.includes('cancel') && <Button variant="ghost" className="text-rose-700" onClick={() => open('cancel')}>{ACTION_LABEL.cancel}</Button>}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Request">
          <dl>
            <Row label="Purpose"><span className="whitespace-pre-line">{m.purpose}</span></Row>
            <Row label="Wanted result">{orDash(m.requested_outcome)}</Row>
            <Row label="Area">{orDash(m.area_description)}</Row>
            <Row label="Altitude">{m.planned_altitude_m !== null ? `${m.planned_altitude_m} m` : '—'}</Row>
            <Row label="Sensor">{orDash(m.sensor_package)}</Row>
            <Row label="Deliverables">{orDash(m.expected_deliverables)}</Row>
            {m.technical_notes && <Row label="Technical notes"><span className="whitespace-pre-line">{m.technical_notes}</span></Row>}
            <Row label="Requested">{formatDate(m.created_at, true)}{me && m.requested_by === me ? ' by you' : ''}</Row>
          </dl>
        </Card>
        <Card title="Quote, schedule and consent">
          <dl>
            <Row label="Quote">{formatMoney(m.quote_amount_minor, m.currency)}</Row>
            <Row label="Deposit">{formatMoney(m.deposit_minor, m.currency)}{m.deposit_paid_at ? <Badge tone="brand" className="ml-1">Paid {formatDate(m.deposit_paid_at)}</Badge> : null}</Row>
            {admin && m.deposit_reference && <Row label="Payment ref.">{m.deposit_reference}</Row>}
            <Row label="Flight">{m.scheduled_at ? formatDate(m.scheduled_at, true) : 'Not scheduled'}</Row>
            <Row label="Pilot">{m.pilot ? <>{m.pilot.full_name}{!m.pilot.licence_valid && <Badge tone="rose" className="ml-1">Licence expired</Badge>}</> : '—'}</Row>
            <Row label="Aircraft">{m.aircraft ? `${m.aircraft.name} (${m.aircraft.serial})` : '—'}</Row>
            <Row label="Owner consent">
              {m.owner_consent_at
                ? <span><Badge tone="brand">Given</Badge> {formatDate(m.owner_consent_at, true)}{m.owner_consent_note ? <span className="block text-xs text-slate-500">{m.owner_consent_note}</span> : null}</span>
                : <Badge tone="amber">Not yet</Badge>}
            </Row>
            {m.started_at && <Row label="Launched">{formatDate(m.started_at, true)}</Row>}
            {m.delivered_at && <Row label="Delivered">{formatDate(m.delivered_at, true)}</Row>}
            {m.accepted_at && <Row label="Accepted">{formatDate(m.accepted_at, true)}</Row>}
          </dl>
        </Card>
      </div>

      {(admin || m.preflight_checks.length > 0) && (
        <Card title="Pre-flight checks" subtitle="Append-only: a failed check stays on record; a new check is recorded after fixing the problem.">
          {m.preflight_checks.length ? (
            <ul className="space-y-3">
              {[...m.preflight_checks].reverse().map((c) => (
                <li key={c.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    {c.passed ? <Badge tone="brand" className="gap-1"><CheckCircle2 className="h-3.5 w-3.5" />Passed</Badge> : <Badge tone="rose" className="gap-1"><XCircle className="h-3.5 w-3.5" />Not passed</Badge>}
                    <span className="text-slate-500">{formatDate(c.created_at, true)}</span>
                    {c.battery_ids.length > 0 && <span className="text-xs text-slate-500">· batteries {c.battery_ids.join(', ')}</span>}
                  </div>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {PREFLIGHT_CHECKS.map((p) => (
                      <li key={p.id} className={`flex items-center gap-1 text-xs ${c[p.id] ? 'text-slate-600' : 'text-rose-700'}`}>
                        {c[p.id] ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}{p.label}
                      </li>
                    ))}
                  </ul>
                  {c.notes && <p className="mt-1 text-slate-600">{c.notes}</p>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">No pre-flight check yet.</p>}
        </Card>
      )}

      {(admin || m.flight_logs.length > 0) && (
        <Card title="Flight logs" subtitle="Append-only: a mistake is fixed by a correction that keeps the original.">
          <FlightLogs m={m} canCorrect={actions.includes('flight_log')} onCorrect={(l) => setDialog({ type: 'flight_log', initial: correctionForm(l) })} />
        </Card>
      )}

      <Card title={`Findings${m.findings.length ? ` (${m.findings.length})` : ''}`} subtitle="Evidence from the imagery for a field check, not a diagnosis.">
        {m.findings.length ? (
          <ul className="divide-y divide-slate-100">
            {m.findings.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={findingTone(f.review_status)}>{f.review_status === 'pending' ? 'Pending review' : f.review_status === 'approved' ? 'Approved' : 'Rejected'}</Badge>
                    <span className="font-medium text-slate-900">{FINDING_TYPES.find((t) => t.id === f.finding_type)?.label ?? f.finding_type}</span>
                    {f.confidence !== null && <span className="text-xs text-slate-500">{Math.round(f.confidence * 100)} % confidence{f.model_version ? ` (${f.model_version})` : ''}</span>}
                  </div>
                  <p className="text-sm text-slate-700">{f.description}</p>
                  <p className="flex flex-wrap gap-x-3 text-xs text-slate-500">
                    {f.latitude !== null && f.longitude !== null && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{f.latitude.toFixed(5)}, {f.longitude.toFixed(5)}</span>}
                    {f.follow_up_type && <span>Follow-up: {FOLLOW_UPS.find((u) => u.id === f.follow_up_type)?.label ?? f.follow_up_type}</span>}
                    {f.service_request_id && <span className="inline-flex items-center gap-1 text-brand-700"><ClipboardList className="h-3 w-3" />service request opened</span>}
                    {f.review_note && <span>Note: {f.review_note}</span>}
                  </p>
                </div>
                {admin && f.review_status === 'pending' && (
                  <Button size="sm" icon={Eye} onClick={() => setDialog({ type: 'finding_review', finding: f })}>Review</Button>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-500">{admin && actions.includes('finding') ? 'Add findings from the processed imagery.' : 'No findings yet.'}</p>}
        {actions.includes('finding') && <div className="mt-3"><Button size="sm" variant="secondary" onClick={() => open('finding')}>{ACTION_LABEL.finding}</Button></div>}
      </Card>

      <Card padded={false} title={`Media (${m.media_summary.total})`}
        subtitle={m.media_summary.total
          ? Object.entries(m.media_summary.by_status).map(([s, n]) => `${n} ${s.replace('_', ' ')}`).join(' · ')
          : 'Photos and videos from the flight appear here once uploaded.'}
        actions={actions.includes('upload_media') ? <Button size="sm" icon={Upload} onClick={() => setDialog({ type: 'upload' })}>Upload media</Button> : undefined}>
        {m.media_summary.total ? <MediaGrid role={role} params={{ mission_id: m.id }} refreshKey={mediaTick} />
          : <EmptyState icon={Images} title="No media yet" />}
      </Card>

      <Card title="Timeline" subtitle="Every step, in order.">
        <ol className="space-y-3">
          {m.events.map((e) => (
            <li key={e.id} className="flex gap-3 text-sm">
              <History className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <p className="text-slate-800">
                  {eventLabel(e.action, e.detail)}
                  {e.from_status && e.from_status !== e.to_status && <span className="text-slate-500"> · {missionStatus(e.from_status).label} → {missionStatus(e.to_status).label}</span>}
                </p>
                <p className="text-xs text-slate-500">{formatDate(e.created_at, true)}{me && e.actor_id === me ? ' · you' : ''}</p>
                {e.note && <p className="text-slate-600">{e.note}</p>}
                {e.action === 'preflight_failed' && Array.isArray(e.detail?.failed) && (
                  <p className="text-xs text-rose-700">Failed: {(e.detail!.failed as string[]).map((x) => x.replace(/_/g, ' ')).join(', ')}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>

      {dialog?.type === 'action' && <ActionDialog mission={m} action={dialog.action} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'preflight' && <PreflightDialog mission={m} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'flight_log' && <FlightLogDialog mission={m} initial={dialog.initial} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'finding_review' && <FindingReviewDialog mission={m} finding={dialog.finding} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'upload' && (
        <UploadDialog role={role} target={{ farm_id: m.farm_id, source_type: 'drone', mission_id: m.id }} onClose={() => setDialog(null)}
          onUploaded={() => { setMediaTick((n) => n + 1); load(); }} />
      )}
    </Page>
  );
}
