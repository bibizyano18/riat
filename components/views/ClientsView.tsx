"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import styles from "../../app/page.module.css";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function ClientsView() {
  const { clients, role, createClient } = useOrderTrack();
  return (
    <>
      <PanelTitle title="Клиенты" hint="F05 · Карточки заказчиков" />
      <section className={styles.panel}>
        <Table
          headings={["Клиент", "Email", "Телефон"]}
          rows={clients.map((c) => [c.name, c.email, c.phone])}
        />
      </section>
      <section className={styles.panel}>
        <h2>Новая карточка клиента</h2>
        <p className={styles.sub}>Создание карточек доступно администратору.</p>
        <form onSubmit={createClient}>
          <fieldset disabled={role !== "admin"}>
            <div className={`${styles.grid} ${styles.three}`}>
              <label>Наименование *<input name="name" required /></label>
              <label>Email *<input name="email" type="email" required /></label>
              <label>Телефон<input name="phone" /></label>
            </div>
            <button className={styles.primary}>Добавить клиента</button>
          </fieldset>
        </form>
      </section>
    </>
  );
}
