# Практична робота № 7

## Тема: Реалізація операцій CRUD засобами TypeORM та PostgreSQL

## Варіант

**Варіант 1** — електроніка та гаджети, сутність `GadgetEntity`. Проєкт продовжує практичну роботу № 6: in-memory масиви в `GadgetsService` та `OrdersService` замінено на PostgreSQL через TypeORM. Валідація, `TrimPipe`, `GlobalExceptionFilter`, `TimingInterceptor` та `HttpLoggingMiddleware` з ПР № 6 збережено.

| Колонка | Тип PostgreSQL | Примітка |
|---|---|---|
| `id` | `uuid` | `@PrimaryGeneratedColumn('uuid')` |
| `title` | `varchar(150)` | за варіантом |
| `price` | `decimal(10,2)` | за варіантом, `decimalTransformer` → `number` |
| `warrantyMonths` | `integer` | за варіантом |
| `cpu` | `varchar(100)` | за варіантом |
| `ramGb` | `integer` | за варіантом |
| `isAvailable` | `boolean` | за варіантом, `default: true` |
| `slug` | `varchar(180)` | з ПР № 5 (`SlugService`) |
| `stock` | `integer` | потрібне модулю замовлень |
| `description` | `varchar(500)`, nullable | з ПР № 6 |
| `createdAt` / `updatedAt` | `timestamp with time zone` | `@CreateDateColumn` / `@UpdateDateColumn` |
| `deletedAt` | `timestamp with time zone`, nullable | `@DeleteDateColumn` — soft delete |

## Структура

```text
docker-compose.yml                           # postgres:16-alpine, без поля version
requests.http                                # сценарії перевірки для REST Client
src/
├── app.module.ts                            # TypeOrmModule.forRoot(), autoLoadEntities, synchronize
├── main.ts                                  # глобальні TrimPipe, ValidationPipe, фільтр, інтерцептор
├── common/
│   ├── interfaces/paginated.interface.ts    # PaginatedResult<T> { data, meta }
│   ├── transformers/decimal.transformer.ts  # decimal (рядок з pg) -> number
│   ├── pipes/ filters/ interceptors/ middleware/   # з ПР № 6
├── gadgets/
│   ├── entities/gadget.entity.ts            # @Entity('gadgets')
│   ├── dto/create-gadget.dto.ts
│   ├── dto/update-gadget.dto.ts
│   ├── dto/pagination-query.dto.ts          # page, limit, search, sortBy, order
│   ├── gadgets.controller.ts                # CRUD + PATCH /gadgets/:id/restore
│   ├── gadgets.service.ts                   # Repository<GadgetEntity>
│   └── gadgets.module.ts                    # TypeOrmModule.forFeature([GadgetEntity])
├── orders/
│   ├── entities/order.entity.ts             # @Entity('orders'), enum status
│   └── ...                                  # Repository<OrderEntity>, зменшення stock
└── shared/                                  # SlugService, STORE_CONFIG, FEE_CALCULATOR
```

## Запуск

```bash
docker compose up -d          # запуск PostgreSQL
docker compose ps             # статус: Up (healthy)
npm install
npm run start:dev
```

