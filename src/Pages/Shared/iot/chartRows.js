/**
 * Turn API points into chart rows. Where readings are missing for longer than
 * the expected spacing, a null row is inserted so the line breaks: a gap in
 * the data is shown as a gap, never bridged or filled with zero.
 */
export function toRows(points, { raw, bucketMs, intervalMs }) {
  const expected = raw ? intervalMs : bucketMs;
  const rows = [];
  let prev = null;
  for (const p of points) {
    const t = new Date(p.t).getTime();
    if (prev !== null && expected && t - prev > expected * 2.5) rows.push({ t: prev + expected, avg: null, range: null, gap: true });
    rows.push(raw
      ? { t, avg: Number(p.value), range: null, flags: p.quality_flags || [] }
      : { t, avg: Number(p.avg), range: [Number(p.min), Number(p.max)], count: p.count });
    prev = t;
  }
  return rows;
}
