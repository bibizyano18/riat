// Только сервер: браузер обращается к API, прямого доступа к SQLite у него нет.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
const globalDb = globalThis as typeof globalThis & { ordertrackDb?: DatabaseSync };
export function passwordHash(password:string) {
 const salt=randomBytes(16).toString('hex');
 return `${salt}:${scryptSync(password,salt,32).toString('hex')}`;
}
export function passwordMatches(password:string, hash:string) {
 const [salt,digest]=hash.split(':'); if(!salt||!digest)return false;
 const actual=scryptSync(password,salt,32), expected=Buffer.from(digest,'hex');
 return actual.length===expected.length && timingSafeEqual(actual,expected);
}
export function db() {
 if(globalDb.ordertrackDb)return globalDb.ordertrackDb;
 const path=resolve(process.env.ORDERTRACK_DB||'data/ordertrack.sqlite');mkdirSync(dirname(path),{recursive:true});
 const conn=new DatabaseSync(path);conn.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 conn.exec(readFileSync(resolve('sql/schema.sql'),'utf8'));globalDb.ordertrackDb=conn;
 seed();return conn;
}
export function all<T>(sql:string,...params:SQLInputValue[]):T[]{return db().prepare(sql).all(...params) as T[]}
export function one<T>(sql:string,...params:SQLInputValue[]):T|undefined{return db().prepare(sql).get(...params) as T|undefined}
export function run(sql:string,...params:SQLInputValue[]){return db().prepare(sql).run(...params)}
// Внутри callback нет await: все операции проходят в одной синхронной транзакции.
export function transaction<T>(work:()=>T):T {
 const conn=db();conn.exec('BEGIN IMMEDIATE');
 try{const result=work();conn.exec('COMMIT');return result}catch(error){conn.exec('ROLLBACK');throw error}
}
function seed(){
 transaction(()=>{
  if(one('SELECT id FROM app_user LIMIT 1'))return;
  run('INSERT INTO client(id,name,email,phone) VALUES (1,?,?,?),(2,?,?,?)','ООО «Север»','sever@example.test','+7 (000) 000-00-01','ИП Соколова','sokolova@example.test','+7 (000) 000-00-02');
  for(const [id,login,role,client] of [[1,'client.demo','client',1],[2,'manager.demo','manager',null],[3,'admin.demo','admin',null]] as const)
   run('INSERT INTO app_user(id,login,password_hash,role,client_id) VALUES(?,?,?,?,?)',id,login,passwordHash('Demo123!'),role,client);
  for(const [id,sku,name,unit,price] of [[1,'P-001','Бумага офисная А4','уп.',42000],[2,'P-002','Папка для документов','шт.',18000],[3,'P-003','Маркер чёрный','шт.',9500]] as const)
   run('INSERT INTO product(id,sku,name,unit,price_minor) VALUES(?,?,?,?,?)',id,sku,name,unit,price);
  const date=new Date().toISOString();
  run('INSERT INTO sales_order(id,client_id,status_code,created_at,address,stock_ready) VALUES(1041,2,?,?,?,1),(1042,1,?,?,?,0)','ready',date,'Санкт-Петербург, учебный адрес 2','accepted',date,'Санкт-Петербург, учебный адрес 1');
  run('INSERT INTO order_item VALUES(1041,1,3,?,30,9500),(1042,1,1,?,20,42000),(1042,2,2,?,10,18000)','Маркер чёрный','Бумага офисная А4','Папка для документов');
  run('INSERT INTO payment(order_id,state,amount_minor,idempotency_key,occurred_at) VALUES(1041,?,?,?,?)','confirmed',285000,'seed-payment',date);
  for(const [id,status] of [[1041,'ready'],[1042,'accepted']])run('INSERT INTO order_event(order_id,actor_id,to_status,description,occurred_at) VALUES(?,2,?,?,?)',id,status,'Создан учебный заказ',date);
 });
}
