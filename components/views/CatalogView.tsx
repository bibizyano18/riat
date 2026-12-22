"use client";

import { useState } from "react";
import { useOrderTrack } from "../../hooks/useOrderTrack";
import { money } from "../../lib/client/format";
import styles from "../../app/page.module.css";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function CatalogView() {
  const { products, role, busy, archiveProduct, saveProduct } = useOrderTrack();
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number>();
  const editing = products.find((product) => product.id === editingId);
  const query = search.trim().toLowerCase();
  const results = products.filter(
    (product) =>
      (role !== "client" || !product.archived) &&
      [product.sku, product.name, product.unit].some((field) => field.toLowerCase().includes(query)),
  );
  return (
    <>
      <PanelTitle title="Каталог товаров" hint="F06 · Номенклатура и цены" />
      <section className={styles.panel}>
        <div className={styles.tools}>
          <label className={styles.grow}>
            Поиск товаров
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Артикул, название или единица" />
          </label>
        </div>
        <Table
          headings={["Артикул", "Название", "Ед.", "Цена", "Доступность", "Действие"]}
          rows={results.map((p) => [
              p.sku,
              p.name,
              p.unit,
              money(p.price),
              p.archived ? "В архиве" : "Доступен",
              role === "admin" ? (
                <div className={styles.actions}>
                  <button disabled={busy} onClick={() => setEditingId(p.id)}>Редактировать</button>
                  <button disabled={busy} onClick={() => archiveProduct(p)}>{p.archived ? "Восстановить" : "В архив"}</button>
                </div>
              ) : (
                "—"
              ),
            ])}
        />
      </section>
      {role === "admin" && (
        <section className={styles.panel}>
          <h2>{editing ? "Редактирование товара" : "Новый товар"}</h2>
          <form key={editing?.id ?? "new"} onSubmit={(e) => saveProduct(e, editing?.id, () => setEditingId(undefined))}>
            <div className={`${styles.grid} ${styles.three}`}>
              <label>Наименование *<input name="name" required maxLength={200} defaultValue={editing?.name} /></label>
              <label>Цена, RUB *<input name="price" type="number" required min="0" max="1000000" step="0.01" defaultValue={editing?.price} /></label>
              <label>Единица *<input name="unit" required maxLength={30} defaultValue={editing?.unit ?? "шт."} /></label>
            </div>
            <div className={styles.actions}>
              <button className={styles.primary} disabled={busy}>{editing ? "Сохранить товар" : "Добавить товар"}</button>
              {editing && <button type="button" disabled={busy} onClick={() => setEditingId(undefined)}>Отмена</button>}
            </div>
          </form>
        </section>
      )}
    </>
  );
}
