import { describe, expect, it } from 'vitest';
import { isValidPhone } from './phone';

describe('isValidPhone (mirrors dash-api profile validator)', () => {
  it('accepts common spellings', () => {
    ['+250788123456', '0788123456', '0788 123 456', '(078) 812-3456'].forEach((p) => expect(isValidPhone(p)).toBe(true));
  });
  it('rejects too short, too long or letters', () => {
    ['788123456', '+250 (788) 123-456', '07881234ab'].forEach((p) => expect(isValidPhone(p)).toBe(false));
  });
});
