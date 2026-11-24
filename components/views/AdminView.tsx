"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { permissionNames } from "../../lib/client/constants";
import type { Permission } from "../../lib/client/types";
import styles from "../../app/page.module.css";
import Notice from "../ui/Notice";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function AdminView() {
  const { permissionDraft, setPermissionDraft, savePermissions, logs } = useOrderTrack();
  return (
    <>
      <PanelTitle
        title="Администрирование"
        hint="F10 · Полномочия менеджера и журнал действий"
      />
      <div className={styles.grid}>
        <section className={styles.panel}>
          <h2>Полномочия manager.demo</h2>
          <div className={styles.checks}>
            {(Object.keys(permissionNames) as Permission[]).map((key) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={permissionDraft[key]}
                  onChange={(e) => setPermissionDraft((p) => ({ ...p, [key]: e.target.checked }))}
                />
                {permissionNames[key]}
              </label>
            ))}
          </div>
          <button className={`${styles.primary} ${styles.fieldGap}`} onClick={savePermissions}>
            Сохранить полномочия
          </button>
        </section>
        <section className={styles.panel}>
          <h2>Роли пользователей</h2>
          <Table
            headings={["Логин", "Роль"]}
            rows={[
              ["client.demo", "Клиент · ООО «Север»"],
              ["manager.demo", "Менеджер"],
              ["admin.demo", "Администратор"],
            ]}
          />
          <Notice>
            Учётные записи и полномочия проверяются на сервере. Пароли хранятся в виде хешей scrypt.
          </Notice>
        </section>
      </div>
      <section className={styles.panel}>
        <h2>Журнал действий</h2>
        <Table
          headings={["Время · автор · действие · результат"]}
          rows={logs.slice(0, 8).map((line) => [line])}
        />
      </section>
    </>
  );
}
