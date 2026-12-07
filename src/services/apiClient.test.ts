import { describe, it, expect, vi } from 'vitest';
import type { AxiosResponse } from 'axios';
import { extractPage, extractListPage, fetchAllPages } from './apiClient';

const res = (body: unknown) => ({ data: body }) as AxiosResponse;
const meta = (page: number, totalPages: number, total: number, limit = 2) => ({
  pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
});

describe('extractPage', () => {
  it('returns data and meta.pagination', () => {
    const page = extractPage<number>(res({ success: true, data: [1, 2], meta: meta(2, 3, 6) }));
    expect(page.data).toEqual([1, 2]);
    expect(page.pagination).toMatchObject({ page: 2, totalPages: 3, total: 6 });
  });

  it('falls back to [] and {} when the response has neither', () => {
    expect(extractPage(res({ success: true, data: { not: 'a list' } }))).toEqual({ data: [], pagination: {} });
    expect(extractPage(undefined)).toEqual({ data: [], pagination: {} });
  });
});

describe('extractListPage', () => {
  it('maps meta.pagination to the currentPage/totalItems shape', () => {
    const page = extractListPage<number>(res({ success: true, data: [1, 2], meta: meta(3, 5, 10) }), { page: 1, limit: 99 });
    expect(page.pagination).toEqual({ currentPage: 3, totalPages: 5, totalItems: 10, itemsPerPage: 2 });
  });

  it('uses the requested page/limit when the API sent no pagination', () => {
    const page = extractListPage<number>(res({ success: true, data: [1, 2, 3] }), { page: 4, limit: 20 });
    expect(page.pagination).toEqual({ currentPage: 4, totalPages: 1, totalItems: 3, itemsPerPage: 20 });
  });
});

describe('fetchAllPages', () => {
  it('follows hasNext until the last page', async () => {
    const fetchPage = vi.fn(async (page: number) =>
      res({ success: true, data: [page * 10, page * 10 + 1], meta: meta(page, 3, 6) })
    );
    expect(await fetchAllPages<number>(fetchPage)).toEqual([10, 11, 20, 21, 30, 31]);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it('stops after one request when the API sends no pagination', async () => {
    const fetchPage = vi.fn(async () => res({ success: true, data: ['a'] }));
    expect(await fetchAllPages<string>(fetchPage)).toEqual(['a']);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('stops at maxPages', async () => {
    const fetchPage = vi.fn(async (page: number) => res({ success: true, data: [page], meta: meta(page, 100, 100, 1) }));
    expect(await fetchAllPages<number>(fetchPage, 2)).toEqual([1, 2]);
  });
});
