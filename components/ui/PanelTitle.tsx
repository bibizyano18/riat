import type { ReactNode } from "react";
import styles from "../../app/page.module.css";

export default function PanelTitle({
  title,
  hint,
  action,
}: {
  title: string;
  hint: string;
  action?: ReactNode;
}) {
  return (
    <div className={styles.top}>
      <div>
        <h1>{title}</h1>
        <p className={styles.sub}>{hint}</p>
      </div>
      {action}
    </div>
  );
}
