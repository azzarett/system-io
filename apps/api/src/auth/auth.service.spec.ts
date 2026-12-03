import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import { Database } from '../database/database.service';
import { AuthService } from './auth.service';
import { hashPassword } from './password';

const user = { id: 'test-user', email: 'owner@example.test' };
const password = 'test password';
const ttlSeconds = 900;

jest.mock('../config', () => ({
  readConfig: () => ({ sessionTtlSeconds: ttlSeconds }),
}));

describe('AuthService', () => {
  const query = jest.fn<Promise<{ rows: object[] }>, [string, unknown[]]>();
  let auth: AuthService;
  let account: typeof user & { password_hash: string };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      providers: [AuthService, { provide: Database, useValue: { query } }],
    }).compile();
    auth = module.get(AuthService);
    account = { ...user, password_hash: await hashPassword(password) };
  });

  beforeEach(() => {
    query.mockReset();
  });

  it.each(['unknown account', 'wrong password'])(
    'returns the same invalid credentials error for %s',
    async (attempt) => {
      query.mockResolvedValueOnce({
        rows: attempt === 'wrong password' ? [account] : [],
      });

      await expect(
        auth.login(user.email, 'wrong password'),
      ).rejects.toMatchObject({
        status: 401,
        response: {
          code: 'invalid_credentials',
          message: 'Invalid email or password',
        },
      });
      expect(query).toHaveBeenCalledTimes(1);
    },
  );

  it('persists the session token hash with the configured TTL', async () => {
    query.mockResolvedValueOnce({ rows: [account] });
    query.mockResolvedValueOnce({ rows: [] });

    const session = await auth.login(user.email, password);

    expect(session.user).toEqual(user);
    expect(session.sessionTtlSeconds).toBe(ttlSeconds);
    expect(session.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('make_interval(secs => $3)'),
      [
        createHash('sha256').update(session.token).digest('hex'),
        user.id,
        ttlSeconds,
      ],
    );
  });
});
