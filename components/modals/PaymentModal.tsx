"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { payNames } from "../../lib/client/constants";
import { money, total } from "../../lib/client/format";
import type { Payment } from "../../lib/client/types";
import styles from "../../app/page.module.css";
import Notice from "../ui/Notice";

export default function PaymentModal() {
  const { current, role, allowed, paymentResult, setPaymentResult, updateCurrent, setModal } = useOrderTrack();
  if (!current) return null;
  return (
    <>
      <p className={styles.amount}>{money(total(current.items))}</p>
      <label>
        Ответ сервиса в макете
        <select value={paymentResult} onChange={(e) => setPaymentResult(e.target.value as Payment)}>
          <option value="confirmed">Подтверждение оплаты</option>
          <option value="unknown">Нет ответа — результат неизвестен</option>
          <option value="failed">Отказ сервиса</option>
        </select>
      </label>
      <Notice>Данные карты не вводятся. Реальный платёж не выполняется.</Notice>
      <div className={styles.actions}>
        <button
          className={styles.primary}
          onClick={() => {
            if (
              (role !== "client" && !allowed("finance")) ||
              ["confirmed", "unknown"].includes(current.pay) ||
              ["draft", "cancelled", "shipped", "delivered"].includes(current.status)
            )
              return;
            updateCurrent({ pay: paymentResult }, `оплата: ${payNames[paymentResult]} (имитация)`);
            setModal(null);
          }}
        >
          Смоделировать ответ
        </button>
        <button onClick={() => setModal(null)}>Закрыть</button>
      </div>
    </>
  );
}
