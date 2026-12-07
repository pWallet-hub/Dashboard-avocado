import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';

// Real helpers (extractData, extractPage …), mocked HTTP verbs.
vi.mock('./apiClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./apiClient')>();
  return { ...actual, default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

import apiClient from './apiClient';
import { listFarms } from './farmsService';
import { listOrders, createOrder } from './orderService';
import { getAllProducts, createProduct } from './productsService';
import { updateTraining } from './trainingService';
import { createReport, hasReportLocation } from './reportsService';
import { listFarmTrees } from './treesService';
import { csvCell, shopsToCsv } from './shopService';
import { scheduleVisit } from './visitsService';
import { createUser } from './usersService';
import { updateUserInfo, hasFarmerProfile } from './farmer-information';
import { updateProfile } from './authService';
import { cancelPropertyEvaluationRequest, assignAgentToPropertyEvaluation } from './serviceRequestsService';
import { createTransaction } from './marketStorageService';
import { getBoundaries } from './geographyService';

const api = apiClient as unknown as { get: Mock; post: Mock; put: Mock; delete: Mock };
const ok = (data: unknown, extra: Record<string, unknown> = {}) => ({ data: { success: true, data, ...extra } });
const paged = (data: unknown[], page: number, totalPages: number, total: number, limit = 10) =>
  ok(data, { meta: { pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 } } });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('pagination from meta.pagination', () => {
  it('listFarms returns the real page count', async () => {
    api.get.mockResolvedValue(paged([{ id: 'f1' }], 2, 7, 70));
    const res = await listFarms({ page: 2, limit: 10 });
    expect(res.pagination).toEqual({ currentPage: 2, totalPages: 7, totalItems: 70, itemsPerPage: 10 });
  });

  it('listOrders returns the real page count', async () => {
    api.get.mockResolvedValue(paged([{ id: 'o1' }], 1, 3, 25));
    expect((await listOrders({ limit: 10 })).pagination.totalPages).toBe(3);
  });

  it('listFarmTrees reads every page', async () => {
    api.get
      .mockResolvedValueOnce(paged([{ id: 't1' }], 1, 2, 2, 1))
      .mockResolvedValueOnce(paged([{ id: 't2' }], 2, 2, 2, 1));
    expect((await listFarmTrees('farm-1')).map((t) => t.id)).toEqual(['t1', 't2']);
    expect(api.get).toHaveBeenCalledWith('/trees/farm/farm-1', { params: { page: 2, limit: 100 } });
  });
});

describe('productsService', () => {
  it('sends price filters as price_min/price_max', async () => {
    api.get.mockResolvedValue(paged([], 1, 1, 0));
    await getAllProducts({ min_price: 100, max_price: 500 });
    expect(api.get).toHaveBeenCalledWith('/products', { params: { price_min: 100, price_max: 500 } });
  });

  it('accepts every category the API allows', async () => {
    api.post.mockResolvedValue(ok({ id: 'p1' }));
    await createProduct({ name: 'Seedlings', category: 'seeds', price: 1, quantity: 1, unit: 'piece', supplier_id: 's1' });
    expect(api.post).toHaveBeenCalled();
  });
});

describe('orderService.createOrder', () => {
  it('does not require customer_id', async () => {
    api.post.mockResolvedValue(ok({ id: 'o1' }));
    const address = { full_name: 'A', phone: '0788', street_address: 'St', city: 'Kigali', province: 'Kigali', country: 'Rwanda' };
    await createOrder({ items: [{ product_id: 'p', quantity: 1 }], shipping_address: address });
    expect(api.post).toHaveBeenCalledWith('/orders', expect.not.objectContaining({ customer_id: expect.anything() }));
  });
});

describe('trainingService.updateTraining', () => {
  it('publishes through /publish instead of sending status to PUT /training/:id', async () => {
    api.put
      .mockResolvedValueOnce(ok({ id: 't1', status: 'draft' }))
      .mockResolvedValueOnce(ok({ id: 't1', status: 'published' }));
    const res = await updateTraining('t1', { title: 'New', status: 'published' });
    expect(api.put).toHaveBeenNthCalledWith(1, '/training/t1', { title: 'New' });
    expect(api.put).toHaveBeenNthCalledWith(2, '/training/t1/publish');
    expect(res.status).toBe('published');
  });

  it('refuses to move content back to draft', async () => {
    await expect(updateTraining('t1', { status: 'draft' })).rejects.toThrow(/draft/);
    expect(api.put).not.toHaveBeenCalled();
  });
});

describe('reportsService', () => {
  it('accepts a { lat, lng, address } location', async () => {
    api.post.mockResolvedValue(ok({ id: 'r1' }));
    await createReport({
      title: 'T', description: 'D', report_type: 'inspection', scheduled_date: '2026-01-01',
      location: { lat: -1.9, lng: 30.1, address: 'Kigali' },
    });
    expect(api.post).toHaveBeenCalled();
  });

  it('hasReportLocation', () => {
    expect(hasReportLocation('  ')).toBe(false);
    expect(hasReportLocation({ address: 'Musanze' })).toBe(true);
    expect(hasReportLocation({ lat: 0, lng: 0 })).toBe(true);
    expect(hasReportLocation({})).toBe(false);
  });
});

