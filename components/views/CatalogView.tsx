"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { money } from "../../lib/client/format";
import styles from "../../app/page.module.css";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function CatalogView() {
  const { products, role, archiveProduct, createProduct } = useOrderTrack();
  return (
    <>
      <PanelTitle title="Каталог товаров" hint="F06 · Номенклатура и цены" />
      <section className={styles.panel}>
        <Table
          headings={["Артикул", "Название", "Ед.", "Цена", "Доступность", "Действие"]}
          rows={products
            .filter((p) => role !== "client" || !p.archived)
            .map((p) => [
              p.sku,
              p.name,
              p.unit,
              money(p.price),
              p.archived ? "В архиве" : "Доступен",
              role === "admin" ? (
                <button onClick={() => archiveProduct(p)}>{p.archived ? "Восстановить" : "В архив"}</button>
              ) : (
                "—"
              ),
            ])}
        />
      </section>
      {role === "admin" && (
        <section className={styles.panel}>
          <h2>Новый товар</h2>
          <form onSubmit={createProduct}>
            <div className={`${styles.grid} ${styles.three}`}>
              <label>Наименование *<input name="name" required /></label>
              <label>Цена, RUB *<input name="price" type="number" required min="0" max="1000000" step="0.01" /></label>
              <label>Единица *<input name="unit" required defaultValue="шт." /></label>
            </div>
            <button className={`${styles.primary} ${styles.fieldGap}`}>Добавить товар</button>
          </form>
        </section>
      )}
    </>
  );
}
