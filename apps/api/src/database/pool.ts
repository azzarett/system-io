import { Pool } from 'pg';

import { readDatabaseUrl } from '../config';

export function createPool() {
  return new Pool({
    connectionString: readDatabaseUrl(),
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 5000,
  });
}
