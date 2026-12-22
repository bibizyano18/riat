// Бизнес-правила выполняются на сервере, независимо от состояния кнопок в React.
import { createHash, randomUUID } from 'node:crypto';
import { all, one, run, transaction } from './db';
import * as repo from './repository';
import type { User, Permission, Order, Item, Status, Report, Client } from './types';
export class AppError extends Error {constructor(public status:number,message:string){super(message)}}
export function ensure(ok:unknown,status:number,message:string):asserts ok {if(!ok)throw new AppError(status,message)}
export function object(value:unknown):Record<string,unknown>{ensure(value&&typeof value==='object'&&!Array.isArray(value),400,'Ожидается JSON-объект.');return value as Record<string,unknown>}
function text(value:unknown,max=300){ensure(typeof value==='string'&&value.trim().length>0&&value.trim().length<=max,400,'Заполните обязательные поля допустимой длины.');return value.trim()}
function integer(value:unknown,min=1,max=1_000_000_000){ensure(typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max,400,'Некорректное целое число.');return value}
export function allowed(u:User,p:Permission){return u.role==='admin'||u.role==='manager'&&u.permissions[p]}
function permit(u:User,p:Permission){ensure(allowed(u,p),403,'Недостаточно полномочий.')}
function admin(u:User){ensure(u.role==='admin',403,'Действие доступно администратору.')}
function access(u:User,id:number){const o=repo.order(id);ensure(o,404,'Заказ не найден.');ensure(u.role!=='client'||o.client===u.clientId,403,'Этот заказ недоступен.');return o}
function version(o:Order,b:Record<string,unknown>){ensure(integer(b.version)===o.version,409,'Заказ изменён другим пользователем. Обновите данные.');return o}
function editable(o:Order){ensure(!['confirmed','unknown'].includes(o.pay)&&!['shipped','delivered','cancelled'].includes(o.status),409,'Изменение заказа недоступно.')}
function active(o:Order){ensure(!['shipped','delivered','cancelled'].includes(o.status),409,'Заказ уже закрыт для этой операции.')}
const amount=(o:Order)=>o.items.reduce((s,i)=>s+i.qty*Math.round(i.price*100),0);
function checkedItems(value:unknown,old?:Order):Item[]{
 ensure(Array.isArray(value)&&value.length>0&&value.length<=100,400,'В заказе должно быть от 1 до 100 позиций.');
 const archivedRows=new Map<number,number>();
 return value.map(v=>{
  const row=object(v),p=repo.product(integer(row.product));
  ensure(p,400,'Товар не найден.');
  if(p.archived){
   const count=(archivedRows.get(p.id)??0)+1;
   ensure(old&&count<=old.items.filter(i=>i.product===p.id).length,400,'Архивный товар нельзя добавить.');
   archivedRows.set(p.id,count);
  }
  // Снимок прежней позиции сохраняется; цена браузера не используется.
  const prior=old?.items.find(i=>i.product===p.id);
  return {product:p.id,name:prior?.name??p.name,qty:integer(row.qty,1,10000),price:prior?.price??p.price_minor/100};
 });
}
function insertItems(id:number,items:Item[]){items.forEach((i,n)=>run('INSERT INTO order_item VALUES(?,?,?,?,?,?)',id,n+1,i.product,i.name,i.qty,Math.round(i.price*100)))}
export function saveOrder(user:User,body:unknown,id?:number){return transaction(()=>{
 const b=object(body),old=id?version(access(user,id),b):undefined;if(old)editable(old);
 const client=user.role==='client'?user.clientId!:integer(b.client);
 ensure(one('SELECT id FROM client WHERE id=? AND archived=0',client),400,'Клиент не найден.');
 const address=text(b.address),items=checkedItems(b.items,old);
 if(old){
  run("UPDATE sales_order SET client_id=?,address=?,status_code='accepted',stock_ready=0,version=version+1 WHERE id=?",client,address,id!);
  run('DELETE FROM order_item WHERE order_id=?',id!);insertItems(id!,items);repo.history(user,id!,old.status,'accepted','Заказ изменён');return repo.order(id!)!;
 }
 const result=run("INSERT INTO sales_order(client_id,status_code,created_at,address) VALUES(?,'accepted',?,?)",client,new Date().toISOString(),address);
 const created=Number(result.lastInsertRowid);insertItems(created,items);repo.history(user,created,null,'accepted','Заказ создан');return repo.order(created)!;
})}
export function orderAction(user:User,id:number,body:unknown){return transaction(()=>{
 const b=object(body),o=version(access(user,id),b),action=b.action;let target:Status=o.status,description='';
  if(action==='ready'){permit(user,'logistics');ensure(o.status==='accepted',409,'Готовность можно подтвердить только для принятого заказа.');target='ready';run('UPDATE sales_order SET stock_ready=1 WHERE id=?',id);description='Готовность подтверждена (учебная операция)';}
 else if(action==='pay'){
  ensure(user.role==='client'||allowed(user,'finance'),403,'Нет права на оплату.');active(o);ensure(o.status!=='draft',409,'Сначала заполните черновик.');
  ensure(!['confirmed','unknown'].includes(o.pay),409,'Повторная оплата недоступна; неизвестный исход требует сверки.');
  ensure(['confirmed','unknown','failed'].includes(String(b.result)),400,'Некорректный результат оплаты.');
  run('INSERT INTO payment(order_id,state,amount_minor,idempotency_key,occurred_at) VALUES(?,?,?,?,?)',id,String(b.result),amount(o),randomUUID(),new Date().toISOString());description=`Учебная оплата: ${b.result}`;
 }
  else if(action==='ship'){
  permit(user,'logistics');active(o);ensure(o.status==='ready'&&o.stock&&o.pay==='confirmed',409,'Необходимы полная оплата и готовность склада.');
  const address=text(b.address);run('INSERT INTO shipment(order_id,address,carrier,state,created_at) VALUES(?,?,?,?,?)',id,address,'Учебная служба','shipped',new Date().toISOString());
  run('UPDATE sales_order SET address=? WHERE id=?',address,id);target='shipped';description='Отгрузка зарегистрирована (учебная операция)';
  }
  else if(action==='deliver'){
   permit(user,'logistics');
   ensure(o.status==='shipped'&&one("SELECT id FROM shipment WHERE order_id=? AND state='shipped'",id),409,'Можно отметить доставку только зарегистрированной отгрузки.');
   target='delivered';description='Доставка подтверждена (учебная операция)';
  }
 else if(action==='cancel'){active(o);description=`Отмена: ${text(b.reason,500)}`;target='cancelled';}
 else throw new AppError(400,'Неизвестная операция.');
 run('UPDATE sales_order SET status_code=?,version=version+1 WHERE id=?',target,id);repo.history(user,id,o.status,target,description);return repo.order(id)!;
})}
export function saveClient(user:User,body:unknown,id?:number){
 admin(user);
 const b=object(body),name=text(b.name,200),email=text(b.email,254);
 ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),400,'Некорректный email.');
 const phone=typeof b.phone==='string'?b.phone.trim().slice(0,50):'';
 return transaction(()=>{
  if(id===undefined){
   id=Number(run('INSERT INTO client(name,email,phone) VALUES(?,?,?)',name,email,phone).lastInsertRowid);
   repo.audit(user,'client',id,'Создание клиента');
  }else{
   const result=run('UPDATE client SET name=?,email=?,phone=? WHERE id=? AND archived=0',name,email,phone,id);
   ensure(result.changes,404,'Клиент не найден.');
   repo.audit(user,'client',id,'Изменение клиента');
  }
  return {id,name,email,phone};
 });
}
export function saveProduct(user:User,body:unknown,id?:number){
 admin(user);
 const b=object(body),name=text(b.name,200),unit=text(b.unit,30);
 ensure(typeof b.price==='number'&&Number.isFinite(b.price)&&b.price>=0&&b.price<=1_000_000,400,'Цена должна быть от 0 до 1000000 RUB.');
 const minor=Math.round(b.price*100);
 return transaction(()=>{
  if(id===undefined){
   id=Number(run('INSERT INTO product(sku,name,unit,price_minor) VALUES(?,?,?,?)',`P-${randomUUID().slice(0,8)}`,name,unit,minor).lastInsertRowid);
   repo.audit(user,'product',id,'Создание товара');
  }else{
   const result=run('UPDATE product SET name=?,unit=?,price_minor=? WHERE id=?',name,unit,minor,id);
   ensure(result.changes,404,'Товар не найден.');
   repo.audit(user,'product',id,'Изменение товара');
  }
  return id;
 });
}
export function archiveProduct(user:User,id:number,body:unknown){admin(user);const b=object(body);ensure(typeof b.archived==='boolean',400,'Нужен признак archived.');return transaction(()=>{ensure(repo.product(id),404,'Товар не найден.');run('UPDATE product SET archived=? WHERE id=?',(b.archived?1:0),id);repo.audit(user,'product',id,b.archived?'Архивация товара':'Восстановление товара');return {id}})}
export function permissions(user:User,body:unknown){admin(user);const b=object(body);const keys=['finance','logistics','analytics','export','import'] as const;for(const k of keys)ensure(typeof b[k]==='boolean',400,'Укажите все пять признаков полномочий.');return transaction(()=>{run('UPDATE app_user SET finance=?,logistics=?,analytics=?,export=?,import=? WHERE id=2',...keys.map(k=>b[k]?1:0));repo.audit(user,'user',2,'Изменение полномочий менеджера');return repo.userById(2)!.permissions})}
export function importOrders(user:User,body:unknown){permit(user,'import');const b=object(body);ensure(Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=100,400,'Ожидается от 1 до 100 строк.');
 const rows=b.rows.map(v=>{const r=object(v);return {client_id:integer(r.client_id),product_id:integer(r.product_id),quantity:integer(r.quantity,1,10000)}});
 const checksum=createHash('sha256').update(JSON.stringify(rows)).digest('hex');
 return transaction(()=>{
  const prior=one<{id:number}>('SELECT id FROM import_batch WHERE checksum=?',checksum);if(prior)return {batch:prior.id,duplicate:true,count:0};
  // Проверка всех строк предшествует записи; ошибка откатывает весь пакет.
  const prepared=rows.map(r=>{ensure(one('SELECT id FROM client WHERE id=? AND archived=0',r.client_id),400,'Неизвестный клиент.');const p=repo.product(r.product_id);ensure(p&&!p.archived,400,'Неизвестный или архивный товар.');return {r,p}});
  const now=new Date().toISOString(),batch=Number(run('INSERT INTO import_batch(author_id,checksum,created_at,row_count) VALUES(?,?,?,?)',user.id,checksum,now,rows.length).lastInsertRowid);
  for(const {r,p} of prepared){const id=Number(run("INSERT INTO sales_order(client_id,status_code,created_at,import_batch_id) VALUES(?,'draft',?,?)",r.client_id,now,batch).lastInsertRowid);insertItems(id,[{product:p.id,name:p.name,qty:r.quantity,price:p.price_minor/100}]);repo.history(user,id,null,'draft','Импортирован черновик');}
  return {batch,duplicate:false,count:rows.length};
 })}
