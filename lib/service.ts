// Бизнес-правила выполняются на сервере, независимо от состояния кнопок в React.
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseError } from 'pg';
import { one, transaction, type Database } from './db';
import * as repo from './repository';
import type { User, Permission, Order, Item, Status, Report, Client } from './types';

export class AppError extends Error {
 constructor(public status: number, message: string) { super(message); }
}

export function ensure(ok: unknown, status: number, message: string): asserts ok {
 if (!ok) throw new AppError(status,message);
}

export function object(value: unknown): Record<string,unknown> {
 ensure(value&&typeof value==='object'&&!Array.isArray(value),400,'Ожидается JSON-объект.');
 return value as Record<string,unknown>;
}

function text(value: unknown, max = 300) {
 ensure(typeof value==='string'&&value.trim().length>0&&value.trim().length<=max,400,'Заполните обязательные поля допустимой длины.');
 return value.trim();
}

function integer(value: unknown, min = 1, max = 2_147_483_647) {
 ensure(typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max,400,'Некорректное целое число.');
 return value;
}

export function allowed(user: User, permission: Permission) {
 return user.role==='admin'||user.role==='manager'&&user.permissions[permission];
}

function permit(user: User, permission: Permission) {
 ensure(allowed(user,permission),403,'Недостаточно полномочий.');
}

function admin(user: User) {
 ensure(user.role==='admin',403,'Действие доступно администратору.');
}

async function access(db: Database, user: User, id: number, lock = false) {
 const order = await repo.order(db,id,lock);
 ensure(order,404,'Заказ не найден.');
 ensure(user.role!=='client'||order.client===user.clientId,403,'Этот заказ недоступен.');
 return order;
}

function checkVersion(order: Order, candidate: unknown) {
 ensure(integer(candidate)===order.version,409,'Заказ изменён другим пользователем. Обновите данные.');
}

function editable(order: Order) {
 ensure(!['confirmed','unknown'].includes(order.pay)&&!['shipped','delivered','cancelled'].includes(order.status),409,'Изменение заказа недоступно.');
}

function active(order: Order) {
 ensure(!['shipped','delivered','cancelled'].includes(order.status),409,'Заказ уже закрыт для этой операции.');
}

const amount = (order: Order) => order.items.reduce((sum,item)=>sum+item.qty*Math.round(item.price*100),0);

async function checkedItems(db: Database, value: unknown, old?: Order): Promise<Item[]> {
 ensure(Array.isArray(value)&&value.length>0&&value.length<=100,400,'В заказе должно быть от 1 до 100 позиций.');
 const archivedRows = new Map<number,number>();
 const items: Item[] = [];
 for (const entry of value) {
  const row = object(entry);
  const product = await repo.product(db,integer(row.product));
  ensure(product,400,'Товар не найден.');
  if (product.archived) {
   const count = (archivedRows.get(product.id)??0)+1;
   ensure(old&&count<=old.items.filter(item=>item.product===product.id).length,400,'Архивный товар нельзя добавить.');
   archivedRows.set(product.id,count);
  }
  const prior = old?.items.find(item=>item.product===product.id);
  items.push({product:product.id,name:prior?.name??product.name,qty:integer(row.qty,1,10000),
   price:prior?.price??Number(product.price_minor)/100});
 }
 return items;
}

async function insertItems(db: Database, id: number, items: Item[]) {
 for (const [index,item] of items.entries()) {
  await db.query('INSERT INTO order_item VALUES($1,$2,$3,$4,$5,$6)',
   [id,index+1,item.product,item.name,item.qty,Math.round(item.price*100)]);
 }
}

export function saveOrder(user: User, body: unknown, id?: number) {
 return transaction(async (db) => {
  const b = object(body);
  const old = id === undefined ? undefined : await access(db,user,id,true);
  if (old) {
   checkVersion(old,b.version);
   editable(old);
  }
  const client = user.role==='client'?user.clientId!:integer(b.client);
  ensure(await one(db,'SELECT id FROM client WHERE id=$1 AND NOT archived',[client]),400,'Клиент не найден.');
  const address = text(b.address);
  const items = await checkedItems(db,b.items,old);
  if (old) {
   await db.query("UPDATE sales_order SET client_id=$1,address=$2,status_code='accepted',stock_ready=false,version=version+1 WHERE id=$3",
    [client,address,old.id]);
   await db.query('DELETE FROM order_item WHERE order_id=$1',[old.id]);
   await insertItems(db,old.id,items);
   await repo.history(db,user,old.id,old.status,'accepted','Заказ изменён');
   return repo.order(db,old.id);
  }
  const created = (await one<{id:number}>(db,
   "INSERT INTO sales_order(client_id,status_code,address) VALUES($1,'accepted',$2) RETURNING id",[client,address]))!.id;
  await insertItems(db,created,items);
  await repo.history(db,user,created,null,'accepted','Заказ создан');
  return repo.order(db,created);
 });
}

