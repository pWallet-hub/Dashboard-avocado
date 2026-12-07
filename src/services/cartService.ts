import apiClient, { extractData, type ApiError } from './apiClient';
import type { Product } from './productsService';
import type { Order, PaymentMethod, ShippingAddress } from './orderService';

/**
 * Cart Service
 * Implements endpoints from API documentation:
 * Base Path: /cart
 * - GET    /cart              Get the current user's cart
 * - DELETE /cart              Clear all items from the cart
 * - POST   /cart/checkout     Checkout — converts cart to an Order
 * - POST   /cart/items        Add a product to the cart (or increment quantity)
 * - PUT    /cart/items/{id}   Update quantity of a cart item
 * - DELETE /cart/items/{id}   Remove a single item from the cart
 *
 * Types mirror dash-api src/routes/cart.ts and the Cart / CartItem models.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export interface CartItem {
  id: string;
  cart_id: string;
  product_id: string;
  quantity: number;
  created_at: Timestamp;
  updated_at: Timestamp;
  product: Pick<Product, 'id' | 'name' | 'price' | 'quantity' | 'status' | 'images'>;
}

export interface Cart {
  id: string;
  user_id: string;
  created_at: Timestamp;
  updated_at: Timestamp;
  items: CartItem[];
}

/** What GET /cart and the item endpoints return. */
export interface CartState {
  cart: Cart;
  /** Sum of quantity × current product price. */
  total: number;
  /** Total units in the cart. */
  item_count: number;
}

export interface CheckoutDetails {
  /** A plain-text address is wrapped by the API with the recipient's name, phone and district. */
  shipping_address?: ShippingAddress | string;
  payment_method?: PaymentMethod;
  customer_id?: string;
  farmer_id?: string;
}

const failMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

// Get the current user's cart
export async function getCart(): Promise<CartState> {
  try {
    const response = await apiClient.get('/cart');
    return extractData<CartState>(response);
  } catch (error) {
    console.error('Error in getCart:', error);
    throw new Error(failMessage(error, 'Failed to load cart'));
  }
}

// Clear all items from the cart (the API answers with data: null)
export async function clearCart(): Promise<null> {
  try {
    const response = await apiClient.delete('/cart');
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in clearCart:', error);
    throw new Error(failMessage(error, 'Failed to clear cart'));
  }
}

// Add a product to the cart (or increment quantity if already present)
export async function addCartItem(productId: string, quantity = 1): Promise<CartState> {
  if (!productId) {
    throw new Error('Product ID is required');
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('Quantity must be a positive integer');
  }

  try {
    const response = await apiClient.post('/cart/items', { product_id: productId, quantity });
    return extractData<CartState>(response);
  } catch (error) {
    console.error('Error in addCartItem:', error);
    throw new Error(failMessage(error, 'Failed to add item to cart'));
  }
}

// Update quantity of a cart item
export async function updateCartItem(productId: string, quantity: number): Promise<CartState> {
  if (!productId) {
    throw new Error('Product ID is required');
  }
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error('Quantity must be a non-negative integer');
  }

  try {
    const response = await apiClient.put(`/cart/items/${productId}`, { quantity });
    return extractData<CartState>(response);
  } catch (error) {
    console.error('Error in updateCartItem:', error);
    throw new Error(failMessage(error, 'Failed to update cart item'));
  }
}

// Remove a single item from the cart (the API answers with data: null)
export async function removeCartItem(productId: string): Promise<null> {
  if (!productId) {
    throw new Error('Product ID is required');
  }

  try {
    const response = await apiClient.delete(`/cart/items/${productId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error in removeCartItem:', error);
    throw new Error(failMessage(error, 'Failed to remove cart item'));
  }
}

/** POST /cart/checkout answers 201 with { order } (the new Order with its items). */
export interface CheckoutResult {
  order: Order;
}

// Checkout — converts the current cart into an Order.
// `details` may carry shipping_address, payment_method and customer_id.
export async function checkout(notes?: string, details: CheckoutDetails = {}): Promise<CheckoutResult> {
  try {
    const payload: CheckoutDetails & { notes?: string } = {};
    if (notes) payload.notes = notes;
    if (details.shipping_address) payload.shipping_address = details.shipping_address;
    if (details.payment_method) payload.payment_method = details.payment_method;
    if (details.customer_id) payload.customer_id = details.customer_id;
    // Agents ordering for a farmer: the order is recorded against that farmer.
    if (details.farmer_id) payload.farmer_id = details.farmer_id;

    const response = await apiClient.post('/cart/checkout', payload);
    return extractData<CheckoutResult>(response);
  } catch (error) {
    throw new Error(failMessage(error, 'Failed to checkout cart'));
  }
}

export default {
  getCart,
  clearCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  checkout,
};
