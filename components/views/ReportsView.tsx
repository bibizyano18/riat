"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { money } from "../../lib/client/format";
import styles from "../../app/page.module.css";
import Notice from "../ui/Notice";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function ReportsView() {
  const {
    from,
    setFrom,
    to,
    setTo,
    report,
    makeReport,
    exportReport,
    allowed,
  } = useOrderTrack();

  return (
    <>
      <PanelTitle title="Отчёты по заказам" hint="F09 · Единый снимок результата и экспорт" />
      <section className={styles.panel}>
        <form className={styles.tools} onSubmit={makeReport}>
          <label>
            Период с *
            <input required type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            По дату включительно *
            <input required type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button className={styles.primary}>Сформировать</button>
          <button type="button" disabled={!allowed("export") || !report} onClick={exportReport}>
            Экспорт CSV
          </button>
        </form>
        {report ? (
          <>
            <p className={styles.sub}>Период: {report.from} — {report.to} · Снимок: {report.at}</p>
            <Table
              headings={["Номер", "Дата", "Клиент", "Состояние", "Сумма", "Валюта"]}
              rows={report.rows}
            />
            <p className={styles.totals}>Итого RUB: {money(report.sum)}</p>
            <Notice>
              Экспорт использует этот снимок. Изменения заказов после формирования не меняют показанный результат.
            </Notice>
          </>
        ) : (
          <p className={styles.empty}>Выберите период и сформируйте отчёт.</p>
        )}
      </section>
    </>
  );
}