const statusNames={draft:'Черновик',accepted:'Принят',ready:'Готов к отгрузке',shipped:'Отгружен',delivered:'Доставлен',cancelled:'Отменён'};
export function report(user:User,from:string,to:string):Report {permit(user,'analytics');ensure(/^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&from<=to&&Number.isFinite(Date.parse(from))&&Number.isFinite(Date.parse(to)),400,'Некорректный период.');return transaction(()=>{
 const selected=repo.orders(user).filter(o=>o.date>=from&&o.date<=to);const names=new Map(repo.clients(user).map(c=>[c.id,c.name]));repo.audit(user,'report',null,'Формирование отчёта');
 return {from,to,at:new Date().toISOString(),rows:selected.map(o=>[`OT-${o.id}`,o.date,names.get(o.client)||'',statusNames[o.status],(amount(o)/100).toFixed(2),'RUB']),sum:selected.reduce((s,o)=>s+amount(o),0)/100};
})}
type DocumentRow = {id:number;snapshot_json:string;created_at:string};
type DocumentSnapshot = {order:Order;client:Client;total:number};

function readDocument(doc:DocumentRow){
 const snapshot = JSON.parse(doc.snapshot_json) as DocumentSnapshot;
 return {id:doc.id,createdAt:doc.created_at,...snapshot};
}

