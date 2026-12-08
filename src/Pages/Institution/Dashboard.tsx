import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { Page, PageHeader, Card } from '../../components/Ui/kit';
import { useToast } from '../../components/Ui/useToast';
import { getInstitutionSummary } from '../../services/operatingService';

export default function InstitutionDashboard() {
  const toast = useToast();
  const [farmId, setFarmId] = useState('');
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof getInstitutionSummary>> | null>(null);

  const loadSummary = async () => {
    if (!farmId.trim()) return toast.error('Enter the farm ID supplied with your grant');
    try {
      setSummary(await getInstitutionSummary(farmId.trim()));
    } catch (error: any) {
      setSummary(null);
      toast.error(error.message);
    }
  };

  return (
    <Page>
      <PageHeader icon={Building2} title="Institution Dashboard" subtitle="Purpose-limited, grant-scoped farm information" />
      <Card title="Granted farm access">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={farmId} onChange={(event) => setFarmId(event.target.value)} placeholder="Farm ID" />
          <button type="button" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white" onClick={loadSummary}>Load permitted fields</button>
        </div>
      </Card>
      {summary && <Card title={String(summary.farm.farmName || 'Granted farm summary')}>
        <p className="mb-3 text-sm text-slate-600">Approved purpose: {summary.purpose}</p>
        <p className="mb-4 text-xs text-slate-500">Grant expiry: {summary.grant_expires_at ? new Date(summary.grant_expires_at).toLocaleString() : 'No expiry set'}</p>
        <dl className="grid gap-3 sm:grid-cols-2">
          {Object.entries(summary.farm).filter(([field]) => field !== 'id').map(([field, value]) => (
            <div key={field} className="rounded-lg border border-slate-200 p-3">
              <dt className="text-xs uppercase text-slate-500">{field.replaceAll('_', ' ')}</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">{value == null ? '—' : String(value)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-slate-500">Only fields explicitly approved in the active grant are returned. Expired or revoked grants are denied.</p>
      </Card>}
    </Page>
  );
}
