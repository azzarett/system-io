import { randomUUID } from 'node:crypto';
import { readConfig, readDatabaseUrl, readDemoCredentials } from './config';

const local = {
  NODE_ENV: 'development',
  PORT: '3000',
  APP_ORIGIN: 'http://localhost:5173/',
  DATABASE_URL: 'postgresql:///forms?host=/tmp',
  SESSION_TTL_SECONDS: '86400',
};
const production = {
  ...local,
  NODE_ENV: 'production',
  APP_ORIGIN: 'https://forms.example.test',
  DATABASE_URL: 'postgresql://db.example.test/forms?sslmode=verify-full',
  TRUST_PROXY: 'true',
};

describe('server environment', () => {
  it('accepts a local socket and an exact production origin behind one proxy', () => {
    expect(readConfig(local)).toMatchObject({
      port: 3000,
      origin: 'http://localhost:5173',
      trustProxy: false,
    });
    expect(readConfig(production)).toMatchObject({
      mode: 'production',
      trustProxy: true,
      sessionTtlSeconds: 86400,
    });
  });
  it.each(Object.keys(local))('requires %s before serving traffic', (key) => {
    expect(() => readConfig({ ...local, [key]: undefined })).toThrow(key);
  });
  it.each([
    ['PORT', '65536'],
    ['PORT', '3000x'],
    ['NODE_ENV', 'prod'],
    ['SESSION_TTL_SECONDS', '0'],
    ['TRUST_PROXY', 'all'],
    ['DATABASE_URL', 'https://db.test/forms'],
    ['DATABASE_URL', 'postgresql://localhost/'],
    ['APP_ORIGIN', 'http://example.test'],
    ['APP_ORIGIN', 'https:example.test'],
    ['APP_ORIGIN', 'https://example.test/a/..'],
    ['APP_ORIGIN', 'https://example.test/path'],
    ['APP_ORIGIN', 'https://user@example.test'],
    ['APP_ORIGIN', 'https://example.test/?query'],
    ['DATABASE_URL', 'postgresql://db.test/forms?sslmode=disable'],
    [
      'DATABASE_URL',
      'postgresql://db.test/forms?sslmode=verify-full&sslmode=disable',
    ],
  ])('rejects invalid %s', (key, value) => {
    expect(() => readConfig({ ...production, [key]: value })).toThrow(key);
  });
  it('keeps secret values out of configuration errors', () => {
    const marker = randomUUID();
    const invalidDb = () =>
      readDatabaseUrl({
        DATABASE_URL: 'https://user:' + marker + '@db.test/forms',
      });
    expect(invalidDb).toThrow('DATABASE_URL');
    expect(invalidDb).not.toThrow(marker);
    const weak = marker.slice(0, 8);
    const invalidDemo = () =>
      readDemoCredentials({
        DEMO_EMAIL: 'user@example.test',
        DEMO_PASSWORD: weak,
      });
    expect(invalidDemo).toThrow('DEMO_PASSWORD');
    expect(invalidDemo).not.toThrow(weak);
  });
});
