import { DatabaseSync } from 'node:sqlite';
import { one, pool, transaction } from '../lib/db';
import { alignIdentities, initializeSchema, tables } from './db-data';

const sourcePath = process.argv[2] ?? 'data/ordertrack.sqlite';
const flags = new Set(['archived','stock_ready','finance','logistics','analytics','export','import','blocked']);
const source = new DatabaseSync(sourcePath,{readOnly:true});

try {
 source.exec('BEGIN');
 const counts = await transaction(async (db) => {
  await initializeSchema(db);
  await db.query(`LOCK TABLE ${tables.join(', ')} IN SHARE ROW EXCLUSIVE MODE`);
  for (const table of tables) {
   if (await one(db,`SELECT 1 FROM ${table} LIMIT 1`)) {
    throw new Error('В PostgreSQL уже есть данные OrderTrack. Для переноса нужна пустая целевая база.');
   }
  }
  const counts: Record<string,number> = {};
  for (const table of tables) {
   const select = source.prepare(`SELECT * FROM ${table}`);
   select.setReadBigInts(true);
   const fields = select.columns().map(column=>column.name);
   if (fields.some(field=>!/^[a-z][a-z0-9_]*$/.test(field))) {
    throw new Error(`Некорректное имя столбца в таблице ${table}.`);
   }
   const names = fields.map(field=>`"${field}"`).join(',');
   const placeholders = fields.map((_,index)=>`$${index+1}`).join(',');
   const insert = `INSERT INTO ${table}(${names}) VALUES(${placeholders})`;
   counts[table]=0;
   for (const row of select.iterate()) {
    await db.query(insert,fields.map(field=>flags.has(field)?Boolean(row[field]):row[field]));
    counts[table]++;
   }
  }
  await alignIdentities(db);
  return counts;
 });
 console.table(counts);
 console.log('Перенос завершён. SQLite открыт только для чтения.');
} finally {
 source.close();
 await pool().end();
}
