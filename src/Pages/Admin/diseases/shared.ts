import type { Tone } from '../../../components/Ui/kit';
import type { DiseaseCaseStatus, DiseaseSeverity, OutbreakStatus } from '../../../services/diseasesService';

// Enums mirror dash-api prisma/schema.prisma (DiseaseSeverity, DiseaseCaseStatus, OutbreakStatus).
export const SEVERITIES: DiseaseSeverity[] = ['low', 'medium', 'high', 'critical'];
export const CASE_STATUSES: DiseaseCaseStatus[] = ['active', 'treated', 'monitoring', 'resolved'];
export const OUTBREAK_STATUSES: OutbreakStatus[] = ['active', 'contained', 'monitoring', 'resolved'];

export const SEVERITY_TONES: Record<DiseaseSeverity, Tone> = { low: 'slate', medium: 'blue', high: 'amber', critical: 'rose' };
export const CASE_TONES: Record<DiseaseCaseStatus, Tone> = { active: 'rose', treated: 'blue', monitoring: 'amber', resolved: 'brand' };
export const OUTBREAK_TONES: Record<OutbreakStatus, Tone> = { active: 'rose', contained: 'amber', monitoring: 'blue', resolved: 'brand' };

export const cap = (s: string | null | undefined): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '—');

export const fmtDate = (v: string | number | Date | null | undefined): string => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** `obj` with strings trimmed and empty values ('', undefined, null) removed. */
export type Cleaned<T> = { [K in keyof T]?: Exclude<T[K], null | undefined> };

// Trim strings and drop empty values so optional fields aren't sent as "".
export const clean = <T extends object>(obj: T): Cleaned<T> =>
  Object.fromEntries(
    Object.entries(obj)
      .map(([k, v]): [string, unknown] => [k, typeof v === 'string' ? v.trim() : v])
      .filter(([, v]) => v !== '' && v !== undefined && v !== null)
  ) as Cleaned<T>;
