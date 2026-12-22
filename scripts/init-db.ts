import { pool, transaction } from '../lib/db';
import { initializeSchema, seedDemo } from './db-data';

try {
 await transaction(async (db) => {
  await initializeSchema(db);
  if (!process.argv.includes('--schema-only')) await seedDemo(db);
 });
 console.log('Схема OrderTrack установлена.');
} finally {
 await pool().end();
}
