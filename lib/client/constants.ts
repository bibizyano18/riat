// Подписи справочников и меню — общие для всех экранов.
import type { Role, Status, Payment, Permission, View } from "./types";

export const statusNames: Record<Status, string> = {
  draft: "Черновик",
  accepted: "Принят",
  ready: "Готов к отгрузке",
  shipped: "Отгружен",
  delivered: "Доставлен",
  cancelled: "Отменён",
};

export const roleNames: Record<Role, string> = {
  client: "Клиент",
  manager: "Менеджер",
  admin: "Администратор",
};

export const payNames: Record<Payment, string> = {
  pending: "Не подтверждена",
  confirmed: "Подтверждена",
  unknown: "Результат неизвестен",
  failed: "Отказ",
};

export const permissionNames: Record<Permission, string> = {
  finance: "Финансовые операции",
  logistics: "Отгрузка",
  analytics: "Отчёты",
  export: "Экспорт",
  import: "Импорт",
};

export const navigation: { view: View; title: string }[] = [
  { view: "orders", title: "Заказы" },
  { view: "manager", title: "Рабочее место менеджера" },
  { view: "clients", title: "Клиенты" },
  { view: "catalog", title: "Каталог товаров" },
  { view: "reports", title: "Отчёты" },
  { view: "admin", title: "Администрирование" },
];

export const helpText =
  "Выберите раздел в меню. Поля со звёздочкой обязательны. Данные сохраняются в базе SQLite.";
