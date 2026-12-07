/**
 * Small helpers shared by the farmer pages (labels, formatting, current user).
 */
import type { Tone } from '../../components/Ui/kit';
import type { AuthUser } from '../../services/authService';
import type { ServiceStatus } from '../../services/serviceRequestsService';
import type { UploadedFile } from '../../services/uploadService';
import type { ApiEnvelope } from '../../services/apiClient';
import type { FarmerInformation } from '../../services/farmer-information';

export const SERVICE_TYPE_LABELS: Record<string, string> = {
  harvest: 'Harvesting day',
  pest_control: 'Pest management (IPM)',
  other: 'Property evaluation',
  harvesting_plan: 'Harvesting plan',
  ipm_routine: 'IPM routine',
  planting: 'Planting',
  maintenance: 'Maintenance',
  consultation: 'Consultation',
};

export const serviceTypeLabel = (type: string | null | undefined): string =>
  (type ? SERVICE_TYPE_LABELS[type] : undefined) || (type ? String(type).replace(/_/g, ' ') : 'Service');

export interface RequestStatusMeta {
  value: string | null | undefined;
  label: string;
  tone: Tone;
}

export const REQUEST_STATUSES: Array<{ value: ServiceStatus; label: string; tone: Tone }> = [
  { value: 'pending', label: 'Pending', tone: 'amber' },
  { value: 'approved', label: 'Approved', tone: 'blue' },
  { value: 'assigned', label: 'Agent assigned', tone: 'blue' },
  { value: 'in_progress', label: 'In progress', tone: 'blue' },
  { value: 'completed', label: 'Completed', tone: 'brand' },
  { value: 'rejected', label: 'Rejected', tone: 'rose' },
  { value: 'cancelled', label: 'Cancelled', tone: 'slate' },
];

export const requestStatusMeta = (status: string | null | undefined): RequestStatusMeta =>
  REQUEST_STATUSES.find((s) => s.value === status) || { value: status, label: status || 'Unknown', tone: 'slate' };

/** Anything `new Date()` accepts; empty values render as a dash. */
export type DateInput = string | number | Date | null | undefined;

export const formatDate = (value: DateInput, withTime = false): string => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return withTime
    ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : d.toLocaleDateString(undefined, { dateStyle: 'medium' });
};

/** Prisma Decimals arrive as strings, so amounts may be numbers or numeric strings. */
export const rwf = (n: number | string | null | undefined): string =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? '—' : `${Math.round(Number(n)).toLocaleString()} RWF`;

/** YYYY-MM-DD for a date `offset` days from today (local time). */
export const isoDay = (offset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

/** Add days to a YYYY-MM-DD string, returning YYYY-MM-DD. */
export const addDays = (dateString: string | null | undefined, days: number): string => {
  if (!dateString) return '';
  const [y, m, d] = dateString.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/**
 * The user saved in localStorage at login/register (an AuthUser; profile updates
 * may store the fuller User record, so other fields can be present).
 */
export type StoredUser = Partial<AuthUser> & { id?: string; [field: string]: unknown };

/** Logged-in user from localStorage (set at login/register). */
export const currentUser = (): StoredUser | null => {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null') as StoredUser | null;
  } catch {
    return null;
  }
};

export const currentUserId = (): string | null => currentUser()?.id || localStorage.getItem('id') || null;

/** The location fields of a farmer_profile record (farm_* first, residence as fallback). */
export interface ProfileLocationFields {
  province?: string | null;
  district?: string | null;
  sector?: string | null;
  cell?: string | null;
  village?: string | null;
  farm_province?: string | null;
  farm_district?: string | null;
  farm_sector?: string | null;
  farm_cell?: string | null;
  farm_village?: string | null;
}

// A type alias (not an interface) so it can be passed where an indexed location type is expected.
export type FarmLocationValue = {
  province: string;
  district: string;
  sector: string;
  cell: string;
  village: string;
};

/** Farm location (falls back to residence) from a farmer_profile record. */
export const farmLocationFromProfile = (p: ProfileLocationFields | null | undefined): FarmLocationValue => ({
  province: p?.farm_province || p?.province || '',
  district: p?.farm_district || p?.district || '',
  sector: p?.farm_sector || p?.sector || '',
  cell: p?.farm_cell || p?.cell || '',
  village: p?.farm_village || p?.village || '',
});

/** A location object as stored on service requests (all fields optional). */
export interface LocationLike {
  farm_name?: unknown;
  village?: unknown;
  cell?: unknown;
  sector?: unknown;
  district?: unknown;
  province?: unknown;
}

export const formatLocation = (loc: LocationLike | null | undefined): string => {
  if (!loc || typeof loc !== 'object') return '—';
  const parts = [loc.farm_name, loc.village, loc.cell, loc.sector, loc.district, loc.province].filter(
    (v) => v && v !== 'N/A' && v !== 'Unknown'
  );
  return parts.length ? parts.join(', ') : '—';
};

/** The message to show for a failed call (apiClient builds it from the API response), else `fallback`. */
export const errMsg = (e: unknown, fallback = 'Something went wrong'): string => {
  const err = e as { message?: string } | null | undefined;
  return err?.message || fallback;
};

export interface ShopCategory {
  id: string;
  label: string;
  path?: string;
}

/**
 * Category id → label and (where one exists) the legacy route that shows it.
 * The shop category routes (/farmer/IrrigationKits, /farmer/HarvestingKit, …)
 * all render this one component with a `category` prop.
 */
export const SHOP_CATEGORIES: ShopCategory[] = [
  { id: '', label: 'All products', path: '/dashboard/farmer/market' },
  { id: 'irrigation', label: 'Irrigation kits', path: '/dashboard/farmer/IrrigationKits' },
  { id: 'harvesting', label: 'Harvesting kits', path: '/dashboard/farmer/HarvestingKit' },
  { id: 'containers', label: 'Containers', path: '/dashboard/farmer/container' },
  { id: 'pest-management', label: 'Pest management', path: '/dashboard/farmer/pest' },
  { id: 'protection', label: 'Protective equipment', path: '/dashboard/farmer/protection' },
  { id: 'seeds', label: 'Seeds & seedlings' },
  { id: 'fertilizers', label: 'Fertilizers' },
  { id: 'tools', label: 'Tools' },
];

export const categoryLabel = (id: string | null | undefined): string =>
  SHOP_CATEGORIES.find((c) => c.id === id)?.label || (id ? id.replace(/-/g, ' ') : 'Other');


/** An upload function shaped like uploadService.uploadMultiple. */
export type UploadMultipleFn = (files: File[]) => Promise<{ data?: { files?: Array<Pick<UploadedFile, 'url'>> } } | null | undefined>;

/** Uploads files one call (max 5) and returns their public URLs. */
export async function uploadPhotos(files: File[], uploadMultiple: UploadMultipleFn): Promise<string[]> {
  if (!files.length) return [];
  const res = await uploadMultiple(files);
  const list = res?.data?.files || [];
  return list.map((f) => f.url).filter(Boolean);
}

/**
 * The record from getFarmerInformation(). Older API versions sent it without the
 * { success, data } envelope, so accept either shape.
 */
export const farmerInfoBody = (
  res: ApiEnvelope<FarmerInformation> | Partial<FarmerInformation> | null | undefined,
): Partial<FarmerInformation> | undefined => {
  if (!res) return undefined;
  if ('data' in res && res.data) return res.data;
  return res as Partial<FarmerInformation>;
};
