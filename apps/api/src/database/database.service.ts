import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { createPool } from './pool';

function databaseFailure(operation: string) {
  Logger.error(`PostgreSQL ${operation} failed`, Database.name);
  return new InternalServerErrorException({
    code: 'internal_error',
    message: 'Internal server error',
  });
}

@Injectable()
export class Database implements OnModuleDestroy {
  private readonly pool = createPool();

  constructor() {
    this.pool.on('error', () => {
      Logger.error('Idle PostgreSQL connection failed', Database.name);
    });
  }

  async query<Row extends object>(sql: string, values: unknown[]) {
    try {
      return await this.pool.query<Row>(sql, values);
    } catch {
      throw databaseFailure('query');
    }
  }

  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    let client: PoolClient;
    try {
      client = await this.pool.connect();
    } catch {
      throw databaseFailure('connection');
    }

    let discardClient = false;
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discardClient = true;
        Logger.error('PostgreSQL rollback failed', Database.name);
      }
      if (error instanceof HttpException) throw error;
      throw databaseFailure('transaction');
    } finally {
      client.release(discardClient);
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
