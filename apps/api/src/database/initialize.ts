import { ConfigError } from '../config';
import type { Pool } from 'pg';
import { createPool } from './pool';

export async function initializeDatabase(pool: Pool) {
  const client = await pool.connect();
  let initialized = false;
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id uuid PRIMARY KEY,
        email text NOT NULL UNIQUE,
        password_hash text NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash text PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );

      CREATE TABLE IF NOT EXISTS forms (
        id uuid PRIMARY KEY,
        owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title text NOT NULL DEFAULT 'Новая форма' CHECK (char_length(title) <= 120),
        status text NOT NULL DEFAULT 'draft',
        fields jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(fields) = 'array'),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS forms_owner_created_idx
        ON forms (owner_id, created_at DESC, id DESC);

      ALTER TABLE forms
        ADD COLUMN IF NOT EXISTS public_id uuid,
        ADD COLUMN IF NOT EXISTS published_at timestamptz,
        ADD COLUMN IF NOT EXISTS closed_at timestamptz;

      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'forms'::regclass AND conname = 'forms_lifecycle_check'
        ) THEN
          ALTER TABLE forms
            DROP CONSTRAINT IF EXISTS forms_status_check,
            ADD CONSTRAINT forms_lifecycle_check CHECK (
              (status = 'draft' AND public_id IS NULL AND published_at IS NULL AND closed_at IS NULL)
              OR
              (status = 'published' AND public_id IS NOT NULL AND published_at IS NOT NULL AND closed_at IS NULL)
              OR
              (status = 'closed' AND public_id IS NOT NULL AND published_at IS NOT NULL AND closed_at IS NOT NULL)
            );
        END IF;
      END $$;

      CREATE UNIQUE INDEX IF NOT EXISTS forms_public_id_idx
        ON forms (public_id);

      CREATE TABLE IF NOT EXISTS submissions (
        id uuid PRIMARY KEY,
        form_id uuid NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
        answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object'),
        submitted_at timestamptz NOT NULL DEFAULT clock_timestamp()
      );

      CREATE INDEX IF NOT EXISTS submissions_form_submitted_idx
        ON submissions (form_id, submitted_at DESC, id DESC);
    `);
    await client.query('COMMIT');
    initialized = true;
  } finally {
    client.release(!initialized);
  }
}

async function main() {
  const pool = createPool();
  try {
    await initializeDatabase(pool);
    console.log('PostgreSQL schema initialized');
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof ConfigError
        ? error.message
        : 'Schema initialization failed. Check DATABASE_URL and database permissions.',
    );
    process.exitCode = 1;
  });
}
