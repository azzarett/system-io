import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConfigError, readDemoCredentials } from '../config';
import { createPool } from '../database/pool';
import { credentialsSchema } from './credentials';
import { hashPassword } from './password';

export async function provisionDemoUser(
  pool: Pool,
  email: string,
  password: string,
) {
  const credentials = credentialsSchema.parse({ email, password });
  const passwordHash = await hashPassword(credentials.password);
  const { rowCount } = await pool.query(
    `INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING`,
    [randomUUID(), credentials.email, passwordHash],
  );
  return rowCount === 1;
}

async function main() {
  const { email, password } = readDemoCredentials();
  const pool = createPool();
  try {
    const created = await provisionDemoUser(pool, email, password);
    console.log(
      created ? 'Demo account created' : 'Demo account already exists',
    );
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof ConfigError
        ? error.message
        : 'Demo account provisioning failed. Check database access and schema initialization.',
    );
    process.exitCode = 1;
  });
}
