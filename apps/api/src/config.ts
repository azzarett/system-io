import { z } from 'zod';
import { credentialsSchema } from './auth/credentials';

type Env = NodeJS.ProcessEnv;
export class ConfigError extends Error {}

function invalid(key: string, expected: string): never {
  throw new ConfigError(`Invalid configuration: ${key} — ${expected}.`);
}

function integer(env: Env, key: string, max: number) {
  const raw = env[key] ?? '';
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < 1 || value > max) {
    invalid(key, `expected an integer between 1 and ${max}`);
  }
  return value;
}

function url(env: Env, key: string) {
  const raw = env[key];
  if (!raw || /\s/.test(raw) || !/^[a-z]+:\/\//i.test(raw))
    invalid(key, 'expected an absolute URL');
  try {
    decodeURI(raw);
    return new URL(raw);
  } catch {
    invalid(key, 'expected a valid URL');
  }
}

export function readDatabaseUrl(env: Env = process.env) {
  const db = url(env, 'DATABASE_URL');
  if (
    !['postgres:', 'postgresql:'].includes(db.protocol) ||
    (!db.hostname && !db.searchParams.get('host')?.startsWith('/')) ||
    !/^\/[^/]+$/.test(db.pathname) ||
    db.hash
  ) {
    invalid('DATABASE_URL', 'expected a PostgreSQL URL with a database name');
  }
  if (
    env.NODE_ENV === 'production' &&
    (db.searchParams.getAll('sslmode').length !== 1 ||
      db.searchParams.get('sslmode') !== 'verify-full')
  ) {
    invalid('DATABASE_URL', 'production requires sslmode=verify-full');
  }
  return db.href;
}

export function readDemoCredentials(env: Env = process.env) {
  const email = credentialsSchema.shape.email.safeParse(env.DEMO_EMAIL);
  if (!email.success) invalid('DEMO_EMAIL', 'expected a valid email address');
  const password = z.string().min(12).max(1024).safeParse(env.DEMO_PASSWORD);
  if (!password.success)
    invalid('DEMO_PASSWORD', 'expected 12–1024 characters');
  return { email: email.data, password: password.data };
}

export function readConfig(env: Env = process.env) {
  const mode = env.NODE_ENV;
  if (mode !== 'development' && mode !== 'test' && mode !== 'production') {
    invalid('NODE_ENV', 'expected development, test or production');
  }

  const appUrl = url(env, 'APP_ORIGIN');
  if (
    !/^https?:\/\/[^/?#\\]+\/?$/i.test(env.APP_ORIGIN ?? '') ||
    (mode === 'production' && appUrl.protocol !== 'https:') ||
    appUrl.username ||
    appUrl.password ||
    ![appUrl.origin, appUrl.origin + '/'].includes(appUrl.href)
  ) {
    invalid(
      'APP_ORIGIN',
      'expected an HTTP(S) origin only, HTTPS in production',
    );
  }

  const proxy = env.TRUST_PROXY ?? 'false';
  if (proxy !== 'true' && proxy !== 'false') {
    invalid('TRUST_PROXY', 'expected true (one trusted hop) or false');
  }
  return {
    mode,
    port: integer(env, 'PORT', 65535),
    origin: appUrl.origin,
    databaseUrl: readDatabaseUrl(env),
    sessionTtlSeconds: integer(env, 'SESSION_TTL_SECONDS', 30 * 24 * 60 * 60),
    trustProxy: proxy === 'true',
    useRenderEdgeIp: proxy === 'true' && env.RENDER === 'true',
  };
}
