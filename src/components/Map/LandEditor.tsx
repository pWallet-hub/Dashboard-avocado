import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, CheckCircle2, AlertTriangle, Save, Search, ShieldCheck, ExternalLink } from 'lucide-react';
import ParcelEditor, { type LatLngPoint } from './ParcelEditor';
import { ringToGeoJson, geoJsonToRing, areaSqm } from './parcelGeometry';
import { Button, Field, inputClass, Badge, Spinner, ErrorState } from '../Ui/kit';
import { useToast } from '../Ui/useToast';
import {
  getFarmLand, saveFarmLand, verifyFarmLand, checkUpi, looksLikeUpi, formatArea, RWASIS_PORTAL_URL,
  type FarmLand, type FarmLandInput, type LatLngRing, type SavedFarmLand, type UpiCheck, type VerifiedFarmLand,
} from '../../services/landService';

interface GeoValue {
  point: LatLngPoint | null;
  ring: LatLngRing;
}

/** A finished check, or the error it failed with. */
type UpiCheckState = (UpiCheck & { error?: undefined }) | { error: string };
const checkFailed = (c: UpiCheckState): c is { error: string } => Boolean(c.error);

export interface LandEditorProps {
  farmId: string;
  /** Staff: show "Mark verified". */
  canVerify?: boolean;
  /** Called with the saved (or verified) land record. */
  onSaved?: (land: SavedFarmLand | VerifiedFarmLand) => void;
  mapHeight?: number | string;
}

const LAND_USES = ['Agriculture', 'Agroforestry', 'Residential & agriculture', 'Forestry', 'Other'];
const TENURES = ['Freehold (owned)', 'Emphyteutic lease', 'Rented / leased', 'Family / customary', 'Cooperative', 'Other'];

/**
 * Edit a farm's land parcel: UPI (checked against its province/district codes and
 * the land registry when connected), land use, tenure, GPS point and boundary.
 * Staff (`canVerify`) can stamp the record as verified after a field visit.
 */
