"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { money, total } from "../../lib/client/format";
import styles from "../../app/page.module.css";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function OrderEditorView() {
  const {
    draft,
    setDraft,
    role,
    clientId,
    clients,
    products,
    formError,
    saveOrder,
    changeItem,
    draftProduct,
    addItem,
    navigate,
  } = useOrderTrack();

  return (
    <>
      <PanelTitle
        title={draft.editing ? `Изменение OT-${draft.editing}` : "Новый заказ"}
        hint="F03 · Состав и условия заказа"
      />
      <form onSubmit={saveOrder}>
        <section className={styles.panel}>
          <div className={styles.grid}>
            <label>
              Клиент *
              <select value={draft.client} onChange={(e) => setDraft((d) => ({ ...d, client: +e.target.value }))}>
                {clients.filter((c) => role !== "client" || c.id === clientId).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label>
              Валюта
              <select aria-label="Валюта заказа" defaultValue="RUB"><option>RUB</option></select>
            </label>
          </div>
          <label className={styles.fieldGap}>
            Адрес доставки *
            <input
              required
              value={draft.address}
              onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))}
              placeholder="Город, улица, дом"
            />
          </label>
        </section>
        <section className={styles.panel}>
          <h2>Позиции заказа</h2>
          <Table
            headings={["Товар", "Количество *", "Цена", "Сумма", "Действие"]}
            rows={draft.items.map((item, index) => [
              <select
                aria-label={`Товар ${index + 1}`}
                value={item.product}
                onChange={(e) => {
                  const p = products.find((p) => p.id === +e.target.value);
                  if (p) changeItem(index, draftProduct(p));
                }}
              >
                <option value={item.product}>{item.name}</option>
                {products.filter((p) => !p.archived && p.id !== item.product).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>,
              <input
                aria-label={`Количество ${index + 1}`}
                type="number"
                required
                min="1"
                max="10000"
                step="1"
                value={item.qty || ""}
                onChange={(e) => changeItem(index, { qty: +e.target.value })}
              />,
              money(item.price),
              money(total([item])),
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((_, i) => i !== index) }))}
              >
                Удалить
              </button>,
            ])}
          />
          <div className={styles.actions}>
            <button type="button" onClick={addItem}>+ Добавить позицию</button>
          </div>
          <p className={styles.totals}>Итого: {money(total(draft.items))}</p>
        </section>
        {formError && <p className={styles.error} role="alert">{formError}</p>}
        <div className={styles.actions}>
          <button className={styles.primary}>Сохранить заказ</button>
          <button type="button" onClick={() => navigate(draft.editing ? "detail" : "orders")}>Отмена</button>
        </div>
      </form>
    </>
  );
}
