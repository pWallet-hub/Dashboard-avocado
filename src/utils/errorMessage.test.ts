import { describe, expect, it } from 'vitest';
import { errorMessage } from './errorMessage';

describe('errorMessage', () => {
  it('uses the message apiClient built, not the envelope', () => {
    const err = Object.assign(new Error('phone Invalid phone; email Invalid email'), {
      response: { data: { message: 'Validation failed', errors: [{ field: 'phone', message: 'Invalid phone' }] } },
    });
    expect(errorMessage(err, 'fallback')).toBe('phone Invalid phone; email Invalid email');
  });

  it('falls back when there is no message', () => {
    expect(errorMessage(new Error(''), 'fallback')).toBe('fallback');
    expect(errorMessage(undefined, 'fallback')).toBe('fallback');
    expect(errorMessage({ message: 1 }, 'fallback')).toBe('fallback');
  });

  it('accepts a thrown string', () => {
    expect(errorMessage('boom', 'fallback')).toBe('boom');
  });
});