describe('shop CSV export', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
  });

  it('keeps one row per shop', () => {
    const csv = shopsToCsv([{
      id: '1', shopName: 'Shop, Ltd', description: 'Two\nlines', province: 'Kigali', district: 'Gasabo',
      ownerName: 'O', ownerEmail: 'o@x.rw', ownerPhone: '0788', createdAt: '',
    }]);
    expect(csv.split('\n')[1]).toBe('1,"Shop, Ltd","Two');
  });
});

describe('visitsService.scheduleVisit', () => {
  it('an agent defaults to their own id', async () => {
    localStorage.setItem('role', 'agent');
    localStorage.setItem('id', 'agent-1');
    api.post.mockResolvedValue(ok({ id: 'v1' }));
    await scheduleVisit({ farm_id: 'f1', scheduled_at: '2026-01-01T09:00:00Z' });
    expect(api.post).toHaveBeenCalledWith('/visits', expect.objectContaining({ agent_id: 'agent-1' }));
  });

  it('an admin must choose the agent', async () => {
    localStorage.setItem('role', 'admin');
    localStorage.setItem('id', 'admin-1');
    await expect(scheduleVisit({ farm_id: 'f1', scheduled_at: '2026-01-01T09:00:00Z' })).rejects.toThrow(/agent/);
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('usersService.createUser', () => {
  it('sends a shop manager with a location to POST /users', async () => {
    api.post.mockResolvedValue(ok({ id: 'u1' }));
    await createUser({ email: 'm@x.rw', full_name: 'M', role: 'shop_manager', district: 'Gasabo' });
    expect(api.post).toHaveBeenCalledWith('/users', expect.anything());
  });

  it('sends an agent to POST /users/agents', async () => {
    api.post.mockResolvedValue(ok({ id: 'u2' }));
    await createUser({ email: 'a@x.rw', full_name: 'A', role: 'agent', district: 'Gasabo' });
    expect(api.post).toHaveBeenCalledWith('/users/agents', { email: 'a@x.rw', full_name: 'A', district: 'Gasabo' });
  });
});

describe('farmer account and profile', () => {
  it('updateUserInfo saves name/phone through PUT /users/me', async () => {
    api.put.mockResolvedValue(ok({ id: 'u1' }));
    await updateUserInfo({ full_name: ' Jane ', phone: '0788000000' });
    expect(api.put).toHaveBeenCalledWith('/users/me', { full_name: 'Jane', phone: '0788000000' });
  });

  it('hasFarmerProfile is false when the API sends the empty legacy profile', async () => {
    api.get.mockResolvedValue(ok({ farmer_id: 'u1', user_info: {}, farmer_profile: {} }));
    expect(await hasFarmerProfile()).toBe(false);
    api.get.mockResolvedValue(ok({ farmer_id: 'u1', user_info: {}, farmer_profile: { id: 'fp1' } }));
    expect(await hasFarmerProfile()).toBe(true);
  });

  it('authService.updateProfile writes farmer fields to the FarmerProfile', async () => {
    localStorage.setItem('role', 'farmer');
    api.put.mockResolvedValue(ok({ id: 'u1', role: 'farmer' }));
    await updateProfile({ full_name: 'Jane', tree_count: 40 });
    expect(api.put).toHaveBeenCalledWith('/farmer-information/me', { tree_count: 40 });
    expect(api.put).toHaveBeenCalledWith('/auth/profile', { full_name: 'Jane' });
  });
});

describe('serviceRequestsService (property evaluation)', () => {
  it('cancel sends the reason as notes', async () => {
    api.put.mockResolvedValue(ok({ id: 'r1' }));
    await cancelPropertyEvaluationRequest('r1', { cancellation_reason: 'Farmer away' });
    expect(api.put).toHaveBeenCalledWith('/service-requests/r1/cancel', { notes: 'Farmer away' });
  });

  it('assign sends agent_id and scheduled_date', async () => {
    api.put.mockResolvedValue(ok({ id: 'r1' }));
    await assignAgentToPropertyEvaluation('r1', { agent_id: 'a1', scheduled_date: '2026-02-01' });
    expect(api.put).toHaveBeenCalledWith('/service-requests/r1/assign', { agent_id: 'a1', scheduled_date: '2026-02-01' });
  });
});

describe('marketStorageService.createTransaction', () => {
  it('does not require payer_id (the API uses the signed-in user)', async () => {
    api.post.mockResolvedValue(ok({ id: 'tx1' }));
    await createTransaction({ payee_id: 'u2', amount: 1000, type: 'payment', payment_method: 'cash' });
    expect(api.post).toHaveBeenCalledWith('/transactions', expect.not.objectContaining({ payer_id: expect.anything() }));
  });
});

describe('geographyService.getBoundaries', () => {
  it('passes sector and caches per sector', async () => {
    api.get.mockResolvedValue(ok({ type: 'FeatureCollection', features: [] }));
    await getBoundaries('cell', { district: 'Gasabo', sector: 'Remera' });
    await getBoundaries('cell', { district: 'Gasabo', sector: 'Kacyiru' });
    await getBoundaries('cell', { district: 'Gasabo', sector: 'Remera' });
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledWith('/geography/boundaries/cell', { params: { district: 'Gasabo', sector: 'Remera' } });
  });
});
