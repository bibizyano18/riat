// Типы браузерной части интерфейса. Серверные типы переиспользуются, чтобы они не расходились.
import type {
  Role,
  Status,
  Payment,
  Permission,
  Client,
  Product,
  Item,
  Order,
  Report,
} from "../../lib/types";

export type {
  Role,
  Status,
  Payment,
  Permission,
  Client,
  Product,
  Item,
  Order,
  Report,
};

export type View =
  | "orders"
  | "manager"
  | "editor"
  | "detail"
  | "clients"
  | "catalog"
  | "reports"
  | "admin";

export type Draft = {
  editing: number | null;
  version?: number;
  client: number;
  address: string;
  items: Item[];
};

export type ImportRow = {
  client_id: number;
  product_id: number;
  quantity: number;
};

export type DocumentData = {
  id: number;
  order: Order;
  client: Client;
  total: number;
};

export type ModalKind = "payment" | "shipment" | "document";

export type Permissions = Record<Permission, boolean>;

export type AppState = {
  user: { role: Role; clientId: number | null };
  clients: Client[];
  products: Product[];
  orders: Order[];
  permissions: Permissions;
  logs: string[];
};
