/** 0788…, 788…, +250 788… → +250788… (how farmer phones are stored). */
export function toRwandaPhone(input: unknown): string | null {
  let d = String(input || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 9 && d.startsWith('7')) return `+250${d}`;
  if (d.length === 10 && d.startsWith('07')) return `+250${d.slice(1)}`;
  if (d.length === 12 && d.startsWith('2507')) return `+${d}`;
  return null;
}
