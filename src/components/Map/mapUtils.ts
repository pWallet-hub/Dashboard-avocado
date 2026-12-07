import type { FarmStatus } from '../../services/farmsService';

export const STATUS_COLORS: Record<FarmStatus, string> = {
  producing: '#15803d',
  harvesting: '#16a34a',
  growing: '#2563eb',
  planted: '#0891b2',
  preparing: '#a16207',
  dormant: '#64748b',
};

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape text before putting it into Leaflet tooltip/popup HTML. */
export const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