Базова адреса: `http://localhost:3000`. Параметри підключення можна перевизначити змінними `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (за замовчуванням — значення з `docker-compose.yml`).

Зупинка бази: `docker compose down` (дані лишаються в томі `pgdata`), повне очищення: `docker compose down -v`.

## Рівень 1. Docker Compose, TypeORM, Entity

`docker-compose.yml` описує сервіс `postgres` (`postgres:16-alpine`, порт `5432:5432`, том `pgdata`, `healthcheck` через `pg_isready`). Поле `version` не використовується — воно застаріле в Compose Specification.

`AppModule` підключає базу через `TypeOrmModule.forRoot()` з `autoLoadEntities: true` та `synchronize: true`. Увімкнено `logging: ['query', 'schema', 'error', 'warn']`, тому в консолі видно DDL під час старту та SQL кожного запиту.

DDL, який TypeORM виконав на порожній базі:

```text
query: CREATE EXTENSION IF NOT EXISTS "uuid-ossp"
query: CREATE TABLE "gadgets" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "title" character varying(150) NOT NULL, "slug" character varying(180) NOT NULL, "price" numeric(10,2) NOT NULL, "warrantyMonths" integer NOT NULL, "cpu" character varying(100) NOT NULL, "ramGb" integer NOT NULL, "isAvailable" boolean NOT NULL DEFAULT true, "stock" integer NOT NULL DEFAULT '0', ...
query: CREATE TYPE "public"."orders_status_enum" AS ENUM('CONFIRMED', 'CANCELLED')
query: CREATE TABLE "orders" ("orderId" uuid NOT NULL DEFAULT uuid_generate_v4(), "productId" uuid NOT NULL, ...
```

Драйвер `pg` повертає `decimal` як рядок (`"45000.00"`), щоб не втратити точність. Для `price` підключено `decimalTransformer`, тому API віддає число (`45000`), а розрахунки в `OrdersService` працюють без ручного `Number()`.

## Рівень 2. CRUD через Repository

`GadgetsService` отримує `Repository<GadgetEntity>` через `@InjectRepository(GadgetEntity)`:

| Метод | Реалізація |
|---|---|
| `create(dto)` | `repo.create({ ...dto, slug })` → `repo.save()` |
| `findAll(query)` | `repo.findAndCount({ where, skip, take, order })` |
| `findOne(id)` | `repo.findOneBy({ id })`, `null` → `NotFoundException('Сутність з ID ... не знайдена')` |
| `update(id, dto)` | `findOne(id)` → `repo.merge()` → `repo.save()`; при зміні `title` перераховується `slug` |
| `remove(id)` | `findOne(id)` → `repo.softDelete(id)` |
| `restore(id)` | `repo.findOne({ withDeleted: true })` → `repo.restore(id)` |

Параметр `:id` перевіряється `ParseUUIDPipe`, тому `GET /gadgets/abc` повертає `400`, а не помилку бази.

`OrdersService` теж працює через `Repository<OrderEntity>`: замовлення зберігаються в таблиці `orders`, а після створення залишок товару зменшується через `repo.decrement({ id }, 'stock', quantity)`. Замовити недоступний (`isAvailable: false`) або видалений товар не можна.

**Перевірка збереження стану.** Після зупинки та повторного запуску NestJS у базі лишилися 7 гаджетів і 1 замовлення. Сервіс додає початкові дані тільки в порожню таблицю:

```text
LOG [GadgetsService] У базі вже є 7 гаджет(ів), початкові дані не додаються.
```

## Рівень 3. Пагінація, фільтрація, Soft Delete

`PaginationQueryDto`:

| Параметр | За замовчуванням | Правила |
|---|---|---|
| `page` | `1` | ціле, `>= 1` |
| `limit` | `10` | ціле, `1..100` |
| `search` | — | рядок, пошук `ILIKE '%...%'` по `title` (спецсимволи `%`, `_` екрануються) |
| `sortBy` | `createdAt` | `createdAt`, `title`, `price`, `ramGb`, `warrantyMonths` |
| `order` | `DESC` | `ASC` або `DESC` |

Зміщення обчислюється як `skip = (page - 1) * limit`. Додатковий ключ сортування `id` робить порядок стабільним між сторінками, коли `createdAt` або `price` збігаються. SQL для другої сторінки:

```sql
WHERE "GadgetEntity"."deletedAt" IS NULL
ORDER BY "GadgetEntity"."createdAt" DESC, "GadgetEntity"."id" ASC
LIMIT 3 OFFSET 3
```

`deletedAt IS NULL` TypeORM додає автоматично завдяки `@DeleteDateColumn`.

Формат відповіді:

```json
{
  "data": [ ... ],
  "meta": { "total": 7, "page": 1, "limit": 3, "totalPages": 3 }
}
```

## Наскрізне тестування

У базі 7 гаджетів: 2 початкові та 5 створені запитами 1–5 з [requests.http](requests.http).

| Тест | Запит | Результат |
|---|---|---|
| Пагінація, стор. 1 | `GET /gadgets?page=1&limit=3` | 3 записи, `meta: { total: 7, page: 1, limit: 3, totalPages: 3 }` |
| Пагінація, стор. 2 | `GET /gadgets?page=2&limit=3` | 3 інші записи, `page: 2` |
| Пошук | `GET /gadgets?search=НОУТ` | 1 запис `Ноутбук Pro 16 M3` (регістр не враховується) |
| Сортування | `GET /gadgets?sortBy=price&order=ASC` | ціни `5200, 11499.5, 18500, 21000, 32999.99, ...` |
| Невалідні параметри | `GET /gadgets?page=0&limit=500&sortBy=hack` | `400`, три повідомлення валідації |
| Оновлення | `PATCH /gadgets/:id` | `200`, новий `slug`, `updatedAt` змінився |
| Невалідний id | `GET /gadgets/abc` | `400`, `Validation failed (uuid is expected)` |
| Неіснуючий id | `GET /gadgets/3f1c2b7a-...` | `404`, `Сутність з ID ... не знайдена` |
| Soft delete | `DELETE /gadgets/:id` | `204 No Content` |
| Після видалення | `GET /gadgets` | `total: 6`, запису немає; `GET /gadgets/:id` → `404` |
| У базі | `SELECT ... FROM gadgets` | рядок є, `deletedAt = 2026-11-27 09:43:59+00` |
| Відновлення | `PATCH /gadgets/:id/restore` | `200`, `"message": "Сутність успішно відновлена"` |
| Після відновлення | `GET /gadgets` | `total: 7`, запис знову в каталозі |
| Замовлення | `POST /orders` (`quantity: 2`) | `201`, `stock` 4 → 2 |
| Невалідне замовлення | `POST /orders` | `400`: `productId має бути UUID`, `quantity ...`, `email` |

Відповідь на відновлення:

```json
{
  "message": "Сутність успішно відновлена",
  "data": {
    "id": "def086c5-b592-4e01-9262-f85aeec17642",
    "title": "Ноутбук Pro 16 M3",
    "price": 43999.99,
    "deletedAt": null
  }
}
```

## Скриншоти

### 1. Контейнер PostgreSQL запущено
![docker compose ps](docs/screenshots/01-docker-compose-ps.png)

### 2. TypeORM створив таблиці (CREATE TABLE у логах)
![DDL у консолі](docs/screenshots/02-typeorm-create-table.png)

### 3. Зареєстровані маршрути та успішний старт
![Маршрути](docs/screenshots/03-routes-mapped.png)

### 4. Створення гаджета (POST → 201)
![POST /gadgets](docs/screenshots/04-post-create.png)

### 5. Пагінація: перша сторінка
![page=1&limit=3](docs/screenshots/05-pagination-page1.png)

### 6. Пагінація: друга сторінка
![page=2&limit=3](docs/screenshots/06-pagination-page2.png)

### 7. Пошук за назвою
![search](docs/screenshots/07-search.png)

### 8. Soft delete (DELETE → 204)
![DELETE](docs/screenshots/08-soft-delete-204.png)

### 9. Запис зник з видачі (total зменшився)
![GET після DELETE](docs/screenshots/09-list-after-delete.png)

### 10. Рядок у базі з заповненим deletedAt
![psql deletedAt](docs/screenshots/10-db-deleted-at.png)

### 11. Відновлення (PATCH restore → 200)
![restore](docs/screenshots/11-restore.png)

### 12. Дані збереглися після перезапуску сервера
![persistence](docs/screenshots/12-persistence-after-restart.png)

### 13. Помилки валідації та 404 у форматі фільтра
![errors](docs/screenshots/13-validation-errors.png)

## Контрольні питання

1. **ORM** відображає таблиці на класи, а рядки на об'єкти. Переваги TypeORM: типізація, менше шаблонного SQL, захист від SQL-ін'єкцій через параметризацію, переносимість між СУБД, міграції. Недоліки: накладні витрати, неоптимальні запити для складних вибірок (N+1), менше контролю, ніж у чистому SQL.
2. **`synchronize: true`** при кожному старті підганяє схему під Entity: може перейменувати колонку через `DROP` + `ADD` і втратити дані. Змін не видно в коді, їх не можна переглянути чи відкотити. У production схему змінюють тільки міграціями.
3. **`increment` чи `UUID`.** Автоінкремент компактний і швидкий в індексі, але передбачуваний (можна перебрати id) і генерується тільки базою. UUID унікальний глобально, його можна згенерувати на будь-якому вузлі без узгодження, він не розкриває кількість записів, і дані з різних баз легко зливати.
4. **Методи `Repository<T>`:** `find`, `findBy`, `findOne`, `findOneBy`, `findAndCount`, `count`, `create`, `merge`, `save`, `insert`, `update`, `upsert`, `increment`/`decrement`, `delete`, `remove`, `softDelete`, `softRemove`, `restore`, `recover`, `createQueryBuilder`.
5. **`delete()` чи `remove()`.** `delete(criteria)` виконує `DELETE` за id або умовою одразу в базі, без завантаження сутності і без lifecycle-хуків та каскадів. `remove(entity)` приймає завантажену сутність, викликає `@BeforeRemove`/`@AfterRemove`, обробляє каскади.
6. **Soft delete.** `softDelete` записує поточний час у `deletedAt` замість видалення рядка. `find*` автоматично додають `deletedAt IS NULL`, `withDeleted: true` показує всі записи, а `restore` обнуляє колонку. Так зберігається аудиторський слід (що і коли видалено), запис можна відновити, і не ламаються посилання з інших таблиць (наприклад, з `orders`).
7. **`skip` та `take`** перетворюються на `OFFSET` та `LIMIT`. Формула: `skip = (page - 1) * limit`. Наприклад, для `page=3, limit=10` маємо `skip = 20`.
8. **`findAndCount()`** повертає `[items, total]`: сторінку записів і загальну кількість за тією самою умовою `where` (без `skip`/`take`). Умова описується один раз, тому `total` гарантовано відповідає фільтру, і код коротший, ніж окремі `find()` та `count()`.
