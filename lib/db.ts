import { Pool, type PoolClient, type QueryResultRow } from 'pg';

const globalDb = globalThis as typeof globalThis & { ordertrackPool?: Pool };
export const localDatabaseUrl = 'postgresql://ordertrack:ordertrack_demo@127.0.0.1:55432/ordertrack';
export type Database = Pick<PoolClient, 'query'>;

export function pool() {
 if (!globalDb.ordertrackPool) {
  const instance = new Pool({
   connectionString: process.env.DATABASE_URL || localDatabaseUrl,
   connectionTimeoutMillis: 5000,
  });
  instance.on('error', (error) => console.error('Ошибка соединения PostgreSQL:', error.message));
  globalDb.ordertrackPool = instance;
 }
 return globalDb.ordertrackPool;
}

export async function one<T extends QueryResultRow>(db: Database, sql: string, values: unknown[] = []) {
 return (await db.query<T>(sql, values)).rows[0] as T | undefined;
}

export async function all<T extends QueryResultRow>(db: Database, sql: string, values: unknown[] = []) {
 return (await db.query<T>(sql, values)).rows;
}

export async function transaction<T>(work: (db: Database) => Promise<T>, begin = 'BEGIN') {
 const connection = await pool().connect();
 let destroy = false;
 try {
  await connection.query(begin);
  const result = await work(connection);
  await connection.query('COMMIT');
  return result;
 } catch (error) {
  try {
   await connection.query('ROLLBACK');
  } catch {
   destroy = true;
  }
  throw error;
 } finally {
  connection.release(destroy);
 }
}
