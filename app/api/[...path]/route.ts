import { authenticate, login, sessionCookie, clearCookie } from '../../../lib/auth';
import * as repo from '../../../lib/repository';
import * as service from '../../../lib/service';
import { invoicePdf } from '../../../lib/invoice-pdf';
import { pool } from '../../../lib/db';
export const runtime='nodejs';
export const dynamic='force-dynamic';
function json(value:unknown,status=200,headers:Record<string,string>={}){return Response.json(value,{status,headers:{'Cache-Control':'no-store',...headers}})}
async function body(req:Request){const raw=await req.text();service.ensure(raw.length<=200_000,413,'Размер запроса превышен.');try{return JSON.parse(raw)}catch{throw new service.AppError(400,'Некорректный JSON.')}}
async function handle(req:Request){try{
 const url=new URL(req.url),path=url.pathname.replace(/^\/api\//,'').split('/'),method=req.method;
 if(method!=='GET'){
  const origin=req.headers.get('origin');
  // Next.js может нормализовать hostname в request.url (например, 127.0.0.1 в localhost).
  const host=req.headers.get('host')||url.host;
  service.ensure(!origin||origin===`${url.protocol}//${host}`,403,'Запрос с другого сайта отклонён.');
  service.ensure((req.headers.get('content-type')||'').startsWith('application/json'),415,'Ожидается application/json.');
 }
 if(path[0]==='auth'&&path[1]==='login'&&method==='POST'){const user=await login(await body(req));return json({user},200,{'Set-Cookie':sessionCookie(user)})}
 if(path[0]==='auth'&&path[1]==='logout'&&method==='POST')return json({ok:true},200,{'Set-Cookie':clearCookie()});
 const user=await authenticate(req);
 if(path[0]==='state'&&method==='GET')return json(await repo.state(user));
 if(path[0]==='orders'&&path.length===1&&method==='POST')return json(await service.saveOrder(user,await body(req)),201);
 const id=Number(path[1]);
 if(['orders','clients','products'].includes(path[0])&&path.length>1)service.ensure(Number.isSafeInteger(id)&&id>0&&id<=2_147_483_647,400,'Некорректный идентификатор.');
 if(path[0]==='orders'&&path.length===2&&method==='PUT')return json(await service.saveOrder(user,await body(req),id));
 if(path[0]==='orders'&&path[2]==='actions'&&method==='POST')return json(await service.orderAction(user,id,await body(req)));
 if(path[0]==='orders'&&path[2]==='document'&&method==='POST')return json(await service.documentSnapshot(user,id));
 if(path[0]==='orders'&&path[2]==='invoice'){
  if(path.length===3&&method==='POST')return json(await service.documentSnapshot(user,id,'invoice'));
  if(path.length===4&&method==='GET'){
   const documentId=Number(path[3]);
   service.ensure(Number.isSafeInteger(documentId)&&documentId>0&&documentId<=2_147_483_647,400,'Некорректный номер счёта.');
   const invoice=await service.invoiceSnapshot(user,id,documentId);
   return new Response(await invoicePdf(invoice),{headers:{
    'Content-Type':'application/pdf',
    'Content-Disposition':`attachment; filename="OrderTrack-invoice-${invoice.id}.pdf"`,
    'Cache-Control':'no-store',
   }});
  }
 }
 if(path[0]==='clients'&&path.length===1&&method==='POST')return json(await service.saveClient(user,await body(req)),201);
 if(path[0]==='clients'&&path.length===2&&method==='PUT')return json(await service.saveClient(user,await body(req),id));
 if(path[0]==='products'&&path.length===1&&method==='POST')return json(await service.saveProduct(user,await body(req)),201);
 if(path[0]==='products'&&path.length===2&&method==='PUT')return json(await service.saveProduct(user,await body(req),id));
 if(path[0]==='products'&&path.length===2&&method==='PATCH')return json(await service.archiveProduct(user,id,await body(req)));
 if(path[0]==='permissions'&&method==='PUT')return json(await service.permissions(user,await body(req)));
 if(path[0]==='exports'&&method==='POST'){service.ensure(service.allowed(user,'export'),403,'Нет права на экспорт.');await repo.audit(pool(),user,'report',null,'Экспорт снимка отчёта');return json({ok:true});}
 if(path[0]==='imports'&&method==='POST')return json(await service.importOrders(user,await body(req)));
 if(path[0]==='reports'&&method==='GET')return json(await service.report(user,url.searchParams.get('from')||'',url.searchParams.get('to')||''));
 return json({error:'Маршрут не найден.'},404);
 }catch(error){if(error instanceof service.AppError)return json({error:error.message},error.status);console.error(error);return json({error:'Внутренняя ошибка сервера. Изменения не подтверждены.'},500)}}
export const GET=handle,POST=handle,PUT=handle,PATCH=handle;
