# DEVELOPMENT

Назначение: короткий runbook для dev/build/test. Production operations находятся в [deploy/README.md](../deploy/README.md).

## Prerequisites / Env

- Node.js `24.x`.
- pnpm `10.11.1` через Corepack. Для всех пакетов используется корневой `pnpm-lock.yaml`. Не создавайте второй lockfile через npm.
- `API_PORT` — default `3000`.
- `NEXT_PUBLIC_API_BASE_URL` — default `http://localhost:3000`.
- Для PDF библиотеки `BETTER_AUTH_URL` задаёт доступный браузеру origin без пути. Локально он совпадает с адресом API, по умолчанию `http://localhost:${API_PORT:-3000}`. В production к origin добавляется `/api` по схеме Nginx. Для smoke переменная `API_URL` должна указывать на этот же API.
- Backend использует `DATABASE_URL` или `POSTGRES_*`.
- Storage использует `S3_*`; локально это MinIO.
- В агентской sandbox-сессии `CI=true pnpm install --frozen-lockfile` не запускается.

Локальные QA-скриншоты, прототипы и экспорты складываются в `output/`: новые файлы исключены из Git, весь каталог — из Docker context, поскольку QA может содержать ученические данные. Ранее отслеживаемые демонстрационные пакеты и переносимый клиент агента сохраняются как отдельные deliverables; перед их обновлением проверять состав. Исходные примеры остаются в `examples/`.

## Dev Runbook

1. `pnpm dev:infra` — PostgreSQL и MinIO.
2. `pnpm dev:backend` — NestJS API в Docker. При первом переходе на Alpine используйте `docker compose up -d --build api` после запуска инфраструктуры.
3. `pnpm dev:web` — Next.js на `http://localhost:3001`.
4. `pnpm smoke` проверяет HTTP 200 для `/health`, `/ready` и `/login`, для входа также `text/html`. Проверка не следует перенаправлениям и не печатает тела ответов. По умолчанию используются `localhost` и порты 3000/3001. Для отдельного стенда укажите его `API_PORT`, `WEB_PORT` и `SMOKE_HOST` (`127.0.0.1` или `localhost`).

Worker, Redis и TeX Live не входят в целевой runtime.

## Verification Commands

- Security gate: `pnpm audit --audit-level=high` (обычный вывод, без `--ignore` и `--json`; ошибка registry не считается успешной проверкой).
- Trivy filesystem gate: HIGH/CRITICAL, ненулевой exit при обнаружении; без `ignore-unfixed`. Для локального воспроизведения использовать версию из закреплённого Trivy action и исходники будущего checkout без ignored-файлов.
- Документация: `pnpm docs:check`
- Shared contracts: `pnpm --filter @continuum/shared typecheck && pnpm --filter @continuum/shared test`
- Frontend boundaries: `pnpm lint:boundaries`
- Frontend: `pnpm --filter web typecheck && pnpm --filter web test`
- Backend image: `pnpm build:backend`
- Web + shared: `pnpm build:web`
- Full build: `pnpm build`
- Full test: `pnpm test`

### Локальный профиль фронтенда

`pnpm --filter web exec next analyze --output --snapshot <name>` сохраняет граф; `next analyze export --snapshot <name>` выводит JSONL без новой зависимости. Для React attribution допустим локальный `pnpm --filter web exec next build --profile --no-mangling` и отдельный `next start --port 3002 --hostname 127.0.0.1`. Это debug/profiling-сборка с overhead, не payload baseline. После профиля обязательно вернуть обычный `pnpm build:web`; profiling/debug-флаги не использовать при production-выпуске. API Origin/CORS для другого локального порта проверять отдельно, не ослаблять production-политику.

### Локальный кэш сборок

Turbo хранит архивы результатов в `.turbo/cache`. В `turbo.json` из build outputs исключены `.next/cache/**`, `.next/dev/**` и `.next/diagnostics/**`: внутренние кэши Next.js, dev-артефакты и профили не копируются в каждый архив production-сборки. Сам кэш Turbo может накапливать результаты разных сборок; при необходимости его можно очистить командой `rm -rf .turbo/cache`, когда Turbo не выполняет задачи. Следующий запуск пересоздаст кэш. Файлы работающего dev-сервера в `.next/dev` при такой очистке сохраняются.

### Auth smoke

```bash
docker compose exec -T api sh -lc "cd /app/apps/api && pnpm smoke:auth"
```

Оба API smoke-скрипта запрещают переход по редиректам. При ошибке запроса сообщают этап и, если получен ответ, HTTP-статус. Тела ответов, логины и подписанные ссылки в диагностику не включаются. Обработку ошибок можно проверить без сервера через `node --test apps/api/scripts/smoke.test.mjs`.

### API integration tests

Запускать только с локальной PostgreSQL и поднятым локальным API на `localhost:3000` внутри контейнера. Для банка, конструктора и назначений также нужен MinIO, доступный API по `S3_ENDPOINT`. HTTP-сервер для этих тестов запускайте в режиме разработки. При `NODE_ENV=test` Better Auth пропускает проверку Origin. Для интеграционных тестов обязательны отдельная одноразовая БД и отдельный тестовый bucket. Наборы используют общий каталог и меняют данные через HTTP и Prisma. `test:integration` выполняет файлы по очереди. Не запускайте два набора одновременно на одной БД, поскольку изменение списка тем влияет даже на запросы с фильтром. Нельзя направлять их на рабочую локальную или production-среду. `stableId` в банке уникален глобально. Для архивов применять `fixtureId` или `isolatedArchive`, для изменяющих действий проверять принадлежность созданному набору и выбирать UUID из квитанции.

