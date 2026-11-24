"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { canCancel } from "../../lib/client/permissions";
import styles from "../../app/page.module.css";
import Notice from "../ui/Notice";

export default function ShipmentModal() {
  const { current, allowed, shippingAddress, setShippingAddress, updateCurrent, setModal } = useOrderTrack();
  if (!current) return null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (
          !allowed("logistics") ||
          current.pay !== "confirmed" ||
          !current.stock ||
          !canCancel(current) ||
          !shippingAddress.trim()
        )
          return;
        updateCurrent({ status: "shipped", address: shippingAddress.trim() }, "отгрузка подтверждена (имитация)");
        setModal(null);
      }}
    >
      <Notice>Оплата и складская готовность подтверждены.</Notice>
      <label>
        Адрес *
        <textarea value={shippingAddress} onChange={(e) => setShippingAddress(e.target.value)} required />
      </label>
      <label className={styles.fieldGap}>
        Служба доставки
        <select defaultValue="demo"><option value="demo">Учебная служба доставки</option></select>
      </label>
      <p className={styles.sub}>Реальный запрос в службу доставки не выполняется.</p>
      <div className={styles.actions}>
        <button className={styles.primary}>Подтвердить в макете</button>
        <button type="button" onClick={() => setModal(null)}>Отмена</button>
      </div>
    </form>
  );
}
