import { Pool, PoolClient, QueryResultRow } from 'pg';
import { config } from './config';

export const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });
pool.on('connect', (c) => {
  c.query("SET TIME ZONE 'Europe/Samara'").catch(() => undefined);
});

export type Queryable = Pick<Pool | PoolClient, 'query'>;

/** SELECT: все строки (параметризованные запросы — защита от SQL-инъекций). */
export async function q<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db: Queryable = pool): Promise<T[]> {
  return (await db.query<T>(sql, params as any[])).rows;
}

export async function q1<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db: Queryable = pool): Promise<T | null> {
  return (await q<T>(sql, params, db))[0] ?? null;
}

export async function exec(sql: string, params: unknown[] = [], db: Queryable = pool): Promise<number> {
  return (await db.query(sql, params as any[])).rowCount ?? 0;
}

export async function withTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

type Vals = Record<string, unknown>;
const SKIP = new Set(['updated_at', 'password_hash']);

/** Запись в audit_log: по одной строке на каждое изменённое поле. */
export async function audit(
  uid: number | null, action: string, table: string, recordId: number | null,
  oldV: Vals = {}, newV: Vals = {}, db: Queryable = pool,
): Promise<void> {
  const sql = `INSERT INTO audit_log (user_id, action, table_name, record_id, field_name, old_value, new_value)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`;
  const s = (v: unknown) => (v === null || v === undefined ? null : String(v));
  const fields = Array.from(new Set([...Object.keys(oldV), ...Object.keys(newV)]));
  let logged = false;
  for (const f of fields) {
    if (SKIP.has(f)) continue;
    const o = s(oldV[f]);
    const n = s(newV[f]);
    if (action === 'update' && (o ?? '') === (n ?? '')) continue;
    await db.query(sql, [uid, action, table, recordId, f, o, n]);
    logged = true;
  }
  if (!logged) await db.query(sql, [uid, action, table, recordId, null, null, null]);
}
