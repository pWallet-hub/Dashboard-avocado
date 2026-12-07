import apiClient, { extractData, type ApiEnvelope, type Page } from './apiClient';
import type { UserRole } from './usersService';
import type { PaymentStatus } from './orderService';

/**
 * Suppliers, shop inventory, customers and payment transactions
 * (dash-api /api/suppliers, /api/inventory, /api/customers, /api/transactions).
 * Types mirror those routes and their Prisma models.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type SupplierCategory =
  | 'seeds_supplier' | 'fertilizer_supplier' | 'equipment_supplier' | 'produce_buyer'
  | 'input_distributor' | 'logistics_provider' | 'financial_services' | 'other';
export type SupplierStatus = 'active' | 'inactive' | 'pending_approval' | 'suspended';
export type TransactionType = 'payment' | 'refund' | 'adjustment' | 'fee' | 'commission';
export type TransactionStatus = 'pending' | 'completed' | 'failed' | 'cancelled' | 'processing';
export type PaymentMethod = 'cash' | 'mobile_money' | 'bank_transfer' | 'credit_card' | 'debit_card' | 'check';
export type StockHistoryReason = 'restock' | 'sale' | 'adjustment' | 'damage' | 'return' | 'other';

/**
 * A Product row as /inventory and /products send it. Minimal local view:
 * the full Product type belongs to productsService.
 */
