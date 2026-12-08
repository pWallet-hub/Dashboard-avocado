import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { BellRing, Plus, RefreshCw, Pencil, CheckCircle2, Archive, GitBranchPlus } from 'lucide-react';
import {
  listRules, createRule, updateRule, activateRule, retireRule, METRICS, metricLabel, metricOrder, DEVICE_TYPES,
  type AlertRule, type Priority, type RuleStatus, type RuleType,
} from '../../services/iotService';
import type { ApiError } from '../../services/apiClient';
import { useToast } from '../../components/Ui/useToast';
import { useConfirm } from '../../components/Ui/useConfirm';
import {
  Page, PageHeader, Card, Badge, Button, Field, EmptyState, Spinner, ErrorState, Dialog, Table, Td, inputClass, textareaClass,
  type Tone,
} from '../../components/Ui/kit';
import { formatDate } from '../Farmer/farmerShared';
import FarmSelect from './iot/FarmSelect';
import { PriorityBadge } from './iot/AlertsPanel';
import {
  PRIORITIES, RULE_TYPES, canEditRules, emptyRuleForm, groupRules, ruleBody, ruleCondition, ruleToForm, ruleTypeFields,
  type FormErrors, type RuleFamily, type RuleForm,
} from './iot/iotLogic';

// Literal class names so Tailwind generates them.
const sized = inputClass.replace('w-full', 'w-full sm:w-48');

const STATUS: Record<RuleStatus, { tone: Tone; label: string }> = {
  active: { tone: 'brand', label: 'Active' },
  draft: { tone: 'amber', label: 'Draft' },
  retired: { tone: 'slate', label: 'Retired' },
};

const ALL_METRICS = Object.keys(METRICS).sort((a, b) => metricOrder(a) - metricOrder(b));
const deviceTypeLabel = (t: string | null) => (t ? DEVICE_TYPES.find((d) => d.id === t)?.label ?? t : 'All device types');

type Mode =
  | { kind: 'create' }
  | { kind: 'edit'; rule: AlertRule }
  /** Edit of an active version: saving creates the next draft version. */
  | { kind: 'version'; rule: AlertRule };

