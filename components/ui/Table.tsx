import type { ReactNode } from "react";
import styles from "../../app/page.module.css";

export default function Table({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  return (
    <div className={styles.tableWrap}>
      <table>
        <thead>
          <tr>{headings.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className={styles.empty}>Записи не найдены.</p>}
    </div>
  );
}
