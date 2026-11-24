// Форматирование и мелкие браузерные утилиты.
import type { Item } from "./types";

export const money = (value: number) =>
  new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" }).format(value);

// Суммы строк округляются до копеек. Это расчёт учебного интерфейса.
export const total = (items: Item[]) =>
  items.reduce((sum, item) => sum + Math.round(item.qty * item.price * 100), 0) / 100;

export const dateToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
