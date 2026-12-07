/**
 * The `rwanda` package (knowbee/rwanda 3.0.2) ships types in dist/index.d.ts,
 * but its package.json `exports` has no `types` condition, so TypeScript
 * cannot find them. Only the functions src/utils/rwandaLocations.ts uses are
 * declared here, as the package declares them except that `district` is a
 * string (the package's TDistrict union lists the same 30 names). Each throws
 * on an unknown name and may return undefined.
 */
declare module 'rwanda' {
  export type TProvince = 'East' | 'Kigali' | 'North' | 'South' | 'West';

  export interface AreaParams {
    province: TProvince;
    /** Official district name, e.g. 'Gatsibo'. */
    district: string;
  }

  export function Sectors(params?: AreaParams): string[] | undefined;
  export function Cells(params?: AreaParams & { sector: string }): string[] | undefined;
  export function Villages(params?: AreaParams & { sector: string; cell: string }): string[] | undefined;
}