export function orderAction(user: User, id: number, body: unknown) {
 return transaction(async (db) => {
  const b = object(body);
  const action = b.action;
  const order = await access(db,user,id,true);
  if (action==='ship'||action==='deliver') {
   permit(user,'logistics');
   const expectedVersion = integer(b.version);
   try {
    if (action==='ship') {
     await db.query('CALL register_shipment($1,$2,$3,$4)',[id,expectedVersion,user.id,text(b.address)]);
    } else {
     await db.query('CALL confirm_delivery($1,$2,$3)',[id,expectedVersion,user.id]);
    }
   } catch (error) {
    if (error instanceof DatabaseError&&error.code==='P0001') throw new AppError(409,error.message);
    throw error;
   }
   return repo.order(db,id);
  }

  checkVersion(order,b.version);
  let target = order.status;
  let description: string;
  if (action==='ready') {
   permit(user,'logistics');
   ensure(order.status==='accepted',409,'Готовность можно подтвердить только для принятого заказа.');
   await db.query('UPDATE sales_order SET stock_ready=true WHERE id=$1',[id]);
   target='ready';
   description='Готовность подтверждена (учебная операция)';
  } else if (action==='pay') {
   ensure(user.role==='client'||allowed(user,'finance'),403,'Нет права на оплату.');
   active(order);
   ensure(order.status!=='draft',409,'Сначала заполните черновик.');
   ensure(!['confirmed','unknown'].includes(order.pay),409,'Повторная оплата недоступна; неизвестный исход требует сверки.');
   ensure(b.result==='confirmed'||b.result==='unknown'||b.result==='failed',400,'Некорректный результат оплаты.');
   await db.query('INSERT INTO payment(order_id,state,amount_minor,idempotency_key) VALUES($1,$2,$3,$4)',
    [id,b.result,amount(order),randomUUID()]);
   description=`Учебная оплата: ${b.result}`;
  } else if (action==='cancel') {
   active(order);
   target='cancelled';
   description=`Отмена: ${text(b.reason,500)}`;
  } else {
   throw new AppError(400,'Неизвестная операция.');
  }
  await db.query('UPDATE sales_order SET status_code=$1,version=version+1 WHERE id=$2',[target,id]);
  await repo.history(db,user,id,order.status,target,description);
  return repo.order(db,id);
 });
}

export function saveClient(user: User, body: unknown, id?: number) {
 admin(user);
 const b = object(body), name = text(b.name,200), email = text(b.email,254);
 ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),400,'Некорректный email.');
 const phone = typeof b.phone==='string'?b.phone.trim().slice(0,50):'';
 return transaction(async (db) => {
  const client = id===undefined
   ? await one<Client>(db,'INSERT INTO client(name,email,phone) VALUES($1,$2,$3) RETURNING id,name,email,phone',[name,email,phone])
   : await one<Client>(db,'UPDATE client SET name=$1,email=$2,phone=$3 WHERE id=$4 AND NOT archived RETURNING id,name,email,phone',
    [name,email,phone,id]);
  ensure(client,404,'Клиент не найден.');
  await repo.audit(db,user,'client',client.id,id===undefined?'Создание клиента':'Изменение клиента');
  return client;
 });
}

export function saveProduct(user: User, body: unknown, id?: number) {
 admin(user);
 const b = object(body), name = text(b.name,200), unit = text(b.unit,30);
 ensure(typeof b.price==='number'&&Number.isFinite(b.price)&&b.price>=0&&b.price<=1_000_000,400,'Цена должна быть от 0 до 1000000 RUB.');
 const minor = Math.round(b.price*100);
 return transaction(async (db) => {
  const product = id===undefined
   ? await one<{id:number}>(db,'INSERT INTO product(sku,name,unit,price_minor) VALUES($1,$2,$3,$4) RETURNING id',
    [`P-${randomUUID().slice(0,8)}`,name,unit,minor])
   : await one<{id:number}>(db,'UPDATE product SET name=$1,unit=$2,price_minor=$3 WHERE id=$4 RETURNING id',[name,unit,minor,id]);
  ensure(product,404,'Товар не найден.');
  await repo.audit(db,user,'product',product.id,id===undefined?'Создание товара':'Изменение товара');
  return product.id;
 });
}

export function archiveProduct(user: User, id: number, body: unknown) {
 admin(user);
 const {archived} = object(body);
 ensure(typeof archived==='boolean',400,'Нужен признак archived.');
 return transaction(async (db) => {
  const result = await db.query('UPDATE product SET archived=$1 WHERE id=$2',[archived,id]);
  ensure(result.rowCount,404,'Товар не найден.');
  await repo.audit(db,user,'product',id,archived?'Архивация товара':'Восстановление товара');
  return {id};
 });
}

export function permissions(user: User, body: unknown) {
 admin(user);
 const b = object(body);
 const keys = ['finance','logistics','analytics','export','import'] as const;
 for (const key of keys) ensure(typeof b[key]==='boolean',400,'Укажите все пять признаков полномочий.');
 return transaction(async (db) => {
  await db.query('UPDATE app_user SET finance=$1,logistics=$2,analytics=$3,export=$4,import=$5 WHERE id=2',keys.map(key=>b[key]));
  await repo.audit(db,user,'user',2,'Изменение полномочий менеджера');
  return (await repo.userById(db,2))!.permissions;
 });
}

