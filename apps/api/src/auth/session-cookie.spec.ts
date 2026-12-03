import { sessionCookieOptions } from './session-cookie';

describe('session cookies', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['development', 'http://localhost:3000', false],
    ['development', 'https://local.example.test', true],
    ['production', 'https://forms.example.test', true],
  ])('sets cookie attributes for %s at %s', (mode, origin, secure) => {
    jest.replaceProperty(process, 'env', {
      NODE_ENV: mode,
      APP_ORIGIN: origin,
      PORT: '3000',
      DATABASE_URL: 'postgresql://localhost/test?sslmode=verify-full',
      SESSION_TTL_SECONDS: '900',
    });

    expect(sessionCookieOptions()).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/api',
    });
  });
});
