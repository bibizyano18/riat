import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'ordertrack-test-'));process.env.ORDERTRACK_DB=join(dir,'test.sqlite');
const routes=await import('../app/api/[...path]/route');
const {db,one}=await import('../lib/db');
let cookie='';
async function request(path:string,method='GET',body?:unknown,withCookie=cookie){
 const req=new Request(`http://localhost:3000/api/${path}`,{method,headers:{'Content-Type':'application/json',cookie:withCookie,Origin:'http://localhost:3000'},body:body===undefined?undefined:JSON.stringify(body)});
 const res=await routes.GET(req);const json=await res.json();return {res,json};
}
async function signIn(login:string){const {res}=await request('auth/login','POST',{login,password:'Demo123!'},'');assert.equal(res.status,200);cookie=res.headers.get('set-cookie')!.split(';')[0];}
after(()=>{db().close();rmSync(dir,{recursive:true,force:true});});
test('API, persistent data and server-side business rules',async(t)=>{
 let created:number,version:number;
 await t.test('401 before login; invalid password rejected',async()=>{assert.equal((await request('state')).res.status,401);assert.equal((await request('auth/login','POST',{login:'admin.demo',password:'wrong'})).res.status,401);});
 await signIn('admin.demo');
 await t.test('12 related tables and foreign keys enabled',()=>{assert.equal((one<{n:number}>("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")!).n,12);assert.equal(one<{foreign_keys:number}>('PRAGMA foreign_keys')!.foreign_keys,1);});
 await t.test('server creates order; ignores browser price',async()=>{
  const {res,json}=await request('orders','POST',{client:1,address:'Учебный адрес',items:[{product:1,qty:2,price:0.01}]});assert.equal(res.status,201);assert.equal(json.items[0].price,420);created=json.id;version=json.version;
 });
 await t.test('invalid item cannot leave partial order',async()=>{
  const before=one<{n:number}>('SELECT count(*) n FROM sales_order')!.n;
  assert.equal((await request('orders','POST',{client:1,address:'Адрес',items:[{product:999,qty:2}]})).res.status,400);assert.equal(one<{n:number}>('SELECT count(*) n FROM sales_order')!.n,before);
 });
 await t.test('stale version rejected; unpaid shipment rejected',async()=>{
  assert.equal((await request(`orders/${created}`,'PUT',{client:1,address:'Другой адрес',items:[{product:1,qty:3}],version:0})).res.status,400);
  assert.equal((await request(`orders/${created}/actions`,'POST',{action:'ship',version,address:'Адрес'})).res.status,409);
  const saved=await request(`orders/${created}`,'PUT',{client:1,address:'Новый адрес',items:[{product:1,qty:3}],version});assert.equal(saved.res.status,200);
  assert.equal((await request(`orders/${created}`,'PUT',{client:1,address:'Устаревший',items:[{product:1,qty:1}],version})).res.status,409);version=saved.json.version;
 });
 await t.test('unknown payment blocks retries and modification',async()=>{
  const paid=await request(`orders/${created}/actions`,'POST',{action:'pay',version,result:'unknown'});assert.equal(paid.res.status,200);version=paid.json.version;
  assert.equal((await request(`orders/${created}/actions`,'POST',{action:'pay',version,result:'confirmed'})).res.status,409);
  assert.equal((await request(`orders/${created}`,'PUT',{client:1,address:'Адрес',items:[{product:1,qty:1}],version})).res.status,409);
 });
 await t.test('ready paid order ships only once; cannot cancel after shipment',async()=>{
  const state=await request('state');let o=state.json.orders.find((o:{id:number})=>o.id===1041);
  const shipped=await request('orders/1041/actions','POST',{action:'ship',version:o.version,address:o.address});assert.equal(shipped.res.status,200);assert.equal(shipped.json.status,'shipped');
  assert.equal((await request('orders/1041/actions','POST',{action:'ship',version:shipped.json.version,address:o.address})).res.status,409);
  assert.equal((await request('orders/1041/actions','POST',{action:'cancel',version:shipped.json.version,reason:'Тест'})).res.status,409);
 });
 await t.test('import atomic and idempotent across requests',async()=>{
  const rows=[{client_id:1,product_id:2,quantity:5}];const a=await request('imports','POST',{rows});assert.equal(a.res.status,200);assert.equal(a.json.count,1);
  const b=await request('imports','POST',{rows});assert.equal(b.json.duplicate,true);
  const count=one<{n:number}>('SELECT count(*) n FROM sales_order')!.n;
  assert.equal((await request('imports','POST',{rows:[{client_id:1,product_id:1,quantity:1},{client_id:1,product_id:9999,quantity:1}]})).res.status,400);
  assert.equal(one<{n:number}>('SELECT count(*) n FROM sales_order')!.n,count);
 });
 await t.test('document snapshot stable; event, notification and audit saved',async()=>{
  const a=await request(`orders/${created}/document`,'POST',{}),b=await request(`orders/${created}/document`,'POST',{});assert.equal(a.res.status,200);assert.equal(a.json.id,b.json.id);assert.equal(a.json.total,1260);
  assert(one<{n:number}>('SELECT count(*) n FROM notification')!.n>0);assert(one<{n:number}>('SELECT count(*) n FROM audit_event')!.n>0);
 });
 await t.test('client sees own orders only; role forging does not grant admin',async()=>{
  await signIn('client.demo');const state=await request('state');assert(state.json.orders.every((o:{client:number})=>o.client===1));assert.equal(state.json.clients.length,1);
  assert.equal((await request('orders/1041/document','POST',{})).res.status,403);assert.equal((await request('products','POST',{name:'X',unit:'шт',price:1,role:'admin'})).res.status,403);
 });
 await t.test('manager permissions enforced on API',async()=>{
  await signIn('admin.demo');await request('permissions','PUT',{finance:false,logistics:false,analytics:false,export:false,import:false});
  await signIn('manager.demo');assert.equal((await request('reports?from=2026-01-01&to=2027-01-01')).res.status,403);assert.equal((await request('imports','POST',{rows:[{client_id:1,product_id:1,quantity:1}]})).res.status,403);
  assert.equal((await request('exports','POST',{})).res.status,403);
 });
 await t.test('second process reads the same SQLite file',()=>{
  const child=spawnSync(process.execPath,['--input-type=module','-e',`import {DatabaseSync} from 'node:sqlite';const d=new DatabaseSync(process.env.ORDERTRACK_DB);console.log(d.prepare('SELECT address FROM sales_order WHERE id=?').get(${created}).address);d.close();`],{encoding:'utf8',env:process.env});assert.equal(child.status,0,child.stderr);assert.equal(child.stdout.trim(),'Новый адрес');
 });
 await t.test('cross-site mutation is rejected',async()=>{
  const req=new Request('http://localhost:3000/api/auth/login',{method:'POST',headers:{Origin:'https://outside.test','Content-Type':'application/json'},body:'{}'});assert.equal((await routes.POST(req)).status,403);
 });
});
