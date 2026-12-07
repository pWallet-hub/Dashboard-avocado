import type { Tone } from '../../../components/Ui/kit';
import type { ProductCategory, ProductStatus, ProductUnit } from '../../../services/productsService';

/** The parts of a thrown error (usually an axios ApiError) this page reads a message from. */
interface ErrorLike {
  message?: string;
  response?: { data?: { message?: string; errors?: { msg?: string }[] } };
}

export const errMsg = (e: unknown, fallback: string): string => {
  const err = e as ErrorLike | null | undefined;
  return err?.response?.data?.errors?.[0]?.msg || err?.response?.data?.message || err?.message || fallback;
};

export const rwf = (n: unknown): string => `${Math.round(Number(n) || 0).toLocaleString()} RWF`;

export const fmtDate = (v: string | number | Date | null | undefined, withTime = false): string => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return withTime ? d.toLocaleString() : d.toLocaleDateString();
};

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

export type PaymentMethod = 'cash' | 'mobile_money' | 'bank_transfer' | 'credit_card' | 'debit_card' | 'check';

export const PAYMENT_METHODS: Option<PaymentMethod>[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'credit_card', label: 'Credit card' },
  { value: 'debit_card', label: 'Debit card' },
  { value: 'check', label: 'Cheque' },
];

// Categories the API accepts when creating a product (validateProductCreation).
export const CREATE_CATEGORIES: Option<ProductCategory>[] = [
  { value: 'irrigation', label: 'Irrigation' },
  { value: 'harvesting', label: 'Harvesting' },
  { value: 'containers', label: 'Containers' },
  { value: 'pest-management', label: 'Pest management' },
];

// Every category that can exist in the database (for filtering/display).
export const ALL_CATEGORIES: Option<ProductCategory>[] = [
  ...CREATE_CATEGORIES,
  { value: 'seeds', label: 'Seeds' },
  { value: 'fertilizers', label: 'Fertilizers' },
  { value: 'tools', label: 'Tools' },
  { value: 'protection', label: 'Protection' },
  { value: 'produce', label: 'Produce' },
];

export const categoryLabel = (c: string | null | undefined): string => ALL_CATEGORIES.find((x) => x.value === c)?.label || c || '—';

export const UNITS: ProductUnit[] = ['piece', 'kg', 'g', 'ton', 'liter', 'ml', 'box', 'bag', 'bottle', 'can', 'packet', 'dozen', 'lb', 'oz', 'gallon'];

export const PRODUCT_STATUSES: Option<ProductStatus>[] = [
  { value: 'available', label: 'Available' },
  { value: 'out_of_stock', label: 'Out of stock' },
  { value: 'discontinued', label: 'Discontinued' },
];

export const productStatusTone: Record<ProductStatus, Tone> = { available: 'brand', out_of_stock: 'amber', discontinued: 'slate' };
