import { useEffect, useState } from 'react';
import { listFarms } from '../../../services/farmsService';
import { inputClass } from '../../../components/Ui/kit';

/** inputClass is full width; swap in a fixed width for inline filters. */
// Literal class names so Tailwind generates them.
const WIDTHS = { 'w-48': 'w-full sm:w-48', 'w-64': 'w-full sm:w-64' };
const sized = (w: keyof typeof WIDTHS) => inputClass.replace('w-full', WIDTHS[w]);

interface FarmOption {
  id: string;
  farmName: string;
  farmerName?: string;
  archived_at?: string | null;
}

/** Farm dropdown with server-side search (admins and agents). */
export default function FarmSelect({ value, onChange, allowAll, allLabel = 'All farms' }: {
  value: string;
  onChange: (id: string) => void;
  allowAll?: boolean;
  allLabel?: string;
}) {
  const [search, setSearch] = useState('');
  const [farms, setFarms] = useState<FarmOption[]>([]);
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      listFarms({ limit: 50, search: search || undefined })
        .then((r: { data: FarmOption[] }) => { if (!cancelled) setFarms(r.data.filter((f) => !f.archived_at)); })
        .catch(() => { if (!cancelled) setFarms([]); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [search]);
  return (
    <div className="flex flex-wrap gap-2">
      <input className={sized('w-48')} placeholder="Search farms…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <select className={sized('w-64')} value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label="Farm">
        {allowAll ? <option value="">{allLabel}</option> : <option value="">Choose a farm…</option>}
        {value && !farms.some((f) => f.id === value) && <option value={value}>Selected farm</option>}
        {farms.map((f) => <option key={f.id} value={f.id}>{f.farmName}{f.farmerName ? ` — ${f.farmerName}` : ''}</option>)}
      </select>
    </div>
  );
}
