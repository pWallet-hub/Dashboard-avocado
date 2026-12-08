import { useEffect, useState } from 'react';
import { listMyFarms, type MyFarm } from '../../../services/farmsService';
import { inputClass } from '../../../components/Ui/kit';
import FarmSelect from '../iot/FarmSelect';
import type { MediaRole } from './mediaLogic';

const sized = inputClass.replace('w-full', 'w-full sm:w-64');

/**
 * Farm dropdown for any role: admins and VBAs search (the API limits VBAs to
 * their territory), farmers choose among their own farms.
 */
export default function RoleFarmSelect({ role, value, onChange, allowAll }: {
  role: MediaRole;
  value: string;
  onChange: (id: string) => void;
  allowAll?: boolean;
}) {
  if (role !== 'farmer') return <FarmSelect value={value} onChange={onChange} allowAll={allowAll} />;
  return <MyFarmSelect value={value} onChange={onChange} allowAll={allowAll} />;
}

function MyFarmSelect({ value, onChange, allowAll }: { value: string; onChange: (id: string) => void; allowAll?: boolean }) {
  const [farms, setFarms] = useState<MyFarm[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    listMyFarms().then((f) => { if (!cancelled) setFarms(f); }).catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    // One farm and no "all": choose it.
    if (!allowAll && !value && farms?.length) onChange(farms[0].id);
  }, [allowAll, farms, value, onChange]);
  if (error) return <p className="text-sm text-rose-700">{error}</p>;
  if (!farms) return <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-100" />;
  return (
    <select className={sized} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Farm">
      {allowAll ? <option value="">All my farms</option> : !value && <option value="">Choose a farm…</option>}
      {farms.map((f) => <option key={f.id} value={f.id}>{f.farmName}</option>)}
    </select>
  );
}
