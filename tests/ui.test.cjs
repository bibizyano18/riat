const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const ts=require('typescript'),{JSDOM}=require('jsdom');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ordertrack-ui-'));process.env.ORDERTRACK_DB=path.join(dir,'ui.sqlite');
const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost:3000'});
Object.assign(global,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,FormData:dom.window.FormData,IS_REACT_ACT_ENVIRONMENT:true});
Object.defineProperty(global,'navigator',{value:dom.window.navigator,configurable:true});
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};dom.window.confirm=()=>true;
// Загружаем страницу вместе со всеми её модулями: транспилируем .ts/.tsx по требованию,
// CSS-модули подменяем прокси с именами классов.
const load=Module._load;Module._load=function(name,parent,isMain){if(name.endsWith('.module.css'))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};return load.call(this,name,parent,isMain)};
for(const ext of ['.ts','.tsx'])require.extensions[ext]=(module,filename)=>{const source=fs.readFileSync(filename,'utf8');module._compile(ts.transpileModule(source,{fileName:filename,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,filename)};
const React=require('react'),{act}=React,{createRoot}=require('react-dom/client');const Home=require('../app/page.tsx').default;
let cookie='',root,db;
const pause=()=>new Promise(r=>setTimeout(r,15));
async function settle(fn){await act(async()=>{await fn();await pause()})}
async function change(el,value){assert(el);const proto=el.tagName==='SELECT'?dom.window.HTMLSelectElement.prototype:dom.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);await settle(()=>el.dispatchEvent(new dom.window.Event(el.tagName==='SELECT'?'change':'input',{bubbles:true})))}
async function click(text,scope=document){const b=[...scope.querySelectorAll('button')].find(b=>b.textContent===text);assert(b,'button '+text);assert(!b.disabled,'enabled '+text);await settle(()=>b.click())}
async function submit(){await settle(()=>document.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})))}
after(async()=>{if(root)await act(()=>root.unmount());if(db)db.close();dom.window.close();fs.rmSync(dir,{recursive:true,force:true})});
test('React UI uses real route handlers and persists changes after remount',async()=>{
 const routes=await import('../app/api/[...path]/route.ts');db=(await import('../lib/db.ts')).db();
 global.fetch=async(url,options={})=>{const method=options.method||'GET',req=new Request('http://localhost:3000'+url,{method,headers:{...options.headers,cookie,Origin:'http://localhost:3000'},body:options.body});const res=await routes.GET(req);if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];return res};
 root=createRoot(document.getElementById('root'));await settle(()=>root.render(React.createElement(Home)));
 assert.equal(document.querySelector('h1').textContent,'Вход в OrderTrack');
 await change(document.querySelector('select'),'admin');await submit();assert.equal(document.querySelectorAll('aside button').length,5);
  await click('Клиенты');await change(document.querySelector('input[name="name"]'),'Проверка клиента');await change(document.querySelector('input[name="email"]'),'new@example.test');await submit();assert(document.querySelector('table').textContent.includes('Проверка клиента'));
  await change(document.querySelector('input[type="search"]'),'NEW@EXAMPLE');assert.equal(document.querySelectorAll('tbody tr').length,1);
  await click('Редактировать');await change(document.querySelector('input[name="name"]'),'Клиент после правки');await submit();assert.match(document.querySelector('table').textContent,/Клиент после правки/);
  await click('Каталог товаров');await change(document.querySelector('input[name="name"]'),'Проверка товара');await change(document.querySelector('input[name="price"]'),'25.50');await submit();assert(document.querySelector('table').textContent.includes('Проверка товара'));
  await change(document.querySelector('input[type="search"]'),'проверка товара');assert.equal(document.querySelectorAll('tbody tr').length,1);
  await click('Редактировать');await change(document.querySelector('input[name="unit"]'),'лист');await submit();assert.match(document.querySelector('table').textContent,/лист/);
 await click('Заказы');

 await click('+ Новый заказ');await change(document.querySelector('input[placeholder="Город, улица, дом"]'),'Проверка React и SQLite');await submit();assert(document.querySelector('h1').textContent.startsWith('Заказ OT-'));const heading=document.querySelector('h1').textContent;
 await act(()=>root.unmount());root=createRoot(document.getElementById('root'));await settle(()=>root.render(React.createElement(Home)));assert(document.body.textContent.includes('Заказы'));
 await click('Открыть');assert.equal(document.querySelector('h1').textContent,heading);assert(document.body.textContent.includes('Проверка React и SQLite'));
  await click('Открыть счёт на оплату');assert.match(document.querySelector('dialog').textContent,/Счёт №/);assert.match(document.querySelector('a[download]').getAttribute('href'),/\/invoice\/\d+$/);await click('Закрыть');
 await click('Отчёты');await submit();assert(document.body.textContent.includes('Итого RUB'));
  await click('Выйти');assert.equal(document.querySelector('h1').textContent,'Вход в OrderTrack');await change(document.querySelector('select'),'client');await submit();assert.equal(document.querySelectorAll('aside button').length,2);assert(!document.querySelector('main').textContent.includes('ИП Соколова'));
  await click('Выйти');await change(document.querySelector('select'),'manager');await submit();
  await click('Рабочее место менеджера');
  function queue(title){return [...document.querySelectorAll('section')].find(section=>section.querySelector('h2')?.textContent.startsWith(title));}
  const targetRow=(title)=>[...queue(title).querySelectorAll('tbody tr')].find(row=>row.cells[0].textContent===heading.replace('Заказ ',''));
  assert(queue('Готовы к отгрузке').textContent.includes('OT-1041'));
  await click('Открыть',targetRow('Ожидают оплаты'));assert.equal(document.querySelector('h1').textContent,heading);
  await click('Оплата');await click('Смоделировать ответ');
  await click('Проверить готовность');await click('К списку');
  assert(!targetRow('Ожидают оплаты'));
  await click('Открыть',targetRow('Готовы к отгрузке'));
  await click('Отгрузка');await click('Подтвердить в макете');
  await click('К списку');await click('Открыть',targetRow('В доставке'));
  await click('Отметить доставку');assert(document.querySelector('main').textContent.includes('Доставлен'));
  await click('К списку');assert(!targetRow('В доставке'));
});
