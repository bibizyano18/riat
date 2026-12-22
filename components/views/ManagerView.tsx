"use client";

import { useOrderTrack } from "../../hooks/useOrderTrack";
import { payNames } from "../../lib/client/constants";
import { money, total } from "../../lib/client/format";
import styles from "../../app/page.module.css";
import PanelTitle from "../ui/PanelTitle";
import Table from "../ui/Table";

export default function ManagerView() {
  const { visibleOrders, clientName, openOrder } = useOrderTrack();
  const lists = [
    {
      title: "Ожидают оплаты",
      orders: visibleOrders.filter(
        (order) => ["accepted", "ready"].includes(order.status) && order.pay !== "confirmed",
      ),
    },
    {
      title: "Готовы к отгрузке",
      orders: visibleOrders.filter(
        (order) => order.status === "ready" && order.stock && order.pay === "confirmed",
      ),
    },
    {
      title: "В доставке",
      orders: visibleOrders.filter((order) => order.status === "shipped"),
    },
  ];

  return (
    <>
      <PanelTitle title="Рабочее место менеджера" hint="Заказы, требующие оплаты или исполнения" />
      {lists.map(({ title, orders }) => (
        <section className={styles.panel} key={title}>
          <h2>{title} ({orders.length})</h2>
          <Table
            headings={["Номер", "Клиент", "Оплата", "Сумма", "Действие"]}
            rows={orders.map((order) => [
              `OT-${order.id}`,
              clientName(order.client),
              payNames[order.pay],
              money(total(order.items)),
              <button onClick={() => openOrder(order.id, "manager")}>Открыть</button>,
            ])}
          />
        </section>
      ))}
    </>
  );
}