function RuleDialog({ mode, onClose, onSaved }: { mode: Mode; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const isNew = mode.kind === 'create';
  const [form, setForm] = useState<RuleForm>(() => (mode.kind === 'create' ? emptyRuleForm() : ruleToForm(mode.rule)));
  const [errors, setErrors] = useState<FormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fields = ruleTypeFields(form.rule_type);
  const set = (k: keyof RuleForm) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // Metrics each type accepts: below/above environment values, battery_runout only battery_mv.
  const metricOptions = form.rule_type === 'battery_runout' ? ['battery_mv']
    : form.rule_type === 'flatline' ? ALL_METRICS
      : ALL_METRICS.filter((m) => !METRICS[m]?.health);

  const setType = (rule_type: RuleType) => setForm((f) => ({
    ...f,
    rule_type,
    metric: rule_type === 'battery_runout' ? 'battery_mv'
      : (rule_type === 'below' || rule_type === 'above') && METRICS[f.metric]?.health ? 'soil_vwc' : f.metric,
  }));

  const save = async () => {
    const { body, errors: errs } = ruleBody(form, isNew);
    setErrors(errs);
    setApiError(null);
    if (!body) return;
    setSaving(true);
    try {
      if (mode.kind === 'create') {
        const r = await createRule(body);
        toast.success(`Rule "${r.title}" created as a draft; activate it to start alerting`);
      } else {
        const r = await updateRule(mode.rule.id, body);
        toast.success(r.id === mode.rule.id ? 'Draft updated' : `Draft version ${r.version} created; activate it to replace version ${mode.rule.version}`);
      }
      onSaved();
    } catch (e) {
      const err = e as ApiError;
      setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])));
      if (!err.fields?.length) setApiError(err.message);
      setSaving(false);
    }
  };

  const title = mode.kind === 'create' ? 'New alert rule'
    : mode.kind === 'edit' ? `Edit draft v${mode.rule.version}` : `New version of "${mode.rule.title}"`;

  return (
    <Dialog open title={title} onClose={onClose} size="lg"
      subtitle={mode.kind === 'version' ? `Version ${mode.rule.version} keeps running until the new draft is activated.` : 'Rules start as drafts and only alert once activated.'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{mode.kind === 'version' ? 'Create draft version' : 'Save draft'}</Button></>}>
      <div className="space-y-4">
        {apiError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{apiError}</p>}
        <Field label="Title" required hint={errors.title}>
          <input className={inputClass} value={form.title} onChange={set('title')} maxLength={150} placeholder="e.g. Soil too dry" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Rule type" required hint={errors.rule_type || RULE_TYPES.find((t) => t.id === form.rule_type)?.help}>
            <select className={inputClass} value={form.rule_type} onChange={(e) => setType(e.target.value as RuleType)}>
              {RULE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Measurement" required hint={errors.metric}>
            <select className={inputClass} value={form.metric} onChange={set('metric')} disabled={form.rule_type === 'battery_runout'}>
              {metricOptions.map((m) => <option key={m} value={m}>{metricLabel(m)} ({m})</option>)}
            </select>
          </Field>
          {fields.threshold && (
            <Field label={form.rule_type === 'battery_runout' ? 'Battery floor (mV)' : `Threshold (${METRICS[form.metric]?.unit ?? 'value'})`}
              required={fields.thresholdRequired}
              hint={errors.threshold || (form.rule_type === 'battery_runout' ? 'Empty = the device\'s low-battery setting' : 'In the stored unit, compared with calibrated values')}>
              <input type="number" step="any" className={inputClass} value={form.threshold} onChange={set('threshold')} />
            </Field>
          )}
          <Field label="Readings in a row" hint={errors.consecutive || 'How many consecutive readings must match. Default 2.'}>
            <input type="number" min="1" max="100" className={inputClass} value={form.consecutive} onChange={set('consecutive')} />
          </Field>
          {fields.window && (
            <Field label={form.rule_type === 'flatline' ? 'Unchanged for (hours)' : 'Horizon (hours)'}
              hint={errors.window_hours || (form.rule_type === 'flatline' ? 'Hours of identical values' : 'Alert if the floor is reached within this time')}>
              <input type="number" min="1" max="720" className={inputClass} value={form.window_hours} onChange={set('window_hours')} />
            </Field>
          )}
          <Field label="Priority" hint={errors.priority}>
            <select className={inputClass} value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as Priority }))}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Farm" hint={errors.farm_id || 'Empty = all farms'}>
            <FarmSelect value={form.farm_id} onChange={(id) => setForm((f) => ({ ...f, farm_id: id }))} allowAll />
          </Field>
          <Field label="Device type" hint={errors.device_type}>
            <select className={inputClass} value={form.device_type} onChange={set('device_type')}>
              <option value="">All device types</option>
              {DEVICE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Probe" hint={errors.probe || 'Empty = every probe'}>
            <input className={inputClass + ' font-mono'} value={form.probe} onChange={set('probe')} />
          </Field>
          {isNew && (
            <Field label="Rule key" hint={errors.rule_key || 'Optional stable id, e.g. soil-dry-a. Generated when empty.'}>
              <input className={inputClass + ' font-mono'} value={form.rule_key} onChange={set('rule_key')} />
            </Field>
          )}
        </div>
        <Field label="Description" hint={errors.description}>
          <textarea className={textareaClass} value={form.description} onChange={set('description')} maxLength={1000} />
        </Field>
      </div>
    </Dialog>
  );
}

