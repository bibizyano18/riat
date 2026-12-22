"use client";

// Всё состояние интерфейса и работа с API собраны здесь; экраны получают его через контекст.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createApi } from "../lib/client/api";
import { dateToday, saveFile } from "../lib/client/format";
import {
  canEdit as canEditOrder,
  canNavigate,
  hasPermission,
} from "../lib/client/permissions";
import type {
  AppState,
  Client,
  DocumentData,
  Draft,
  ImportRow,
  Item,
  ModalKind,
  Order,
  Payment,
  Permission,
  Permissions,
  Product,
  Report,
  Role,
  View,
} from "../lib/client/types";

type OrderAction =
  | { action: "ready" | "deliver" }
  | { action: "pay"; result: Payment }
  | { action: "ship"; address: string }
  | { action: "cancel"; reason: string };

function useOrderTrackValue() {
  // React хранит состояние форм; постоянные данные читаются через серверный API.
  const [role, setRole] = useState<Role | null>(null);
  const [loginRole, setLoginRole] = useState<Role>("manager");
  const [view, setView] = useState<View>("orders");
  const [orderList, setOrderList] = useState<"orders" | "manager">("orders");
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [currentId, setCurrentId] = useState(1042);
  const [clientId, setClientId] = useState(1);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [draft, setDraft] = useState<Draft>({ editing: null, client: 1, address: "", items: [] });
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [modal, setModal] = useState<ModalKind | null>(null);
  const [paymentResult, setPaymentResult] = useState<Payment>("confirmed");
  const [shippingAddress, setShippingAddress] = useState("");
  const [permissions, setPermissions] = useState<Permissions>({
    finance: true,
    logistics: true,
    analytics: true,
    export: true,
    import: true,
  });
  const [permissionDraft, setPermissionDraft] = useState(permissions);
  const [logs, setLogs] = useState<string[]>([]);
  const [from, setFrom] = useState(dateToday().slice(0, 7) + "-01");
  const [to, setTo] = useState(dateToday());
  const [report, setReport] = useState<Report | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{ text: string; rows: ImportRow[] } | null>(null);
  const [importMessage, setImportMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [documentData, setDocumentData] = useState<DocumentData | null>(null);
  const mutation = useRef(false);
  const logoutRef = useRef(false);

  const api = createApi(() => setRole(null));

  async function reload() {
    const data = await api<AppState>("state");
    setRole(data.user.role);
    setClientId(data.user.clientId ?? 1);
    setClients(data.clients);
    setProducts(data.products);
    setOrders(data.orders);
    setPermissions(data.permissions);
    setPermissionDraft(data.permissions);
    setLogs(data.logs);
  }

  // Блокировка повторного клика дополняет серверные транзакции и контроль версии.
  async function perform(work: () => Promise<void>) {
    if (mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setMessage("");
    try {
      await work();
      if (!logoutRef.current) await reload();
      logoutRef.current = false;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Сервер недоступен.");
    } finally {
      setBusy(false);
      mutation.current = false;
    }
  }

  useEffect(() => {
    void reload().catch(() => {}).finally(() => setLoading(false));
  }, []);

  function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void perform(async () => {
      await api("auth/login", "POST", { login: data.get("login"), password: data.get("password") });
      setView("orders");
    });
  }

  function signOut() {
    if (view === "editor" && !window.confirm("Выйти без сохранения?")) return;
    void perform(async () => {
      await api("auth/logout", "POST", {});
      logoutRef.current = true;
      setRole(null);
      setModal(null);
      setReport(null);
      setView("orders");
    });
  }

  function showDocument() {
    if (!current) return;
    void perform(async () => {
      setDocumentData(await api(`orders/${current.id}/invoice`, "POST", {}));
      setModal("document");
    });
  }

  function saveClient(e: FormEvent<HTMLFormElement>, id: number | undefined, onSaved: () => void) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    void perform(async () => {
      await api(id === undefined ? "clients" : `clients/${id}`, id === undefined ? "POST" : "PUT", Object.fromEntries(data));
      form.reset();
      onSaved();
    });
  }

  function saveProduct(e: FormEvent<HTMLFormElement>, id: number | undefined, onSaved: () => void) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    void perform(async () => {
      await api(id === undefined ? "products" : `products/${id}`, id === undefined ? "POST" : "PUT", {
        name: data.get("name"),
        unit: data.get("unit"),
        price: Number(data.get("price")),
      });
      form.reset();
      onSaved();
    });
  }

  function archiveProduct(p: Product) {
    void perform(async () => {
      await api(`products/${p.id}`, "PATCH", { archived: !p.archived });
    });
  }

  function savePermissions() {
    void perform(async () => {
      await api("permissions", "PUT", permissionDraft);
      setMessage("Полномочия сохранены.");
    });
  }

  const allowed = (permission: Permission) => hasPermission(role, permissions, permission);
  const visibleOrders = orders.filter((o) => role !== "client" || o.client === clientId);
  const current = visibleOrders.find((o) => o.id === currentId);
  const clientName = (id: number) => clients.find((c) => c.id === id)?.name ?? "Клиент не найден";
  const navAllowed = (next: View) => canNavigate(role, permissions, next);

  function navigate(next: View) {
    if (view === "editor" && next !== "editor" && !window.confirm("Отменить несохранённые изменения?")) return;
    setView(next);
    setFormError("");
    setMessage("");
  }

  function newOrder() {
    const p = products.find((p) => !p.archived);
    setDraft({
      editing: null,
      client: clientId,
      address: "",
      items: p ? [{ product: p.id, name: p.name, qty: 1, price: p.price }] : [],
    });
    setFormError("");
    setOrderList("orders");
    setView("editor");
  }

  function openOrder(id: number, list: "orders" | "manager" = "orders") {
    setCurrentId(id);
    setOrderList(list);
    setView("detail");
  }

  function updateCurrent(action: OrderAction) {
    if (!current) return;
    void perform(async () => {
      await api(`orders/${current.id}/actions`, "POST", { ...action, version: current.version });
      if (action.action === "cancel" && current.pay === "confirmed") {
        setMessage("Заказ отменён. Возврат требует отдельного решения.");
      }
      setModal(null);
    });
  }

  function editOrder() {
    if (!current || !canEditOrder(current)) return;
    setDraft({
      editing: current.id,
      version: current.version,
      client: current.client,
      address: current.address,
      items: current.items.map((i) => ({ ...i })),
    });
    setView("editor");
  }

  function saveOrder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (
      !draft.address.trim() ||
      !draft.items.length ||
      draft.items.some((i) => !Number.isSafeInteger(i.qty) || i.qty <= 0 || i.qty > 10000)
    ) {
      setFormError("Укажите адрес и добавьте хотя бы одну позицию с положительным количеством.");
      return;
    }
    const old = visibleOrders.find((o) => o.id === draft.editing);
    if (draft.editing !== null && (!old || !canEditOrder(old))) {
      setFormError("Изменение этого заказа недоступно.");
      return;
    }
    if (
      draft.items.some(
        (i) =>
          products.find((p) => p.id === i.product)?.archived &&
          !old?.items.some((x) => x.product === i.product),
      )
    ) {
      setFormError("Архивный товар нельзя добавить в новый заказ.");
      return;
    }
    void perform(async () => {
      const saved = await api<Order>(
        old ? `orders/${old.id}` : "orders",
        old ? "PUT" : "POST",
        { client: draft.client, address: draft.address, items: draft.items, version: draft.version },
      );
      openOrder(saved.id, old ? orderList : "orders");
      setFormError("");
    });
  }

  function changeItem(index: number, values: Partial<Item>) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((item, i) => (i === index ? { ...item, ...values } : item)),
    }));
  }

  function draftProduct(p: Product) {
    const saved = visibleOrders.find((order) => order.id === draft.editing);
    const prior = saved?.items.find((item) => item.product === p.id);
    return { product: p.id, name: prior?.name ?? p.name, price: prior?.price ?? p.price };
  }

  function addItem() {
    const p = products.find((p) => !p.archived);
    if (p) setDraft((d) => ({ ...d, items: [...d.items, { ...draftProduct(p), qty: 1 }] }));
  }

  async function checkImport() {
    if (!allowed("import") || !importFile) {
      setImportMessage("Выберите файл JSON.");
      return;
    }
    setImportPreview(null);
    try {
      const text = await importFile.text();
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || !parsed.length) throw new Error("Ожидается непустой массив записей.");
      const rows: ImportRow[] = parsed.map((r: unknown, index: number) => {
        if (typeof r !== "object" || r === null) throw new Error(`Строка ${index + 1}: ожидается объект.`);
        const item = r as Record<string, unknown>;
        if (typeof item.client_id !== "number" || !clients.some((c) => c.id === item.client_id))
          throw new Error(`Строка ${index + 1}: неизвестный client_id.`);
        if (
          typeof item.product_id !== "number" ||
          !products.some((p) => p.id === item.product_id && !p.archived)
        )
          throw new Error(`Строка ${index + 1}: неизвестный или архивный product_id.`);
        if (
          typeof item.quantity !== "number" ||
          !Number.isSafeInteger(item.quantity) ||
          item.quantity <= 0 ||
          item.quantity > 10000
        )
          throw new Error(`Строка ${index + 1}: quantity должен быть положительным целым числом.`);
        return {
          client_id: item.client_id,
          product_id: item.product_id,
          quantity: item.quantity,
        };
      });
      setImportPreview({ text, rows });
      setImportMessage(`Проверка пройдена. Черновиков: ${rows.length}. После импорта заполните адреса.`);
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : "Не удалось прочитать файл.");
    }
  }

  function confirmImport() {
    if (!importPreview) return;
    void perform(async () => {
      const result = await api<{ duplicate: boolean; count: number }>("imports", "POST", {
        rows: importPreview.rows,
      });
      setImportPreview(null);
      setImportMessage(
        result.duplicate
          ? "Этот пакет уже импортирован. Дубли не созданы."
          : `Создано черновиков: ${result.count}.`,
      );
    });
  }

  function makeReport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!allowed("analytics")) return;
    if (from > to) {
      setMessage("Начало периода позже окончания.");
      return;
    }
    void perform(async () => {
      setReport(await api<Report>(`reports?from=${from}&to=${to}`));
    });
  }

  async function exportReport() {
    if (!allowed("export") || !report) return;
    try {
      await api("exports", "POST", {});
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ошибка экспорта");
      return;
    }
    const cell = (v: string) => `"${v.replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
    saveFile(
      "OrderTrack_report.csv",
      "\ufeff" +
        [
          ["Номер", "Дата", "Клиент", "Состояние", "Сумма", "Валюта"],
          ...report.rows,
        ]
          .map((row) => row.map(cell).join(";"))
          .join("\r\n"),
      "text/csv;charset=utf-8",
    );
  }

  return {
    role,
    loginRole,
    setLoginRole,
    view,
    orderList,
    clients,
    products,
    orders,
    visibleOrders,
    current,
    clientId,
    clientName,
    search,
    setSearch,
    filterStatus,
    setFilterStatus,
    draft,
    setDraft,
    formError,
    message,
    setMessage,
    modal,
    setModal,
    paymentResult,
    setPaymentResult,
    shippingAddress,
    setShippingAddress,
    documentData,
    permissions,
    permissionDraft,
    setPermissionDraft,
    logs,
    from,
    setFrom,
    to,
    setTo,
    report,
    importFile,
    setImportFile,
    importPreview,
    setImportPreview,
    importMessage,
    setImportMessage,
    busy,
    loading,
    allowed,
    navAllowed,
    signIn,
    signOut,
    showDocument,
    saveClient,
    saveProduct,
    archiveProduct,
    savePermissions,
    navigate,
    newOrder,
    openOrder,
    editOrder,
    saveOrder,
    updateCurrent,
    changeItem,
    draftProduct,
    addItem,
    checkImport,
    confirmImport,
    makeReport,
    exportReport,
  };
}

export type OrderTrackContextValue = ReturnType<typeof useOrderTrackValue>;

const OrderTrackContext = createContext<OrderTrackContextValue | null>(null);

export function OrderTrackProvider({ children }: { children: ReactNode }) {
  const value = useOrderTrackValue();
  return <OrderTrackContext.Provider value={value}>{children}</OrderTrackContext.Provider>;
}

export function useOrderTrack(): OrderTrackContextValue {
  const value = useContext(OrderTrackContext);
  if (!value) throw new Error("OrderTrackProvider не подключён.");
  return value;
}
