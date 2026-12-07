import { useState, type ChangeEvent, type FormEvent } from 'react';
import { createShop, updateShop, type Shop, type ShopCreate } from '../../services/shopService';
import type { ApiError } from '../../services/apiClient';
import { RWANDA_PROVINCES, RWANDA_DISTRICTS } from '../../utils/rwanda';
import { useToast } from '../Ui/Toast';
import { Dialog, Button, Field, inputClass, textareaClass } from '../Ui/kit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s\-()]{10,15}$/;
const EMPTY: ShopCreate = { shopName: '', description: '', province: '', district: '', ownerName: '', ownerEmail: '', ownerPhone: '' };

/**
 * Create or edit a shop in a dialog. Pass `shop` to edit an existing one.
 * Calls onSuccess(savedShop) after the API confirms the save.
 */
type ShopField = keyof ShopCreate;

export interface AddShopFormProps {
  /** The shop to edit; omit to create one. */
  shop?: Shop | null;
  onClose?: () => void;
  onSuccess?: (shop: Shop) => void;
}

export default function AddShopForm({ shop, onClose, onSuccess }: AddShopFormProps) {
  const toast = useToast();
  const editing = Boolean(shop);
  const [form, setForm] = useState<ShopCreate>(() => (shop ? (Object.fromEntries((Object.keys(EMPTY) as ShopField[]).map((k) => [k, shop[k] ?? ''])) as unknown as ShopCreate) : EMPTY));
  const [errors, setErrors] = useState<Partial<Record<ShopField, string>>>({});
  const [saving, setSaving] = useState(false);

  // Legacy rows may store a province name outside the canonical list; keep it selectable.
  const provinces = form.province && !RWANDA_PROVINCES.includes(form.province) ? [form.province, ...RWANDA_PROVINCES] : RWANDA_PROVINCES;
  const districts = RWANDA_DISTRICTS[form.province] || (form.district ? [form.district] : []);

  const set = (k: ShopField) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [k]: value, ...(k === 'province' ? { district: '' } : {}) }));
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const validate = () => {
    const er: Partial<Record<ShopField, string>> = {};
    if (form.shopName.trim().length < 2) er.shopName = 'At least 2 characters';
    if (!form.description.trim()) er.description = 'Required';
    if (!form.province) er.province = 'Required';
    if (!form.district) er.district = 'Required';
    if (form.ownerName.trim().length < 2) er.ownerName = 'At least 2 characters';
    if (!EMAIL_RE.test(form.ownerEmail.trim())) er.ownerEmail = 'Enter a valid email';
    if (!PHONE_RE.test(form.ownerPhone.trim())) er.ownerPhone = '10–15 digits, e.g. +250788123456';
    setErrors(er);
    return Object.keys(er).length === 0;
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as ShopCreate;
      const res = shop ? await updateShop(shop.shop_number, payload) : await createShop(payload);
      toast.success(editing ? 'Shop updated' : `Shop "${payload.shopName}" created`);
      // Falls back to the body itself in case it arrives without the { data } envelope.
      onSuccess?.(res?.data || (res as unknown as Shop));
    } catch (error) {
      const err = error as ApiError;
      // express-validator errors carry { msg }.
      const first = err?.response?.data?.errors?.[0] as { msg?: string } | string | undefined;
      toast.error((typeof first === 'object' ? first?.msg : undefined) || err?.response?.data?.message || err.message || 'Failed to save shop');
    } finally {
      setSaving(false);
    }
  };

  const err = (k: ShopField) => errors[k] && <span className="mt-1 block text-xs text-rose-600">{errors[k]}</span>;

  return (
    <Dialog
      title={shop ? `Edit ${shop.shopName}` : 'Add shop'}
      size="lg"
      onClose={() => !saving && onClose?.()}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="shop-form" loading={saving}>{editing ? 'Save changes' : 'Create shop'}</Button>
        </>
      )}
    >
      <form id="shop-form" noValidate onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Shop name" required className="sm:col-span-2">
          <input className={inputClass} value={form.shopName} onChange={set('shopName')} maxLength={200} />{err('shopName')}
        </Field>
        <Field label="Description" required className="sm:col-span-2">
          <textarea className={textareaClass} value={form.description} onChange={set('description')} maxLength={1000} />{err('description')}
        </Field>
        <Field label="Province" required>
          <select className={inputClass} value={form.province} onChange={set('province')}>
            <option value="">Select…</option>
            {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>{err('province')}
        </Field>
        <Field label="District" required>
          <select className={inputClass} value={form.district} onChange={set('district')} disabled={!form.province}>
            <option value="">{form.province ? 'Select…' : 'Choose a province first'}</option>
            {districts.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>{err('district')}
        </Field>
        <Field label="Owner name" required>
          <input className={inputClass} value={form.ownerName} onChange={set('ownerName')} />{err('ownerName')}
        </Field>
        <Field label="Owner phone" required>
          <input className={inputClass} type="tel" placeholder="+250788123456" value={form.ownerPhone} onChange={set('ownerPhone')} />{err('ownerPhone')}
        </Field>
        <Field label="Owner email" required className="sm:col-span-2">
          <input className={inputClass} type="email" value={form.ownerEmail} onChange={set('ownerEmail')} />{err('ownerEmail')}
        </Field>
      </form>
    </Dialog>
  );
}
