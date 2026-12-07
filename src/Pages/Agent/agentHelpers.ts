import type { FarmerUser } from '../../services/usersService';

export type LocationKey = 'province' | 'district' | 'sector' | 'cell' | 'village';

/** Province/district/sector/cell/village, all strings ('' when unknown). */
export type FarmerLocation = Record<LocationKey, string>;

/** The fields farmerLocation reads: a flattened FarmerUser (or anything shaped like one). */
export type LocatableFarmer = Partial<Pick<FarmerUser, 'profile' | LocationKey | `farm_${LocationKey}`>>;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

// Best-known location of a farmer (survey-imported farmers keep it in `profile`,
// registered farmers in flat farm_* / province columns).
export const farmerLocation = (f: LocatableFarmer | null | undefined): FarmerLocation => {
  if (!f) return { province: '', district: '', sector: '', cell: '', village: '' };
  const p = f.profile || {};
  return {
    province: str(p.province) || f.farm_province || f.province || '',
    district: str(p.district) || f.farm_district || f.district || '',
    sector: str(p.sector) || f.farm_sector || f.sector || '',
    cell: str(p.cell) || f.farm_cell || f.cell || '',
    village: str(p.village) || f.farm_village || f.village || '',
  };
};

/** Shown when the signed-in user's id is missing from localStorage (e.g. storage cleared). */
export const MISSING_ID_MSG = 'Your session is missing your user id. Please sign out and sign in again.';
