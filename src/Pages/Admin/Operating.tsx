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
  const [planTitle, setPlanTitle] = useState('');
  const [planDate, setPlanDate] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [loanLender, setLoanLender] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [phRound, setPhRound] = useState('');
  const [recommendationTitle, setRecommendationTitle] = useState('');
  const [recommendationText, setRecommendationText] = useState('');
  const ruleVersion = 'manual-v1';
  const [grants, setGrants] = useState<{ role_grants: any[]; entitlements: any[] }>({ role_grants: [], entitlements: [] });

  useEffect(() => {
    if (!farmId) return;
    getOperatingGrants(farmId).then(setGrants).catch((e) => toast.error(e.message));
  }, [farmId]);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    try {
      await fn();
      toast.success(success);
      if (farmId) setGrants(await getOperatingGrants(farmId));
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
    run(() => createWorker({ farm_id: farmId, full_name: workerName, phone: workerPhone || undefined }).then((w: any) => { setWorkerId(w.id); return w; }), 'Worker created');
  };

  return (
    <Page>
      <PageHeader icon={BriefcaseBusiness} title="Operating Foundation" subtitle="Roles, entitlements, workforce, finance and agronomy evidence" />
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
            <Button type="button" onClick={() => run(() => createPhRound({ farm_id: farmId, round_number: phRound, sites: Array.from({ length: 24 }, (_, i) => ({ site_number: i + 1 })) }), '24-site pH round created')}>Create 24-site round</Button>
          </div>
        </Card>
        <Card title="Recommendation">
          <div className="space-y-4">
            <Field label="Title"><Input value={recommendationTitle} onChange={(e) => setRecommendationTitle(e.target.value)} /></Field>
            <Field label="Text"><Textarea value={recommendationText} onChange={(e) => setRecommendationText(e.target.value)} /></Field>
            <Button type="button" onClick={() => run(() => createRecommendation({ farm_id: farmId, title: recommendationTitle, recommendation: recommendationText, rule_version: ruleVersion }), 'Recommendation proposed')}>Propose</Button>
          </div>
        </Card>
      </div>
      <Card title="Active scope">
        <div className="grid gap-4 md:grid-cols-2">
          <div><p className="font-medium">Role grants</p>{grants.role_grants.map((g) => <p key={g.id} className="text-sm text-slate-600">{g.role}: {g.status}</p>)}</div>
          <div><p className="font-medium">Entitlements</p>{grants.entitlements.map((e) => <p key={e.id} className="text-sm text-slate-600">{e.feature}: {e.status}</p>)}</div>
        </div>
      </Card>
      <Card title="Report export">
        <Button type="button" onClick={() => run(async () => { const result = await createExport({ farm_id: farmId || undefined, format: 'csv' }); return result; }, 'CSV export queued')}>Queue CSV export</Button>
      </Card>
    </Page>
  );
}
