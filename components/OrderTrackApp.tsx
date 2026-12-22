"use client";

// Корневой интерфейс: загрузка, шапка, рабочая область и модальные окна.
import { useOrderTrack } from "../hooks/useOrderTrack";
import styles from "../app/page.module.css";
import Header from "./layout/Header";
import Sidebar from "./layout/Sidebar";
import ModalHost from "./modals/ModalHost";
import AdminView from "./views/AdminView";
import CatalogView from "./views/CatalogView";
import ClientsView from "./views/ClientsView";
import LoginView from "./views/LoginView";
import ManagerView from "./views/ManagerView";
import OrderDetailView from "./views/OrderDetailView";
import OrderEditorView from "./views/OrderEditorView";
import OrdersView from "./views/OrdersView";
import ReportsView from "./views/ReportsView";

export default function OrderTrackApp() {
  const ctx = useOrderTrack();
  const { loading, busy, role, message, setMessage, view, allowed, navAllowed } = ctx;

  if (loading) return <p role="status">Загрузка OrderTrack…</p>;

  function renderContent() {
    switch (view) {
      case "orders":
        return <OrdersView />;
      case "manager":
        return navAllowed("manager") ? <ManagerView /> : <p>Раздел недоступен для текущей роли.</p>;
      case "editor":
        return <OrderEditorView />;
      case "detail":
        return <OrderDetailView />;
      case "clients":
        return navAllowed("clients") ? <ClientsView /> : <p>Раздел недоступен для текущей роли.</p>;
      case "catalog":
        return <CatalogView />;
      case "reports":
        return allowed("analytics") ? <ReportsView /> : <p>Раздел недоступен для текущей роли.</p>;
      case "admin":
        return role === "admin" ? <AdminView /> : <p>Раздел недоступен для текущей роли.</p>;
      default:
        return <p>Раздел недоступен для текущей роли.</p>;
    }
  }

  return (
    <div className={styles.page}>
      {busy && <div className={styles.busy} role="status">Сохранение на сервере…</div>}
      {!role && message && <p className={styles.notice} role="alert">{message}</p>}
      <Header />
      {!role ? (
        <LoginView />
      ) : (
        <div className={styles.workspace}>
          <Sidebar />
          <main className={styles.main}>
            {message && (
              <div className={styles.notice} role="status">
                {message}
                <button className={styles.dismiss} aria-label="Скрыть сообщение" onClick={() => setMessage("")}>×</button>
              </div>
            )}
            {renderContent()}
          </main>
        </div>
      )}
      <ModalHost />
    </div>
  );
}
