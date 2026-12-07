import apiClient, { extractData, type ApiError } from './apiClient';

/**
 * Orders (dash-api /api/orders). Types mirror dash-api src/routes/orders.ts,
 * src/utils/commerce.ts and the Order / OrderItem models in prisma/schema.prisma.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'returned';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type PaymentMethod = 'cash' | 'mobile_money' | 'bank_transfer' | 'credit_card' | 'debit_card' | 'check';

/** Stored as JSON on the order. Cart checkouts with a plain-text address also fill district. */
export interface ShippingAddress {
  full_name: string;
  phone: string;
  street_address: string;
  city: string;
  province: string;
  country: string;
  district?: string;
  postal_code?: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  total_price: number;
}

export interface Order {
  id: string;
  order_number: string;
  customer_id: string;
  subtotal: number;
  tax_amount: number;
  shipping_cost: number;
  discount_amount: number;
  total_amount: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  shipping_address: ShippingAddress;
  billing_address: ShippingAddress | null;
  order_date: Timestamp;
  expected_delivery_date: Timestamp | null;
  delivered_date: Timestamp | null;
  notes: string | null;
  tracking_number: string | null;
  /** User who placed the order for someone else (e.g. an agent for a farmer). */
  placed_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  items: OrderItem[];
}

/** Pagination shape this service builds for its callers. */
export interface OrderPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
}

export interface OrderList {
  data: Order[];
  pagination: OrderPagination;
}

export interface OrderQuery {
  page?: number;
  limit?: number;
  customer_id?: string;
  status?: string;
  payment_status?: string;
  date_from?: string;
  date_to?: string;
  amount_min?: number | string;
  amount_max?: number | string;
  search?: string;
}

export interface OrderCreate {
  items: Array<{ product_id: string; quantity: number }>;
  shipping_address: ShippingAddress;
  billing_address?: ShippingAddress;
  payment_method?: PaymentMethod;
  notes?: string;
  /** Optional: defaults to the caller's own customer record. */
  customer_id?: string;
  /** Agents/admins ordering on behalf of a farmer. */
  farmer_id?: string;
}

export interface OrderUpdate {
  status?: OrderStatus;
  payment_status?: PaymentStatus;
  payment_method?: PaymentMethod;
  shipping_address?: ShippingAddress;
  billing_address?: ShippingAddress | null;
  expected_delivery_date?: string | null;
  tracking_number?: string | null;
  notes?: string | null;
}

/** Some older responses wrapped the payload once more: { data, pagination }. */
type Wrapped<T> = { data?: T; pagination?: OrderPagination };

type QueryParams = Record<string, string | number>;

const failMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Get all orders
export async function listOrders(options: OrderQuery = {}): Promise<OrderList> {
  try {
    const params: QueryParams = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.customer_id) params.customer_id = options.customer_id;
    if (options.status) params.status = options.status;
    if (options.payment_status) params.payment_status = options.payment_status;
    if (options.date_from) params.date_from = options.date_from;
    if (options.date_to) params.date_to = options.date_to;
    if (options.amount_min) params.amount_min = options.amount_min;
    if (options.amount_max) params.amount_max = options.amount_max;
    if (options.search) params.search = options.search;

    const response = await apiClient.get('/orders', { params });
    const extractedData = extractData<Order[] | Wrapped<Order[]> | null>(response);

    // Handle different response structures
    if (extractedData && !Array.isArray(extractedData) && extractedData.data) {
      // Standard API response with data property
      return {
        data: Array.isArray(extractedData.data) ? extractedData.data : [],
        pagination: extractedData.pagination || {
          currentPage: 1,
          totalPages: 1,
          totalItems: extractedData.data ? extractedData.data.length : 0,
          itemsPerPage: options.limit || 10
        }
      };
    } else if (Array.isArray(extractedData)) {
      // Direct array response
      return {
        data: extractedData,
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: extractedData.length,
          itemsPerPage: options.limit || 10
        }
      };
    } else {
      // Unexpected response structure
      console.warn('Unexpected response structure:', extractedData);
      return {
        data: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 0,
          itemsPerPage: options.limit || 10
        }
      };
    }
  } catch (error) {
    console.error('Error in listOrders:', error);
    throw new Error(failMessage(error, 'Failed to load orders'));
  }
}

// Get order by ID
export async function getOrder(orderId: string): Promise<Order> {
  try {
    if (!orderId) {
      throw new Error("Order ID is required");
    }

    const response = await apiClient.get(`/orders/${orderId}`);
    const extractedData = extractData<(Order & Wrapped<Order>) | null>(response);

    // Handle different response structures
    if (extractedData && extractedData.data) {
      return extractedData.data;
    } else if (extractedData && typeof extractedData === 'object') {
      return extractedData;
    } else {
      throw new Error('Invalid order data received');
    }
  } catch (error) {
    console.error('Error in getOrder:', error);
    throw new Error(failMessage(error, 'Failed to get order'));
  }
}

