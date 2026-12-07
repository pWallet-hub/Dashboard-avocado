import { describe, it, expect } from 'vitest';
import { toRows } from './chartRows';
import { formatMetric, ago } from '../../../services/iotService';

const t = (min: number) => new Date(Date.UTC(2026, 11, 7, 6, 0) + min * 60000).toISOString();

describe('toRows', () => {
  it('keeps consecutive raw readings and inserts a break where readings are missing', () => {
    const points = [0, 15, 30, 120, 135].map((m) => ({ t: t(m), probe: '', value: '0.25', quality_flags: [] }));
    const rows = toRows(points, { raw: true, intervalMs: 15 * 60000 });
    expect(rows).toHaveLength(6);
    expect(rows[3]).toMatchObject({ gap: true, avg: null });
    expect(rows.filter((r) => !r.gap).every((r) => r.avg === 0.25)).toBe(true);
  });

  it('turns buckets into average plus min-max range, never inventing zero', () => {
    const rows = toRows(
      [{ t: t(0), probe: '', min: '0.2', avg: '0.25', max: '0.3', count: 4 }, { t: t(300), probe: '', min: '0.1', avg: '0.2', max: '0.3', count: 4 }],
      { raw: false, bucketMs: 3600e3 }
    );
    expect(rows[0]).toMatchObject({ avg: 0.25, range: [0.2, 0.3], count: 4 });
    expect(rows[1].gap).toBe(true);
    expect(rows.some((r) => r.avg === 0)).toBe(false);
  });
});

describe('iot formatting', () => {
  it('formats metrics for people and shows missing as a dash', () => {
    expect(formatMetric('soil_vwc', '0.248')).toBe('24.8 %');
    expect(formatMetric('battery_mv', '3900')).toBe('3.90 V');
    expect(formatMetric('soil_vwc', null)).toBe('—');
    expect(formatMetric('soil_vwc', '0')).toBe('0.0 %');
  });
  it('describes age', () => {
    expect(ago(null)).toBe('never');
    expect(ago(new Date(Date.now() - 5 * 60000))).toBe('5 min ago');
  });
});