export default function LandEditor({ farmId, canVerify = false, onSaved, mapHeight = 420 }: LandEditorProps) {
  const toast = useToast();
  const [land, setLand] = useState<FarmLand | null>(null);
  const [form, setForm] = useState({ upi: '', land_use: '', land_tenure: '' });
  const [geo, setGeo] = useState<GeoValue>({ point: null, ring: [] });
  const [upiCheck, setUpiCheck] = useState<UpiCheckState | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const l = await getFarmLand(farmId);
      setLand(l);
      setForm({ upi: l.upi || '', land_use: l.land_use || '', land_tenure: l.land_tenure || '' });
      // latitude and longitude are saved together, so longitude is set whenever latitude is.
      setGeo({ point: l.latitude != null ? { lat: l.latitude, lng: l.longitude as number } : null, ring: geoJsonToRing(l.parcel_boundary) });
      setUpiCheck(null);
      setWarnings((l.checks || []).filter((c) => c.code !== 'not_on_map').map((c) => c.message));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [farmId]);

  /** RwaSIS has no link-by-UPI: copy the UPI so it can be pasted in its search box. */
  const openRwasis = async () => {
    const upi = form.upi.trim();
    if (upi) {
      try {
        await navigator.clipboard?.writeText(upi);
        toast.success(`UPI ${upi} copied — paste it in the RwaSIS search, then trace the parcel here`);
      } catch {
        toast.info(`Search for UPI ${upi} on RwaSIS, then trace the parcel here`);
      }
    }
    window.open(RWASIS_PORTAL_URL, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    setLand(null);
    load();
  }, [load]);

  const runUpiCheck = async () => {
    setChecking(true);
    setUpiCheck(null);
    try {
      setUpiCheck(await checkUpi(form.upi));
    } catch (e) {
      setUpiCheck({ error: (e as Error).message });
    } finally {
      setChecking(false);
    }
  };

  const save = async () => {
    if (form.upi && !looksLikeUpi(form.upi)) {
      toast.error('UPI format: province/district/sector/cell/parcel, e.g. 5/01/02/03/1234');
      return;
    }
    if (geo.ring.length > 0 && geo.ring.length < 3) {
      toast.error('A boundary needs at least 3 corners (or clear it)');
      return;
    }
    setSaving(true);
    try {
      const payload: FarmLandInput = {
        upi: form.upi.trim() || null,
        land_use: form.land_use || null,
        land_tenure: form.land_tenure || null,
        parcel_boundary: ringToGeoJson(geo.ring),
      };
      if (geo.point) {
        payload.latitude = geo.point.lat;
        payload.longitude = geo.point.lng;
      }
      const saved = await saveFarmLand(farmId, payload);
      setLand(saved);
      setWarnings(saved.warnings || []);
      toast.success('Land details saved');
      onSaved?.(saved);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const verify = async () => {
    setVerifying(true);
    try {
      const v = await verifyFarmLand(farmId);
      setLand(v);
      toast.success(v.registry_status === 'disabled' ? 'Marked as verified (field check)' : 'Verified against the land registry');
      onSaved?.(v);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setVerifying(false);
    }
  };

  if (loadError) return <ErrorState title="Could not load the land details" message={loadError} onRetry={load} />;
  if (!land) return <Spinner label="Loading land details…" />;

  const drawnArea = areaSqm(geo.ring);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {land.land_verified_at ? (
          <Badge tone="brand"><BadgeCheck className="mr-1 h-3.5 w-3.5" />Verified {new Date(land.land_verified_at).toLocaleDateString()}</Badge>
        ) : (
          <Badge tone="amber">Not verified yet</Badge>
        )}
        {land.land_source && <Badge>Source: {land.land_source}</Badge>}
        {land.parcel_area_sqm ? <Badge tone="blue">Parcel {formatArea(land.parcel_area_sqm)}</Badge> : null}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field label="UPI (land title number)" hint="From the land title / Irembo, e.g. 5/01/02/03/1234">
          <div className="flex gap-2">
            <input
              className={`${inputClass} font-mono`}
              value={form.upi}
              placeholder="5/01/02/03/1234"
              onChange={(e) => { setForm({ ...form, upi: e.target.value }); setUpiCheck(null); }}
            />
            <Button variant="secondary" icon={Search} loading={checking} disabled={!form.upi} onClick={runUpiCheck} aria-label="Check UPI">
              Check
            </Button>
          </div>
          <button type="button" onClick={openRwasis} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
            <ExternalLink className="h-3.5 w-3.5" /> See this parcel on RwaSIS{form.upi ? ' (UPI is copied)' : ''}
          </button>
        </Field>
        <Field label="Land use">
          <select className={inputClass} value={form.land_use} onChange={(e) => setForm({ ...form, land_use: e.target.value })}>
            <option value="">—</option>
            {LAND_USES.map((u) => <option key={u}>{u}</option>)}
          </select>
        </Field>
        <Field label="Tenure">
          <select className={inputClass} value={form.land_tenure} onChange={(e) => setForm({ ...form, land_tenure: e.target.value })}>
            <option value="">—</option>
            {TENURES.map((u) => <option key={u}>{u}</option>)}
          </select>
        </Field>
      </div>

      {upiCheck && (
        <div className={`rounded-xl p-3 text-sm ${upiCheck.error ? 'bg-rose-50 text-rose-700' : 'bg-slate-50 text-slate-700'}`}>
          {checkFailed(upiCheck) ? (
            upiCheck.error
          ) : (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 font-medium text-brand-700">
                <CheckCircle2 className="h-4 w-4" /> Valid UPI {upiCheck.parsed.normalized} — {upiCheck.parsed.district}, {upiCheck.parsed.province}{' '}
                (sector code {upiCheck.parsed.sector_code}, cell code {upiCheck.parsed.cell_code}, parcel {upiCheck.parsed.parcel_number})
              </p>
              {upiCheck.in_use_by?.some((f) => f.id !== farmId && !(f as { own?: boolean }).own) && (
                <p className="flex items-center gap-1.5 text-amber-700"><AlertTriangle className="h-4 w-4" /> Already registered to another farm in the system.</p>
              )}
              <p className="text-xs text-slate-500">
                {upiCheck.registry.status === 'disabled' && 'Checked by format and location codes. To get the exact shape, open the parcel on RwaSIS and trace it on the map below.'}
                {upiCheck.registry.status === 'found' && `Land registry: ${formatArea(upiCheck.registry.parcel.area_sqm)} · ${upiCheck.registry.parcel.land_use || 'use n/a'}`}
                {upiCheck.registry.status === 'not_found' && 'Not found in the land registry.'}
                {upiCheck.registry.status === 'error' && upiCheck.registry.message}
              </p>
            </div>
          )}
        </div>
      )}

      <ParcelEditor value={geo} onChange={setGeo} height={mapHeight} />

      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          {warnings.map((w) => <li key={w} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}</li>)}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {geo.point ? `Point: ${geo.point.lat.toFixed(6)}, ${geo.point.lng.toFixed(6)}` : 'No GPS point yet'}
          {geo.ring.length >= 3 && ` · Boundary: ${geo.ring.length} corners, ≈ ${(drawnArea / 10000).toFixed(3)} ha`}
        </p>
        <div className="flex gap-2">
          {canVerify && (
            <Button variant="secondary" icon={ShieldCheck} loading={verifying} onClick={verify}>
              Mark verified
            </Button>
          )}
          <Button icon={Save} loading={saving} onClick={save}>Save land details</Button>
        </div>
      </div>
    </div>
  );
}
