import { useEffect, useMemo, useState } from 'react';
import { Field, inputClass } from '../Ui/kit';
import { RWANDA_PROVINCES } from '../../utils/rwanda';
import { canonicalDistrict, loadRwanda, makeLookups, matchName, provinceOfDistrict, type RwandaModule } from '../../utils/rwandaLocations';

export type LocationLevel = 'province' | 'district' | 'sector' | 'cell' | 'village';

/** The picked place. Callers may keep extra keys alongside (e.g. farm_name); they are passed back unchanged. */
export interface LocationValue {
  province?: string | null;
  district?: string | null;
  sector?: string | null;
  cell?: string | null;
  village?: string | null;
}

export interface LocationPickerProps<V extends LocationValue = LocationValue> {
  value?: V;
  /** Gets `value` with the changed level set and the levels below it cleared to ''. */
  onChange?: (value: V) => void;
  depth?: LocationLevel;
  /** Levels down to this one are marked required; 'none' marks none. */
  required?: LocationLevel | 'none';
  columns?: 1 | 2 | 3;
  disabled?: boolean;
  errors?: Partial<Record<LocationLevel, string | undefined>>;
  idPrefix?: string;
  labelPrefix?: string;
}

const LEVELS: LocationLevel[] = ['province', 'district', 'sector', 'cell', 'village'];
const LABELS: Record<LocationLevel, string> = { province: 'Province', district: 'District', sector: 'Sector', cell: 'Cell', village: 'Village' };

/**
 * Cascading Rwanda location dropdowns, from the official list (rwanda package).
 *
 *   <LocationPicker value={loc} onChange={setLoc} depth="village" required="district" />
 *
 * value/onChange: { province, district, sector, cell, village }. Changing a
 * level clears the levels below it. A district fills in its province. Values
 * that were typed by hand before are matched to the official spelling when
 * possible.
 *  - depth:    deepest level shown ('district' | 'sector' | 'cell' | 'village')
 *  - required: levels down to this one are marked required
 *  - columns:  grid columns on wide screens (1–3)
 *  - errors:   { district: 'message', … } shown under each field
 *  - labelPrefix: e.g. 'Farm' → 'Farm province', 'Farm district', …
 */
export default function LocationPicker<V extends LocationValue = LocationValue>({
  // An empty value has none of V's keys; the merge in set() only adds location levels.
  value = {} as V, onChange, depth = 'village', required = 'district', columns = 2, disabled, errors = {}, idPrefix = 'loc', labelPrefix = '',
}: LocationPickerProps<V>) {
  const [rw, setRw] = useState<RwandaModule | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let live = true;
    loadRwanda().then((m) => { if (live) setRw(m); }).catch(() => { if (live) setLoadError(true); });
    return () => {
      live = false;
    };
  }, []);

  const lookups = useMemo(() => (rw ? makeLookups(rw) : null), [rw]);
  const shown = LEVELS.slice(0, LEVELS.indexOf(depth) + 1);
  const requiredLevels = LEVELS.slice(0, (LEVELS as string[]).indexOf(required) + 1);

  // Snap hand-typed legacy values to the official spelling once the list is loaded.
  const v = useMemo(() => {
    const out: LocationValue = { ...value };
    const d = canonicalDistrict(out.district);
    if (d) {
      out.district = d;
      out.province = provinceOfDistrict(d);
    }
    if (lookups && d) {
      out.sector = matchName(lookups.sectors(d), out.sector) || out.sector || '';
      if (out.sector) out.cell = matchName(lookups.cells(d, out.sector), out.cell) || out.cell || '';
      if (out.cell) out.village = matchName(lookups.villages(d, out.sector, out.cell), out.village) || out.village || '';
    }
    return out;
  }, [value, lookups]);

  const options: Record<LocationLevel, string[]> = {
    province: RWANDA_PROVINCES,
    district: lookups ? lookups.districts(v.province) : [],
    sector: lookups && v.district ? lookups.sectors(v.district) : [],
    cell: lookups && v.sector ? lookups.cells(v.district, v.sector) : [],
    village: lookups && v.cell ? lookups.villages(v.district, v.sector, v.cell) : [],
  };

  const set = (level: LocationLevel, val: string) => {
    const next: LocationValue = { ...v, [level]: val };
    LEVELS.slice(LEVELS.indexOf(level) + 1).forEach((l) => {
      next[l] = '';
    });
    if (level === 'district' && val) next.province = provinceOfDistrict(val);
    // Keep any extra keys the caller stores alongside (e.g. farm_name).
    onChange?.({ ...value, ...next });
  };

  const cols = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3' }[columns] || 'sm:grid-cols-2';

  return (
    <div className={`grid gap-3 ${cols}`}>
      {shown.map((level, i) => {
        const parent = i === 0 ? true : Boolean(v[shown[i - 1]]);
        const list = parent ? options[level] : [];
        // Keep a legacy value that is not in the official list visible rather than silently dropping it.
        const current = v[level];
        const extra = current && !list.includes(current) ? [current] : [];
        return (
          <Field key={level} label={labelPrefix ? `${labelPrefix} ${LABELS[level].toLowerCase()}` : LABELS[level]} required={requiredLevels.includes(level)}>
            <select
              id={`${idPrefix}-${level}`}
              className={inputClass}
              value={v[level] || ''}
              disabled={disabled || !parent || (level !== 'province' && !lookups && !loadError)}
              onChange={(e) => set(level, e.target.value)}
            >
              <option value="">
                {!parent ? `Choose ${LABELS[shown[i - 1]].toLowerCase()} first` : level !== 'province' && !lookups && !loadError ? 'Loading…' : `Choose ${LABELS[level].toLowerCase()}`}
              </option>
              {[...extra, ...list].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            {errors[level] && <span className="mt-1 block text-xs text-rose-600">{errors[level]}</span>}
          </Field>
        );
      })}
      {loadError && <p className="text-xs text-rose-600 sm:col-span-2">Could not load the list of places. Check your connection and reload the page.</p>}
    </div>
  );
}
