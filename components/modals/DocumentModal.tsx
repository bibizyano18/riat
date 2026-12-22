"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { money, total } from "../../lib/client/format";
import styles from "../../app/page.module.css";
import Table from "../ui/Table";

export default function DocumentModal() {
  const { documentData, setModal } = useOrderTrack();
  if (!documentData) return null;
  return (
    <>
      <p>Счёт № {documentData.id} · версия заказа {documentData.order.version}</p>
      <p>{documentData.client.name}</p>
      <Table
        headings={["Товар", "Количество", "Сумма"]}
        rows={documentData.order.items.map((i) => [i.name, i.qty, money(total([i]))])}
      />
      <p className={styles.totals}>Итого: {money(documentData.total)}</p>
      <p className={styles.sub}>Учебный счёт. Реальная оплата по нему не производится.</p>
      <div className={styles.actions}>
        <a href={`/api/orders/${documentData.order.id}/invoice/${documentData.id}`} download>Скачать PDF</a>
        <button onClick={() => setModal(null)}>Закрыть</button>
      </div>
    </>
  );
}
