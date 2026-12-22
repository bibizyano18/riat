"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { payNames } from "../../lib/client/constants";
import { money, total } from "../../lib/client/format";
import { canCancel, canEdit } from "../../lib/client/permissions";
import styles from "../../app/page.module.css";
import Badge from "../ui/Badge";
import Notice from "../ui/Notice";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function OrderDetailView() {
  const {
    current,
    role,
    allowed,
    clientName,
    navigate,
    orderList,
    editOrder,
    setPaymentResult,
    setModal,
    setShippingAddress,
    updateCurrent,
    showDocument,
  } = useOrderTrack();

  if (!current) return <p>Выберите заказ в разделе «Заказы».</p>;

  const allowPay =
    (role === "client" || allowed("finance")) &&
    !["confirmed", "unknown"].includes(current.pay) &&
    !["draft", "cancelled", "shipped", "delivered"].includes(current.status);
  const allowShip =
    allowed("logistics") &&
    current.pay === "confirmed" &&
    current.stock &&
    current.status === "ready";
  const canInvoice = !["draft", "cancelled"].includes(current.status);

  return (
    <>
      <PanelTitle
        title={`Заказ OT-${current.id}`}
        hint={`F04 · Карточка заказа · ${clientName(current.client)}`}
        action={<button onClick={() => navigate(orderList)}>К списку</button>}
      />
      <section className={styles.panel}>
        <div className={styles.summary}>
          <div>
            <p className={styles.sub}>Состояние</p>
            <Badge status={current.status} />
          </div>
          <div>
            <p className={styles.sub}>Оплата</p>
            <b>{payNames[current.pay]}</b>
          </div>
          <div>
            <p className={styles.sub}>Готовность склада</p>
            <b>{current.stock ? "Подтверждена" : "Требует проверки"}</b>
          </div>
          <b className={styles.amount}>{money(total(current.items))}</b>
        </div>
        <p className={styles.sub}>Адрес: {current.address || "Не заполнен"}</p>
        <div className={styles.actions}>
          <button disabled={!canEdit(current)} onClick={editOrder}>Изменить</button>
          <button
            disabled={!allowPay}
            onClick={() => {
              setPaymentResult("confirmed");
              setModal("payment");
            }}
          >
            Оплата
          </button>
          <button
            disabled={!allowShip}
            onClick={() => {
              setShippingAddress(current.address);
              setModal("shipment");
            }}
          >
            Отгрузка
          </button>
          {allowed("logistics") && (
            <button
              disabled={current.status !== "accepted"}
              onClick={() => updateCurrent({ action: "ready" })}
            >
              Проверить готовность
            </button>
          )}
          {allowed("logistics") && current.status === "shipped" && (
            <button onClick={() => updateCurrent({ action: "deliver" })}>Отметить доставку</button>
          )}
          <button
            className={styles.danger}
            disabled={!canCancel(current)}
            onClick={() => {
              const reason = window.prompt("Укажите причину отмены");
              if (reason?.trim()) {
                updateCurrent({ action: "cancel", reason: reason.trim() });
              }
            }}
          >
            Отменить заказ
          </button>
        </div>
        <Notice>
          Отгрузка доступна после полной оплаты и подтверждения готовности. Неизвестный исход оплаты требует сверки.
        </Notice>
      </section>
      <section className={styles.panel}>
        <h2>Состав заказа</h2>
        <Table
          headings={["Товар", "Количество", "Цена", "Сумма"]}
          rows={current.items.map((i) => [i.name, i.qty, money(i.price), money(total([i]))])}
        />
      </section>
      <div className={styles.grid}>
        <section className={styles.panel}>
          <h2>История и уведомления</h2>
          {current.events.map((event, i) => <p key={i} className={styles.sub}>{event}</p>)}
          <p className={styles.sub}>Для подтверждённых изменений предусмотрены уведомления клиенту и менеджеру.</p>
        </section>
        <section className={styles.panel}>
          <h2>Документы</h2>
          <p className={styles.sub}>Учебный счёт на оплату в PDF для оформленного заказа.</p>
          <button disabled={!canInvoice} onClick={showDocument}>Открыть счёт на оплату</button>
        </section>
      </div>
    </>
  );
}
