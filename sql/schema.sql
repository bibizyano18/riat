PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS client (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL CHECK(length(trim(name))>0), email TEXT NOT NULL,
 phone TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)));
CREATE TABLE IF NOT EXISTS app_user (
 id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN('client','manager','admin')), client_id INTEGER REFERENCES client(id),
 finance INTEGER NOT NULL DEFAULT 1 CHECK(finance IN(0,1)), logistics INTEGER NOT NULL DEFAULT 1 CHECK(logistics IN(0,1)),
 analytics INTEGER NOT NULL DEFAULT 1 CHECK(analytics IN(0,1)), export INTEGER NOT NULL DEFAULT 1 CHECK(export IN(0,1)),
 import INTEGER NOT NULL DEFAULT 1 CHECK(import IN(0,1)), blocked INTEGER NOT NULL DEFAULT 0,
 CHECK(role!='client' OR client_id IS NOT NULL));
CREATE TABLE IF NOT EXISTS product (
 id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL CHECK(length(trim(name))>0),
 unit TEXT NOT NULL, price_minor INTEGER NOT NULL CHECK(price_minor>=0), archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)));
CREATE TABLE IF NOT EXISTS import_batch (
 id INTEGER PRIMARY KEY, author_id INTEGER NOT NULL REFERENCES app_user(id), checksum TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL, row_count INTEGER NOT NULL CHECK(row_count>0));
CREATE TABLE IF NOT EXISTS sales_order (
 id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES client(id),
 status_code TEXT NOT NULL CHECK(status_code IN('draft','accepted','ready','shipped','delivered','cancelled')),
 currency_code TEXT NOT NULL DEFAULT 'RUB' CHECK(currency_code='RUB'), currency_scale INTEGER NOT NULL DEFAULT 2 CHECK(currency_scale=2),
 created_at TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', stock_ready INTEGER NOT NULL DEFAULT 0 CHECK(stock_ready IN(0,1)),
 version INTEGER NOT NULL DEFAULT 1, import_batch_id INTEGER REFERENCES import_batch(id));
CREATE TABLE IF NOT EXISTS order_item (
 order_id INTEGER NOT NULL REFERENCES sales_order(id) ON DELETE CASCADE, line_no INTEGER NOT NULL CHECK(line_no>0),
 product_id INTEGER NOT NULL REFERENCES product(id), name_snapshot TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
 unit_price_minor INTEGER NOT NULL CHECK(unit_price_minor>=0), PRIMARY KEY(order_id,line_no));
CREATE TABLE IF NOT EXISTS order_event (
 id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES sales_order(id), actor_id INTEGER REFERENCES app_user(id),
 from_status TEXT, to_status TEXT NOT NULL, description TEXT NOT NULL, occurred_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payment (
 id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES sales_order(id), state TEXT NOT NULL CHECK(state IN('confirmed','unknown','failed')),
 amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), idempotency_key TEXT NOT NULL UNIQUE, occurred_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS payment_confirmed ON payment(order_id) WHERE state='confirmed';
CREATE TABLE IF NOT EXISTS shipment (
 id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL UNIQUE REFERENCES sales_order(id), address TEXT NOT NULL,
 carrier TEXT NOT NULL, state TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notification (
 id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES order_event(id), recipient TEXT NOT NULL,
 channel TEXT NOT NULL DEFAULT 'internal', state TEXT NOT NULL DEFAULT 'queued', body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS document (
 id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES sales_order(id), order_version INTEGER NOT NULL,
 kind TEXT NOT NULL, snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(order_id,order_version,kind));
CREATE TABLE IF NOT EXISTS audit_event (
 id INTEGER PRIMARY KEY, actor_id INTEGER REFERENCES app_user(id), object_type TEXT NOT NULL,
 object_id INTEGER, action TEXT NOT NULL, result TEXT NOT NULL, occurred_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS orders_client_date ON sales_order(client_id,created_at);
CREATE INDEX IF NOT EXISTS orders_status_date ON sales_order(status_code,created_at);
CREATE INDEX IF NOT EXISTS events_order ON order_event(order_id,occurred_at);
CREATE INDEX IF NOT EXISTS payments_order ON payment(order_id,occurred_at);
CREATE INDEX IF NOT EXISTS audit_time ON audit_event(occurred_at);

CREATE TRIGGER IF NOT EXISTS order_delivery_guard
 BEFORE UPDATE OF status_code ON sales_order
 WHEN NEW.status_code = 'delivered' AND OLD.status_code <> 'delivered'
  AND (OLD.status_code <> 'shipped' OR NOT EXISTS (
   SELECT 1 FROM shipment WHERE order_id = OLD.id AND state = 'shipped'
  ))
 BEGIN
  SELECT RAISE(ABORT, 'Delivery requires a registered shipment');
 END;

CREATE TRIGGER IF NOT EXISTS order_delivery_sync
 AFTER UPDATE OF status_code ON sales_order
 WHEN OLD.status_code = 'shipped' AND NEW.status_code = 'delivered'
 BEGIN
  UPDATE shipment SET state = 'delivered' WHERE order_id = NEW.id;
 END;
