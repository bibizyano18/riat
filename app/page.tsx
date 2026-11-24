"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import styles from "./page.module.css";

type Role = "client" | "manager" | "admin";
type View = "orders" | "editor" | "detail" | "clients" | "catalog" | "reports" | "admin";
type Status = "draft" | "accepted" | "ready" | "shipped" | "delivered" | "cancelled";
type Payment = "pending" | "confirmed" | "unknown" | "failed";
type Permission = "finance" | "logistics" | "analytics" | "export" | "import";
type Client = { id: number; name: string; email: string; phone: string };
type Product = { id: number; name: string; sku: string; unit: string; price: number; archived: boolean };
type Item = { product: number; name: string; qty: number; price: number };
type Order = { version: number; id: number; client: number; status: Status; currency: "RUB"; date: string; address: string; items: Item[]; pay: Payment; stock: boolean; events: string[] };
type Draft = { editing: number | null; client: number; address: string; items: Item[] };
type ImportRow = { client_id: number; product_id: number; quantity: number };
type Report = { from: string; to: string; at: string; rows: string[][]; sum: number };

const statusNames: Record<Status, string> = { draft: "Черновик", accepted: "Принят", ready: "Готов к отгрузке", shipped: "Отгружен", delivered: "Доставлен", cancelled: "Отменён" };
const roleNames: Record<Role, string> = { client: "Клиент", manager: "Менеджер", admin: "Администратор" };
const payNames: Record<Payment, string> = { pending: "Не подтверждена", confirmed: "Подтверждена", unknown: "Результат неизвестен", failed: "Отказ" };
const permissionNames: Record<Permission, string> = { finance: "Финансовые операции", logistics: "Отгрузка", analytics: "Отчёты", export: "Экспорт", import: "Импорт" };
const navigation: { view: View; title: string }[] = [ { view: "orders", title: "Заказы" }, { view: "clients", title: "Клиенты" }, { view: "catalog", title: "Каталог товаров" }, { view: "reports", title: "Отчёты" }, { view: "admin", title: "Администрирование" } ];
const money = (value: number) => new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" }).format(value);
// Суммы строк округляются до копеек. Это расчёт учебного интерфейса.
const total = (items: Item[]) => items.reduce((sum, item) => sum + Math.round(item.qty * item.price * 100), 0) / 100;
const dateToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const canEdit = (o: Order) => o.pay !== "confirmed" && o.pay !== "unknown" && !["shipped", "delivered", "cancelled"].includes(o.status);
const canCancel = (o: Order) => !["shipped", "delivered", "cancelled"].includes(o.status);
function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Table({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  return <div className={styles.tableWrap}><table><thead><tr>{headings.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table>{rows.length === 0 && <p className={styles.empty}>Записи не найдены.</p>}</div>;
}
function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { dialog?.close(); }; }, []);
  return <dialog ref={ref} className={styles.modal} aria-labelledby="modal-title" onCancel={e => { e.preventDefault(); onClose(); }}><button className={styles.close} onClick={onClose} aria-label="Закрыть">×</button><h2 id="modal-title">{title}</h2>{children}</dialog>;
}

