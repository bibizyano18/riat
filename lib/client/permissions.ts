// Отображение доступных действий. На сервере правила проверяются заново.
import type { Order, Permission, Role, View } from "./types";

export const canEdit = (o: Order) =>
  o.pay !== "confirmed" &&
  o.pay !== "unknown" &&
  !["shipped", "delivered", "cancelled"].includes(o.status);

export const canCancel = (o: Order) =>
  !["shipped", "delivered", "cancelled"].includes(o.status);

export function hasPermission(
  role: Role | null,
  permissions: Record<Permission, boolean>,
  permission: Permission,
) {
  return role === "admin" || (role === "manager" && permissions[permission]);
}

export function canNavigate(
  role: Role | null,
  permissions: Record<Permission, boolean>,
  view: View,
) {
  if (view === "manager") return role === "manager";

  return (
    role === "admin" ||
    (role === "manager" &&
      view !== "admin" &&
      (view !== "reports" || hasPermission(role, permissions, "analytics"))) ||
    (role === "client" && ["orders", "catalog"].includes(view))
  );
}
