import { readFileSync } from 'node:fs';
import { one, type Database } from '../lib/db';
import { passwordHash } from '../lib/password';

// Родительские таблицы идут раньше зависимых: порядок подходит для переноса данных.
export const tables = [
 'client', 'app_user', 'product', 'import_batch', 'sales_order', 'order_item',
 'order_event', 'payment', 'shipment', 'notification', 'document', 'audit_event',
] as const;

export async function initializeSchema(db: Database) {
 await db.query("SELECT pg_advisory_xact_lock(hashtext('ordertrack:initialize'))");
 await db.query(readFileSync('sql/schema.sql','utf8'));
}

export async function alignIdentities(db: Database) {
 for (const table of tables) {
  if (table==='order_item') continue;
  await db.query(`SELECT setval(pg_get_serial_sequence($1,'id'),COALESCE(max(id),1),max(id) IS NOT NULL) FROM ${table}`,
   [`"${table}"`]);
 }
}

export async function seedDemo(db: Database) {
 if (await one(db,'SELECT id FROM app_user LIMIT 1')) return;
 await db.query(`INSERT INTO client(id,name,email,phone) VALUES
  (1,'ООО «Север»','sever@example.test','+7 (000) 000-00-01'),
  (2,'ИП Соколова','sokolova@example.test','+7 (000) 000-00-02')`);
 for (const [id,login,role,client] of [[1,'client.demo','client',1],[2,'manager.demo','manager',null],[3,'admin.demo','admin',null]] as const) {
  await db.query('INSERT INTO app_user(id,login,password_hash,role,client_id) VALUES($1,$2,$3,$4,$5)',
   [id,login,passwordHash('Demo123!'),role,client]);
 }
 await db.query(`INSERT INTO product(id,sku,name,unit,price_minor) VALUES
  (1,'P-001','Бумага офисная А4','уп.',42000),(2,'P-002','Папка для документов','шт.',18000),
  (3,'P-003','Маркер чёрный','шт.',9500)`);
 await db.query(`INSERT INTO sales_order(id,client_id,status_code,address,stock_ready) VALUES
  (1041,2,'ready','Санкт-Петербург, учебный адрес 2',true),
  (1042,1,'accepted','Санкт-Петербург, учебный адрес 1',false)`);
 await db.query(`INSERT INTO order_item VALUES
  (1041,1,3,'Маркер чёрный',30,9500),
  (1042,1,1,'Бумага офисная А4',20,42000),(1042,2,2,'Папка для документов',10,18000)`);
 await db.query(`INSERT INTO payment(order_id,state,amount_minor,idempotency_key)
  VALUES (1041,'confirmed',285000,'seed-payment')`);
 await db.query(`INSERT INTO order_event(order_id,actor_id,to_status,description) VALUES
  (1041,2,'ready','Создан учебный заказ'),(1042,2,'accepted','Создан учебный заказ')`);
 await alignIdentities(db);
}
