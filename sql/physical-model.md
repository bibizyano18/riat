# Физическая модель PostgreSQL — OrderTrack

Модель соответствует [`schema.sql`](schema.sql). Идентификаторы таблиц имеют тип `INTEGER` и генерируются через `IDENTITY`. Суммы в копейках имеют тип `BIGINT`, даты — `TIMESTAMPTZ`, флаги — `BOOLEAN`, снимки документов — `JSONB`. `PK` — первичный ключ, `FK` — внешний ключ, `UK` — уникальный ключ. Обязательность столбцов, значения по умолчанию и `CHECK` заданы в DDL.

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
        BOOLEAN archived
    }
    app_user {
        INTEGER id PK
        TEXT login UK
        TEXT password_hash
        TEXT role
        INTEGER client_id FK
        BOOLEAN finance
        BOOLEAN logistics
        BOOLEAN analytics
        BOOLEAN export
        BOOLEAN import
        BOOLEAN blocked
    }
    product {
        INTEGER id PK
        TEXT sku UK
        TEXT name
        TEXT unit
        BIGINT price_minor
        BOOLEAN archived
    }
    import_batch {
        INTEGER id PK
        INTEGER author_id FK
        TEXT checksum UK
        TIMESTAMPTZ created_at
        INTEGER row_count
    }
    sales_order {
        INTEGER id PK
        INTEGER client_id FK
        TEXT status_code
        TEXT currency_code
        INTEGER currency_scale
        TIMESTAMPTZ created_at
        TEXT address
        BOOLEAN stock_ready
        INTEGER version
        INTEGER import_batch_id FK
    }
    order_item {
        INTEGER order_id PK, FK
        INTEGER line_no PK
        INTEGER product_id FK
        TEXT name_snapshot
        INTEGER quantity
        BIGINT unit_price_minor
    }
    order_event {
        INTEGER id PK
        INTEGER order_id FK
        INTEGER actor_id FK
        TEXT from_status
        TEXT to_status
        TEXT description
        TIMESTAMPTZ occurred_at
    }
    payment {
        INTEGER id PK
        INTEGER order_id FK
        TEXT state
        BIGINT amount_minor
        TEXT idempotency_key UK
        TIMESTAMPTZ occurred_at
    }
    shipment {
        INTEGER id PK
        INTEGER order_id FK, UK
        TEXT address
        TEXT carrier
        TEXT state
        TIMESTAMPTZ created_at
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
        JSONB snapshot_json
        TIMESTAMPTZ created_at
    }
    audit_event {
        INTEGER id PK
        INTEGER actor_id FK
        TEXT object_type
        INTEGER object_id
        TEXT action
        TEXT result
        TIMESTAMPTZ occurred_at
    }
```

### Ограничения целостности и индексы

- Внешние ключи проверяет PostgreSQL. Состав заказа имеет ключ `(order_id, line_no)` и каскадное удаление при удалении родительского заказа на уровне БД. Удаление заказов в интерфейсе заменено изменением статуса на `cancelled`.
- `CHECK` ограничивает роли, состояния заказа и оплаты, количество и цены; валюта заказа — `RUB` с точностью до копейки. Цена и наименование позиции сохраняются в самом заказе и не зависят от дальнейших изменений каталога.
- `shipment.order_id` уникален: на заказ приходится не более одной отгрузки. У `document` составной уникальный ключ `(order_id, order_version, kind)`: для одной версии заказа можно хранить снимки разных видов (`preview`, `invoice`), каждый вид — один раз. `audit_event.object_id` — идентификатор объекта, смысл которого определяется `object_type`; это не внешний ключ.
- `payment_confirmed` — частичный уникальный индекс по `order_id` для `state='confirmed'`: допускает несколько попыток, но только одно подтверждение оплаты.
- Другие явные индексы: `orders_client_date` (`client_id`, `created_at`), `orders_status_date` (`status_code`, `created_at`), `events_order` (`order_id`, `occurred_at`), `payments_order` (`order_id`, `occurred_at`), `audit_time` (`occurred_at`). Составные индексы пригодны для выборок по первому столбцу или сочетанию первого столбца с периодом. Текущий отчёт фильтрует доступные заказы по периоду в серверном коде.

### Хранимые процедуры и триггеры

- `register_shipment(p_order,p_version,p_actor,p_address)` блокирует строку заказа, сверяет версию, готовность и наличие подтверждённой оплаты на всю сумму. Создаёт единственную отгрузку, обновляет адрес, состояние заказа и версию.
- `confirm_delivery(p_order,p_version,p_actor)` блокирует строку заказа и сверяет версию. Переводит отгруженный заказ в `delivered` и увеличивает версию. Проверку и изменение состояния отгрузки выполняют триггеры.
- `order_delivery_guard` до обновления `sales_order.status_code` запрещает переход в `delivered`, если предыдущий статус не `shipped` или нет соответствующей отгрузки в состоянии `shipped`.
- `order_delivery_sync` при переходе из `shipped` в `delivered` меняет состояние строки `shipment` на `delivered` в той же транзакции.
- Обе процедуры используют функцию `record_order_history`: она записывает событие, уведомление и аудит. [`lib/service.ts`](../lib/service.ts) проверяет полномочия и выполняет `CALL` внутри серверной транзакции. При ошибке изменения откатываются; конфликт состояния или версии возвращается клиенту как HTTP 409.

### Развёртывание и репликация

Основной узел (`127.0.0.1:55432`) принимает запись от приложения. Узел `127.0.0.1:55433` — физическая потоковая реплика только для чтения: создаётся через `pg_basebackup` и асинхронно применяет записи WAL основного узла. Реплика подходит для демонстрации распространения изменений, но не используется приложением для чтения и не повышается автоматически до основного узла. Оба экземпляра запускаются локально через [`scripts/postgres-local.sh`](../scripts/postgres-local.sh). Параметры подключения и контрольные запросы приведены в [README](../README.md).