function FamilyCard({ family, editable, onEdit, onAct }: {
  family: RuleFamily;
  editable: boolean;
  onEdit: (m: Mode) => void;
  onAct: (kind: 'activate' | 'retire', r: AlertRule) => void;
}) {
  const head = family.active ?? family.versions[0];
  return (
    <Card padded={false}
      title={<span className="flex flex-wrap items-center gap-2">{family.title} <PriorityBadge priority={head.priority} /></span>}
      subtitle={<span className="font-mono text-xs">{family.rule_key}</span>}
      actions={editable && family.active && (
        <Button size="sm" variant="secondary" icon={GitBranchPlus} disabled={!!family.draft}
          title={family.draft ? `Version ${family.draft.version} is already a draft; edit or retire it first` : 'Edit as a new draft version'}
          onClick={() => onEdit({ kind: 'version', rule: family.active! })}>New version</Button>
      )}>
      <Table head={['Version', 'Status', 'Condition', 'Scope', 'Priority', 'Approved', '']}>
        {family.versions.map((r) => (
          <tr key={r.id} className={r.status === 'retired' ? 'opacity-60' : ''}>
            <Td>v{r.version}</Td>
            <Td><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge></Td>
            <Td className="whitespace-normal">
              {ruleCondition(r)}
              {r.description && <p className="text-xs text-slate-500">{r.description}</p>}
            </Td>
            <Td className="text-xs">
              <p>{r.farm_id ? r.farm_name ?? 'One farm' : 'All farms'}</p>
              <p className="text-slate-500">{deviceTypeLabel(r.device_type)}</p>
            </Td>
            <Td><PriorityBadge priority={r.priority} /></Td>
            <Td className="text-xs">{r.approved_at ? formatDate(r.approved_at, true) : '—'}</Td>
            <Td className="text-right">
              {editable && r.status === 'draft' && (
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onEdit({ kind: 'edit', rule: r })}>Edit</Button>
                  <Button size="sm" variant="secondary" icon={CheckCircle2} onClick={() => onAct('activate', r)}>Activate</Button>
                  <Button size="sm" variant="ghost" icon={Archive} onClick={() => onAct('retire', r)}>Discard</Button>
                </div>
              )}
              {editable && r.status === 'active' && (
                <Button size="sm" variant="ghost" icon={Archive} onClick={() => onAct('retire', r)}>Retire</Button>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

/** Alert rules evaluated by the data engine. Admins edit; agents read. Farmers have no access (route not offered). */
export default function AlertRules({ role }: { role: 'admin' | 'agent' }) {
  const toast = useToast();
  const confirm = useConfirm();
  const editable = canEditRules(role);
  const [status, setStatus] = useState<RuleStatus | ''>('');
  const [metric, setMetric] = useState('');
  const [farmId, setFarmId] = useState('');
  const [rules, setRules] = useState<AlertRule[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRules(await listRules({
        ...(status ? { status } : {}), ...(metric ? { metric } : {}), ...(farmId ? { farm_id: farmId } : {}),
      }));
    } catch (e) {
      setError(e as ApiError);
    }
  }, [status, metric, farmId]);
  useEffect(() => { load(); }, [load]);

  const families = useMemo(() => groupRules(rules || []), [rules]);

  const act = async (kind: 'activate' | 'retire', r: AlertRule) => {
    const ok = await confirm(
      kind === 'activate'
        ? `Activate version ${r.version} of "${r.title}"? It starts alerting at the engine's next rules pass${r.status === 'draft' ? ' and replaces the active version, if any' : ''}.`
        : r.status === 'draft' ? `Discard draft version ${r.version}? It is kept as retired.` : `Retire "${r.title}"? It stops alerting; open alerts from it are not cleared automatically.`,
      { title: kind === 'activate' ? 'Activate rule' : r.status === 'draft' ? 'Discard draft' : 'Retire rule', confirmLabel: kind === 'activate' ? 'Activate' : 'Retire', danger: kind === 'retire' }
    );
    if (!ok) return;
    try {
      if (kind === 'activate') await activateRule(r.id);
      else await retireRule(r.id);
      toast.success(kind === 'activate' ? `Version ${r.version} is active` : 'Rule retired');
    } catch (e) {
      toast.error((e as Error).message);
    }
    load();
  };

  return (
    <Page>
      <PageHeader icon={BellRing} title="Alert Rules"
        subtitle={editable
          ? 'Conditions the data engine checks on calibrated readings. Each change is a new version; only active versions raise alerts.'
          : 'Conditions the data engine checks on calibrated readings. Read-only: ask an administrator to change a rule.'}
        actions={<>
          <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
          {editable && <Button icon={Plus} onClick={() => setMode({ kind: 'create' })}>New rule</Button>}
        </>} />

      <div className="flex flex-wrap gap-2">
        <select className={sized} value={status} onChange={(e) => setStatus(e.target.value as RuleStatus | '')} aria-label="Status">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="retired">Retired</option>
        </select>
        <select className={sized} value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="Measurement">
          <option value="">All measurements</option>
          {ALL_METRICS.map((m) => <option key={m} value={m}>{metricLabel(m)}</option>)}
        </select>
        <FarmSelect value={farmId} onChange={setFarmId} allowAll allLabel="Any farm" />
      </div>

      {error ? <Card><ErrorState message={error.message} onRetry={load} /></Card>
        : !rules ? <Spinner label="Loading rules…" />
          : families.length ? (
            <div className="space-y-4">
              {families.map((f) => <FamilyCard key={f.rule_key} family={f} editable={editable} onEdit={setMode} onAct={act} />)}
            </div>
          ) : (
            <Card><EmptyState icon={BellRing} title="No alert rules" description={status || metric || farmId ? 'No rule matches these filters.' : editable ? 'Create a rule, then activate it.' : 'No rules have been set up yet.'} /></Card>
          )}

      {mode && <RuleDialog mode={mode} onClose={() => setMode(null)} onSaved={() => { setMode(null); load(); }} />}
    </Page>
  );
}
