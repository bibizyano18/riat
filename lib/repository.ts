// Слой доступа к данным: SQL сосредоточен здесь и в db.ts.
import { all, one, run } from './db';
import type { User, Role, Permission, Client, Product, Order, Status, Payment } from './types';
type UserRow={id:number;login:string;password_hash:string;role:Role;client_id:number|null;blocked:number}&Record<Permission,number>;
export function userById(id:number):User|undefined {const r=one<UserRow>('SELECT * FROM app_user WHERE id=? AND blocked=0',id);return r?mapUser(r):undefined}
export function credentials(login:string){return one<UserRow>('SELECT * FROM app_user WHERE login=? AND blocked=0',login)}
export function mapUser(r:UserRow):User{return {id:r.id,login:r.login,role:r.role,clientId:r.client_id,permissions:{finance:!!r.finance,logistics:!!r.logistics,analytics:!!r.analytics,export:!!r.export,import:!!r.import}}}
export function clients(user:User){return all<Client>(`SELECT id,name,email,phone FROM client WHERE archived=0${user.role==='client'?' AND id=?':''} ORDER BY id`,...(user.role==='client'?[user.clientId!]:[]))}
export function products(user:User){return all<{id:number;sku:string;name:string;unit:string;price_minor:number;archived:number}>(`SELECT * FROM product${user.role==='client'?' WHERE archived=0':''} ORDER BY id`).map(r=>({id:r.id,sku:r.sku,name:r.name,unit:r.unit,price:r.price_minor/100,archived:!!r.archived})) as Product[]}
export function product(id:number){return one<{id:number;name:string;price_minor:number;archived:number}>('SELECT * FROM product WHERE id=?',id)}
export function order(id:number):Order|undefined {
 const r=one<{id:number;client_id:number;status_code:Status;created_at:string;address:string;stock_ready:number;version:number}>('SELECT * FROM sales_order WHERE id=?',id);if(!r)return;
 const items=all<{product_id:number;name_snapshot:string;quantity:number;unit_price_minor:number}>('SELECT * FROM order_item WHERE order_id=? ORDER BY line_no',id).map(i=>({product:i.product_id,name:i.name_snapshot,qty:i.quantity,price:i.unit_price_minor/100}));
 const pay=one<{state:Payment}>('SELECT state FROM payment WHERE order_id=? ORDER BY id DESC LIMIT 1',id)?.state||'pending';
 const events=all<{occurred_at:string;description:string}>('SELECT occurred_at,description FROM order_event WHERE order_id=? ORDER BY id',id).map(e=>`${e.occurred_at} — ${e.description}`);
 return {id:r.id,client:r.client_id,status:r.status_code,currency:'RUB',date:r.created_at.slice(0,10),address:r.address,stock:!!r.stock_ready,version:r.version,items,pay,events};
}
export function orders(user:User){return all<{id:number}>(`SELECT id FROM sales_order${user.role==='client'?' WHERE client_id=?':''} ORDER BY id DESC`,...(user.role==='client'?[user.clientId!]:[])).map(r=>order(r.id)!)}
export function audit(user:User,kind:string,id:number|null,action:string){run('INSERT INTO audit_event(actor_id,object_type,object_id,action,result,occurred_at) VALUES(?,?,?,?,?,?)',user.id,kind,id,action,'success',new Date().toISOString())}
export function history(user:User,id:number,from:Status|null,to:Status,description:string){
 const event=run('INSERT INTO order_event(order_id,actor_id,from_status,to_status,description,occurred_at) VALUES(?,?,?,?,?,?)',id,user.id,from,to,description,new Date().toISOString());
 const recipient=one<{email:string}>('SELECT c.email FROM client c JOIN sales_order o ON c.id=o.client_id WHERE o.id=?',id)!.email;
 run('INSERT INTO notification(event_id,recipient,body) VALUES(?,?,?)',Number(event.lastInsertRowid),recipient,`OT-${id}: ${description}`);
 audit(user,'order',id,description);
}
export function logs(user:User){if(user.role!=='admin')return [];return all<{occurred_at:string;login:string|null;action:string;result:string}>('SELECT a.*,u.login FROM audit_event a LEFT JOIN app_user u ON a.actor_id=u.id ORDER BY a.id DESC LIMIT 30').map(r=>`${r.occurred_at} · ${r.login||'Система'} · ${r.action} · ${r.result}`)}
export function state(user:User){return {user,clients:clients(user),products:products(user),orders:orders(user),permissions:userById(2)!.permissions,logs:logs(user)}}
