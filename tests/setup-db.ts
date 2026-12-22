import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { localDatabaseUrl, pool, transaction } from '../lib/db';
import { initializeSchema, seedDemo } from '../scripts/db-data';

export async function setupTestDatabase() {
 const baseUrl = process.env.ORDERTRACK_TEST_DATABASE_URL || localDatabaseUrl;
 const control = new Pool({connectionString:baseUrl,connectionTimeoutMillis:5000});
 const schema = `ordertrack_test_${randomUUID().replaceAll('-','')}`;
 const url = new URL(baseUrl);
 const dir = mkdtempSync(join(tmpdir(),'ordertrack-test-'));
 url.searchParams.set('options',`-c search_path=${schema}`);
 process.env.DATABASE_URL=url.toString();
 process.env.ORDERTRACK_SESSION_KEY_FILE=join(dir,'session.key');

 async function dispose() {
  try {
   await pool().end();
   await control.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
   await control.end();
   rmSync(dir,{recursive:true,force:true});
  }
 }

 try {
  await control.query(`CREATE SCHEMA ${schema}`);
  await transaction(async (db) => {
   await initializeSchema(db);
   await seedDemo(db);
  });
  return dispose;
 } catch (error) {
  await dispose();
  throw error;
 }
}
