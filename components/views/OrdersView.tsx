"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { statusNames } from "../../lib/client/constants";
import { money, saveFile, total } from "../../lib/client/format";
import styles from "../../app/page.module.css";
import Badge from "../ui/Badge";
import Notice from "../ui/Notice";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function OrdersView() {
  const {
    role,
    search,
    setSearch,
    filterStatus,
    setFilterStatus,
    visibleOrders,
    clientName,
    newOrder,
    openOrder,
    allowed,
    importFile,
    setImportFile,
    setImportPreview,
    setImportMessage,
    checkImport,
    importMessage,
    importPreview,
    confirmImport,
  } = useOrderTrack();

  const filtered = visibleOrders.filter(
    (o) =>
      (!filterStatus || o.status === filterStatus) &&
      (`OT-${o.id} ${clientName(o.client)}`).toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <>
      <PanelTitle
        title={role === "client" ? "Мои заказы" : "Заказы"}
        hint="F02 · Список заказов и поиск"
        action={<button className={styles.primary} onClick={newOrder}>+ Новый заказ</button>}
      />
      <section className={styles.panel}>
        <div className={styles.tools}>
          <label className={styles.grow}>
            Номер или клиент
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Например, OT-1042" />
          </label>
          <label>
            Состояние
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">Все состояния</option>
              {Object.entries(statusNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <Table
          headings={["Номер", "Дата", "Клиент", "Состояние", "Сумма", "Действие"]}
          rows={filtered.map((o) => [
            `OT-${o.id}`,
            o.date,
            clientName(o.client),
            <Badge status={o.status} />,
            money(total(o.items)),
            <button onClick={() => openOrder(o.id)}>Открыть</button>,
          ])}
        />
      </section>
      {allowed("import") && (
        <section className={styles.panel}>
          <h2>Импорт заказов</h2>
          <p className={styles.sub}>
            JSON-массив: client_id, product_id, quantity. Каждая запись создаёт один черновик.
          </p>
          <div className={styles.tools}>
            <input
              aria-label="Файл импорта"
              type="file"
              accept=".json"
              onChange={(e) => {
                setImportFile(e.target.files?.[0] ?? null);
                setImportPreview(null);
                setImportMessage("");
              }}
            />
            <button onClick={() => void checkImport()}>Проверить файл</button>
            <button
              onClick={() =>
                saveFile(
                  "orders_example.json",
                  JSON.stringify([{ client_id: 1, product_id: 1, quantity: 5 }], null, 2),
                  "application/json",
                )
              }
            >
              Пример файла
            </button>
          </div>
          {importMessage && <Notice>{importMessage}</Notice>}
          {importPreview && (
            <button className={styles.primary} onClick={confirmImport}>Подтвердить импорт</button>
          )}
        </section>
      )}
    </>
  );
}
