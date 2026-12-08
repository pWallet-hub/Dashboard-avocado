import { useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, ComposedChart, Area, Line, Scatter, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { LineChart as ChartIcon, Table2 } from 'lucide-react';
import {
  getReadings, METRICS, metricLabel, formatMetric, metricOrder, type Bucket, type Device, type ReadingSeries,
} from '../../../services/iotService';
import type { ApiError } from '../../../services/apiClient';
import { toRows, type ChartRow } from './chartRows';
import { calibrationMarker } from './iotLogic';
import { Button, Spinner, ErrorState, EmptyState, Tabs, Table, Td, inputClass } from '../../../components/Ui/kit';

/** inputClass is full width; swap in a fixed width for inline filters. */
// Literal class names so Tailwind generates them.
const sized = (w: 'w-auto') => inputClass.replace('w-full', { 'w-auto': 'w-auto' }[w]);

const TZ = 'Africa/Kigali';
type RangeId = '24h' | '7d' | '30d' | '90d';

interface Range {
  id: RangeId;
  label: string;
  ms: number;
  bucket: Bucket;
  bucketMs: number | null;
}

const RANGES: Range[] = [
  { id: '24h', label: '24 hours', ms: 24 * 3600e3, bucket: 'raw', bucketMs: null },
  { id: '7d', label: '7 days', ms: 7 * 864e5, bucket: '1h', bucketMs: 3600e3 },
  { id: '30d', label: '30 days', ms: 30 * 864e5, bucket: '1h', bucketMs: 3600e3 },
  { id: '90d', label: '90 days', ms: 90 * 864e5, bucket: '1d', bucketMs: 864e5 },
];

// Single series, single hue: the brand green. The min–max band is the same hue, light.
const LINE = '#15803d';
const BAND = '#bbf7d0';
const GRID = '#e2e8f0';
const AXIS_TEXT = '#64748b';
// Rows containing uncalibrated readings: amber ring, marked on top of the line.
const UNCAL = '#d97706';

/** Marker for a row with uncalibrated readings; nothing for other rows (null y). */
function UncalDot(props: unknown) {
  const { cx, cy, payload } = props as { cx?: number; cy?: number; payload?: ChartRow };
  if (payload?.uncalMark === null || payload?.uncalMark === undefined || !Number.isFinite(cx) || !Number.isFinite(cy)) return <g />;
  return <circle cx={cx} cy={cy} r={4} fill="#fff" stroke={UNCAL} strokeWidth={2} />;
}

const uncalNote = (row: ChartRow, raw: boolean): string | null => {
  if (raw) return calibrationMarker(row.calibration)?.label ?? (row.flags?.includes('uncalibrated') ? 'Uncalibrated' : null);
  return row.uncalibrated > 0 ? `${row.uncalibrated} uncalibrated reading${row.uncalibrated === 1 ? '' : 's'}` : null;
};

const fmtTime = (t: number, withDate: boolean) =>
  new Date(t).toLocaleString('en-GB', withDate
    ? { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
    : { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fmtDay = (t: number) => new Date(t).toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' });

interface TooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: unknown }>;
  metric: string;
  raw: boolean;
}

function ChartTooltip({ active, payload, metric, raw }: TooltipProps) {
  const row = payload?.[0]?.payload as ChartRow | undefined;
  if (!active || !row || row.gap) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-slate-900">{fmtTime(row.t, true)}</p>
      {raw ? (
        <>
          <p className="mt-1 text-slate-700">{formatMetric(metric, row.avg)}</p>
          {row.calibration === 'applied' && row.raw !== null && row.raw !== undefined && (
            <p className="text-slate-500">Raw sensor value {formatMetric(metric, row.raw)}</p>
          )}
        </>
      ) : (
        <div className="mt-1 space-y-0.5 text-slate-700">
          <p>Average <span className="font-medium text-slate-900">{formatMetric(metric, row.avg)}</span></p>
          <p>Range {formatMetric(metric, row.range?.[0])} – {formatMetric(metric, row.range?.[1])}</p>
          <p className="text-slate-500">{row.count} reading{row.count === 1 ? '' : 's'}</p>
        </div>
      )}
      {uncalNote(row, raw) && <p className="mt-1 text-amber-700">{uncalNote(row, raw)} (raw sensor value)</p>}
    </div>
  );
}

/** Readings history for one device: pick a metric and a time range, view as chart or table. */
interface LoadState {
  loading: boolean;
  error: ApiError | null;
  data: ReadingSeries | null;
}

export default function DeviceHistory({ device }: { device: Device }) {
  const metrics = useMemo(() => {
    const seen = [...new Set((device.latest || []).map((r) => r.metric))];
    return seen.sort((a, b) => metricOrder(a) - metricOrder(b));
  }, [device]);
  const [metric, setMetric] = useState(metrics[0] || 'soil_vwc');
  const [rangeId, setRangeId] = useState<RangeId>('24h');
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [probe, setProbe] = useState('');
  const [state, setState] = useState<LoadState>({ loading: true, error: null, data: null });
  const [reload, setReload] = useState(0);
  const range = RANGES.find((r) => r.id === rangeId) ?? RANGES[0];

  useEffect(() => {
    let cancelled = false;
    const to = new Date();
    const from = new Date(to.getTime() - range.ms);
    setState((s) => ({ ...s, loading: true, error: null }));
    getReadings(device.id, { metric, from: from.toISOString(), to: to.toISOString(), bucket: range.bucket })
      .then((data) => { if (!cancelled) setState({ loading: false, error: null, data }); })
      .catch((error: ApiError) => { if (!cancelled) setState({ loading: false, error, data: null }); });
    return () => { cancelled = true; };
  }, [device.id, metric, range, reload]);

  const probes = useMemo(() => [...new Set((state.data?.points || []).map((p) => p.probe))], [state.data]);
  const activeProbe = probes.includes(probe) ? probe : probes[0] ?? '';
  const raw = range.bucket === 'raw';
  const rows = useMemo(
    () => toRows((state.data?.points || []).filter((p) => p.probe === activeProbe), {
      raw, bucketMs: range.bucketMs, intervalMs: (device.report_interval_seconds || 900) * 1000,
    }),
    [state.data, activeProbe, raw, range, device.report_interval_seconds]
  );
  const values = rows.filter((r) => !r.gap);
  const uncalRows = values.filter((r) => r.uncalibrated > 0).length;
  const axisFormat = METRICS[metric]?.axis || ((v: number) => Number(v).toLocaleString());
  const withDate = range.id !== '24h';

  if (!metrics.length) {
    return <EmptyState icon={ChartIcon} title="No readings yet" description="History appears once the device has sent data." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className={sized('w-auto')} value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="Measurement">
          {metrics.map((m) => <option key={m} value={m}>{metricLabel(m)}</option>)}
        </select>
        <Tabs tabs={RANGES.map(({ id, label }) => ({ id, label }))} value={rangeId} onChange={setRangeId} />
        {probes.length > 1 && (
          <select className={sized('w-auto')} value={activeProbe} onChange={(e) => setProbe(e.target.value)} aria-label="Probe">
            {probes.map((p) => <option key={p} value={p}>Probe {p || 'main'}</option>)}
          </select>
        )}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant={view === 'chart' ? 'secondary' : 'ghost'} icon={ChartIcon} onClick={() => setView('chart')}>Chart</Button>
          <Button size="sm" variant={view === 'table' ? 'secondary' : 'ghost'} icon={Table2} onClick={() => setView('table')}>Table</Button>
        </div>
      </div>

      {state.loading && !state.data ? (
        <Spinner label="Loading readings…" />
      ) : state.error ? (
        <ErrorState message={state.error.message} onRetry={() => setReload((n) => n + 1)} />
      ) : !values.length ? (
        <EmptyState icon={ChartIcon} title={`No ${metricLabel(metric).toLowerCase()} readings in the last ${range.label}`}
          description="The device sent nothing for this period. Nothing is drawn rather than guessing values." />
      ) : view === 'chart' ? (
        <div>
          <p className="mb-2 text-sm text-slate-600">
            {metricLabel(metric)}
            {raw ? ', each reading' : `, ${range.bucket === '1d' ? 'daily' : 'hourly'} average with min–max range`}
            <span className="text-slate-400"> · Kigali time · breaks mark missing data</span>
          </p>
          {uncalRows > 0 && (
            <p className="mb-2 inline-flex items-center gap-1.5 text-xs text-amber-800">
              <span className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: UNCAL }} />
              {uncalRows} {raw ? 'reading' : 'period'}{uncalRows === 1 ? '' : 's'} include uncalibrated values (raw sensor values, not corrected)
            </p>
          )}
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid stroke={GRID} strokeDasharray="0" vertical={false} />
                <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']}
                  tickFormatter={(t) => (range.id === '90d' || range.id === '30d' ? fmtDay(t) : fmtTime(t, withDate))}
                  tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={40} />
                <YAxis tickFormatter={axisFormat} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={56}
                  domain={['auto', 'auto']} />
                <Tooltip content={({ active, payload }) => <ChartTooltip active={active} payload={payload} metric={metric} raw={raw} />} cursor={{ stroke: '#94a3b8', strokeWidth: 1 }} />
                {!raw && <Area dataKey="range" stroke="none" fill={BAND} fillOpacity={0.7} isAnimationActive={false} connectNulls={false} activeDot={false} />}
                <Line dataKey="avg" stroke={LINE} strokeWidth={2} dot={values.length <= 2 ? { r: 4, fill: LINE } : false}
                  activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2, fill: LINE }} isAnimationActive={false} connectNulls={false} />
                {uncalRows > 0 && (
                  <Scatter dataKey="uncalMark" isAnimationActive={false} legendType="none" shape={UncalDot} />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
          <Table head={raw ? ['Time (Kigali)', 'Value', 'Raw value', 'Notes'] : ['Period start (Kigali)', 'Average', 'Min', 'Max', 'Readings', 'Uncalibrated']}>
            {[...values].reverse().map((r) => (
              <tr key={r.t}>
                <Td>{fmtTime(r.t, true)}</Td>
                <Td className="font-medium text-slate-900">{formatMetric(metric, r.avg)}</Td>
                {raw ? (
                  <>
                    <Td className="text-slate-500">{r.raw === null || r.raw === undefined ? '—' : formatMetric(metric, r.raw)}</Td>
                    <Td className={uncalNote(r, true) ? 'text-amber-700' : 'text-slate-500'}>{uncalNote(r, true) ?? ''}</Td>
                  </>
                ) : (
                  <>
                    <Td>{formatMetric(metric, r.range?.[0])}</Td>
                    <Td>{formatMetric(metric, r.range?.[1])}</Td>
                    <Td>{r.count ?? '—'}</Td>
                    <Td className={r.uncalibrated ? 'text-amber-700' : 'text-slate-500'}>{r.uncalibrated || ''}</Td>
                  </>
                )}
              </tr>
            ))}
          </Table>
        </div>
      )}
    </div>
  );
}