// Create new order
export async function createOrder(orderData: OrderCreate): Promise<Order> {
  try {
    // Validate required fields
    if (!orderData || typeof orderData !== 'object') {
      throw new Error("Order data is required");
    }

    if (!orderData.customer_id) {
      throw new Error("Customer is required");
    }

    if (!orderData.items || !Array.isArray(orderData.items) || orderData.items.length === 0) {
      throw new Error("At least one item is required in the order");
    }

    if (!orderData.shipping_address) {
      throw new Error("Shipping address is required");
    }

    // Validate shipping address required fields
    if (!orderData.shipping_address.full_name) {
      throw new Error("Shipping address full name is required");
    }

    if (!orderData.shipping_address.phone) {
      throw new Error("Shipping address phone is required");
    }

    if (!orderData.shipping_address.street_address) {
      throw new Error("Shipping address street address is required");
    }

    if (!orderData.shipping_address.city) {
      throw new Error("Shipping address city is required");
    }

    if (!orderData.shipping_address.province) {
      throw new Error("Shipping address province is required");
    }

    if (!orderData.shipping_address.country) {
      throw new Error("Shipping address country is required");
    }

    const response = await apiClient.post('/orders', orderData);
    return extractData<Order>(response);
  } catch (error) {
    console.error('Error in createOrder:', error);
    throw new Error(failMessage(error, 'Failed to create order'));
  }
}

// Update order
export async function updateOrder(orderId: string, orderData: OrderUpdate): Promise<Order> {
  try {
    if (!orderId) {
      throw new Error("Order ID is required");
    }

    if (!orderData || typeof orderData !== 'object') {
      throw new Error("Valid order data is required");
    }

    const response = await apiClient.put(`/orders/${orderId}`, orderData);
    return extractData<Order>(response);
  } catch (error) {
    console.error('Error in updateOrder:', error);
    throw new Error(failMessage(error, 'Failed to update order'));
  }
}

// Delete order (the API answers with data: null)
export async function deleteOrder(orderId: string): Promise<null> {
  try {
    if (!orderId) {
      throw new Error("Order ID is required");
    }

    const response = await apiClient.delete(`/orders/${orderId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in deleteOrder:', error);
    throw new Error(failMessage(error, 'Failed to delete order'));
  }
}

// Update order status
export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<Order | { success: true }> {
  try {
    if (!orderId) {
      throw new Error("Order ID is required");
    }

    if (!status || typeof status !== 'string') {
      throw new Error("Valid status is required");
    }

    const response = await apiClient.put(`/orders/${orderId}/status`, { status });
    const extractedData = extractData<(Order & Wrapped<Order>) | null>(response);

    // Handle different response structures
    if (extractedData && extractedData.data) {
      return extractedData.data;
    } else if (extractedData && typeof extractedData === 'object') {
      return extractedData;
    } else {
      return { success: true };
    }
  } catch (error) {
    console.error('Error in updateOrderStatus:', error);
    throw new Error(failMessage(error, 'Failed to update order status'));
  }
}

// Get orders for a specific user
export async function getOrdersForUser(
  userId: string,
  options: { page?: number; limit?: number; status?: string } = {}
): Promise<OrderList> {
  try {
    if (!userId) {
      throw new Error("User ID is required");
    }

    const params: QueryParams = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.status) params.status = options.status;

    const response = await apiClient.get(`/orders/user/${userId}`, { params });
    const extractedData = extractData<Order[] | Wrapped<Order[]> | null>(response);

    // Handle different response structures
    if (extractedData && !Array.isArray(extractedData) && extractedData.data) {
      return {
        data: Array.isArray(extractedData.data) ? extractedData.data : [],
        pagination: extractedData.pagination || {
          currentPage: 1,
          totalPages: 1,
          totalItems: extractedData.data ? extractedData.data.length : 0,
          itemsPerPage: options.limit || 10
        }
      };
    } else if (Array.isArray(extractedData)) {
      return {
        data: extractedData,
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: extractedData.length,
          itemsPerPage: options.limit || 10
        }
      };
    } else {
      return {
        data: [],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: 0,
          itemsPerPage: options.limit || 10
        }
      };
    }
  } catch (error) {
    console.error('Error in getOrdersForUser:', error);
    throw new Error(failMessage(error, 'Failed to get user orders'));
  }
}
