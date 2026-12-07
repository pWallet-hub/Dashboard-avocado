import type { AxiosResponse } from 'axios';
import apiClient from './apiClient';

/**
 * Products (dash-api /api/products). Types mirror dash-api src/routes/products.ts
 * and the Product / StockHistory models in prisma/schema.prisma.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

/** The API sends "pest-management" (the database enum is pest_management). */
export type ProductCategory =
  | 'seeds'
  | 'fertilizers'
  | 'tools'
  | 'irrigation'
  | 'harvesting'
  | 'containers'
  | 'pest-management'
  | 'protection'
  | 'produce';

export type ProductStatus = 'available' | 'out_of_stock' | 'discontinued';

export type ProductUnit =
  | 'kg' | 'g' | 'lb' | 'oz' | 'ton' | 'liter' | 'ml' | 'gallon'
  | 'piece' | 'dozen' | 'box' | 'bag' | 'bottle' | 'can' | 'packet';

export type StockChangeReason = 'restock' | 'sale' | 'adjustment' | 'damage' | 'return' | 'other';

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  description: string | null;
  price: number;
  quantity: number;
  unit: ProductUnit;
  /** Supplier, or the shop (a shop's backing Supplier row has the shop's id). */
  supplier_id: string;
  status: ProductStatus;
  harvest_date: Timestamp | null;
  expiry_date: Timestamp | null;
  sku: string | null;
  brand: string | null;
  images: string[];
  specifications: unknown;
  variety: string | null;
  min_stock: number | null;
  cost: number | null;
  source_type: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface StockHistoryEntry {
  id: string;
  product_id: string;
  shop_id: string | null;
  previous_quantity: number;
  new_quantity: number;
  change_amount: number;
  reason: StockChangeReason;
  notes: string | null;
  created_by: string | null;
  created_at: Timestamp;
  creator: { full_name: string; email: string } | null;
}

/** meta.pagination of a paginated API response. */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  /** Empty when the response carried no pagination. */
  pagination: Partial<PaginationMeta>;
}

export interface ProductQuery {
  page?: number;
  limit?: number;
  category?: string;
  status?: string;
  supplier_id?: string;
  min_price?: number | string;
  max_price?: number | string;
  price_min?: number | string;
  price_max?: number | string;
  in_stock?: boolean | string;
  search?: string;
  sort?: string;
}

export interface ProductCreate {
  name: string;
  category: ProductCategory;
  price: number;
  quantity: number;
  unit: ProductUnit;
  supplier_id: string;
  description?: string | null;
  brand?: string | null;
  images?: string[];
  specifications?: unknown;
  sku?: string | null;
  variety?: string | null;
  min_stock?: number | null;
  cost?: number | null;
  harvest_date?: string | null;
  expiry_date?: string | null;
}

export type ProductUpdate = Partial<ProductCreate> & { status?: ProductStatus };

type QueryParams = Record<string, string | number | boolean>;

// Helper function to extract data from API responses
const extractData = <T>(response: AxiosResponse): T => {
  if (response.data?.success) {
    return response.data.data as T;
  }
  return response.data as T;
};

// Helper function to extract paginated data
const extractPaginatedData = <T>(response: AxiosResponse): PaginatedResult<T> => {
  if (response.data?.success) {
    return {
      data: response.data.data || [],
      pagination: response.data.meta?.pagination || response.data.pagination || {}
    };
  }
  return {
    data: Array.isArray(response.data) ? response.data : [],
    pagination: {}
  };
};

// =============================================================================
// PRODUCT API FUNCTIONS
// =============================================================================

/**
 * Get all products with optional filtering and pagination
 */
export async function getAllProducts(options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  try {

    const params: QueryParams = {};

    // Add pagination parameters
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;

    // Add filter parameters
    if (options.category) params.category = options.category;
    if (options.status) params.status = options.status;
    if (options.supplier_id) params.supplier_id = options.supplier_id;
    if (options.min_price) params.min_price = options.min_price;
    if (options.max_price) params.max_price = options.max_price;
    if (options.price_min) params.price_min = options.price_min;
    if (options.price_max) params.price_max = options.price_max;
    if (options.in_stock !== undefined) params.in_stock = options.in_stock;
    if (options.search) params.search = options.search;
    if (options.sort) params.sort = options.sort;


    const response = await apiClient.get('/products', { params });

    return extractPaginatedData<Product>(response);
  } catch (error) {
    console.error('❌ Error fetching products:', error);
    throw error;
  }
}

/**
 * Alias for getAllProducts (for backward compatibility)
 */
export async function listProducts(options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  return await getAllProducts(options);
}

/**
 * Get products by category (specific helper for kit pages)
 */
export async function getProductsByCategory(category: string, options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  try {
    if (!category) {
      throw new Error("Category is required");
    }


    const requestOptions: ProductQuery = {
      ...options,
      category: category,
      status: options.status || 'available', // Default to available products
      sort: options.sort || '-created_at' // Default sort by newest first
    };

    return await getAllProducts(requestOptions);
  } catch (error) {
    console.error(`❌ Error fetching ${category} products:`, error);
    throw error;
  }
}

/**
 * Get irrigation products
 */
export async function getIrrigationProducts(options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  return await getProductsByCategory('irrigation', options);
}

/**
 * Get harvesting products
 */
export async function getHarvestingProducts(options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  return await getProductsByCategory('harvesting', options);
}

/**
 * Get container products
 */
