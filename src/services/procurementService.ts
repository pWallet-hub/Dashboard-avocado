import apiClient, { extractData, type ApiError } from './apiClient';

/**
 * Procurement: purchase orders and goods receipts (dash-api /api/procurement).
 * Types mirror dash-api src/routes/procurement.ts and the PurchaseOrder /
 * GoodsReceipt models in prisma/schema.prisma.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type PurchaseOrderStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'ordered'
  | 'partially_received'
  | 'fully_received'
  | 'cancelled';

/** The supplier row included with a purchase order (only the fields this app reads are listed). */
export interface PurchaseOrderSupplier {
  id: string;
  name: string;
  category: string;
  contact_person: string;
  email: string;
  phone: string;
  status: string;
  is_shop_supplier: boolean;
}

export interface PurchaseOrderItem {
  id: string;
  purchase_order_id: string;
  product_name: string;
  product_id: string | null;
  quantity_ordered: number;
  unit_price: number;
  total_price: number;
  quantity_received: number;
  created_at: Timestamp;
}

export interface GoodsReceiptItem {
  id: string;
  goods_receipt_id: string;
  product_name: string;
  product_id: string | null;
  quantity: number;
  unit_price: number;
  notes: string | null;
  created_at: Timestamp;
}

export interface GoodsReceipt {
  id: string;
  receipt_number: string;
  purchase_order_id: string;
  received_date: Timestamp;
  received_by: string | null;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  items: GoodsReceiptItem[];
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  supplier_id: string;
  /** Shop the goods are for; null = platform purchase. */
  shop_id: string | null;
  status: PurchaseOrderStatus;
  order_date: Timestamp;
  expected_date: Timestamp | null;
  received_date: Timestamp | null;
  total_amount: number;
  notes: string | null;
  created_by: string | null;
  approved_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  supplier: PurchaseOrderSupplier;
  /** Not included in the list. */
  items?: PurchaseOrderItem[];
  /** Only included by getPurchaseOrder. */
  receipts?: GoodsReceipt[];
}

export interface PurchaseOrderPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
}

export interface PurchaseOrderQuery {
  page?: number;
  limit?: number;
  status?: string;
  supplier_id?: string;
}

export interface PurchaseOrderCreate {
  supplier_id: string;
  items: Array<{ product_name: string; product_id?: string; quantity_ordered: number; unit_price: number }>;
  expected_date?: string;
  notes?: string;
  /** Admins only; shop managers always buy for their own shop. */
  shop_id?: string | null;
}

export interface PurchaseOrderUpdate {
  expected_date?: string;
  notes?: string | null;
}

export interface GoodsReceiptCreate {
  items: Array<{ product_name: string; product_id?: string; quantity: number; unit_price: number; notes?: string }>;
  notes?: string;
}

type QueryParams = Record<string, string | number>;

/** meta.pagination as sent by the API (fields read defensively). */
interface PageMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
}

const failMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// List purchase orders with supplier details, paginated (admin/shop_manager)
export async function listPurchaseOrders(
  options: PurchaseOrderQuery = {}
): Promise<{ data: PurchaseOrder[]; pagination: PurchaseOrderPagination }> {
  try {
    const params: QueryParams = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;
    if (options.supplier_id) params.supplier_id = options.supplier_id;

    const response = await apiClient.get('/procurement', { params });
    const rows: PurchaseOrder[] = Array.isArray(response.data?.data) ? response.data.data : [];
    const meta: PageMeta = response.data?.meta?.pagination || {};
    return {
      data: rows,
      pagination: {
        currentPage: meta.page || options.page || 1,
        totalPages: meta.totalPages || 1,
        totalItems: meta.total ?? rows.length,
        itemsPerPage: meta.limit || options.limit || 20,
      },
    };
  } catch (error) {
    console.error('Error in listPurchaseOrders:', error);
    throw new Error(failMessage(error, 'Failed to load purchase orders'));
  }
}

// Create a draft purchase order with line items (admin/shop_manager)
export async function createPurchaseOrder(poData: PurchaseOrderCreate): Promise<PurchaseOrder> {
  try {
    if (!poData || typeof poData !== 'object') {
      throw new Error('Purchase order data is required');
    }

    if (!poData.supplier_id) {
      throw new Error('Supplier is required');
    }

    if (!poData.items || !Array.isArray(poData.items) || poData.items.length === 0) {
      throw new Error('At least one line item is required');
    }

    for (const item of poData.items) {
      if (!item.product_name) {
        throw new Error('Each item requires a product name');
      }
      if (item.quantity_ordered === undefined || item.quantity_ordered === null || item.quantity_ordered <= 0) {
        throw new Error('Each item requires a valid ordered quantity');
      }
      if (item.unit_price === undefined || item.unit_price === null || item.unit_price < 0) {
        throw new Error('Each item requires a valid unit price');
      }
    }

    const response = await apiClient.post('/procurement', poData);
    return extractData<PurchaseOrder>(response);
  } catch (error) {
    console.error('Error in createPurchaseOrder:', error);
    throw new Error(failMessage(error, 'Failed to create purchase order'));
  }
}

