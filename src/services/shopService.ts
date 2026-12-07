import apiClient, { type ApiEnvelope, type ApiError } from './apiClient';
import type { Product } from './productsService';
import type { Order, PaymentMethod } from './orderService';

/**
 * Shop Management Service
 * Handles all shop-related API operations
 * Base URL: /api/shops
 *
 * Every function returns the whole API envelope ({ success, data, message, meta }).
 * Types mirror dash-api src/routes/shops.ts and the Shop model in prisma/schema.prisma.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export interface Shop {
  /** UUID. Also the supplier_id of the shop's products. */
  id: string;
  /** Number used in /shops/:id URLs. */
  shop_number: number;
  shopName: string;
  description: string;
  province: string;
  district: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  can_sell: boolean;
  /** Wallet balance (RWF). */
  balance: number;
  created_by: string;
  manager_id: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Included by list, get, create and update. */
  creator?: { full_name: string; email: string };
}

export interface ShopCreate {
  shopName: string;
  description: string;
  province: string;
  district: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
}

export type ShopUpdate = Partial<ShopCreate> & {
  /** Admins only; null or '' removes the manager. */
  manager_id?: string | null;
};

/** A wallet top-up or adjustment (a Transaction row of type "adjustment"). */
export interface ShopWalletTransaction {
  id: string;
  transaction_number: string;
  order_id: string | null;
  service_request_id: string | null;
  payer_id: string;
  payee_id: string;
  amount: number;
  currency: string;
  type: string;
  status: string;
  payment_method: PaymentMethod;
  reference_number: string | null;
  description: string | null;
  fees: number;
  net_amount: number;
  processed_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ShopAnalytics {
  totalProducts: number;
  totalOrders: number;
  totalSales: number;
  totalRevenue: number;
  lowStockProducts: number;
  outOfStockProducts: number;
}

export interface ShopWalletTopup {
  amount: number;
  description?: string;
  payment_method?: PaymentMethod;
}

/** Query params passed straight through (page, limit, status, from, to, search …). */
export type ShopQuery = Record<string, string | number | undefined>;

/** Shop number (or, for update/delete, the id the caller has). */
type ShopRef = number | string;

const SHOP_API_BASE = '/shops';

/**
 * Helper function to retry API calls with exponential backoff
 * @param fn - Async function to retry
 * @param retries - Number of retry attempts (default: 2)
 * @param delay - Initial delay in ms (default: 1000)
 * @returns Result of the function
 */
const retryWithBackoff = async <T>(fn: () => Promise<T>, retries = 2, delay = 1000): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    const status = (error as ApiError).response?.status;
    if (retries === 0 || status === 401 || status === 403) {
      throw error;
    }

    await new Promise(resolve => setTimeout(resolve, delay));
    return retryWithBackoff(fn, retries - 1, delay * 2);
  }
};

/**
 * Create a new shop (Admin only)
 * @param shopData - Shop data
 * @returns Created shop data
 */
export const createShop = async (shopData: ShopCreate): Promise<ApiEnvelope<Shop>> => {
  try {
    const response = await apiClient.post<ApiEnvelope<Shop>>(`${SHOP_API_BASE}/addshop`, shopData);
    return response.data;
  } catch (error) {
    console.error('Error creating shop:', error);
    throw error;
  }
};

/**
 * Get all shops
 * @returns Response with shops data
 */
export const getAllShops = async (): Promise<ApiEnvelope<Shop[]>> => {
  try {

    const response = await retryWithBackoff(async () => {
      return await apiClient.get<ApiEnvelope<Shop[]>>(SHOP_API_BASE);
    });


    // API returns: { success: true, data: [...], message: "Shops retrieved successfully", meta: {...} }
    return response.data;
  } catch (error) {
    const err = error as ApiError;
    console.error('❌ Error fetching shops:', error);
    console.error('❌ Error response:', err.response?.data);
    console.error('❌ Error status:', err.response?.status);
    console.error('❌ Error message:', err.message);

    // Provide more helpful error messages
    if (err.message?.includes('timeout')) {
      throw new Error('Request timeout. The backend server may be starting up. Please try again in a moment.');
    }
    throw error;
  }
};

/**
 * Get single shop by ID
 * @param id - Shop number
 * @returns Shop data
 */
