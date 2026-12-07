import { describe, expect, it } from 'vitest';
import { csvCell, reportsToCsv } from './reportsCsv';
import type { Report } from '../../services/reportsService';

describe('csvCell', () => {
  it('leaves plain values alone', () => {
    expect(csvCell('abc')).toBe('abc');
    expect(csvCell(null)).toBe('');
    expect(csvCell(3)).toBe('3');
  });
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
  });
  it('defuses formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
  });
});

describe('reportsToCsv', () => {
  it('writes the export columns in order', () => {
    const r = {
      id: 'r1', title: 'Visit, north', report_type: 'inspection', status: 'pending', priority: 'high',
      agent: { full_name: 'Ana', email: 'ana@x.rw' }, farmer_id: null,
      scheduled_date: '2026-01-02T00:00:00.000Z', completed_date: null,
      findings: null, recommendations: 'Prune', created_at: '2026-01-01T08:00:00.000Z',
    } as unknown as Report;
    const [head, row] = reportsToCsv([r]).split('\n');
    expect(head.split(',')[0]).toBe('id');
    expect(head.split(',')).toHaveLength(13);
    expect(row).toBe('r1,"Visit, north",inspection,pending,high,Ana,ana@x.rw,,2026-01-02T00:00:00.000Z,,,Prune,2026-01-01T08:00:00.000Z');
  });
});
