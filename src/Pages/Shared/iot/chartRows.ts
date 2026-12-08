import type { CalibrationStatus, SeriesPoint } from '../../../services/iotService';
import { isUncalibrated } from './iotLogic';

/** One chart row. avg/range are null on a gap row so the line breaks there. */
export interface ChartRow {
  t: number;
  avg: number | null;
  /** [min, max] of a bucket; null for raw readings and gaps. */
  range: [number, number] | null;
  count?: number;
  flags?: string[];
  /** Raw sensor value (raw readings only). */
  raw?: number | null;
  calibration?: CalibrationStatus;
  /** Readings in this row that are not calibrated (pending, missing or expired). */
  uncalibrated: number;
  /** avg, only on rows with uncalibrated readings: drawn as a marker. */
  uncalMark: number | null;
  gap?: true;
}

interface RowOptions {
  raw: boolean;
  /** Bucket width in ms (bucketed data). */
  bucketMs?: number | null;
  /** Expected spacing between raw readings in ms. */
  intervalMs?: number;
}

/**
 * Turn API points into chart rows. Where readings are missing for longer than
 * the expected spacing, a null row is inserted so the line breaks: a gap in
 * the data is shown as a gap, never bridged or filled with zero.
 */
export function toRows(points: SeriesPoint[], { raw, bucketMs, intervalMs }: RowOptions): ChartRow[] {
  const expected = raw ? intervalMs : bucketMs;
  const rows: ChartRow[] = [];
  let prev: number | null = null;
  for (const p of points) {
    const t = new Date(p.t).getTime();
    if (prev !== null && expected && t - prev > expected * 2.5) rows.push({ t: prev + expected, avg: null, range: null, uncalibrated: 0, uncalMark: null, gap: true });
    const avg = Number(raw ? p.value : p.avg);
    const uncalibrated = p.uncalibrated_count ?? (isUncalibrated(p.calibration_status) ? 1 : 0);
    const base = { t, avg, uncalibrated, uncalMark: uncalibrated > 0 ? avg : null };
    rows.push(raw
      ? {
        ...base, range: null, flags: p.quality_flags || [],
        raw: p.raw_value === undefined || p.raw_value === null ? null : Number(p.raw_value), calibration: p.calibration_status,
      }
      : { ...base, range: [Number(p.min), Number(p.max)], count: p.count });
    prev = t;
  }
  return rows;
}
