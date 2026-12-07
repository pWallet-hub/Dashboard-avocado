/* eslint-disable react-refresh/only-export-components */
/**
 * Shared helpers for the shop-manager pages: resolving the manager's own shop,
 * paging through shop-scoped lists, formatting and status badges.
 */
import { Fragment, useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Store } from 'lucide-react';
import { getAllShops, getShopInventory, getShopOrders, type Shop, type ShopQuery } from '../../services/shopService';
import type { Product, PaginationMeta } from '../../services/productsService';
import type { Order, OrderItem, OrderStatus, PaymentMethod, PaymentStatus } from '../../services/orderService';
import type { ApiEnvelope, ApiError } from '../../services/apiClient';
import { Badge, Card, EmptyState, ErrorState, Spinner, type Tone } from '../../components/Ui/kit';

/** Anything a number can be read from (API numbers, form strings, missing values). */
type NumLike = number | string | null | undefined;
/** Anything a date can be built from. */
type DateLike = string | number | Date | null | undefined;

export const rwf = (n: NumLike): string => `${Math.round(Number(n) || 0).toLocaleString()} RWF`;
export const num = (n: NumLike): string => Number(n || 0).toLocaleString();
export const fmtDate = (d: DateLike): string => (d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
export const fmtDateTime = (d: DateLike): string =>
  d ? new Date(d).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const humanize = (s: string | null | undefined): string => (s ? String(s).replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—');
export const errMsg = (e: unknown, fallback = 'Something went wrong'): string => {
  // apiClient builds the message from the API response (field errors included).
  const err = e as ApiError | null | undefined;
  return err?.message || fallback;
};

export const PRODUCT_CATEGORIES: string[] = ['seeds', 'fertilizers', 'pest_management', 'tools', 'irrigation', 'harvesting', 'containers', 'protection', 'produce'];
export const PRODUCT_UNITS: string[] = ['kg', 'g', 'ton', 'liter', 'ml', 'piece', 'dozen', 'box', 'bag', 'bottle', 'can', 'packet'];
/** API returns pest management as either `pest_management` (inventory) or `pest-management` (products). */
export const normCategory = (c: string): string => (c === 'pest-management' ? 'pest_management' : c);

export const ORDER_STATUSES: OrderStatus[] = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'];
export const OPEN_ORDER_STATUSES: OrderStatus[] = ['pending', 'confirmed', 'processing', 'shipped'];
export const PAYMENT_STATUSES: PaymentStatus[] = ['pending', 'paid', 'failed', 'refunded'];
export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'mobile_money', 'bank_transfer', 'credit_card', 'debit_card', 'check'];

const ORDER_TONE: Record<string, Tone> = { pending: 'amber', confirmed: 'blue', processing: 'blue', shipped: 'blue', delivered: 'brand', cancelled: 'rose', returned: 'rose' };
const PAYMENT_TONE: Record<string, Tone> = { pending: 'amber', paid: 'brand', failed: 'rose', refunded: 'slate' };
export const OrderStatusBadge = ({ status }: { status: string | null | undefined }) => <Badge tone={ORDER_TONE[status ?? ''] || 'slate'}>{humanize(status)}</Badge>;
export const PaymentBadge = ({ status }: { status: string | null | undefined }) => <Badge tone={PAYMENT_TONE[status ?? ''] || 'slate'}>{humanize(status)}</Badge>;

/** Low-stock rule shared by every page: at or under the product's own minimum (default 10), but not empty. */
/** The product fields the stock rules read. */
export type StockFields = Partial<Pick<Product, 'status' | 'min_stock'>> & { quantity?: NumLike };

export const minStockOf = (p: StockFields | null | undefined): number => (p?.min_stock ?? 10);
export const isActiveProduct = (p: StockFields | null | undefined): boolean => p?.status !== 'discontinued';
export const isOutOfStock = (p: StockFields | null | undefined): boolean => isActiveProduct(p) && Number(p?.quantity || 0) <= 0;
export const isLowStock = (p: StockFields | null | undefined): boolean => isActiveProduct(p) && Number(p?.quantity || 0) > 0 && Number(p?.quantity) <= minStockOf(p);

export const StockBadge = ({ product }: { product: StockFields | null | undefined }) => {
  if (!isActiveProduct(product)) return <Badge tone="slate">Discontinued</Badge>;
  if (isOutOfStock(product)) return <Badge tone="rose">Out of stock</Badge>;
  if (isLowStock(product)) return <Badge tone="amber">Low stock</Badge>;
  return <Badge tone="brand">In stock</Badge>;
};

/** First image URL of a product, or null. Upload URLs are absolute (…/api/files/public/…). */
export const productImage = (p: Pick<Product, 'images'> | null | undefined): string | null => (Array.isArray(p?.images) && p.images.find(Boolean)) || null;

/** Shop-share of an order: sum of line totals for items that belong to this shop. */
type OrderWithItems = { items?: OrderItem[] | null } | null | undefined;

export const shopItems = (order: OrderWithItems, productIds?: Set<string> | null): OrderItem[] =>
  (order?.items || []).filter((it) => !productIds || productIds.has(it.product_id));
export const shopOrderTotal = (order: OrderWithItems, productIds?: Set<string> | null): number => shopItems(order, productIds).reduce((s, it) => s + Number(it.total_price || 0), 0);

/** Walk every page of a paginated shopService list (limit 100) and return all rows. */
async function fetchAllPages<T>(fetchPage: (params: ShopQuery) => Promise<ApiEnvelope<T[]>>, maxPages = 20): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const res = await fetchPage({ page, limit: 100 });
    const data = Array.isArray(res?.data) ? res.data : [];
    rows.push(...data);
    if (!(res?.meta?.pagination as Partial<PaginationMeta> | undefined)?.hasNext) break;
  }
  return rows;
}
export const fetchAllShopProducts = (shopNumber: number | string): Promise<Product[]> => fetchAllPages((p) => getShopInventory(shopNumber, p));
export const fetchAllShopOrders = (shopNumber: number | string): Promise<Order[]> => fetchAllPages((p) => getShopOrders(shopNumber, p));

/**
 * Resolves the shop managed by the logged-in shop manager.
 * Returns { shop, loading, error, reload }. shop is null when no shop is linked.
 */
export interface MyShopState {
  shop: Shop | null;
  setShop: Dispatch<SetStateAction<Shop | null>>;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export function useMyShop(): MyShopState {
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAllShops();
      setShop(Array.isArray(res?.data) && res.data.length ? res.data[0] : null);
    } catch (e) {
      setError(errMsg(e, 'Could not load your shop'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { shop, setShop, loading, error, reload };
}

/** Renders loading / error / "no shop" states; returns null when the shop is ready. */
interface ShopGateProps {
  state: Pick<MyShopState, 'shop' | 'loading' | 'error' | 'reload'>;
  bare?: boolean;
}

export const ShopGate = ({ state, bare = false }: ShopGateProps) => {
  const Wrap = bare ? Fragment : Card;
  if (state.loading) return <Wrap><Spinner label="Loading your shop…" /></Wrap>;
  if (state.error) return <Wrap><ErrorState message={state.error} onRetry={state.reload} /></Wrap>;
  if (!state.shop)
    return (
      <Wrap>
        <EmptyState
          icon={Store}
          title="No shop linked to your account"
          description="Your account is not set as the manager of any shop yet. Ask an administrator to assign you to a shop."
        />
      </Wrap>
    );
  return null;
};
