"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { roleNames } from "../../lib/client/constants";
import type { Role } from "../../lib/client/types";
import styles from "../../app/page.module.css";
import Notice from "../ui/Notice";

export default function LoginView() {
  const { signIn, loginRole, setLoginRole } = useOrderTrack();
  return (
    <section className={`${styles.panel} ${styles.login}`}>
      <p className={styles.sub}>F01 · Вход в систему</p>
      <h1>Вход в OrderTrack</h1>
      <form onSubmit={signIn}>
        <label>
          Учебная учётная запись
          <select value={loginRole} onChange={(e) => setLoginRole(e.target.value as Role)}>
            {(Object.keys(roleNames) as Role[]).map((r) => (
              <option key={r} value={r}>{roleNames[r]}</option>
            ))}
          </select>
        </label>
        <label>
          Логин
          <input name="login" autoComplete="username" value={`${loginRole}.demo`} readOnly required />
        </label>
        <label>
          Пароль
          <input name="password" type="password" autoComplete="current-password" defaultValue="Demo123!" required />
        </label>
        <button className={styles.primary}>Войти</button>
      </form>
      <Notice>
        Учебные записи: client.demo, manager.demo, admin.demo. Пароль: Demo123! Реальные пароли не используйте.
      </Notice>
    </section>
  );
}
