import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('salts stored verifiers and compares passwords verbatim', async () => {
    const password = ' example password ';
    const hash = await hashPassword(password);
    expect(await hashPassword(password)).not.toBe(hash);
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword(password.trim(), hash)).toBe(false);
  });

  it('rejects missing or invalid account verifiers', async () => {
    expect(await verifyPassword('password', undefined)).toBe(false);
    expect(await verifyPassword('password', 'invalid hash')).toBe(false);
  });
});
