"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { helpText, roleNames } from "../../lib/client/constants";
import styles from "../../app/page.module.css";

export default function Header() {
  const { role, setMessage, signOut } = useOrderTrack();
  return (
    <header className={styles.header}>
      <strong>OrderTrack</strong>
      {role && (
        <div className={styles.headerActions}>
          <span>{roleNames[role]}</span>
          <button onClick={() => setMessage(helpText)}>Справка</button>
          <button onClick={signOut}>Выйти</button>
        </div>
      )}
    </header>
  );
}