```bash
docker compose exec -T api sh -lc "pnpm --filter @continuum/api test:integration"
```

Перестановка библиотеки проверяется отдельно, поскольку затрагивает полный каталог параллели. Команда создаёт временную `continuum_order_*` БД в локальном Compose PostgreSQL, применяет миграции, запускает реальный Nest HTTP без внешнего API и удаляет только эту БД в `finally`. В общем integration-наборе этот файл пропускается.

```bash
docker compose exec -T api pnpm --filter @continuum/api test:library-order
```

Конструктор дополнительно проверять на `/teacher/works`: создание, выбор из банка, раскрытие условий, drag/клавиатура/меню, сохранение после повторного входа, предпросмотр и фиксация версии. Integration-тест проверяет ревизии, конкурентные записи, повтор, неизменяемый снимок после изменения банка и права. Desktop/mobile геометрию, фактическое перетаскивание и рисунки проверять отдельно в браузере.

Для назначений необходима миграция `20261017050000_assessment_assignments` и актуальный Prisma client. Через `/teacher/works` назначить непустую работу двум классам, открыть «Назначения» и выполнение. Через `/student/works` войти учеником, начать, изменить разные типы ответов, дождаться «Сохранено», выйти/войти и продолжить, затем завершить. Сверить статусы и результат у учителя. Проверить изменение состава перед POST, явное добавление новых учеников, обрыв сохранения/повтор, конфликт вкладок, запрет изменения завершённого и сохранность истории при переводе/удалении. Integration-тесты покрывают реальные HTTP/БД/S3 и права; component tests не заменяют desktop/mobile просмотр и проверку длинных условий.

### Library smoke

После baseline migration и создания локальных `teacher1` / `student1`:

```bash
pnpm --filter @continuum/api smoke:library
```

Проверяет создание и публикацию раздела/занятия, загрузку двух PDF в S3, выдачу доступа и получение опубликованных файлов учеником. Smoke создаёт тестовый раздел и файлы в локальном окружении; после запуска их нужно удалить.

Управление учениками проверяется через `/teacher/students`: отдельное создание, мастер массового создания с проверкой списка, CSV/печать, перевод, архивирование/удаление класса, сброс пароля и удаление ученика. Деактивация и сброс пароля отзывают student-сессии; зачисление в класс выдаёт доступ параллели. Повторные запросы, общая база преподавателей и изоляция ключей агентов проверяются integration-тестами. Печатную геометрию и мобильный layout проверять отдельно в браузере — component tests их не подтверждают.

## Образ API для разработки

По умолчанию `apps/api/Dockerfile` задаёт единый образ Node для разработки и выпуска. Уберите устаревшее переопределение `NODE_RUNTIME_IMAGE` на Debian. Тома `api_node_modules_musl`, `api_app_node_modules_musl` и `api_shared_node_modules_musl` заполняются Linux-зависимостями из образа. Старые тома можно сохранить для возврата к прежней версии. Тома PostgreSQL и MinIO остаются на месте.

Prisma получает движок при сборке. При старте API проверяет зависимости, собирает shared и заново генерирует клиент по текущей схеме. При ошибке запуск прерывается. [Диагностика зависимостей](ops/TROUBLESHOOTING.md#версия-зависимости-в-dev-api-volume-отстаёт-от-lockfile).

## Prisma / Migrations

Обновляйте `prisma`, `@prisma/client` и `@prisma/adapter-pg` согласованно. После обновления проверяйте версии в контейнере через `pnpm --filter @continuum/api exec prisma version` и `pnpm --filter @continuum/api list @prisma/adapter-pg`. Старые тома зависимостей могут сохранить прежний клиент. Для проверки обновления используйте новую сборку с отдельными томами и одноразовой БД.

Создание локальной миграции:

```bash
docker compose exec -T api sh -lc "DATABASE_URL=postgresql://continuum:continuum@postgres:5432/continuum pnpm --filter @continuum/api exec prisma migrate dev --name <name>"
```

Генерация клиента:

```bash
docker compose exec -T api sh -lc "DATABASE_URL=postgresql://continuum:continuum@postgres:5432/continuum pnpm --filter @continuum/api exec prisma generate"
```

Production migration выполняется только в составе явно подтверждённого deploy по `deploy/README.md`, без reset текущих данных.

## Operational Invariants

- Backend build/typecheck выполняется в Docker-контуре.
- Docker build использует frozen lockfile; после изменения зависимостей lockfile обновляется отдельно.
- Production storage внешний, dev storage — MinIO.
- Новое занятие публикуется как content artifact и не запускает platform deploy.
- Импорт заданий в банк не требует пересборки платформы. Для ручной проверки использовать `output/assessment-package-pilot-v1.zip`; он содержит закрытые учительские ключи.
- `pnpm --filter web sync:mathjax` копирует MathJax и шрифты локально; эта команда также выполняется перед web build.
- Push и deploy выполняются только по явной команде пользователя.

## Troubleshooting

Повторяемые dev/run/build/test/deploy сбои хранятся в [documents/ops/TROUBLESHOOTING.md](ops/TROUBLESHOOTING.md).

## Поставка production

CI fingerprint/provenance, target.env, первая установка на пустую БД, доставка исходников и сборка с кешем VPS, восстановление исправленной сборкой и retention описаны в [deploy runbook](../deploy/README.md). Deploy проверяют тестами `node --test scripts/ci/release.test.mjs`, `node --test apps/api/scripts/bootstrap-teachers.test.mjs` и `python3 -m unittest discover -s deploy/scripts -p 'test_*.py'`. Provider backup не является частью обычного deploy.
