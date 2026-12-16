import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword, DUMMY_HASH, newToken } from '../src/auth';

describe('passwords', () => {
  it('verifies the right password only', async () => {
    const h = await hashPassword('secret123');
    expect(h.startsWith('pbkdf2$100000$')).toBe(true);
    expect(await verifyPassword('secret123', h)).toBe(true);
    expect(await verifyPassword('secret124', h)).toBe(false);
  });
  it('dummy hash never matches', async () => {
    expect(await verifyPassword('', DUMMY_HASH)).toBe(false);
  });
  it('tokens are url-safe and unique', () => {
    const a = newToken(), b = newToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
