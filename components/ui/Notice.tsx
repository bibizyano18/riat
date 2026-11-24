import type { ReactNode } from "react";
import styles from "../../app/page.module.css";

export default function Notice({ children }: { children: ReactNode }) {
  return <div className={styles.notice}>{children}</div>;
}