export function importOrders(user: User, body: unknown) {
 permit(user,'import');
 const b = object(body);
 ensure(Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=100,400,'Ожидается от 1 до 100 строк.');
 const rows = b.rows.map(value=>{
  const row = object(value);
  return {client_id:integer(row.client_id),product_id:integer(row.product_id),quantity:integer(row.quantity,1,10000)};
 });
 const checksum = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
 return transaction(async (db) => {
  const batch = await one<{id:number}>(db,
   'INSERT INTO import_batch(author_id,checksum,row_count) VALUES($1,$2,$3) ON CONFLICT(checksum) DO NOTHING RETURNING id',
   [user.id,checksum,rows.length]);
  if (!batch) {
   const prior = (await one<{id:number}>(db,'SELECT id FROM import_batch WHERE checksum=$1',[checksum]))!;
   return {batch:prior.id,duplicate:true,count:0};
  }
  for (const row of rows) {
   ensure(await one(db,'SELECT id FROM client WHERE id=$1 AND NOT archived',[row.client_id]),400,'Неизвестный клиент.');
   const product = await repo.product(db,row.product_id);
   ensure(product&&!product.archived,400,'Неизвестный или архивный товар.');
   const created = (await one<{id:number}>(db,
    "INSERT INTO sales_order(client_id,status_code,import_batch_id) VALUES($1,'draft',$2) RETURNING id",[row.client_id,batch.id]))!.id;
   await insertItems(db,created,[{product:product.id,name:product.name,qty:row.quantity,price:Number(product.price_minor)/100}]);
   await repo.history(db,user,created,null,'draft','Импортирован черновик');
  }
  return {batch:batch.id,duplicate:false,count:rows.length};
 });
}

const statusNames: Record<Status,string> = {
 draft:'Черновик',accepted:'Принят',ready:'Готов к отгрузке',shipped:'Отгружен',delivered:'Доставлен',cancelled:'Отменён',
};

export function report(user: User, from: string, to: string): Promise<Report> {
 permit(user,'analytics');
 ensure(/^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&from<=to
  &&Number.isFinite(Date.parse(from))&&Number.isFinite(Date.parse(to)),400,'Некорректный период.');
 return transaction(async (db) => {
  const selected = (await repo.orders(db,user)).filter(order=>order.date>=from&&order.date<=to);
  const names = new Map((await repo.clients(db,user)).map(client=>[client.id,client.name]));
  await repo.audit(db,user,'report',null,'Формирование отчёта');
  return {
   from,to,at:new Date().toISOString(),
   rows:selected.map(order=>[`OT-${order.id}`,order.date,names.get(order.client)||'',statusNames[order.status],(amount(order)/100).toFixed(2),'RUB']),
   sum:selected.reduce((sum,order)=>sum+amount(order),0)/100,
  };
 },'BEGIN ISOLATION LEVEL REPEATABLE READ');
}

type DocumentSnapshot = {order:Order;client:Client;total:number};
type DocumentRow = {id:number;snapshot_json:DocumentSnapshot;created_at:Date};

function readDocument(doc: DocumentRow) {
 return {id:doc.id,createdAt:doc.created_at.toISOString(),...doc.snapshot_json};
}

export function documentSnapshot(user: User, id: number, kind: 'preview'|'invoice' = 'preview') {
 return transaction(async (db) => {
  const order = await access(db,user,id,true);
  if (kind==='invoice') ensure(order.status!=='draft'&&order.status!=='cancelled',409,'Счёт доступен для оформленного, не отменённого заказа.');
  let doc = await one<DocumentRow>(db,'SELECT id,snapshot_json,created_at FROM document WHERE order_id=$1 AND order_version=$2 AND kind=$3',
   [id,order.version,kind]);
  if (!doc) {
   const client = (await one<Client>(db,'SELECT id,name,email,phone FROM client WHERE id=$1',[order.client]))!;
   doc = (await one<DocumentRow>(db,
    'INSERT INTO document(order_id,order_version,kind,snapshot_json) VALUES($1,$2,$3,$4) RETURNING id,snapshot_json,created_at',
    [id,order.version,kind,{order,client,total:amount(order)/100}]))!;
   await repo.audit(db,user,'document',doc.id,kind==='invoice'?'Формирование счёта на оплату':'Сохранение предварительного документа');
  }
  return readDocument(doc);
 });
}

export function invoiceSnapshot(user: User, id: number, documentId: number) {
 return transaction(async (db) => {
  await access(db,user,id);
  const doc = await one<DocumentRow>(db,"SELECT id,snapshot_json,created_at FROM document WHERE id=$1 AND order_id=$2 AND kind='invoice'",
   [documentId,id]);
  ensure(doc,404,'Счёт не найден.');
  const snapshot = readDocument(doc);
  ensure(user.role!=='client'||snapshot.client.id===user.clientId,403,'Этот счёт недоступен.');
  return snapshot;
 },'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
}