export interface InventoryProduct {
  id: string;
  name: string;
  /** /products sends 'pest-management', /inventory sends 'pest_management'. */
  category: string;
  description: string | null;
  price: number;
  quantity: number;
  unit: string;
  supplier_id: string;
  status: 'available' | 'out_of_stock' | 'discontinued';
  harvest_date: Timestamp | null;
  expiry_date: Timestamp | null;
  sku: string | null;
  brand: string | null;
  images: string[];
  specifications: Record<string, unknown> | null;
  variety: string | null;
  min_stock: number | null;
  cost: number | null;
  source_type: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** Body of POST/PUT /inventory. null clears an optional field. */
export interface InventoryItemInput {
  name?: string;
  category?: string;
  description?: string | null;
  price?: number;
  quantity?: number;
  unit?: string;
  /** Shop managers: defaults to their own shop. */
  supplier_id?: string;
  variety?: string | null;
  min_stock?: number | null;
  cost?: number | null;
  source_type?: string;
  brand?: string | null;
  images?: string[];
  specifications?: Record<string, unknown>;
  harvest_date?: string;
  expiry_date?: string;
  status?: InventoryProduct['status'];
}

export interface InventorySummary {
  total_products: number;
  available: number;
  out_of_stock: number;
  low_stock: number;
  discontinued: number;
  total_value: number;
}

export interface StockHistoryEntry {
  id: string;
  product_id: string;
  shop_id: string | null;
  previous_quantity: number;
  new_quantity: number;
  change_amount: number;
  reason: StockHistoryReason;
  notes: string | null;
  created_by: string | null;
  created_at: Timestamp;
}

export interface Supplier {
  id: string;
  name: string;
  category: SupplierCategory;
  contact_person: string;
  email: string;
  phone: string;
  website: string | null;
  /** {street_address, city, province, postal_code, country} */
  address: Record<string, unknown>;
  business_license: string | null;
  tax_id: string | null;
  /** {bank_name, account_name, account_number, routing_number, swift_code} */
  bank_details: Record<string, unknown> | null;
  status: SupplierStatus;
  rating: number;
  total_orders: number;
  products_supplied: string[];
  services_offered: string[];
  delivery_areas: string[];
  payment_terms: string | null;
  notes: string | null;
  /** The Supplier row behind a shop (hidden from the directory). */
  is_shop_supplier: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** GET /suppliers/:id only. */
  products?: InventoryProduct[];
}

export type SupplierInput = Partial<Omit<Supplier, 'id' | 'is_shop_supplier' | 'total_orders' | 'created_at' | 'updated_at' | 'products'>>;

export interface SupplierEvaluation {
  id: string;
  supplier_id: string;
  evaluator_id: string;
  overall_score: number;
  quality_score: number | null;
  delivery_score: number | null;
  price_score: number | null;
  service_score: number | null;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** In the evaluations list. */
  evaluator?: { full_name: string; role: UserRole };
}

export interface SupplierEvaluationInput {
  /** 1–5. */
  overall_score: number | string;
  quality_score?: number | string;
  delivery_score?: number | string;
  price_score?: number | string;
  service_score?: number | string;
  notes?: string;
}

export interface SupplierHistory {
  purchase_orders: { id: string; po_number: string; status: string; total_amount: number; order_date: Timestamp }[];
  evaluations: { id: string; overall_score: number; created_at: Timestamp }[];
  total_orders: number;
  total_value: number;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string | null;
  shop_id: string | null;
  status: 'active' | 'inactive';
  total_orders: number;
  total_spent: number;
  last_order_date: Timestamp | null;
  first_name: string | null;
  last_name: string | null;
  type: string | null;
  company: string | null;
  /** {street, city, state, zipCode, country} */
  address_details: Record<string, unknown> | null;
  /** {organic, local, deliveryMethod, communicationMethod} */
  preferences: Record<string, unknown> | null;
  tags: string[];
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export type CustomerInput = Partial<Omit<Customer, 'id' | 'total_orders' | 'total_spent' | 'last_order_date' | 'created_at' | 'updated_at'>>;

/** A customer's order. Minimal local view: the full Order type belongs to orderService. */
export interface CustomerOrder {
  id: string;
  order_number: string;
  customer_id: string;
  total_amount: number;
  status: string;
  payment_status: PaymentStatus;
  order_date: Timestamp;
  created_at: Timestamp;
  items: { product_id: string; product_name: string; quantity: number; [field: string]: unknown }[];
  [field: string]: unknown;
}

export interface CustomerStatistics {
  total_orders: number;
  total_spent: number;
  average_order_value: number;
  last_order_date: Timestamp | null;
  favorite_products: { product_id: string; product_name: string; total_quantity: number }[];
}

type TransactionParty = { full_name: string; email: string; role?: UserRole };

export interface Transaction {
  id: string;
  transaction_number: string;
  order_id: string | null;
  service_request_id: string | null;
  payer_id: string;
  payee_id: string;
  amount: number;
  currency: string;
  type: TransactionType;
  status: TransactionStatus;
  payment_method: PaymentMethod;
  reference_number: string | null;
  description: string | null;
  fees: number;
  net_amount: number;
  processed_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Included by the list, detail and create endpoints. */
  payer?: TransactionParty;
  payee?: TransactionParty;
}

/** Body of POST /transactions. The payer is always the signed-in user. */
export interface TransactionInput {
  payee_id: string;
  amount: number;
  type: TransactionType;
  payment_method: PaymentMethod;
  currency?: string;
  order_id?: string;
  service_request_id?: string;
  reference_number?: string;
  description?: string;
  fees?: number;
}

export interface TransactionsSummary {
  total: { count: number; amount: number; fees: number; net: number };
  byType: { type: TransactionType; count: number; amount: number }[];
  byStatus: { status: TransactionStatus; count: number }[];
}

export interface ProductFilters {
  page?: number;
  limit?: number;
  category?: string;
  supplier_id?: string;
  status?: string;
  price_min?: number;
  price_max?: number;
  in_stock?: boolean;
  search?: string;
}

/** Query params passed straight through to the API. */
export type QueryParams = Record<string, string | number | boolean | undefined>;

/** `{ data, pagination }` (pagination = meta.pagination, {} if absent). */
export type PageResult<T> = Page<T>;

// Save or update suppliers in backend API
export async function saveSuppliers(suppliers: (SupplierInput & { id: string })[]): Promise<Supplier[]> {
  if (!Array.isArray(suppliers)) throw new Error('Suppliers must be an array');
  const response = await apiClient.put('/suppliers/bulk', { suppliers });
  return extractData<Supplier[]>(response);
}
export async function getProducts({ page, limit, category, supplier_id, status, price_min, price_max, in_stock, search }: ProductFilters = {}): Promise<InventoryProduct[]> {
  const params: ProductFilters = {};
  if (page) params.page = page;
  if (limit) params.limit = limit;
  if (category) params.category = category;
  if (supplier_id) params.supplier_id = supplier_id;
  if (status) params.status = status;
  if (price_min) params.price_min = price_min;
  if (price_max) params.price_max = price_max;
  if (typeof in_stock !== 'undefined') params.in_stock = in_stock;
  if (search) params.search = search;

  const response = await apiClient.get('/products', { params });
  return extractData<InventoryProduct[]>(response);
}
// Stub for syncAllFarmerData to prevent import errors
export function syncAllFarmerData(): boolean {
  // No sync needed; API-based only
  return true;
}
// Fetch market transactions from backend API
export async function getMarketTransactions(params: QueryParams = {}): Promise<Transaction[]> {
  const response = await apiClient.get('/transactions', { params });
  return extractData<Transaction[]>(response);
}

// Create a transaction
export async function createTransaction(transactionData: TransactionInput): Promise<Transaction> {
  if (!transactionData || typeof transactionData !== 'object') {
    throw new Error('Valid transaction data is required');
  }
  const required = ['payee_id', 'amount', 'type', 'payment_method'] as const;
  const missing = required.filter((field) => transactionData[field] === undefined || transactionData[field] === null || transactionData[field] === '');
  if (missing.length > 0) {
    throw new Error(`Missing required transaction fields: ${missing.join(', ')}`);
  }

  try {
    const response = await apiClient.post('/transactions', transactionData);
    return extractData<Transaction>(response);
  } catch (error) {
    console.error('Error creating transaction:', error);
    throw error;
  }
}

// Financial summary (admin)
export async function getTransactionsSummary(params: QueryParams = {}): Promise<TransactionsSummary> {
  try {
    const response = await apiClient.get('/transactions/summary', { params });
    return extractData<TransactionsSummary>(response);
  } catch (error) {
    console.error('Error fetching transactions summary:', error);
    throw error;
  }
}

// Get a single transaction by ID
export async function getTransactionById(transactionId: string): Promise<Transaction> {
  if (!transactionId) {
    throw new Error('Transaction ID is required');
  }

  try {
    const response = await apiClient.get(`/transactions/${transactionId}`);
    return extractData<Transaction>(response);
  } catch (error) {
    console.error('Error fetching transaction:', error);
    throw error;
  }
}

// Update transaction status (admin)
export async function updateTransactionStatus(transactionId: string, status: TransactionStatus): Promise<Transaction> {
  if (!transactionId) {
    throw new Error('Transaction ID is required');
  }
  if (!status) {
    throw new Error('Status is required');
  }
  const validStatuses: string[] = ['pending', 'completed', 'failed', 'cancelled', 'processing'];
  if (!validStatuses.includes(status)) {
    throw new Error(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
  }

  try {
    const response = await apiClient.put(`/transactions/${transactionId}/status`, { status });
    return extractData<Transaction>(response);
  } catch (error) {
    console.error('Error updating transaction status:', error);
    throw error;
  }
}
// Stub for initializeStorage to prevent import errors
export function initializeStorage(): boolean {
  // No initialization needed; API-based only
  return true;
}

// Supplier management
export async function getSuppliers(params: QueryParams = {}): Promise<Supplier[]> {
  try {
    const response = await apiClient.get('/suppliers', { params });
    return extractData<Supplier[]>(response);
  } catch (error) {
    console.error('Error fetching suppliers:', error);
    throw error;
  }
}

export async function createSupplier(supplierData: SupplierInput): Promise<Supplier> {
  if (!supplierData || typeof supplierData !== 'object') {
    throw new Error('Valid supplier data is required');
  }

  try {
    const response = await apiClient.post('/suppliers', supplierData);
    return extractData<Supplier>(response);
  } catch (error) {
    console.error('Error creating supplier:', error);
    throw error;
  }
}

export async function updateSupplier(supplierId: string, supplierData: SupplierInput): Promise<Supplier> {
  if (!supplierId) {
    throw new Error('Supplier ID is required');
  }

  if (!supplierData || typeof supplierData !== 'object') {
    throw new Error('Valid supplier data is required');
  }

  try {
    const response = await apiClient.put(`/suppliers/${supplierId}`, supplierData);
    return extractData<Supplier>(response);
  } catch (error) {
    console.error('Error updating supplier:', error);
    throw error;
  }
}

export async function deleteSupplier(supplierId: string): Promise<null> {
  if (!supplierId) {
    throw new Error('Supplier ID is required');
  }

  try {
    const response = await apiClient.delete(`/suppliers/${supplierId}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error deleting supplier:', error);
    throw error;
  }
}

export async function getSupplierById(supplierId: string): Promise<Supplier> {
  if (!supplierId) {
    throw new Error('Supplier ID is required');
  }

  try {
    const response = await apiClient.get(`/suppliers/${supplierId}`);
    return extractData<Supplier>(response);
  } catch (error) {
    console.error('Error fetching supplier:', error);
    throw error;
  }
}

export async function getSupplierProducts(supplierId: string): Promise<InventoryProduct[]> {
  if (!supplierId) {
    throw new Error('Supplier ID is required');
  }

  try {
    const response = await apiClient.get(`/suppliers/${supplierId}/products`);
    return extractData<InventoryProduct[]>(response);
  } catch (error) {
    console.error('Error fetching supplier products:', error);
    throw error;
  }
}

export async function getSupplierEvaluations(supplierId: string): Promise<SupplierEvaluation[]> {
  if (!supplierId) {
    throw new Error('Supplier ID is required');
  }

  try {
    const response = await apiClient.get(`/suppliers/${supplierId}/evaluations`);
    return extractData<SupplierEvaluation[]>(response);
  } catch (error) {
    console.error('Error fetching supplier evaluations:', error);
    throw error;
  }
}

export async function createSupplierEvaluation(supplierId: string, evaluationData: SupplierEvaluationInput): Promise<SupplierEvaluation> {
  if (!supplierId) {
    throw new Error('Supplier ID is required');
  }

  if (!evaluationData || typeof evaluationData !== 'object') {
    throw new Error('Valid evaluation data is required');
  }

  const score = Number(evaluationData.overall_score);
  if (!score || score < 1 || score > 5) {
    throw new Error('Overall score is required and must be between 1 and 5');
  }

  try {
    const response = await apiClient.post(`/suppliers/${supplierId}/evaluations`, evaluationData);
    return extractData<SupplierEvaluation>(response);
  } catch (error) {
    console.error('Error submitting supplier evaluation:', error);
    throw error;
  }
}

export async function getSupplierHistory(supplierId: string): Promise<SupplierHistory> {
  if (!supplierId) {
    throw new Error('Supplier ID is required');
  }

  try {
    const response = await apiClient.get(`/suppliers/${supplierId}/history`);
    return extractData<SupplierHistory>(response);
  } catch (error) {
    console.error('Error fetching supplier history:', error);
    throw error;
  }
}

// Shop inventory management
export async function getShopInventory(): Promise<InventoryProduct[]> {
  try {
    const response = await apiClient.get('/inventory');
    return extractData<InventoryProduct[]>(response);
  } catch (error) {
    console.error('Error fetching shop inventory:', error);
    throw error;
  }
}

export async function addToShopInventory(item: InventoryItemInput): Promise<InventoryProduct> {
  if (!item || typeof item !== 'object') {
    throw new Error('Valid inventory item data is required');
  }

  try {
    const response = await apiClient.post('/inventory', item);
    return extractData<InventoryProduct>(response);
  } catch (error) {
    console.error('Error adding item to inventory:', error);
    throw error;
  }
}

export async function updateShopInventory(id: string, item: InventoryItemInput): Promise<InventoryProduct> {
  if (!id) {
    throw new Error('Inventory item ID is required');
  }

  if (!item || typeof item !== 'object') {
    throw new Error('Valid inventory item data is required');
  }

  try {
    const response = await apiClient.put(`/inventory/${id}`, item);
    return extractData<InventoryProduct>(response);
  } catch (error) {
    console.error('Error updating inventory item:', error);
    throw error;
  }
}

export async function deleteInventoryItem(id: string): Promise<null> {
  if (!id) {
    throw new Error('Inventory item ID is required');
  }

  try {
    const response = await apiClient.delete(`/inventory/${id}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error deleting inventory item:', error);
    throw error;
  }
}

export async function getLowStockInventory(threshold?: number | null): Promise<InventoryProduct[]> {
  try {
    const params: { threshold?: number } = {};
    if (threshold !== undefined && threshold !== null) params.threshold = threshold;
    const response = await apiClient.get('/inventory/low-stock', { params });
    return extractData<InventoryProduct[]>(response);
  } catch (error) {
    console.error('Error fetching low-stock inventory:', error);
    throw error;
  }
}

export async function getOutOfStockInventory(): Promise<InventoryProduct[]> {
  try {
    const response = await apiClient.get('/inventory/out-of-stock');
    return extractData<InventoryProduct[]>(response);
  } catch (error) {
    console.error('Error fetching out-of-stock inventory:', error);
    throw error;
  }
}

export async function getInventorySummary(): Promise<InventorySummary> {
  try {
    const response = await apiClient.get('/inventory/summary');
    return extractData<InventorySummary>(response);
  } catch (error) {
    console.error('Error fetching inventory summary:', error);
    throw error;
  }
}

export async function getInventoryItemById(id: string): Promise<InventoryProduct> {
  if (!id) {
    throw new Error('Inventory item ID is required');
  }

  try {
    const response = await apiClient.get(`/inventory/${id}`);
    return extractData<InventoryProduct>(response);
  } catch (error) {
    console.error('Error fetching inventory item:', error);
    throw error;
  }
}

export async function getInventoryItemHistory(id: string, params: QueryParams = {}): Promise<StockHistoryEntry[]> {
  if (!id) {
    throw new Error('Inventory item ID is required');
  }

  try {
    const response = await apiClient.get(`/inventory/${id}/history`, { params });
    return extractData<StockHistoryEntry[]>(response);
  } catch (error) {
    console.error('Error fetching inventory item history:', error);
    throw error;
  }
}

export async function restockInventoryItem(id: string, quantity: number, notes?: string): Promise<InventoryProduct> {
  if (!id) {
    throw new Error('Inventory item ID is required');
  }
  if (!quantity || !Number.isInteger(quantity) || quantity < 1) {
    throw new Error('Quantity is required and must be a positive integer');
  }

  try {
    const payload: { quantity: number; notes?: string } = { quantity };
    if (notes) payload.notes = notes;
    const response = await apiClient.put(`/inventory/${id}/restock`, payload);
    return extractData<InventoryProduct>(response);
  } catch (error) {
    console.error('Error restocking inventory item:', error);
    throw error;
  }
}

// Farmer products (best-effort: Product records filtered by supplier_id)
export async function getFarmerProducts(farmerId?: string): Promise<InventoryProduct[]> {
  try {
    const params = farmerId ? { supplier_id: farmerId } : {};
    const response = await apiClient.get('/products', { params });
    return extractData<InventoryProduct[]>(response);
  } catch (error) {
    console.error('Error fetching farmer products:', error);
    throw error;
  }
}

// Transactions
export async function getFarmerToShopTransactions(): Promise<Transaction[]> {
  try {
    const response = await apiClient.get('/transactions');
    return extractData<Transaction[]>(response);
  } catch (error) {
    console.error('Error fetching transactions:', error);
    throw error;
  }
}

// Shop customers
export async function getShopCustomers(params: QueryParams = {}): Promise<Customer[]> {
  try {
    const response = await apiClient.get('/customers', { params });
    return extractData<Customer[]>(response);
  } catch (error) {
    console.error('Error fetching customers:', error);
    throw error;
  }
}

export async function getCustomerById(id: string): Promise<Customer> {
  if (!id) {
    throw new Error('Customer ID is required');
  }

  try {
    const response = await apiClient.get(`/customers/${id}`);
    return extractData<Customer>(response);
  } catch (error) {
    console.error('Error fetching customer:', error);
    throw error;
  }
}

export async function createCustomer(customerData: CustomerInput): Promise<Customer> {
  if (!customerData || typeof customerData !== 'object') {
    throw new Error('Valid customer data is required');
  }

  try {
    const response = await apiClient.post('/customers', customerData);
    return extractData<Customer>(response);
  } catch (error) {
    console.error('Error creating customer:', error);
    throw error;
  }
}

export async function updateCustomer(id: string, customerData: CustomerInput): Promise<Customer> {
  if (!id) {
    throw new Error('Customer ID is required');
  }

  if (!customerData || typeof customerData !== 'object') {
    throw new Error('Valid customer data is required');
  }

  try {
    const response = await apiClient.put(`/customers/${id}`, customerData);
    return extractData<Customer>(response);
  } catch (error) {
    console.error('Error updating customer:', error);
    throw error;
  }
}

export async function deleteCustomer(id: string): Promise<null> {
  if (!id) {
    throw new Error('Customer ID is required');
  }

  try {
    const response = await apiClient.delete(`/customers/${id}`);
    return extractData<null>(response);
  } catch (error) {
    console.error('Error deleting customer:', error);
    throw error;
  }
}

export async function getCustomerOrders(id: string): Promise<CustomerOrder[]> {
  if (!id) {
    throw new Error('Customer ID is required');
  }

  const response = await apiClient.get(`/customers/${id}/orders`);
  return extractData<CustomerOrder[]>(response);
}

export async function getCustomerStatistics(id: string): Promise<CustomerStatistics> {
  if (!id) {
    throw new Error('Customer ID is required');
  }

  const response = await apiClient.get(`/customers/${id}/statistics`);
  return extractData<CustomerStatistics>(response);
}

// Utility functions
export function calculateExpiryDate(harvestDate: string | number | Date | null | undefined, category?: string): string {
  if (!harvestDate) return '';

  const date = new Date(harvestDate);

  // Different expiry times based on category
  let daysToAdd = 7; // Default to 1 week

  switch (category) {
    case 'Hass Avocados':
    case 'Fuerte Avocados':
    case 'Bacon Avocados':
    case 'Zutano Avocados':
      daysToAdd = 14; // 2 weeks for avocados
      break;
    case 'Avocado Seedlings':
      daysToAdd = 30; // 1 month for seedlings
      break;
    case 'Fertilizers':
      daysToAdd = 365; // 1 year for fertilizers
      break;
    case 'Pesticides':
      daysToAdd = 180; // 6 months for pesticides
      break;
    default:
      daysToAdd = 7; // 1 week default
  }

  date.setDate(date.getDate() + daysToAdd);
  return date.toISOString().split('T')[0];
}

// Paginated transaction list (admin sees all). Returns { data, pagination }.
export async function listTransactionsPage(params: QueryParams = {}): Promise<PageResult<Transaction>> {
  const response = await apiClient.get<ApiEnvelope<Transaction[]>>('/transactions', { params });
  return { data: Array.isArray(response.data?.data) ? response.data.data : [], pagination: response.data?.meta?.pagination || {} };
}

// Paginated customer list (shop managers only see their own shop's). Returns { data, pagination }.
export async function listCustomersPage(params: QueryParams = {}): Promise<PageResult<Customer>> {
  const response = await apiClient.get<ApiEnvelope<Customer[]>>('/customers', { params });
  return { data: Array.isArray(response.data?.data) ? response.data.data : [], pagination: response.data?.meta?.pagination || {} };
}

// Paginated supplier directory. Returns { data, pagination }.
export async function listSuppliersPage(params: QueryParams = {}): Promise<PageResult<Supplier>> {
  const response = await apiClient.get<ApiEnvelope<Supplier[]>>('/suppliers', { params });
  return { data: Array.isArray(response.data?.data) ? response.data.data : [], pagination: response.data?.meta?.pagination || {} };
}
