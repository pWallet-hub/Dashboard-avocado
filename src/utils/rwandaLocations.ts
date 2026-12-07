/**
 * Rwanda's official administrative divisions (province → district → sector →
 * cell → village) from the `rwanda` npm package (knowbee/rwanda, pinned 3.0.2:
 * 5 provinces, 30 districts, 416 sectors, 2,148 cells, 14,837 villages).
 *
 * The package (~250 KB) is loaded on demand the first time a picker needs it.
 * It names provinces 'East' | 'Kigali' | …; the app uses 'Eastern Province' |
 * 'Kigali City' | …, so we translate. Two package quirks are handled here:
 * Sectors() returns the whole province's sectors (we keep the district's own),
 * and an unknown name throws instead of returning nothing.
 */
import type { AreaParams, TProvince } from 'rwanda';
import { RWANDA_DISTRICTS, RWANDA_PROVINCES } from './rwanda';

export type RwandaModule = typeof import('rwanda');

const TO_PKG: Record<string, TProvince> = {
  'Kigali City': 'Kigali',
  'Eastern Province': 'East',
  'Northern Province': 'North',
  'Southern Province': 'South',
  'Western Province': 'West',
};

let modPromise: Promise<RwandaModule> | null = null;
/** Resolve the package once (code-split chunk). */
export const loadRwanda = (): Promise<RwandaModule> => {
  if (!modPromise) modPromise = import('rwanda');
  return modPromise;
};

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
const safe = (fn: () => string[] | undefined): string[] => {
  try {
    return fn() || [];
  } catch {
    return [];
  }
};

export const provinceOfDistrict = (district: string | null | undefined): string =>
  RWANDA_PROVINCES.find((p) => RWANDA_DISTRICTS[p].some((d) => norm(d) === norm(district))) || '';

/** Official spelling of a district (or '' if unknown). */
export const canonicalDistrict = (district: string | null | undefined): string =>
  RWANDA_PROVINCES.flatMap((p) => RWANDA_DISTRICTS[p]).find((d) => norm(d) === norm(district)) || '';

/** Match a free-typed name against a list, ignoring case and punctuation. */
export const matchName = (list: string[], value: string | null | undefined): string => list.find((x) => norm(x) === norm(value)) || '';

/** Name lookups at each level; every list is sorted and empty when the parent is unknown. */
export interface RwandaLookups {
  districts: (province?: string | null) => string[];
  sectors: (district: string | null | undefined) => string[];
  cells: (district: string | null | undefined, sector: string | null | undefined) => string[];
  villages: (district: string | null | undefined, sector: string | null | undefined, cell: string | null | undefined) => string[];
}

/** Synchronous lookups once the module is loaded (`rw` = the loaded module). */
export function makeLookups(rw: RwandaModule): RwandaLookups {
  const area = (district: string | null | undefined): AreaParams | null => {
    const d = canonicalDistrict(district);
    return d ? { province: TO_PKG[provinceOfDistrict(d)], district: d } : null;
  };
  const cells = (district: string | null | undefined, sector: string | null | undefined): string[] => {
    const a = area(district);
    return a && sector ? [...safe(() => rw.Cells({ ...a, sector }))].sort() : [];
  };
  return {
    districts: (province) => (province ? RWANDA_DISTRICTS[province] || [] : Object.values(RWANDA_DISTRICTS).flat()).slice().sort(),
    sectors: (district) => {
      const a = area(district);
      if (!a) return [];
      return [...new Set(safe(() => rw.Sectors(a)))].filter((s) => cells(district, s).length > 0).sort();
    },
    cells,
    villages: (district, sector, cell) => {
      const a = area(district);
      return a && sector && cell ? [...safe(() => rw.Villages({ ...a, sector, cell }))].sort() : [];
    },
  };
}

/** A VBA's area: any level can be left out; a plain string is shown as is. */
export interface AreaDescription {
  province?: string | null;
  district?: string | null;
  sector?: string | null;
  cell?: string | null;
  village?: string | null;
}

/** Human label for a VBA area: 'All of Eastern Province', 'Musha sector, Rwamagana', … */
const AREA_LEVELS = ['village', 'cell', 'sector', 'district', 'province'] as const;
export const describeArea = (a: AreaDescription | string | null | undefined): string => {
  if (!a) return '';
  if (typeof a === 'string') return a;
  const deepest = AREA_LEVELS.find((l) => a[l]);
  const parts = [a.village, a.cell, a.sector && `${a.sector} sector`, a.district, !a.district && a.province].filter(Boolean);
  return deepest === 'province' ? `All of ${a.province}` : parts.join(', ');
};
