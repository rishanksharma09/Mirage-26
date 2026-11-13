import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const connectionString =
  process.env.DATABASE_URL || 'postgresql://postgres:postgrespassword@localhost:5432/mirage_db';

export const pool = new Pool({
  connectionString,
  max: Number(process.env.PG_POOL_MAX) || 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[Postgres] Unexpected error on idle client:', err);
});

/**
 * Execute a query with parameters
 */
export async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params?: any[]
): Promise<pg.QueryResult<T>> {
  const start = Date.now();
  try {
    const res = await pool.query<T>(text, params);
    const duration = Date.now() - start;
    if (process.env.NODE_ENV === 'development') {
      console.log(`[Postgres] executed query (${duration}ms):`, { text, rows: res.rowCount });
    }
    return res;
  } catch (error) {
    console.error(`[Postgres] Query error:`, { text, error });
    throw error;
  }
}

/**
 * Runs initial schema migration if tables do not exist
 */
export async function initPostgres(): Promise<void> {
  try {
    const candidates = [
      path.resolve(process.cwd(), 'src/db/schema.sql'),
      path.resolve(process.cwd(), 'schema.sql'),
    ];
    const schemaFile = candidates.find((f) => fs.existsSync(f));
    if (schemaFile) {
      const sql = fs.readFileSync(schemaFile, 'utf8');
      await pool.query(sql);
      console.log('[Postgres] Initialized schema successfully.');
    }
  } catch (err) {
    console.warn('[Postgres] Schema initialization notice (DB may be offline):', (err as Error).message);
  }
}