export async function getContainerProducts(options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  return await getProductsByCategory('containers', options);
}

/**
 * Get protection equipment products (boots, gloves, masks, etc.)
 */
export async function getProtectionProducts(options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  return await getProductsByCategory('protection', options);
}

/**
 * Get pest management products
 */
export async function getPestManagementProducts(options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  return await getProductsByCategory('pest-management', options);
}

/**
 * Get product by ID
 */
export async function getProductById(productId: string): Promise<Product> {
  if (!productId) {
    throw new Error('Product ID is required');
  }

  try {

    const response = await apiClient.get(`/products/${productId}`);

    return extractData<Product>(response);
  } catch (error) {
    console.error('❌ Error fetching product:', error);
    throw error;
  }
}

/**
 * Alias for getProductById (for backward compatibility)
 */
export async function getProduct(productId: string): Promise<Product> {
  return await getProductById(productId);
}

/**
 * Create a new product
 */
export async function createProduct(productData: ProductCreate): Promise<Product> {
  try {

    // Validate required fields
    if (!productData || typeof productData !== 'object') {
      throw new Error("Product data is required");
    }

    if (!productData.name) {
      throw new Error("Product name is required");
    }

    if (productData.name.length < 2 || productData.name.length > 200) {
      throw new Error('Product name must be between 2-200 characters');
    }

    if (!productData.category) {
      throw new Error("Product category is required");
    }

    if (!['irrigation', 'harvesting', 'containers', 'pest-management'].includes(productData.category)) {
      throw new Error('Invalid category. Must be one of: irrigation, harvesting, containers, pest-management');
    }

    if (productData.price === undefined || productData.price === null) {
      throw new Error("Product price is required");
    }

    if (typeof productData.price !== 'number' || productData.price < 0) {
      throw new Error('Price must be a non-negative number');
    }

    if (productData.quantity === undefined || productData.quantity === null) {
      throw new Error("Product quantity is required");
    }

    if (!Number.isInteger(productData.quantity) || productData.quantity < 0) {
      throw new Error('Quantity must be a non-negative integer');
    }

    if (!productData.unit) {
      throw new Error("Product unit is required");
    }

    if (!['kg', 'g', 'lb', 'oz', 'ton', 'liter', 'ml', 'gallon', 'piece', 'dozen', 'box', 'bag', 'bottle', 'can', 'packet', 'pack'].includes(productData.unit)) {
      throw new Error('Invalid unit');
    }

    if (!productData.supplier_id) {
      throw new Error('Supplier ID is required');
    }


    const response = await apiClient.post('/products', productData);

    return extractData<Product>(response);
  } catch (error) {
    console.error('❌ Error creating product:', error);
    throw error;
  }
}

/**
 * Update product
 */
export async function updateProduct(productId: string, updateData: ProductUpdate): Promise<Product> {
  if (!productId) {
    throw new Error('Product ID is required');
  }

  if (!updateData || typeof updateData !== 'object') {
    throw new Error("Valid product data is required");
  }

  try {

    const response = await apiClient.put(`/products/${productId}`, updateData);

    return extractData<Product>(response);
  } catch (error) {
    console.error('❌ Error updating product:', error);
    throw error;
  }
}

/**
 * Delete product (the API marks it discontinued and returns it)
 */
export async function deleteProduct(productId: string): Promise<Product> {
  if (!productId) {
    throw new Error('Product ID is required');
  }

  try {

    const response = await apiClient.delete(`/products/${productId}`);

    return extractData<Product>(response);
  } catch (error) {
    console.error('❌ Error deleting product:', error);
    throw error;
  }
}

/**
 * Update product stock
 */
export async function updateProductStock(
  productId: string,
  quantity: number,
  { reason, notes }: { reason?: StockChangeReason; notes?: string } = {}
): Promise<Product> {
  if (!productId) {
    throw new Error("Product ID is required");
  }

  if (quantity === undefined || quantity === null) {
    throw new Error("Quantity is required");
  }

  if (typeof quantity !== 'number' || quantity < 0) {
    throw new Error("Quantity must be a non-negative number");
  }

  try {

    const body: { quantity: number; reason?: StockChangeReason; notes?: string } = { quantity };
    if (reason) body.reason = reason;
    if (notes) body.notes = notes;
    const response = await apiClient.put(`/products/${productId}/stock`, body);

    return extractData<Product>(response);
  } catch (error) {
    console.error('❌ Error updating product stock:', error);
    throw error;
  }
}

/**
 * Get paginated stock change history for a product
 */
export async function getProductStockHistory(
  productId: string,
  options: { page?: number; limit?: number; sort?: string } = {}
): Promise<PaginatedResult<StockHistoryEntry>> {
  if (!productId) {
    throw new Error('Product ID is required');
  }

  try {

    const params: QueryParams = {};
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;
    if (options.sort) params.sort = options.sort;

    const response = await apiClient.get(`/products/${productId}/stock-history`, { params });

    return extractPaginatedData<StockHistoryEntry>(response);
  } catch (error) {
    console.error('❌ Error fetching product stock history:', error);
    throw error;
  }
}

/**
 * Search products
 */
export async function searchProducts(query: string, options: ProductQuery = {}): Promise<PaginatedResult<Product>> {
  try {

    const params = {
      ...options,
      search: query
    };

    const response = await apiClient.get('/products', { params });

    return extractPaginatedData<Product>(response);
  } catch (error) {
    console.error('❌ Error searching products:', error);
    throw error;
  }
}