// Get a purchase order with items, supplier, and goods receipts (admin/shop_manager)
export async function getPurchaseOrder(poId: string): Promise<PurchaseOrder> {
  try {
    if (!poId) {
      throw new Error('Purchase order ID is required');
    }

    const response = await apiClient.get(`/procurement/${poId}`);
    const extractedData = extractData<(PurchaseOrder & { data?: PurchaseOrder }) | null>(response);

    if (extractedData && extractedData.data) {
      return extractedData.data;
    } else if (extractedData && typeof extractedData === 'object') {
      return extractedData;
    } else {
      throw new Error('Invalid purchase order data received');
    }
  } catch (error) {
    console.error('Error in getPurchaseOrder:', error);
    throw new Error(failMessage(error, 'Failed to get purchase order'));
  }
}

// Update a purchase order — only allowed while status is draft (admin/shop_manager)
export async function updatePurchaseOrder(poId: string, poData: PurchaseOrderUpdate): Promise<PurchaseOrder> {
  try {
    if (!poId) {
      throw new Error('Purchase order ID is required');
    }

    if (!poData || typeof poData !== 'object') {
      throw new Error('Valid purchase order data is required');
    }

    const response = await apiClient.put(`/procurement/${poId}`, poData);
    return extractData<PurchaseOrder>(response);
  } catch (error) {
    console.error('Error in updatePurchaseOrder:', error);
    throw new Error(failMessage(error, 'Failed to update purchase order'));
  }
}

// Submit a draft purchase order for approval: draft -> submitted (admin/shop_manager)
export async function submitPurchaseOrder(poId: string): Promise<PurchaseOrder> {
  try {
    if (!poId) {
      throw new Error('Purchase order ID is required');
    }

    const response = await apiClient.put(`/procurement/${poId}/submit`);
    return extractData<PurchaseOrder>(response);
  } catch (error) {
    console.error('Error in submitPurchaseOrder:', error);
    throw new Error(failMessage(error, 'Failed to submit purchase order'));
  }
}

// Approve a submitted purchase order: submitted -> approved (admin only)
export async function approvePurchaseOrder(poId: string): Promise<PurchaseOrder> {
  try {
    if (!poId) {
      throw new Error('Purchase order ID is required');
    }

    const response = await apiClient.put(`/procurement/${poId}/approve`);
    return extractData<PurchaseOrder>(response);
  } catch (error) {
    console.error('Error in approvePurchaseOrder:', error);
    throw new Error(failMessage(error, 'Failed to approve purchase order'));
  }
}

// Cancel a purchase order (admin only). Cannot cancel once fully received.
export async function cancelPurchaseOrder(poId: string): Promise<PurchaseOrder> {
  try {
    if (!poId) {
      throw new Error('Purchase order ID is required');
    }

    const response = await apiClient.put(`/procurement/${poId}/cancel`);
    return extractData<PurchaseOrder>(response);
  } catch (error) {
    console.error('Error in cancelPurchaseOrder:', error);
    throw new Error(failMessage(error, 'Failed to cancel purchase order'));
  }
}

// List goods receipts recorded against a purchase order (admin/shop_manager)
export async function listGoodsReceipts(poId: string): Promise<GoodsReceipt[]> {
  try {
    if (!poId) {
      throw new Error('Purchase order ID is required');
    }

    const response = await apiClient.get(`/procurement/${poId}/receipts`);
    const extractedData = extractData<GoodsReceipt[] | { data?: unknown } | null>(response);

    if (Array.isArray(extractedData)) {
      return extractedData;
    } else if (extractedData && Array.isArray(extractedData.data)) {
      return extractedData.data as GoodsReceipt[];
    }
    return [];
  } catch (error) {
    console.error('Error in listGoodsReceipts:', error);
    throw new Error(failMessage(error, 'Failed to load goods receipts'));
  }
}

// Record a goods receipt against a purchase order and increment product stock (admin/shop_manager)
export async function receiveGoods(poId: string, receiptData: GoodsReceiptCreate): Promise<GoodsReceipt> {
  try {
    if (!poId) {
      throw new Error('Purchase order ID is required');
    }

    if (!receiptData || typeof receiptData !== 'object') {
      throw new Error('Receipt data is required');
    }

    if (!receiptData.items || !Array.isArray(receiptData.items) || receiptData.items.length === 0) {
      throw new Error('At least one received item is required');
    }

    for (const item of receiptData.items) {
      if (!item.product_name) {
        throw new Error('Each received item requires a product name');
      }
      if (item.quantity === undefined || item.quantity === null || item.quantity <= 0) {
        throw new Error('Each received item requires a valid quantity');
      }
      if (item.unit_price === undefined || item.unit_price === null || item.unit_price < 0) {
        throw new Error('Each received item requires a valid unit price');
      }
    }

    const response = await apiClient.post(`/procurement/${poId}/receive`, receiptData);
    return extractData<GoodsReceipt>(response);
  } catch (error) {
    console.error('Error in receiveGoods:', error);
    throw new Error(failMessage(error, 'Failed to record goods receipt'));
  }
}
