import { useEffect, useState, type FormEvent, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { BriefcaseBusiness } from 'lucide-react';
import { Page, PageHeader, Card } from '../../components/Ui/kit';
import { useToast } from '../../components/Ui/useToast';
import {
  getOperatingGrants,
  createRoleGrant,
  createEntitlement,
  createWorker,
  createWorkPlan,
  createAttendance,
  createLoan,
  createPhRound,
  createRecommendation,
  createExport,
  addPhSample,
  completePhRound,
  createWorkflow,
  getWorkflows,
  transitionWorkflow,
  createInstitutionGrant,
  createEvidencePackage,
  createScheduledReport,
  getOperatingDashboard,
  getPrivacyDashboard,
  getSecurityDashboard,
  getLedgerAccounts,
  getExportStatus,
  revokeInstitutionGrant,
  getScheduledReports,
  cancelScheduledReport,
} from '../../services/operatingService';

const fieldInput = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium text-slate-700">{label}{children}</label>;
}
function Input(props: InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={`${fieldInput} ${props.className || ''}`} />; }
function Select(props: SelectHTMLAttributes<HTMLSelectElement>) { return <select {...props} className={`${fieldInput} ${props.className || ''}`} />; }
function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) { return <textarea {...props} className={`${fieldInput} ${props.className || ''}`} />; }
function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) { return <button {...props} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" />; }

export default function Operating() {
  const toast = useToast();
  const [farmId, setFarmId] = useState('');
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState('manager');
  const [feature, setFeature] = useState('software_only');
  const [workerName, setWorkerName] = useState('');
  const [workerPhone, setWorkerPhone] = useState('');
  const [workerNationalId, setWorkerNationalId] = useState('');
  const [planTitle, setPlanTitle] = useState('');
  const [planDate, setPlanDate] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [loanLender, setLoanLender] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [phRound, setPhRound] = useState('');
  const [phRoundId, setPhRoundId] = useState('');
  const [phValues, setPhValues] = useState<Record<number, string>>({});
  const [phCoordinates, setPhCoordinates] = useState<Record<number, { latitude: string; longitude: string }>>({});
  const [recommendationTitle, setRecommendationTitle] = useState('');
  const [recommendationText, setRecommendationText] = useState('');
  const [workflowKind, setWorkflowKind] = useState('corrective_action');
  const [workflowTitle, setWorkflowTitle] = useState('');
  const [workflowDetails, setWorkflowDetails] = useState('');
  const [workflowDue, setWorkflowDue] = useState('');
  const [samplingLatitude, setSamplingLatitude] = useState('');
  const [samplingLongitude, setSamplingLongitude] = useState('');
  const [samplingCycleId, setSamplingCycleId] = useState('');
  const [workflowRecords, setWorkflowRecords] = useState<any[]>([]);
  const [wageAmount, setWageAmount] = useState('');
  const [wagePaymentReference, setWagePaymentReference] = useState('');
  const [wageExpenseAccount, setWageExpenseAccount] = useState('');
  const [wageCashAccount, setWageCashAccount] = useState('');
  const [ledgerAccounts, setLedgerAccounts] = useState<any[]>([]);
  const [institutionId, setInstitutionId] = useState('');
  const [institutionPurpose, setInstitutionPurpose] = useState('');
  const [institutionFields, setInstitutionFields] = useState<string[]>(['farmName', 'crop_type']);
  const [institutionExpiry, setInstitutionExpiry] = useState('');
  const [scheduleAt, setScheduleAt] = useState('');
  const [dashboard, setDashboard] = useState<any>(null);
  const [privacy, setPrivacy] = useState<any>(null);
  const [security, setSecurity] = useState<any>(null);
  const [exportId, setExportId] = useState('');
  const [exportStatus, setExportStatus] = useState<any>(null);
  const [evidencePackage, setEvidencePackage] = useState<any>(null);
  const [scheduledReports, setScheduledReports] = useState<Array<{ id: string; active: boolean; format: string; recurrence: string; next_run_at: string; last_export_id?: string | null }>>([]);
  const ruleVersion = 'manual-v1';
  const [grants, setGrants] = useState<{ role_grants: any[]; entitlements: any[]; institution_grants?: any[] }>({ role_grants: [], entitlements: [] });

  useEffect(() => {
    if (!farmId) return;
    getOperatingGrants(farmId).then(setGrants).catch((e) => toast.error(e.message));
    getOperatingDashboard(farmId).then(setDashboard).catch((e) => toast.error(e.message));
    getPrivacyDashboard(farmId).then(setPrivacy).catch((e) => toast.error(e.message));
    getSecurityDashboard(farmId).then(setSecurity).catch((e) => toast.error(e.message));
    getLedgerAccounts(farmId).then(setLedgerAccounts).catch((e) => toast.error(e.message));
    getWorkflows(farmId, workflowKind).then(setWorkflowRecords).catch((e) => toast.error(e.message));
    getScheduledReports(farmId).then(setScheduledReports).catch((e) => toast.error(e.message));
  }, [farmId, workflowKind]);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    try {
      await fn();
      toast.success(success);
      if (farmId) {
        setGrants(await getOperatingGrants(farmId));
        setDashboard(await getOperatingDashboard(farmId));
        setPrivacy(await getPrivacyDashboard(farmId));
        setSecurity(await getSecurityDashboard(farmId));
        setWorkflowRecords(await getWorkflows(farmId, workflowKind));
        setScheduledReports(await getScheduledReports(farmId));
      }
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const submitGrant = (e: FormEvent) => {
    e.preventDefault();
    if (!farmId || !userId) return toast.error('Farm and user IDs are required');
    run(() => createRoleGrant({ farm_id: farmId, user_id: userId, role }), 'Role grant created');
  };

  const submitEntitlement = (e: FormEvent) => {
    e.preventDefault();
    if (!farmId) return toast.error('Farm ID is required');
    run(() => createEntitlement({ farm_id: farmId, feature }), 'Entitlement updated');
  };

  const submitWorker = (e: FormEvent) => {
    e.preventDefault();
    if (!farmId || !workerName) return toast.error('Farm and worker name are required');
    run(() => createWorker({ farm_id: farmId, full_name: workerName, phone: workerPhone || undefined, national_id: workerNationalId || undefined }).then((w: any) => { setWorkerId(w.id); setWorkerNationalId(''); return w; }), 'Worker created');
  };

  const savePhRound = async () => {
    if (!phRoundId) return toast.error('Create a pH round first');
    const entered = Object.entries(phValues).filter(([, value]) => value !== '');
    if (entered.length !== 24) return toast.error('Enter a pH value for all 24 sites');
    if (entered.some(([, value]) => !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 14)) {
      return toast.error('Each pH value must be between 0 and 14');
    }
    try {
      await Promise.all(entered.map(([site, value]) => addPhSample(phRoundId, { site_number: Number(site), ph_value: Number(value) })));
      await completePhRound(phRoundId);
      setPhRoundId('');
      toast.success('All 24 pH samples recorded and round completed');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const addWorkflow = async () => {
    if (!farmId || !workflowTitle.trim()) return toast.error('Farm and workflow title are required');
    const payload: Record<string, unknown> = { details: workflowDetails };
    if (workflowKind === 'crop_cycle') {
      payload.crop_type = workflowDetails;
      payload.planting_date = workflowDue;
    }
    if (workflowKind === 'worker_wage') {
      payload.worker_id = workerId;
      payload.amount_minor = Number(wageAmount);
    }
    if (workflowKind === 'sampling_site') {
      payload.latitude = Number(samplingLatitude);
      payload.longitude = Number(samplingLongitude);
      if (samplingCycleId) payload.crop_cycle_id = samplingCycleId;
    }
    try {
      await createWorkflow(farmId, workflowKind, { title: workflowTitle, payload, due_at: workflowDue || undefined });
      setWorkflowTitle('');
      setWorkflowDetails('');
      setWorkflowRecords(await getWorkflows(farmId, workflowKind));
      toast.success('Workflow record created');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <Page>
      <PageHeader icon={BriefcaseBusiness} title="Farm Operations & Compliance" subtitle="Compliance, insurance, crop cycles, pH evidence, institutions and privacy" />
      <Card title="Farm scope">
        <Field label="Farm ID"><Input value={farmId} onChange={(e) => setFarmId(e.target.value)} placeholder="UUID" /></Field>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Role grant">
          <form onSubmit={submitGrant} className="space-y-4">
            <Field label="User ID"><Input value={userId} onChange={(e) => setUserId(e.target.value)} /></Field>
            <Field label="Role"><Select value={role} onChange={(e) => setRole(e.target.value)}><option value="manager">Manager</option><option value="worker">Worker</option><option value="supervisor">Supervisor</option><option value="agronomist">Agronomist</option><option value="finance">Finance</option><option value="iot_engineer">IoT engineer</option><option value="drone_pilot">Drone pilot</option><option value="dispatcher">Dispatcher</option></Select></Field>
            <Button type="submit">Create grant</Button>
          </form>
        </Card>
        <Card title="Entitlement">
          <form onSubmit={submitEntitlement} className="space-y-4">
            <Field label="Feature"><Select value={feature} onChange={(e) => setFeature(e.target.value)}><option value="software_only">Software only</option><option value="iot">IoT</option><option value="cameras">Cameras</option><option value="drone">Drone</option><option value="agronomy">Agronomy</option><option value="finance">Finance</option><option value="institution">Institution</option><option value="offline_sync">Offline sync</option><option value="reports">Reports</option><option value="workforce">Workforce</option></Select></Field>
            <Button type="submit">Enable entitlement</Button>
          </form>
        </Card>
        <Card title="Worker">
          <form onSubmit={submitWorker} className="space-y-4">
            <Field label="Worker name"><Input value={workerName} onChange={(e) => setWorkerName(e.target.value)} /></Field>
            <Field label="Phone"><Input value={workerPhone} onChange={(e) => setWorkerPhone(e.target.value)} /></Field>
            <Field label="National ID (encrypted at rest; never displayed)"><Input type="password" value={workerNationalId} onChange={(e) => setWorkerNationalId(e.target.value)} autoComplete="off" /></Field>
            <Button type="submit">Create worker</Button>
          </form>
        </Card>
        <Card title="Work plan">
          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
            <Field label="Title"><Input value={planTitle} onChange={(e) => setPlanTitle(e.target.value)} /></Field>
            <Field label="Planned date"><Input type="datetime-local" value={planDate} onChange={(e) => setPlanDate(e.target.value)} /></Field>
            <Button type="button" onClick={() => run(() => createWorkPlan({ farm_id: farmId, title: planTitle, planned_for: planDate }), 'Work plan created')}>Create plan</Button>
          </form>
        </Card>
        <Card title="Attendance">
          <div className="space-y-4">
            <Field label="Worker ID"><Input value={workerId} onChange={(e) => setWorkerId(e.target.value)} /></Field>
            <Button type="button" onClick={() => run(() => createAttendance({ farm_id: farmId, worker_id: workerId }), 'Attendance recorded')}>Check in</Button>
          </div>
        </Card>
        <Card title="Loan">
          <div className="space-y-4">
            <Field label="Lender"><Input value={loanLender} onChange={(e) => setLoanLender(e.target.value)} /></Field>
            <Field label="Principal (RWF minor units)"><Input type="number" value={loanPrincipal} onChange={(e) => setLoanPrincipal(e.target.value)} /></Field>
            <Button type="button" onClick={() => run(() => createLoan({ farm_id: farmId, lender: loanLender, principal_minor: Number(loanPrincipal) }), 'Loan created')}>Create loan</Button>
          </div>
        </Card>
        <Card title="pH round">
          <div className="space-y-4">
            <Field label="Round number"><Input value={phRound} onChange={(e) => setPhRound(e.target.value)} /></Field>
            <details>
              <summary className="cursor-pointer text-sm font-medium">Optional 24-site coordinates</summary>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 24 }, (_, i) => i + 1).map((site) => <div key={site} className="rounded border p-2">
                  <p className="text-xs font-medium">Site {site}</p>
                  <Input type="number" step="any" aria-label={`Site ${site} latitude`} placeholder="Latitude" value={phCoordinates[site]?.latitude || ''} onChange={(e) => setPhCoordinates((values) => ({ ...values, [site]: { latitude: e.target.value, longitude: values[site]?.longitude || '' } }))} />
                  <Input type="number" step="any" aria-label={`Site ${site} longitude`} placeholder="Longitude" value={phCoordinates[site]?.longitude || ''} onChange={(e) => setPhCoordinates((values) => ({ ...values, [site]: { latitude: values[site]?.latitude || '', longitude: e.target.value } }))} />
                </div>)}
              </div>
            </details>
            <Button type="button" onClick={async () => {
              if (!farmId || !phRound) return toast.error('Farm and round number are required');
              try {
                if (Object.values(phCoordinates).some((coordinate) => Boolean(coordinate.latitude) !== Boolean(coordinate.longitude))) {
                  return toast.error('Enter both coordinates for each site or leave both blank');
                }
                const sites = Array.from({ length: 24 }, (_, i) => {
                  const siteNumber = i + 1;
                  const coordinate = phCoordinates[siteNumber];
                  return {
                    site_number: siteNumber,
                    ...(coordinate?.latitude && coordinate.longitude ? { latitude: Number(coordinate.latitude), longitude: Number(coordinate.longitude) } : {}),
                  };
                });
                const round = await createPhRound({ farm_id: farmId, round_number: phRound, sites });
                setPhRoundId(round.id);
                setPhValues({});
                setPhCoordinates({});
                toast.success('24-site round created. Enter each sample below.');
              } catch (e: any) { toast.error(e.message); }
            }}>Create 24-site round</Button>
            {phRoundId && <>
              <p className="text-sm text-slate-600">Active round: {phRoundId}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 24 }, (_, i) => i + 1).map((site) => (
                  <Field key={site} label={`Site ${site}`}><Input type="number" min="0" max="14" step="0.01" value={phValues[site] || ''} onChange={(e) => setPhValues((values) => ({ ...values, [site]: e.target.value }))} /></Field>
                ))}
              </div>
              <Button type="button" onClick={savePhRound}>Save samples and complete</Button>
            </>}
          </div>
        </Card>
        <Card title="Recommendation">
          <div className="space-y-4">
            <Field label="Title"><Input value={recommendationTitle} onChange={(e) => setRecommendationTitle(e.target.value)} /></Field>
            <Field label="Text"><Textarea value={recommendationText} onChange={(e) => setRecommendationText(e.target.value)} /></Field>
            <Button type="button" onClick={() => run(() => createRecommendation({ farm_id: farmId, title: recommendationTitle, recommendation: recommendationText, rule_version: ruleVersion }), 'Recommendation proposed')}>Propose</Button>
          </div>
        </Card>
        <Card title="Compliance, insurance, crop and wage workflows">
          <div className="space-y-4">
            <Field label="Workflow"><Select value={workflowKind} onChange={(e) => setWorkflowKind(e.target.value)}>
              <option value="standard">Standard</option><option value="corrective_action">Corrective action</option>
              <option value="insurance_policy">Insurance policy</option><option value="farm_incident">Incident</option>
              <option value="crop_cycle">Crop cycle</option><option value="sampling_site">Sampling site</option>
              <option value="agronomy_followup">Agronomy follow-up</option><option value="worker_wage">Worker wage</option>
            </Select></Field>
            <Field label="Title"><Input value={workflowTitle} onChange={(e) => setWorkflowTitle(e.target.value)} /></Field>
            <Field label={workflowKind === 'crop_cycle' ? 'Crop type' : 'Details / outcome'}><Textarea value={workflowDetails} onChange={(e) => setWorkflowDetails(e.target.value)} /></Field>
            <Field label={workflowKind === 'crop_cycle' ? 'Planting date' : 'Due date'}><Input type={workflowKind === 'crop_cycle' ? 'date' : 'datetime-local'} value={workflowDue} onChange={(e) => setWorkflowDue(e.target.value)} /></Field>
            {workflowKind === 'sampling_site' && <>
              <Field label="Latitude"><Input type="number" step="any" value={samplingLatitude} onChange={(e) => setSamplingLatitude(e.target.value)} /></Field>
              <Field label="Longitude"><Input type="number" step="any" value={samplingLongitude} onChange={(e) => setSamplingLongitude(e.target.value)} /></Field>
              <Field label="Crop cycle record ID (optional)"><Input value={samplingCycleId} onChange={(e) => setSamplingCycleId(e.target.value)} /></Field>
            </>}
            {workflowKind === 'worker_wage' && <Field label="Wage (minor currency units)"><Input type="number" min="1" value={wageAmount} onChange={(e) => setWageAmount(e.target.value)} /></Field>}
            <Button type="button" onClick={addWorkflow}>Create workflow</Button>
          </div>
        </Card>
      </div>
      <Card title={`${workflowKind.replaceAll('_', ' ')} records`}>
        {workflowRecords.length === 0 ? <p className="text-sm text-slate-500">No records</p> : <div className="space-y-3">
          {workflowRecords.map((record) => <div key={record.id} className="flex flex-col gap-2 rounded-lg border p-3 md:flex-row md:items-center md:justify-between">
            <div><p className="font-medium">{record.title}</p><p className="text-sm text-slate-500">{record.status}{record.due_at ? ` · due ${new Date(record.due_at).toLocaleDateString()}` : ''}</p>
              {record.payload?.payment_reference && <p className="text-xs text-slate-500">Payment ref: {record.payload.payment_reference}</p>}</div>
            <div className="flex flex-wrap gap-2">
              {record.status === 'open' && <Button type="button" onClick={() => run(() => transitionWorkflow(record.id, 'in_progress'), 'Record started')}>Start</Button>}
              {record.status === 'in_progress' && record.kind !== 'agronomy_followup' && <Button type="button" onClick={() => run(() => transitionWorkflow(record.id, 'completed'), 'Workflow completed')}>Complete</Button>}
              {record.status === 'in_progress' && <Button type="button" onClick={() => run(() => transitionWorkflow(record.id, 'rework'), 'Record flagged for rework')}>Flag for rework</Button>}
              {record.status === 'rework' && <Button type="button" onClick={() => run(() => transitionWorkflow(record.id, 'in_progress'), 'Rework resumed')}>Resume</Button>}
              {record.status === 'pending_approval' && <Button type="button" onClick={() => run(() => transitionWorkflow(record.id, 'approved'), 'Wage approved')}>Approve wage</Button>}
              {record.kind === 'worker_wage' && record.status === 'approved' && <div className="grid gap-2 sm:grid-cols-3">
                <Input placeholder="Payment reference" value={wagePaymentReference} onChange={(e) => setWagePaymentReference(e.target.value)} />
                <Select value={wageExpenseAccount} onChange={(e) => setWageExpenseAccount(e.target.value)}><option value="">Wage expense account</option>{ledgerAccounts.filter((a) => a.type === 'expense').map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</Select>
                <Select value={wageCashAccount} onChange={(e) => setWageCashAccount(e.target.value)}><option value="">Cash / bank asset account</option>{ledgerAccounts.filter((a) => a.type === 'asset').map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</Select>
                <Button type="button" onClick={() => run(() => transitionWorkflow(record.id, 'paid', {
                  payment_reference: wagePaymentReference, expense_account_id: wageExpenseAccount, cash_account_id: wageCashAccount,
                }), 'Wage paid and journal posted')}>Record payment</Button>
              </div>}
              {record.kind === 'agronomy_followup' && record.status === 'in_progress' && <Button type="button" onClick={() => {
                const outcome = window.prompt('Follow-up outcome');
                if (outcome) run(() => transitionWorkflow(record.id, 'completed', { outcome }), 'Follow-up outcome saved');
              }}>Record outcome</Button>}
            </div>
          </div>)}
        </div>}
      </Card>
      <Card title="Active scope">
        <div className="grid gap-4 md:grid-cols-2">
          <div><p className="font-medium">Role grants</p>{grants.role_grants.map((g) => <p key={g.id} className="text-sm text-slate-600">{g.role}: {g.status}</p>)}</div>
          <div><p className="font-medium">Entitlements</p>{grants.entitlements.map((e) => <p key={e.id} className="text-sm text-slate-600">{e.feature}: {e.status}</p>)}</div>
        </div>
      </Card>
      <Card title="Institution purpose-limited access">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Institution user ID"><Input value={institutionId} onChange={(e) => setInstitutionId(e.target.value)} /></Field>
          <Field label="Purpose"><Input value={institutionPurpose} onChange={(e) => setInstitutionPurpose(e.target.value)} /></Field>
          <Field label="Allowed fields (comma separated)"><Input value={institutionFields.join(', ')} onChange={(e) => setInstitutionFields(e.target.value.split(',').map((field) => field.trim()).filter(Boolean))} /></Field>
          <Field label="Expiry"><Input type="datetime-local" value={institutionExpiry} onChange={(e) => setInstitutionExpiry(e.target.value)} /></Field>
        </div>
        <Button type="button" onClick={() => run(() => createInstitutionGrant({ institution_id: institutionId, farm_id: farmId, purpose: institutionPurpose, fields: institutionFields, expires_at: institutionExpiry || undefined }), 'Institution grant created')}>Grant purpose-limited access</Button>
        <div className="mt-4 space-y-2">{(grants.institution_grants || []).map((grant) => <div key={grant.id} className="flex items-center justify-between gap-3 text-sm text-slate-600">
          <span>{grant.purpose} · {grant.status} · {grant.fields.join(', ')} · expires {grant.expires_at ? new Date(grant.expires_at).toLocaleDateString() : 'never'}</span>
          {grant.status === 'active' && <button className="rounded border px-2 py-1" onClick={() => run(() => revokeInstitutionGrant(grant.id), 'Institution grant revoked')}>Revoke</button>}
        </div>)}</div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Operations & revenue">
          <div className="space-y-2 text-sm text-slate-700">
            <p>Active workers: {dashboard?.workforce?.active_workers ?? '—'}</p>
            <p>Overdue actions: {dashboard?.compliance?.overdue_actions ?? '—'} · late completions: {dashboard?.compliance?.late_completions ?? '—'} · rework: {dashboard?.compliance?.rework_items ?? '—'}</p>
            <p>Revenue: {Number(dashboard?.finance?.revenue_minor || 0).toLocaleString()} · cash/bank balance: {Number(dashboard?.finance?.cash_balance_minor || 0).toLocaleString()}</p>
            <p>Deposits: {Number(dashboard?.finance?.deposits_minor || 0).toLocaleString()} · total asset balance: {Number(dashboard?.finance?.asset_balance_minor || 0).toLocaleString()}</p>
            <p>Active scheduled reports: {dashboard?.scheduled_reports?.active ?? '—'} · available exports: {dashboard?.exports?.active_manifests ?? '—'}</p>
          </div>
        </Card>
        <Card title="Privacy posture">
          <div className="space-y-2 text-sm text-slate-700">
            <p>Encrypted worker national IDs: {privacy?.worker_national_ids_encrypted ?? '—'}</p>
            <p>Institution grants: {privacy?.institution_grants?.length ?? '—'}</p>
            <p>Raw national IDs exposed by APIs: {privacy ? (privacy.raw_national_ids_exposed ? 'Yes — review required' : 'No') : '—'}</p>
            <p>Field-sync status: {privacy?.field_sync_mutations ? JSON.stringify(privacy.field_sync_mutations) : '—'}</p>
          </div>
        </Card>
        <Card title="Security / processing">
          <div className="space-y-2 text-sm text-slate-700">
            <p>Security event review: {security?.security_events ? JSON.stringify(security.security_events) : '—'}</p>
            <p>Processing queues: {security?.processing_jobs ? JSON.stringify(security.processing_jobs) : '—'}</p>
            <p>Field sync results: {security?.field_sync ? JSON.stringify(security.field_sync) : '—'}</p>
            <p>Recent events: {security?.recent_events?.length ?? '—'}</p>
          </div>
        </Card>
      </div>
      <Card title="Report export">
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={async () => {
            try {
              const result = await createExport({ farm_id: farmId || undefined, format: 'csv' });
              setExportId(result.export_id);
              setExportStatus({ status: result.status });
              toast.success('CSV export queued');
            } catch (e: any) { toast.error(e.message); }
          }}>Queue CSV export</Button>
          <Button type="button" onClick={async () => {
            try {
              setEvidencePackage(await createEvidencePackage(farmId));
              toast.success('Evidence package created');
            } catch (e: any) { toast.error(e.message); }
          }}>Generate evidence package</Button>
        </div>
        {exportId && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>Export {exportId}: {exportStatus?.status || 'queued'}</span>
          <Button type="button" onClick={async () => {
            try { setExportStatus(await getExportStatus(exportId)); }
            catch (e: any) { toast.error(e.message); }
          }}>Refresh export status</Button>
          {exportStatus?.download_url && <a className="text-brand-700 underline" href={exportStatus.download_url}>Download export</a>}
          {exportStatus?.manifest?.checksum_sha256 && <span className="break-all text-xs text-slate-500">SHA-256 {exportStatus.manifest.checksum_sha256}</span>}
        </div>}
        {evidencePackage && <p className="mt-3 break-all text-sm">
          Evidence package SHA-256 {evidencePackage.checksum_sha256} · {evidencePackage.size_bytes} bytes ·{' '}
          <a className="text-brand-700 underline" href={evidencePackage.download_url}>Download evidence</a>
        </p>}
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Field label="First report run"><Input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} /></Field>
          <Button type="button" onClick={() => run(() => createScheduledReport({ farm_id: farmId, format: 'csv', recurrence: 'weekly', next_run_at: scheduleAt }), 'Weekly report scheduled')}>Schedule weekly CSV</Button>
        </div>
        <div className="mt-4 space-y-2">{scheduledReports.map((schedule) => <div key={schedule.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
          <span>{schedule.recurrence} {schedule.format.toUpperCase()} · next run {new Date(schedule.next_run_at).toLocaleString()} · {schedule.active ? 'active' : 'completed/cancelled'}</span>
          <div className="flex gap-2">
            {schedule.last_export_id && <button className="rounded border px-3 py-2" onClick={async () => {
              try { setExportId(schedule.last_export_id!); setExportStatus(await getExportStatus(schedule.last_export_id!)); }
              catch (e: any) { toast.error(e.message); }
            }}>View last export</button>}
            {schedule.active && <button className="rounded border px-3 py-2" onClick={() => run(() => cancelScheduledReport(schedule.id), 'Scheduled report cancelled')}>Cancel</button>}
          </div>
        </div>)}</div>
      </Card>
    </Page>
  );
}
