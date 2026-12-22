import { all, one, transaction, type Database } from './db';
import type { User, Role, Permission, Client, Product, Order, Status, Payment } from './types';

type UserRow = {
 id: number;
 login: string;
 password_hash: string;
 role: Role;
 client_id: number | null;
} & Record<Permission, boolean>;

export async function userById(db: Database, id: number): Promise<User | undefined> {
 const row = await one<UserRow>(db,'SELECT * FROM app_user WHERE id=$1 AND NOT blocked',[id]);
 return row && mapUser(row);
}

export function credentials(db: Database, login: string) {
 return one<UserRow>(db,'SELECT * FROM app_user WHERE login=$1 AND NOT blocked',[login]);
}

export function mapUser(row: UserRow): User {
 return {
  id: row.id,
  login: row.login,
  role: row.role,
  clientId: row.client_id,
  permissions: {
   finance: row.finance,
   logistics: row.logistics,
   analytics: row.analytics,
   export: row.export,
   import: row.import,
  },
 };
}

export function clients(db: Database, user: User) {
 const owner = user.role === 'client';
 return all<Client>(db,`SELECT id,name,email,phone FROM client WHERE NOT archived${owner?' AND id=$1':''} ORDER BY id`,owner?[user.clientId]:[]);
}

type ProductRow = Omit<Product, 'price'> & {price_minor: string};

async function products(db: Database, user: User) {
 const rows = await all<ProductRow>(db,`SELECT * FROM product${user.role==='client'?' WHERE NOT archived':''} ORDER BY id`);
 return rows.map(({price_minor,...row}): Product => ({...row,price:Number(price_minor)/100}));
}

export function product(db: Database, id: number) {
 return one<ProductRow>(db,'SELECT * FROM product WHERE id=$1',[id]);
}

type OrderRow = {
 id: number;
 client_id: number;
 status_code: Status;
 created_at: Date;
 address: string;
 stock_ready: boolean;
 version: number;
};

export async function order(db: Database, id: number, lock = false): Promise<Order | undefined> {
 const row = await one<OrderRow>(db,`SELECT * FROM sales_order WHERE id=$1${lock?' FOR UPDATE':''}`,[id]);
 if (!row) return;
 const items = await all<{product_id:number;name_snapshot:string;quantity:number;unit_price_minor:string}>(db,
  'SELECT * FROM order_item WHERE order_id=$1 ORDER BY line_no',[id]);
 const payment = await one<{state: Payment}>(db,'SELECT state FROM payment WHERE order_id=$1 ORDER BY id DESC LIMIT 1',[id]);
 const events = await all<{occurred_at:Date;description:string}>(db,
  'SELECT occurred_at,description FROM order_event WHERE order_id=$1 ORDER BY id',[id]);
 return {
  id: row.id,
  client: row.client_id,
  status: row.status_code,
  currency: 'RUB',
  date: row.created_at.toISOString().slice(0,10),
  address: row.address,
  stock: row.stock_ready,
  version: row.version,
  items: items.map((item)=>({product:item.product_id,name:item.name_snapshot,qty:item.quantity,price:Number(item.unit_price_minor)/100})),
  pay: payment?.state ?? 'pending',
  events: events.map((event)=>`${event.occurred_at.toISOString()} — ${event.description}`),
 };
}

export async function orders(db: Database, user: User) {
 const owner = user.role === 'client';
 const ids = await all<{id:number}>(db,`SELECT id FROM sales_order${owner?' WHERE client_id=$1':''} ORDER BY id DESC`,owner?[user.clientId]:[]);
 const result: Order[] = [];
 for (const {id} of ids) {
  const row = await order(db,id);
  if (row) result.push(row);
 }
 return result;
}

export async function audit(db: Database, user: User, kind: string, id: number | null, action: string) {
 await db.query("INSERT INTO audit_event(actor_id,object_type,object_id,action,result) VALUES($1,$2,$3,$4,'success')",[user.id,kind,id,action]);
}

export async function history(db: Database, user: User, id: number, from: Status | null, to: Status, description: string) {
 await db.query('SELECT record_order_history($1,$2,$3,$4,$5)',[user.id,id,from,to,description]);
}

async function logs(db: Database, user: User) {
 if (user.role !== 'admin') return [];
 const rows = await all<{occurred_at:Date;login:string|null;action:string;result:string}>(db,
  'SELECT a.*,u.login FROM audit_event a LEFT JOIN app_user u ON a.actor_id=u.id ORDER BY a.id DESC LIMIT 30');
 return rows.map((row)=>`${row.occurred_at.toISOString()} · ${row.login||'Система'} · ${row.action} · ${row.result}`);
}

export function state(user: User) {
 return transaction(async (db) => ({
  user,
  clients: await clients(db,user),
  products: await products(db,user),
  orders: await orders(db,user),
  permissions: (await userById(db,2))!.permissions,
  logs: await logs(db,user),
 }), 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
}