export default function Home() {
  // React хранит состояние форм; постоянные данные читаются через серверный API.
  const [role, setRole] = useState<Role | null>(null);
  const [loginRole, setLoginRole] = useState<Role>("manager");
  const [view, setView] = useState<View>("orders");
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [currentId, setCurrentId] = useState(1042);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [draft, setDraft] = useState<Draft>({ editing: null, client: 1, address: "", items: [] });
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [modal, setModal] = useState<"payment" | "shipment" | "document" | null>(null);
  const [paymentResult, setPaymentResult] = useState<Payment>("confirmed");
  const [shippingAddress, setShippingAddress] = useState("");
  const [permissions, setPermissions] = useState<Record<Permission, boolean>>({ finance: true, logistics: true, analytics: true, export: true, import: true });
  const [permissionDraft, setPermissionDraft] = useState(permissions);
  const [logs, setLogs] = useState<string[]>([]);
  const [from, setFrom] = useState(dateToday().slice(0,7)+"-01");
  const [to, setTo] = useState(dateToday());
  const [report, setReport] = useState<Report | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{ text: string; rows: ImportRow[] } | null>(null);
  const [importMessage, setImportMessage] = useState("");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const mutation=useRef(false);
  const logoutRef=useRef(false);
  const [clientId,setClientId]=useState(1);
  const [documentData,setDocumentData]=useState<{id:number;order:Order;client:Client;total:number}|null>(null);
  async function api<T=unknown>(path:string, method="GET", data?:unknown):Promise<T>{
    const res=await fetch(`/api/${path}`,{method,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data)});
    const result=await res.json(); if(!res.ok){if(res.status===401)setRole(null);throw new Error(result.error||"Ошибка запроса.");}return result as T;
  }
  async function reload(){
    const data=await api<{user:{role:Role;clientId:number|null};clients:Client[];products:Product[];orders:Order[];permissions:Record<Permission,boolean>;logs:string[]}>("state");
    setRole(data.user.role);setClientId(data.user.clientId??1);setClients(data.clients);setProducts(data.products);setOrders(data.orders);setPermissions(data.permissions);setPermissionDraft(data.permissions);setLogs(data.logs);
  }
  // Блокировка повторного клика дополняет серверные транзакции и контроль версии.
  async function perform(work:()=>Promise<void>){
    if(mutation.current)return;mutation.current=true;setBusy(true);setMessage("");
    try{await work();if(!logoutRef.current)await reload();logoutRef.current=false;}catch(error){setMessage(error instanceof Error?error.message:"Сервер недоступен.");}finally{setBusy(false);mutation.current=false;}
  }
  useEffect(()=>{void reload().catch(()=>{}).finally(()=>setLoading(false));},[]);
  function signIn(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=new FormData(e.currentTarget);void perform(async()=>{await api("auth/login","POST",{login:data.get("login"),password:data.get("password")});setView("orders");});}
  function signOut(){if(view==="editor"&&!window.confirm("Выйти без сохранения?"))return;void perform(async()=>{await api("auth/logout","POST",{});logoutRef.current=true;setRole(null);setModal(null);setReport(null);setView("orders");});}
  function showDocument(){if(!current)return;void perform(async()=>{setDocumentData(await api(`orders/${current.id}/document`,"POST",{}));setModal("document");});}
  function createClient(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,data=new FormData(form);void perform(async()=>{await api("clients","POST",Object.fromEntries(data));form.reset();});}
  function createProduct(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,data=new FormData(form);void perform(async()=>{await api("products","POST",{name:data.get("name"),unit:data.get("unit"),price:Number(data.get("price"))});form.reset();});}
  function archiveProduct(p:Product){void perform(async()=>{await api(`products/${p.id}`,"PATCH",{archived:!p.archived});});}
  function savePermissions(){void perform(async()=>{await api("permissions","PUT",permissionDraft);setMessage("Полномочия сохранены.");});}

  const allowed = (permission: Permission) => role === "admin" || (role === "manager" && permissions[permission]);
  const visibleOrders = orders.filter(o => role !== "client" || o.client === clientId);
  const current = visibleOrders.find(o => o.id === currentId);
  const clientName = (id: number) => clients.find(c => c.id === id)?.name ?? "Клиент не найден";
  const navAllowed = (v: View) => role === "admin" || (role === "manager" && v !== "admin" && (v !== "reports" || allowed("analytics"))) || (role === "client" && ["orders", "catalog"].includes(v));
  const notice = (text: string) => <div className={styles.notice}>{text}</div>;
  const badge = (status: Status) => <span className={styles.badge}>{statusNames[status]}</span>;
  const panelTitle = (title: string, hint: string, action?: ReactNode) => <div className={styles.top}><div><h1>{title}</h1><p className={styles.sub}>{hint}</p></div>{action}</div>;
  function navigate(next: View) {
    if (view === "editor" && next !== "editor" && !window.confirm("Отменить несохранённые изменения?")) return;
    setView(next); setFormError(""); setMessage("");
  }
  function newOrder() {
    const p = products.find(p => !p.archived);
    setDraft({ editing: null, client: clientId, address: "", items: p ? [{ product: p.id, name: p.name, qty: 1, price: p.price }] : [] });
    setFormError(""); setView("editor");
  }
  function openOrder(id: number) { setCurrentId(id); setView("detail"); }
  function updateCurrent(update: Partial<Order>, event: string) {
    if(!current)return;
    let data:Record<string,unknown>={version:current.version};
    if(update.pay)data={...data,action:"pay",result:update.pay};
    else if(update.status==="shipped")data={...data,action:"ship",address:update.address};
    else if(update.status==="cancelled")data={...data,action:"cancel",reason:event.replace(/^отмена: /,"")};
    else data={...data,action:"ready"};
    void perform(async()=>{await api(`orders/${current.id}/actions`,"POST",data);setModal(null);});
  }
  function editOrder() {
    if (!current || !canEdit(current)) return;
    setDraft({ editing: current.id, client: current.client, address: current.address, items: current.items.map(i => ({ ...i })) }); setView("editor");
  }
  function saveOrder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft.address.trim() || !draft.items.length || draft.items.some(i => !Number.isSafeInteger(i.qty) || i.qty <= 0 || i.qty > 10000)) { setFormError("Укажите адрес и добавьте хотя бы одну позицию с положительным количеством."); return; }
    const old = visibleOrders.find(o => o.id === draft.editing);
    if (draft.editing !== null && (!old || !canEdit(old))) { setFormError("Изменение этого заказа недоступно."); return; }
    if (draft.items.some(i => products.find(p => p.id === i.product)?.archived && !old?.items.some(x => x.product === i.product))) { setFormError("Архивный товар нельзя добавить в новый заказ."); return; }
    void perform(async()=>{
      const saved=await api<Order>(old?`orders/${old.id}`:"orders",old?"PUT":"POST",{client:draft.client,address:draft.address,items:draft.items,version:old?.version});
      openOrder(saved.id);setFormError("");
    });
  }
  function changeItem(index: number, values: Partial<Item>) { setDraft(d => ({ ...d, items: d.items.map((item, i) => i === index ? { ...item, ...values } : item) })); }
  function addItem() { const p = products.find(p => !p.archived); if (p) setDraft(d => ({ ...d, items: [...d.items, { product: p.id, name: p.name, qty: 1, price: p.price }] })); }
  async function checkImport() {
    if (!allowed("import") || !importFile) { setImportMessage("Выберите файл JSON."); return; }
    setImportPreview(null);
    try {
      const text = await importFile.text(); const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || !parsed.length) throw new Error("Ожидается непустой массив записей.");
      const rows: ImportRow[] = parsed.map((r: unknown, index: number) => {
        if (typeof r !== "object" || r === null) throw new Error(`Строка ${index + 1}: ожидается объект.`);
        const item = r as Record<string, unknown>;
        if (typeof item.client_id !== "number" || !clients.some(c => c.id === item.client_id)) throw new Error(`Строка ${index + 1}: неизвестный client_id.`);
        if (typeof item.product_id !== "number" || !products.some(p => p.id === item.product_id && !p.archived)) throw new Error(`Строка ${index + 1}: неизвестный или архивный product_id.`);
        if (typeof item.quantity !== "number" || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 || item.quantity > 10000) throw new Error(`Строка ${index + 1}: quantity должен быть положительным целым числом.`);
        return { client_id: item.client_id, product_id: item.product_id, quantity: item.quantity };
      });
      setImportPreview({ text, rows }); setImportMessage(`Проверка пройдена. Черновиков: ${rows.length}. После импорта заполните адреса.`);
    } catch (error) { setImportMessage(error instanceof Error ? error.message : "Не удалось прочитать файл."); }
  }
  function confirmImport() {
    if(!importPreview)return;
    void perform(async()=>{const result=await api<{duplicate:boolean;count:number}>("imports","POST",{rows:importPreview.rows});setImportPreview(null);setImportMessage(result.duplicate?"Этот пакет уже импортирован. Дубли не созданы.":`Создано черновиков: ${result.count}.`);});
  }
  function makeReport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!allowed("analytics")) return;
    if (from > to) { setMessage("Начало периода позже окончания."); return; }
    void perform(async()=>{setReport(await api<Report>(`reports?from=${from}&to=${to}`));});
  }
  async function exportReport() {
    if (!allowed("export") || !report) return;
    try { await api("exports","POST",{}); } catch(error){setMessage(error instanceof Error?error.message:"Ошибка экспорта");return;}
    const cell = (v: string) => `"${v.replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
    saveFile("OrderTrack_report.csv", "\ufeff" + [["Номер", "Дата", "Клиент", "Состояние", "Сумма", "Валюта"], ...report.rows].map(row => row.map(cell).join(";")).join("\r\n"), "text/csv;charset=utf-8");
  }

  function renderContent(): ReactNode {
    if (view === "orders") {
      const filtered = visibleOrders.filter(o => (!filterStatus || o.status === filterStatus) && (`OT-${o.id} ${clientName(o.client)}`).toLowerCase().includes(search.toLowerCase()));
      return <>{panelTitle(role === "client" ? "Мои заказы" : "Заказы", "F02 · Список заказов и поиск", <button className={styles.primary} onClick={newOrder}>+ Новый заказ</button>)}<section className={styles.panel}><div className={styles.tools}><label className={styles.grow}>Номер или клиент<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Например, OT-1042" /></label><label>Состояние<select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}><option value="">Все состояния</option>{Object.entries(statusNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div><Table headings={["Номер", "Дата", "Клиент", "Состояние", "Сумма", "Действие"]} rows={filtered.map(o => [`OT-${o.id}`, o.date, clientName(o.client), badge(o.status), money(total(o.items)), <button onClick={() => openOrder(o.id)}>Открыть</button>])} /></section>{allowed("import") && <section className={styles.panel}><h2>Импорт заказов</h2><p className={styles.sub}>JSON-массив: client_id, product_id, quantity. Каждая запись создаёт один черновик.</p><div className={styles.tools}><input aria-label="Файл импорта" type="file" accept=".json" onChange={e => { setImportFile(e.target.files?.[0] ?? null); setImportPreview(null); setImportMessage(""); }} /><button onClick={() => void checkImport()}>Проверить файл</button><button onClick={() => saveFile("orders_example.json", JSON.stringify([{ client_id: 1, product_id: 1, quantity: 5 }], null, 2), "application/json")}>Пример файла</button></div>{importMessage && notice(importMessage)}{importPreview && <button className={styles.primary} onClick={confirmImport}>Подтвердить импорт</button>}</section>}</>;
    }
    if (view === "editor") return <>{panelTitle(draft.editing ? `Изменение OT-${draft.editing}` : "Новый заказ", "F03 · Состав и условия заказа")}<form onSubmit={saveOrder}><section className={styles.panel}><div className={styles.grid}><label>Клиент *<select value={draft.client} onChange={e => setDraft(d => ({ ...d, client: +e.target.value }))}>{clients.filter(c => role !== "client" || c.id === clientId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Валюта<select aria-label="Валюта заказа" defaultValue="RUB"><option>RUB</option></select></label></div><label className={styles.fieldGap}>Адрес доставки *<input required value={draft.address} onChange={e => setDraft(d => ({ ...d, address: e.target.value }))} placeholder="Город, улица, дом" /></label></section><section className={styles.panel}><h2>Позиции заказа</h2><Table headings={["Товар", "Количество *", "Цена", "Сумма", "Действие"]} rows={draft.items.map((item, index) => [<select aria-label={`Товар ${index + 1}`} value={item.product} onChange={e => { const p = products.find(p => p.id === +e.target.value); if (p) changeItem(index, { product: p.id, name: p.name, price: p.price }); }}>{products.filter(p => !p.archived || p.id === item.product).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>, <input aria-label={`Количество ${index + 1}`} type="number" required min="0.001" max="1000000" step="0.001" value={item.qty || ""} onChange={e => changeItem(index, { qty: +e.target.value })} />, money(item.price), money(total([item])), <button type="button" onClick={() => setDraft(d => ({ ...d, items: d.items.filter((_, i) => i !== index) }))}>Удалить</button>])} /><div className={styles.actions}><button type="button" onClick={addItem}>+ Добавить позицию</button></div><p className={styles.totals}>Итого: {money(total(draft.items))}</p></section>{formError && <p className={styles.error} role="alert">{formError}</p>}<div className={styles.actions}><button className={styles.primary}>Сохранить заказ</button><button type="button" onClick={() => navigate(draft.editing ? "detail" : "orders")}>Отмена</button></div></form></>;
    if (view === "detail") {
      if (!current) return <p>Выберите заказ в разделе «Заказы».</p>;
      const allowPay = (role === "client" || allowed("finance")) && !["confirmed", "unknown"].includes(current.pay) && !["draft", "cancelled", "shipped", "delivered"].includes(current.status);
      const allowShip = allowed("logistics") && current.pay === "confirmed" && current.stock && !["draft", "shipped", "delivered", "cancelled"].includes(current.status);
      return <>{panelTitle(`Заказ OT-${current.id}`, `F04 · Карточка заказа · ${clientName(current.client)}`, <button onClick={() => navigate("orders")}>К списку</button>)}<section className={styles.panel}><div className={styles.summary}><div><p className={styles.sub}>Состояние</p>{badge(current.status)}</div><div><p className={styles.sub}>Оплата</p><b>{payNames[current.pay]}</b></div><div><p className={styles.sub}>Готовность склада</p><b>{current.stock ? "Подтверждена" : "Требует проверки"}</b></div><b className={styles.amount}>{money(total(current.items))}</b></div><p className={styles.sub}>Адрес: {current.address || "Не заполнен"}</p><div className={styles.actions}><button disabled={!canEdit(current)} onClick={editOrder}>Изменить</button><button disabled={!allowPay} onClick={() => { setPaymentResult("confirmed"); setModal("payment"); }}>Оплата</button><button disabled={!allowShip} onClick={() => { setShippingAddress(current.address); setModal("shipment"); }}>Отгрузка</button>{allowed("logistics") && <button disabled={["draft", "shipped", "delivered", "cancelled"].includes(current.status)} onClick={() => updateCurrent({ stock: true, status: "ready" }, "готовность подтверждена (имитация)")}>Проверить готовность</button>}<button className={styles.danger} disabled={!canCancel(current)} onClick={() => { const reason = window.prompt("Укажите причину отмены"); if (reason?.trim()) { updateCurrent({ status: "cancelled" }, `отмена: ${reason.trim()}`); if (current.pay === "confirmed") setMessage("Возврат требует отдельного решения."); } }}>Отменить заказ</button></div>{notice("Отгрузка доступна после полной оплаты и подтверждения готовности. Неизвестный исход оплаты требует сверки.")}</section><section className={styles.panel}><h2>Состав заказа</h2><Table headings={["Товар", "Количество", "Цена", "Сумма"]} rows={current.items.map(i => [i.name, i.qty, money(i.price), money(total([i]))])} /></section><div className={styles.grid}><section className={styles.panel}><h2>История и уведомления</h2>{current.events.map((event, i) => <p key={i} className={styles.sub}>{event}</p>)}<p className={styles.sub}>Для подтверждённых изменений предусмотрены уведомления клиенту и менеджеру.</p></section><section className={styles.panel}><h2>Документы</h2><p className={styles.sub}>Предварительный просмотр данных заказа.</p><button onClick={showDocument}>Открыть макет документа</button></section></div></>;
    }
    if (view === "clients" && navAllowed("clients")) return <>{panelTitle("Клиенты", "F05 · Карточки заказчиков")}<section className={styles.panel}><Table headings={["Клиент", "Email", "Телефон"]} rows={clients.map(c => [c.name, c.email, c.phone])} /></section><section className={styles.panel}><h2>Новая карточка клиента</h2><p className={styles.sub}>Создание карточек доступно администратору.</p><form onSubmit={createClient}><fieldset disabled={role !== "admin"}><div className={`${styles.grid} ${styles.three}`}><label>Наименование *<input name="name" required /></label><label>Email *<input name="email" type="email" required /></label><label>Телефон<input name="phone" /></label></div><button className={styles.primary}>Добавить клиента</button></fieldset></form></section></>;
    if (view === "catalog") return <>{panelTitle("Каталог товаров", "F06 · Номенклатура и цены")}<section className={styles.panel}><Table headings={["Артикул", "Название", "Ед.", "Цена", "Доступность", "Действие"]} rows={products.filter(p => role !== "client" || !p.archived).map(p => [p.sku, p.name, p.unit, money(p.price), p.archived ? "В архиве" : "Доступен", role === "admin" ? <button onClick={() => archiveProduct(p)}>{p.archived ? "Восстановить" : "В архив"}</button> : "—"])} /></section>{role === "admin" && <section className={styles.panel}><h2>Новый товар</h2><form onSubmit={createProduct}><div className={`${styles.grid} ${styles.three}`}><label>Наименование *<input name="name" required /></label><label>Цена, RUB *<input name="price" type="number" required min="0" max="1000000" step="0.01" /></label><label>Единица *<input name="unit" required defaultValue="шт." /></label></div><button className={`${styles.primary} ${styles.fieldGap}`}>Добавить товар</button></form></section>}</>;
    if (view === "reports" && allowed("analytics")) return <>{panelTitle("Отчёты по заказам", "F09 · Единый снимок результата и экспорт")}<section className={styles.panel}><form className={styles.tools} onSubmit={makeReport}><label>Период с *<input required type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>По дату включительно *<input required type="date" value={to} onChange={e => setTo(e.target.value)} /></label><button className={styles.primary}>Сформировать</button><button type="button" disabled={!allowed("export") || !report} onClick={exportReport}>Экспорт CSV</button></form>{report ? <><p className={styles.sub}>Период: {report.from} — {report.to} · Снимок: {report.at}</p><Table headings={["Номер", "Дата", "Клиент", "Состояние", "Сумма", "Валюта"]} rows={report.rows} /><p className={styles.totals}>Итого RUB: {money(report.sum)}</p>{notice("Экспорт использует этот снимок. Изменения заказов после формирования не меняют показанный результат.")}</> : <p className={styles.empty}>Выберите период и сформируйте отчёт.</p>}</section></>;
    if (view === "admin" && role === "admin") return <>{panelTitle("Администрирование", "F10 · Полномочия менеджера и журнал действий")}<div className={styles.grid}><section className={styles.panel}><h2>Полномочия manager.demo</h2><div className={styles.checks}>{(Object.keys(permissionNames) as Permission[]).map(key => <label key={key}><input type="checkbox" checked={permissionDraft[key]} onChange={e => setPermissionDraft(p => ({ ...p, [key]: e.target.checked }))} />{permissionNames[key]}</label>)}</div><button className={`${styles.primary} ${styles.fieldGap}`} onClick={savePermissions}>Сохранить полномочия</button></section><section className={styles.panel}><h2>Роли пользователей</h2><Table headings={["Логин", "Роль"]} rows={[["client.demo", "Клиент · ООО «Север»"], ["manager.demo", "Менеджер"], ["admin.demo", "Администратор"]]} />{notice("Учётные записи и полномочия проверяются на сервере. Пароли хранятся в виде хешей scrypt.")}</section></div><section className={styles.panel}><h2>Журнал действий</h2><Table headings={["Время · автор · действие · результат"]} rows={logs.slice(0,8).map(line => [line])} /></section></>;
    return <p>Раздел недоступен для текущей роли.</p>;
  }

  if(loading)return <p role="status">Загрузка OrderTrack…</p>;
  return <div className={styles.page}>
    {busy&&<div className={styles.busy} role="status">Сохранение на сервере…</div>}
    {!role&&message&&<p className={styles.notice} role="alert">{message}</p>}<header className={styles.header}><strong>OrderTrack</strong>{role && <div className={styles.headerActions}><span>{roleNames[role]}</span><button onClick={() => setMessage("Выберите раздел в меню. Поля со звёздочкой обязательны. Данные сохраняются в базе SQLite.")}>Справка</button><button onClick={signOut}>Выйти</button></div>}</header>{!role ? <section className={`${styles.panel} ${styles.login}`}><p className={styles.sub}>F01 · Вход в систему</p><h1>Вход в OrderTrack</h1><form onSubmit={signIn}><label>Учебная учётная запись<select value={loginRole} onChange={e => setLoginRole(e.target.value as Role)}>{(Object.keys(roleNames) as Role[]).map(r => <option key={r} value={r}>{roleNames[r]}</option>)}</select></label><label>Логин<input name="login" autoComplete="username" value={`${loginRole}.demo`} readOnly required /></label><label>Пароль<input name="password" type="password" autoComplete="current-password" defaultValue="Demo123!" required /></label><button className={styles.primary}>Войти</button></form>{notice("Учебные записи: client.demo, manager.demo, admin.demo. Пароль: Demo123! Реальные пароли не используйте.")}</section> : <div className={styles.workspace}><aside className={styles.sidebar}>{navigation.filter(n => navAllowed(n.view)).map(n => <button key={n.view} className={(view === n.view || n.view === "orders" && ["editor", "detail"].includes(view)) ? styles.active : ""} onClick={() => navigate(n.view)}>{n.title}</button>)}</aside><main className={styles.main}>{message && <div className={styles.notice} role="status">{message}<button className={styles.dismiss} aria-label="Скрыть сообщение" onClick={() => setMessage("")}>×</button></div>}{renderContent()}</main></div>}
    {role && current && modal && <Modal title={modal === "payment" ? `F07 · Оплата OT-${current.id}` : modal === "shipment" ? `F08 · Отгрузка OT-${current.id}` : `F11 · Документ OT-${current.id}`} onClose={() => setModal(null)}>
      {modal === "payment" && <><p className={styles.amount}>{money(total(current.items))}</p><label>Ответ сервиса в макете<select value={paymentResult} onChange={e => setPaymentResult(e.target.value as Payment)}><option value="confirmed">Подтверждение оплаты</option><option value="unknown">Нет ответа — результат неизвестен</option><option value="failed">Отказ сервиса</option></select></label>{notice("Данные карты не вводятся. Реальный платёж не выполняется.")}<div className={styles.actions}><button className={styles.primary} onClick={() => { if ((role !== "client" && !allowed("finance")) || ["confirmed", "unknown"].includes(current.pay) || ["draft", "cancelled", "shipped", "delivered"].includes(current.status)) return; updateCurrent({ pay: paymentResult }, `оплата: ${payNames[paymentResult]} (имитация)`); setModal(null); }}>Смоделировать ответ</button><button onClick={() => setModal(null)}>Закрыть</button></div></>}
      {modal === "shipment" && <form onSubmit={e => { e.preventDefault(); if (!allowed("logistics") || current.pay !== "confirmed" || !current.stock || !canCancel(current) || !shippingAddress.trim()) return; updateCurrent({ status: "shipped", address: shippingAddress.trim() }, "отгрузка подтверждена (имитация)"); setModal(null); }}>{notice("Оплата и складская готовность подтверждены.")}<label>Адрес *<textarea value={shippingAddress} onChange={e => setShippingAddress(e.target.value)} required /></label><label className={styles.fieldGap}>Служба доставки<select defaultValue="demo"><option value="demo">Учебная служба доставки</option></select></label><p className={styles.sub}>Реальный запрос в службу доставки не выполняется.</p><div className={styles.actions}><button className={styles.primary}>Подтвердить в макете</button><button type="button" onClick={() => setModal(null)}>Отмена</button></div></form>}
      {modal === "document" && documentData && <><p>Документ № {documentData.id} · версия заказа {documentData.order.version}</p><p>{documentData.client.name}</p><Table headings={["Товар", "Количество", "Сумма"]} rows={documentData.order.items.map(i => [i.name, i.qty, money(total([i]))])} /><p className={styles.totals}>Итого: {money(documentData.total)}</p><p className={styles.sub}>Предварительный просмотр. Не является счётом-фактурой или накладной.</p><button onClick={() => setModal(null)}>Закрыть</button></>}
    </Modal>}
  </div>;
}