export function documentSnapshot(user:User,id:number,kind:'preview'|'invoice'='preview'){return transaction(()=>{
 const o=access(user,id);
 if(kind==='invoice')ensure(o.status!=='draft'&&o.status!=='cancelled',409,'Счёт доступен для оформленного, не отменённого заказа.');
 let doc=one<DocumentRow>('SELECT id,snapshot_json,created_at FROM document WHERE order_id=? AND order_version=? AND kind=?',id,o.version,kind);
 if(!doc){
  const client=one<Client>('SELECT id,name,email,phone FROM client WHERE id=?',o.client)!;
  const snapshot_json=JSON.stringify({order:o,client,total:amount(o)/100});
  const created_at=new Date().toISOString();
  const result=run('INSERT INTO document(order_id,order_version,kind,snapshot_json,created_at) VALUES(?,?,?,?,?)',id,o.version,kind,snapshot_json,created_at);
  doc={id:Number(result.lastInsertRowid),snapshot_json,created_at};
  repo.audit(user,'document',doc.id,kind==='invoice'?'Формирование счёта на оплату':'Сохранение предварительного документа');
 }
 return readDocument(doc);
})}

export function invoiceSnapshot(user:User,id:number,documentId:number){return transaction(()=>{
 access(user,id);
 const doc=one<DocumentRow>("SELECT id,snapshot_json,created_at FROM document WHERE id=? AND order_id=? AND kind='invoice'",documentId,id);
 ensure(doc,404,'Счёт не найден.');
 const snapshot=readDocument(doc);
 ensure(user.role!=='client'||snapshot.client.id===user.clientId,403,'Этот счёт недоступен.');
 return snapshot;
})}
