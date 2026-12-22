"use client";

import { useState } from "react";
import { useOrderTrack } from "../../hooks/useOrderTrack";
import styles from "../../app/page.module.css";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function ClientsView() {
  const { clients, role, busy, saveClient } = useOrderTrack();
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number>();
  const editing = clients.find((client) => client.id === editingId);
  const query = search.trim().toLowerCase();
  const results = clients.filter((client) =>
    [client.name, client.email, client.phone].some((field) => field.toLowerCase().includes(query)),
  );
  return (
    <>
      <PanelTitle title="Клиенты" hint="F05 · Карточки заказчиков" />
      <section className={styles.panel}>
        <div className={styles.tools}>
          <label className={styles.grow}>
            Поиск клиентов
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Имя, email или телефон" />
          </label>
        </div>
        <Table
          headings={role === "admin" ? ["Клиент", "Email", "Телефон", "Действие"] : ["Клиент", "Email", "Телефон"]}
          rows={results.map((c) => [
            c.name, c.email, c.phone,
            ...(role === "admin" ? [<button disabled={busy} onClick={() => setEditingId(c.id)}>Редактировать</button>] : []),
          ])}
        />
      </section>
      {role === "admin" && (
        <section className={styles.panel}>
          <h2>{editing ? "Редактирование клиента" : "Новая карточка клиента"}</h2>
          <form key={editing?.id ?? "new"} onSubmit={(e) => saveClient(e, editing?.id, () => setEditingId(undefined))}>
            <fieldset disabled={busy}>
              <div className={`${styles.grid} ${styles.three}`}>
                <label>Наименование *<input name="name" required maxLength={200} defaultValue={editing?.name} /></label>
                <label>Email *<input name="email" type="email" required maxLength={254} defaultValue={editing?.email} /></label>
                <label>Телефон<input name="phone" maxLength={50} defaultValue={editing?.phone} /></label>
              </div>
              <div className={styles.actions}>
                <button className={styles.primary}>{editing ? "Сохранить клиента" : "Добавить клиента"}</button>
                {editing && <button type="button" onClick={() => setEditingId(undefined)}>Отмена</button>}
              </div>
            </fieldset>
          </form>
        </section>
      )}
    </>
  );
}
