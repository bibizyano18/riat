# Физическая модель SQLite — OrderTrack

Модель соответствует [`schema.sql`](schema.sql). Типы приведены в обозначениях SQLite: `INTEGER` для идентификаторов, флагов и сумм в копейках, `TEXT` для строк, дат ISO 8601 и JSON. `PK` — первичный ключ, `FK` — внешний ключ, `UK` — уникальный ключ. Обязательность столбцов, значения по умолчанию и `CHECK` заданы в DDL.

```mermaid
erDiagram
    client |o--o{ app_user : "client_id"
    client ||--o{ sales_order : "client_id"
    app_user ||--o{ import_batch : "author_id"
    import_batch |o--o{ sales_order : "import_batch_id"
    sales_order ||--o{ order_item : "order_id"
    product ||--o{ order_item : "product_id"
    sales_order ||--o{ order_event : "order_id"
    app_user |o--o{ order_event : "actor_id"
    sales_order ||--o{ payment : "order_id"
    sales_order ||--o| shipment : "order_id"
    order_event ||--o{ notification : "event_id"
    sales_order ||--o{ document : "order_id"
    app_user |o--o{ audit_event : "actor_id"

    client {
        INTEGER id PK
        TEXT name
        TEXT email
        TEXT phone
        INTEGER archived
    }
    app_user {
        INTEGER id PK
        TEXT login UK
        TEXT password_hash
        TEXT role
        INTEGER client_id FK
        INTEGER finance
        INTEGER logistics
        INTEGER analytics
        INTEGER export
        INTEGER import
        INTEGER blocked
    }
    product {
        INTEGER id PK
        TEXT sku UK
        TEXT name
        TEXT unit
        INTEGER price_minor
        INTEGER archived
    }
    import_batch {
        INTEGER id PK
        INTEGER author_id FK
        TEXT checksum UK
        TEXT created_at
        INTEGER row_count
    }
    sales_order {
        INTEGER id PK
        INTEGER client_id FK
        TEXT status_code
        TEXT currency_code
        INTEGER currency_scale
        TEXT created_at
        TEXT address
        INTEGER stock_ready
        INTEGER version
        INTEGER import_batch_id FK
    }
    order_item {
        INTEGER order_id PK, FK
        INTEGER line_no PK
        INTEGER product_id FK
        TEXT name_snapshot
        INTEGER quantity
        INTEGER unit_price_minor
    }
    order_event {
        INTEGER id PK
        INTEGER order_id FK
        INTEGER actor_id FK
        TEXT from_status
        TEXT to_status
        TEXT description
        TEXT occurred_at
    }
    payment {
        INTEGER id PK
        INTEGER order_id FK
        TEXT state
        INTEGER amount_minor
        TEXT idempotency_key UK
        TEXT occurred_at
    }
    shipment {
        INTEGER id PK
        INTEGER order_id FK, UK
        TEXT address
        TEXT carrier
        TEXT state
        TEXT created_at
    }
    notification {
        INTEGER id PK
        INTEGER event_id FK
        TEXT recipient
        TEXT channel
        TEXT state
        TEXT body
    }
    document {
        INTEGER id PK
        INTEGER order_id FK
        INTEGER order_version
        TEXT kind
        TEXT snapshot_json
        TEXT created_at
    }
    audit_event {
        INTEGER id PK
        INTEGER actor_id FK
        TEXT object_type
        INTEGER object_id
        TEXT action
        TEXT result
        TEXT occurred_at
    }
```

### Ограничения целостности и индексы

- `PRAGMA foreign_keys=ON` включает проверку ссылок для соединения. Состав заказа имеет ключ `(order_id, line_no)` и каскадное удаление при удалении родительского заказа на уровне БД. Удаление заказов в интерфейсе заменено изменением статуса на `cancelled`.
- `CHECK` ограничивает роли, состояния заказа и оплаты, флаги, количество и цены; валюта заказа — `RUB` с точностью до копейки. Цена и наименование позиции сохраняются в самом заказе и не зависят от дальнейших изменений каталога.
- `shipment.order_id` уникален: на заказ приходится не более одной отгрузки. У `document` составной уникальный ключ `(order_id, order_version, kind)`: для одной версии заказа можно хранить снимки разных видов (`preview`, `invoice`), каждый вид — один раз. `audit_event.object_id` — идентификатор объекта, смысл которого определяется `object_type`; это не внешний ключ.
- `payment_confirmed` — частичный уникальный индекс по `order_id` для `state='confirmed'`: допускает несколько попыток, но только одно подтверждение оплаты.
- Другие явные индексы: `orders_client_date` (`client_id`, `created_at`), `orders_status_date` (`status_code`, `created_at`), `events_order` (`order_id`, `occurred_at`), `payments_order` (`order_id`, `occurred_at`), `audit_time` (`occurred_at`). Составные индексы пригодны для выборок по первому столбцу или сочетанию первого столбца с периодом. Текущий отчёт фильтрует доступные заказы по периоду в серверном коде.

### Триггеры и серверные операции

- `order_delivery_guard` до обновления `sales_order.status_code` запрещает переход в `delivered`, если предыдущий статус не `shipped` или нет соответствующей отгрузки в состоянии `shipped`.
- `order_delivery_sync` при переходе из `shipped` в `delivered` меняет состояние строки `shipment` на `delivered` в той же операции. Приложение вместе с переходом увеличивает версию заказа и записывает событие, уведомление и аудит.
- SQLite не поддерживает хранимые процедуры. Их роль в прототипе выполняют серверные функции [`lib/service.ts`](../lib/service.ts): они проверяют права, версию и бизнес-правила, а изменения проводят через `BEGIN IMMEDIATE` в [`lib/db.ts`](../lib/db.ts). Ошибка откатывает транзакцию.
- При подключении к существующей базе `schema.sql` добавляет триггеры через `CREATE TRIGGER IF NOT EXISTS`, сохраняя прежние таблицы, заказы и отгрузки.

### Развёртывание и репликация

Прототип использует один процесс приложения и один локальный файл SQLite. Репликация не настроена: в согласованном объёме нет нескольких узлов и требований к автоматическому переключению. WAL — журнал записи для локальной БД, а не реплика. Резервное копирование выполняется отдельно, например копированием каталога данных после остановки приложения.