export const getShopById = async (id: ShopRef): Promise<ApiEnvelope<Shop>> => {
  try {
    const response = await apiClient.get<ApiEnvelope<Shop>>(`${SHOP_API_BASE}/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error fetching shop:', error);
    throw error;
  }
};

/**
 * Update shop
 * @param id - Shop ID
 * @param updateData - Updated shop data
 * @returns Updated shop data
 */
export const updateShop = async (id: ShopRef, updateData: ShopUpdate): Promise<ApiEnvelope<Shop>> => {
  try {
    const response = await apiClient.put<ApiEnvelope<Shop>>(`${SHOP_API_BASE}/${id}`, updateData);
    return response.data;
  } catch (error) {
    console.error('Error updating shop:', error);
    throw error;
  }
};

/**
 * Delete shop
 * @param id - Shop ID
 * @returns Deleted shop data
 */
export const deleteShop = async (id: ShopRef): Promise<ApiEnvelope<Shop>> => {
  try {
    const response = await apiClient.delete<ApiEnvelope<Shop>>(`${SHOP_API_BASE}/${id}`);
    return response.data;
  } catch (error) {
    console.error('Error deleting shop:', error);
    throw error;
  }
};

/**
 * Enable or disable a shop's ability to sell (Admin only)
 * @param shopId - Shop number
 * @param canSell - Whether the shop can sell
 * @returns Updated shop data
 */
export const updateShopSellingPermission = async (shopId: ShopRef, canSell: boolean): Promise<ApiEnvelope<Shop>> => {
  try {
    const response = await apiClient.put<ApiEnvelope<Shop>>(`${SHOP_API_BASE}/${shopId}/selling-permission`, { can_sell: canSell });
    return response.data;
  } catch (error) {
    console.error('Error updating shop selling permission:', error);
    throw error;
  }
};

/**
 * Get a shop's products/inventory (Products whose supplier_id equals this shop's id)
 * @param shopNumber - Shop number
 * @param params - Optional query params (page, limit, etc.)
 * @returns Response with inventory data (meta.pagination)
 */
export const getShopInventory = async (shopNumber: ShopRef, params: ShopQuery = {}): Promise<ApiEnvelope<Product[]>> => {
  if (!shopNumber) {
    throw new Error('Shop number is required');
  }
  try {
    const response = await apiClient.get<ApiEnvelope<Product[]>>(`${SHOP_API_BASE}/${shopNumber}/inventory`, { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching shop inventory:', error);
    throw error;
  }
};

/**
 * Get orders containing the shop's products
 * @param shopNumber - Shop number
 * @param params - Optional query params (page, limit, status, from, to, search)
 * @returns Response with orders data (meta.pagination)
 */
export const getShopOrders = async (shopNumber: ShopRef, params: ShopQuery = {}): Promise<ApiEnvelope<Order[]>> => {
  if (!shopNumber) {
    throw new Error('Shop number is required');
  }
  try {
    const response = await apiClient.get<ApiEnvelope<Order[]>>(`${SHOP_API_BASE}/${shopNumber}/orders`, { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching shop orders:', error);
    throw error;
  }
};

/**
 * Get shop analytics summary (totals, revenue, stock levels)
 * @param shopNumber - Shop number
 * @returns Response with analytics data
 */
export const getShopAnalytics = async (shopNumber: ShopRef): Promise<ApiEnvelope<ShopAnalytics>> => {
  if (!shopNumber) {
    throw new Error('Shop number is required');
  }
  try {
    const response = await apiClient.get<ApiEnvelope<ShopAnalytics>>(`${SHOP_API_BASE}/${shopNumber}/analytics`);
    return response.data;
  } catch (error) {
    console.error('Error fetching shop analytics:', error);
    throw error;
  }
};

/**
 * Get a shop's wallet balance and top-up/adjustment transaction history
 * @param shopNumber - Shop number
 * @param params - Optional query params (page, limit, etc.)
 * @returns Response with transactions; meta carries pagination and balance
 */
export const getShopWallet = async (shopNumber: ShopRef, params: ShopQuery = {}): Promise<ApiEnvelope<ShopWalletTransaction[]>> => {
  if (!shopNumber) {
    throw new Error('Shop number is required');
  }
  try {
    const response = await apiClient.get<ApiEnvelope<ShopWalletTransaction[]>>(`${SHOP_API_BASE}/${shopNumber}/wallet`, { params });
    return response.data;
  } catch (error) {
    console.error('Error fetching shop wallet:', error);
    throw error;
  }
};

/**
 * Add balance to a shop's wallet (Admin only)
 * @param shopNumber - Shop number
 * @param topupData - { amount, description, payment_method }
 * @returns Response with the updated shop and the transaction
 */
export const topUpShopWallet = async (
  shopNumber: ShopRef,
  topupData: ShopWalletTopup
): Promise<ApiEnvelope<{ shop: Shop; transaction: ShopWalletTransaction }>> => {
  if (!shopNumber) {
    throw new Error('Shop number is required');
  }
  if (!topupData || typeof topupData !== 'object') {
    throw new Error('Valid top-up data is required');
  }
  if (topupData.amount === undefined || topupData.amount === null || Number(topupData.amount) <= 0) {
    throw new Error('A valid top-up amount is required');
  }
  try {
    const response = await apiClient.post<ApiEnvelope<{ shop: Shop; transaction: ShopWalletTransaction }>>(
      `${SHOP_API_BASE}/${shopNumber}/wallet/topup`,
      topupData
    );
    return response.data;
  } catch (error) {
    console.error('Error topping up shop wallet:', error);
    throw error;
  }
};

/** A shop row for the CSV export: callers copy created_at into createdAt. */
export type ShopExportRow = Pick<Shop, 'id' | 'shopName' | 'description' | 'province' | 'district' | 'ownerName' | 'ownerEmail' | 'ownerPhone'> & {
  createdAt: string;
};

/** One CSV cell: quoted when it holds a comma, quote or newline (RFC 4180); formulas defused. */
export const csvCell = (v: unknown): string => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The shops as CSV text (header row first). */
export const shopsToCsv = (shops: ShopExportRow[]): string =>
  [
    ['ID', 'Shop Name', 'Description', 'Province', 'District', 'Owner Name', 'Owner Email', 'Owner Phone', 'Created At'].join(','),
    ...shops.map((shop) =>
      [
        shop.id,
        shop.shopName,
        shop.description,
        shop.province,
        shop.district,
        shop.ownerName,
        shop.ownerEmail,
        shop.ownerPhone,
        shop.createdAt ? new Date(shop.createdAt).toLocaleDateString() : '',
      ].map(csvCell).join(',')
    ),
  ].join('\n');

/**
 * Download the shops as a CSV file.
 * @param shops - Shops data to export
 */
export const exportShopsToExcel = (shops: ShopExportRow[]): void => {
  const csvContent = shopsToCsv(shops);

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `shops_${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  window.URL.revokeObjectURL(url);
};
