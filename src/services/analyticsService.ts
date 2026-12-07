import apiClient, { extractData } from './apiClient';

/**
 * Analytics (dash-api /api/analytics). Types mirror dash-api src/routes/analytics.ts.
 * Dates in `period` are YYYY-MM-DD; other timestamps are ISO strings.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export interface DateRange {
  /** YYYY-MM-DD (or any date the API can parse). */
  start_date?: string;
  end_date?: string;
}

export interface AnalyticsPeriod {
  start: string;
  end: string;
}

export interface TopProduct {
  id: string;
  name: string;
  quantitySold: number;
  revenue: number;
}

export interface DashboardStatistics {
  users: { total: number; recent: number; byRole: Record<string, number> };
  orders: { total: number; recent: number; revenue: { total: number; last30Days: number } };
  products: { total: number; inStock: number; outOfStock: number };
  serviceRequests: { total: number; byStatus: Record<string, number> };
  topProducts: TopProduct[];
}

export interface SalesAnalytics {
  period: AnalyticsPeriod;
  totals: { orders: number; revenue: number; averageOrderValue: number };
  trend: Array<{ date: string; orders: number; revenue: number }>;
  topProducts: TopProduct[];
}

export interface ProductAnalytics {
  period: AnalyticsPeriod;
  products: Array<{
    productId: string;
    productName: string;
    category: string;
    currentStock: number;
    status: string;
    quantitySold: number;
    revenue: number;
    orders: number;
    lastOrdered?: Timestamp;
  }>;
  summary: { totalProductsSold: number; totalRevenue: number; totalOrders: number };
}

export interface UserAnalytics {
  period: AnalyticsPeriod;
  registrations: {
    trend: Array<{ date: string; registrations: number; byRole: Record<string, number> }>;
    total: number;
  };
  activity: { activeUsers: number };
  demographics: { byRole: Record<string, number>; byStatus: Record<string, number> };
}

export interface MonthlyOrderTrends {
  period: AnalyticsPeriod;
  /** period is YYYY-MM. */
  trends: Array<{ period: string; orders: number; revenue: number; averageOrderValue: number }>;
  summary: { totalOrders: number; totalRevenue: number; overallAverageOrderValue: number };
}

export interface RegionalAnalytics {
  year: number;
  regions: Array<{
    province: string | null;
    farmer_count: number;
    service_requests: number;
    forecast: { predicted_kg: number; actual_kg: number };
  }>;
}

export interface AgentPerformance {
  id: string;
  full_name: string;
  email: string;
  agent_profile: { farmersAssisted: number; performance: string | null; province: string | null } | null;
  stats: {
    total_service_requests: number;
    completed_service_requests: number;
    completion_rate_pct: number;
    total_visits: number;
    completed_visits: number;
    total_reports: number;
  };
}

export interface FarmerAnalytics {
  total_farmers: number;
  by_verification_status: Record<string, number>;
  /** Prisma groupBy rows, top 10 provinces by farmer count. */
  top_provinces: Array<{ province: string | null; _count: { _all: number } }>;
}

type QueryParams = Record<string, string>;

const rangeParams = (options: DateRange): QueryParams => {
  const params: QueryParams = {};
  if (options.start_date) params.start_date = options.start_date;
  if (options.end_date) params.end_date = options.end_date;
  return params;
};

// Get dashboard statistics
export async function getDashboardStatistics(): Promise<DashboardStatistics> {
  const response = await apiClient.get('/analytics/dashboard');
  return extractData<DashboardStatistics>(response);
}

// Get sales analytics
export async function getSalesAnalytics(options: DateRange = {}): Promise<SalesAnalytics> {
  const params = rangeParams(options);

  const response = await apiClient.get('/analytics/sales', { params });
  return extractData<SalesAnalytics>(response);
}

// Get product analytics
export async function getProductAnalytics(options: DateRange = {}): Promise<ProductAnalytics> {
  const params = rangeParams(options);

  const response = await apiClient.get('/analytics/products', { params });
  return extractData<ProductAnalytics>(response);
}

// Get user analytics
export async function getUserAnalytics(options: DateRange = {}): Promise<UserAnalytics> {
  const params = rangeParams(options);

  const response = await apiClient.get('/analytics/users', { params });
  return extractData<UserAnalytics>(response);
}

// Get monthly order trends
export async function getMonthlyOrderTrends(options: DateRange = {}): Promise<MonthlyOrderTrends> {
  const params = rangeParams(options);

  const response = await apiClient.get('/analytics/orders/monthly', { params });
  return extractData<MonthlyOrderTrends>(response);
}

// Get regional analytics (farm and harvest stats by province/district)
export async function getRegionalAnalytics(): Promise<RegionalAnalytics> {
  const response = await apiClient.get('/analytics/regional');
  return extractData<RegionalAnalytics>(response);
}

// Get agent performance analytics (visits, service requests, reports)
export async function getAgentAnalytics(): Promise<AgentPerformance[]> {
  const response = await apiClient.get('/analytics/agents');
  return extractData<AgentPerformance[]>(response);
}

// Get farmer engagement analytics (farm size, tree count, verification rate)
export async function getFarmerAnalytics(): Promise<FarmerAnalytics> {
  const response = await apiClient.get('/analytics/farmers');
  return extractData<FarmerAnalytics>(response);
}
