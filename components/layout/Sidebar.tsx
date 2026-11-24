"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { navigation } from "../../lib/client/constants";
import styles from "../../app/page.module.css";

export default function Sidebar() {
  const { view, navigate, navAllowed } = useOrderTrack();
  return (
    <aside className={styles.sidebar}>
      {navigation.filter((n) => navAllowed(n.view)).map((n) => (
        <button
          key={n.view}
          className={
            view === n.view || (n.view === "orders" && ["editor", "detail"].includes(view))
              ? styles.active
              : ""
          }
          onClick={() => navigate(n.view)}
        >
          {n.title}
        </button>
      ))}
    </aside>
  );
}
