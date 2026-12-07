import { describe, expect, it } from 'vitest';
import { errMsg, farmerInfoBody } from './farmerShared';
import type { FarmerInformation } from '../../services/farmer-information';

const info = { farmer_id: 'f1', user_info: { full_name: 'A' }, farmer_profile: { tree_count: 3 } } as unknown as FarmerInformation;

describe('farmerInfoBody', () => {
  it('unwraps the { success, data } envelope', () => {
    expect(farmerInfoBody({ success: true, data: info })).toBe(info);
  });
  it('accepts the bare record older APIs sent', () => {
    expect(farmerInfoBody(info)).toBe(info);
  });
  it('returns undefined for no response', () => {
    expect(farmerInfoBody(undefined)).toBeUndefined();
    expect(farmerInfoBody(null)).toBeUndefined();
  });
});

describe('errMsg', () => {
  it('shows the message apiClient built, not the raw response message', () => {
    const err = Object.assign(new Error('phone: Invalid phone'), { response: { data: { message: 'Validation failed' } } });
    expect(errMsg(err)).toBe('phone: Invalid phone');
  });
  it('falls back when there is no message', () => {
    expect(errMsg(null, 'Nope')).toBe('Nope');
    expect(errMsg(new Error(''), 'Nope')).toBe('Nope');
  });
});
