import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from 'pg';
import {one as selectOne,pool} from '../lib/db';
import {setupTestDatabase} from './setup-db';
const dispose=await setupTestDatabase();
const routes=await import('../app/api/[...path]/route');
const one=<T extends Record<string,unknown>>(sql:string,...values:unknown[])=>selectOne<T>(pool(),sql,values);
let cookie='';
function rawRequest(path:string,method='GET',body?:unknown,withCookie=cookie){
  const req=new Request(`http://localhost:3000/api/${path}`,{method,headers:{'Content-Type':'application/json',cookie:withCookie,Origin:'http://localhost:3000'},body:body===undefined?undefined:JSON.stringify(body)});
 return routes.GET(req);
}
async function request(path:string,method='GET',body?:unknown,withCookie=cookie){
 const res=await rawRequest(path,method,body,withCookie);const json=await res.json();return {res,json};
}
async function signIn(login:string){const {res}=await request('auth/login','POST',{login,password:'Demo123!'},'');assert.equal(res.status,200);cookie=res.headers.get('set-cookie')!.split(';')[0];}
after(dispose);
test('API, persistent data and server-side business rules',async(t)=>{
 let created:number,version:number;
 await t.test('401 before login; invalid password rejected',async()=>{assert.equal((await request('state')).res.status,401);assert.equal((await request('auth/login','POST',{login:'admin.demo',password:'wrong'})).res.status,401);});
 await signIn('admin.demo');
 await t.test('12 related tables and two stored procedures',async()=>{
  assert.equal((await one<{n:number}>('SELECT count(*)::int n FROM information_schema.tables WHERE table_schema=current_schema()'))?.n,12);
  assert.equal((await one<{n:number}>("SELECT count(*)::int n FROM information_schema.routines WHERE routine_schema=current_schema() AND routine_type='PROCEDURE'"))?.n,2);
  await assert.rejects(pool().query("INSERT INTO sales_order(client_id,status_code) VALUES(99999,'accepted')"),{code:'23503'});
 });
 await t.test('server creates order; ignores browser price',async()=>{
  const {res,json}=await request('orders','POST',{client:1,address:'Учебный адрес',items:[{product:1,qty:2,price:0.01}]});assert.equal(res.status,201);assert.equal(json.items[0].price,420);created=json.id;version=json.version;
 });
 await t.test('invalid item cannot leave partial order',async()=>{
  const before=(await one<{n:number}>('SELECT count(*)::int n FROM sales_order'))!.n;
  assert.equal((await request('orders','POST',{client:1,address:'Адрес',items:[{product:999,qty:2}]})).res.status,400);assert.equal((await one<{n:number}>('SELECT count(*)::int n FROM sales_order'))!.n,before);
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
  const payload={action:'ship',version:o.version,address:o.address};
  const attempts=await Promise.all([request('orders/1041/actions','POST',payload),request('orders/1041/actions','POST',payload)]);
  assert.deepEqual(attempts.map(result=>result.res.status).sort(),[200,409]);
  const shipped=attempts.find(result=>result.res.status===200)!;
  assert.equal(shipped.json.status,'shipped');
  assert.equal((await one<{n:number}>('SELECT count(*)::int n FROM shipment WHERE order_id=1041'))?.n,1);
  assert.equal((await request('orders/1041/actions','POST',{action:'ship',version:shipped.json.version,address:o.address})).res.status,409);
  assert.equal((await request('orders/1041/actions','POST',{action:'cancel',version:shipped.json.version,reason:'Тест'})).res.status,409);
 });
 await t.test('import atomic and idempotent across requests',async()=>{
  const rows=[{client_id:1,product_id:2,quantity:5}];
  const results=await Promise.all([request('imports','POST',{rows}),request('imports','POST',{rows})]);
  assert(results.every(result=>result.res.status===200));
  assert.deepEqual(results.map(result=>result.json.count).sort(),[0,1]);
  assert.equal(results[0].json.batch,results[1].json.batch);
  const count=(await one<{n:number}>('SELECT count(*)::int n FROM sales_order'))!.n;
  assert.equal((await request('imports','POST',{rows:[{client_id:1,product_id:1,quantity:1},{client_id:1,product_id:9999,quantity:1}]})).res.status,400);
  assert.equal((await one<{n:number}>('SELECT count(*)::int n FROM sales_order'))!.n,count);
 });
  await t.test('document snapshot stable; event, notification and audit saved',async()=>{
  const a=await request(`orders/${created}/document`,'POST',{}),b=await request(`orders/${created}/document`,'POST',{});assert.equal(a.res.status,200);assert.equal(a.json.id,b.json.id);assert.equal(a.json.total,1260);
  assert((await one<{n:number}>('SELECT count(*)::int n FROM notification'))!.n>0);assert((await one<{n:number}>('SELECT count(*)::int n FROM audit_event'))!.n>0);
  });
  await t.test('directories, shipment triggers, PDF invoice and period report',async()=>{
   const client=await request('clients','POST',{name:'ООО «Маяк»',email:'mayak@example.test'});
   const clientId=client.json.id;
   assert.equal(client.res.status,201);
   const customer=await request(`clients/${clientId}`,'PUT',{name:'ООО «Маяк Север»',email:'mayak@example.test',phone:'123'});
   assert.equal(customer.json.phone,'123');

   const product=await request('products','POST',{name:'Картон',unit:'лист',price:25.5});
   const productId=product.json;
   assert.equal(product.res.status,201);
   const order=await request('orders','POST',{client:clientId,address:'Учебный адрес',items:[{product:productId,qty:2}]});
   const orderId=order.json.id;
   assert.equal(order.res.status,201);
   assert.equal((await request(`products/${productId}`,'PUT',{name:'Картон плотный',unit:'уп.',price:32})).res.status,200);
   const editedProduct=(await request('state')).json.products.find((p:{id:number})=>p.id===productId);
   assert.deepEqual([editedProduct.name,editedProduct.unit,editedProduct.price],['Картон плотный','уп.',32]);
   assert.equal((await request(`products/${productId}`,'PATCH',{archived:true})).res.status,200);
   const item={product:productId,qty:2};
   assert.equal((await request('orders','POST',{client:clientId,address:'Адрес',items:[item]})).res.status,400);
   assert.equal((await request(`orders/${orderId}`,'PUT',{client:clientId,address:'Адрес',items:[item,item],version:order.json.version})).res.status,400);
   const edited=await request(`orders/${orderId}`,'PUT',{client:clientId,address:'Адрес',items:[item],version:order.json.version});
   assert.deepEqual(edited.json.items,[{product:productId,name:'Картон',price:25.5,qty:2}]);

   const action=(operation:string,version:number,fields={})=>request(`orders/${orderId}/actions`,'POST',{action:operation,version,...fields});
   await assert.rejects(pool().query("UPDATE sales_order SET status_code='delivered' WHERE id=$1",[orderId]),/зарегистрированной отгрузки/);
   assert.equal((await action('deliver',edited.json.version)).res.status,409);
   const paid=await action('pay',edited.json.version,{result:'confirmed'});
   assert.equal(paid.json.pay,'confirmed');
   const ready=await action('ready',paid.json.version);
   assert.equal(ready.json.status,'ready');
   const sent=await action('ship',ready.json.version,{address:'Адрес'});
   assert.equal(sent.json.status,'shipped');
   assert.equal((await action('deliver',ready.json.version)).res.status,409);
   const delivered=await action('deliver',sent.json.version);
   assert.equal(delivered.json.status,'delivered');
   assert.equal((await one<{state:string}>('SELECT state FROM shipment WHERE order_id=$1',orderId))?.state,'delivered');
   assert.match(delivered.json.events.at(-1),/Доставка подтверждена/);
   assert.equal((await action('deliver',delivered.json.version)).res.status,409);

   const issued=await request(`orders/${orderId}/invoice`,'POST',{});
   assert.equal(issued.res.status,200);
   assert.equal(issued.json.total,51);
   assert.equal(issued.json.client.name,'ООО «Маяк Север»');
   assert.equal((await request(`orders/${orderId}/invoice`,'POST',{})).json.id,issued.json.id);
   const invoicePath=`orders/${orderId}/invoice/${issued.json.id}`;
   const pdf=await rawRequest(invoicePath);
   assert.equal(pdf.status,200);
   assert.equal(pdf.headers.get('content-type'),'application/pdf');
   assert.match(pdf.headers.get('content-disposition')!,/^attachment;.*\.pdf"/);
   const bytes=Buffer.from(await pdf.arrayBuffer());
   assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
   assert.match(bytes.toString('latin1'),/\/FontFile2/);
   assert.equal((await rawRequest(invoicePath,'GET',undefined,'')).status,401);
   const report=await request(`reports?from=${order.json.date}&to=${order.json.date}`);
   assert(report.json.rows.some((row:string[])=>row[0]===`OT-${orderId}`&&row[3]==='Доставлен'&&row[4]==='51.00'));
   assert.equal((await request('exports','POST',{})).res.status,200);

   const adminCookie=cookie;
   await signIn('client.demo');
   assert.equal((await rawRequest(invoicePath)).status,403);
   assert.equal((await request(`clients/${clientId}`,'PUT',{name:'Новое имя',email:'mayak@example.test'})).res.status,403);
   assert.equal((await request(`products/${productId}`,'PUT',{name:'Товар',unit:'шт.',price:1})).res.status,403);
   cookie=adminCookie;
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
 await t.test('a separate PostgreSQL connection reads the saved order',async()=>{
   const client=new Client({connectionString:process.env.DATABASE_URL});
   await client.connect();
   try {
    assert.equal((await client.query('SELECT address FROM sales_order WHERE id=$1',[created])).rows[0].address,'Новый адрес');
   } finally {
    await client.end();
   }
 });
  await t.test('cross-site mutation is rejected',async()=>{
   const req=new Request('http://localhost:3000/api/auth/login',{method:'POST',headers:{Origin:'https://outside.test','Content-Type':'application/json'},body:'{}'});assert.equal((await routes.POST(req)).status,403);
   const loopback=new Request('http://localhost:3000/api/auth/login',{
    method:'POST',
    headers:{Host:'127.0.0.1:3000',Origin:'http://127.0.0.1:3000','Content-Type':'application/json'},
    body:JSON.stringify({login:'manager.demo',password:'Demo123!'}),
   });
   assert.equal((await routes.POST(loopback)).status,200);
  });
});
