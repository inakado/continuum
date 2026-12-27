# TROUBLESHOOTING

## Troubleshooting

Здесь хранятся повторяемые dev/run/build/test/deploy сбои новой версии. Production-first диагностика находится в [deploy/README.md](../../deploy/README.md).

### Chrome обрезает страницу после проверки адаптивности

- **Симптом:** при сужении настоящего окна текст сохраняет широкую вёрстку и обрезается; например, `innerWidth=1440`, а `outerWidth=559`.
- **Причина:** в видимой вкладке осталась эмуляция viewport от `page.setViewportSize`; размер окна меняется независимо от эмулированной области страницы.
- **Диагностика:** сравнить `innerWidth`, `outerWidth`, `document.documentElement.clientWidth` и `page.viewportSize()`. До изменения CSS проверить ширину `main`.
- **Исправление:** завершить эмуляцию в управляющей сессии либо открыть новую вкладку того же browser context без viewport override; cookies и localStorage сохраняются. Проверки фиксированных размеров проводить в отдельном временном контексте и закрывать только его.
- **Проверка:** изменение нативного окна меняет `innerWidth` и ширину текста; переносы работают без перезагрузки. Вкладка для пользователя остается без эмуляции, `page.viewportSize() === null`.

### Better Auth dependency отсутствует в dev API volume

- **Симптом:** API падает с `Cannot find module '@thallesp/nestjs-better-auth'`.
- **Причина:** в томе зависимостей API нет пакета, указанного в текущем lockfile.
- **Исправление:** `docker compose up -d --force-recreate api`.
- **Проверка:** API log содержит `Nest application successfully started`, `/health` возвращает `200`.

Startup guard в `docker-compose.yml` обязан проверять `@thallesp/nestjs-better-auth` и `better-auth` до решения пропустить установку зависимостей.

### Чистый запуск API не видит marked или zod

- **Симптом.** TypeScript выдаёт TS2307 при сборке `packages/shared`. Возможна также ошибка загрузки нативного модуля после смены системной библиотеки.
- **Причина.** Монтирование проекта в `/app` скрывает зависимости из образа. Старые тома могут содержать бинарники для glibc.
- **Проверка.** В `docker compose config --volumes` должны быть три тома зависимостей с суффиксом `_musl`. Включите обновлённые Dockerfile и Compose вместе, выполните `docker compose up -d --build api` и проверьте `/health` и `/ready`. Не удаляйте тома PostgreSQL и MinIO.

### Версия зависимости в dev API volume отстаёт от lockfile

- **Симптом:** integration-тест HTTP 429 ожидает JSON, но получает `text/plain`; на хосте и в Docker разный Better Auth.
- **Причина:** named volumes переживают пересборку image. Наличие модуля в startup guard не подтверждает совпадение его версии с package.json/lockfile.
- **Диагностика:** сравнить `apps/api/package.json` с версией `/app/apps/api/node_modules/better-auth/package.json` внутри тестового контейнера. Для ответа 429 проверить `Content-Type` и разбор JSON.
- **Исправление:** собрать API builder по текущему frozen lockfile и проверять в новом контейнере без старых dependency volumes. Не переносить macOS node_modules в Linux и не удалять postgres/S3 volumes. Для integration в builder подключить read-only examples и демонстрационные ZIP из output.
- **Проверка:** реальный лимит пяти входов, Content-Type, Origin и полный набор интеграционных тестов. HTTP-сервер запускайте в режиме `development`. При `NODE_ENV=test` Better Auth 1.7.16 по умолчанию пропускает проверку Origin. В этом случае запрос с чужого источника может вернуть 200 вместо ожидаемого 403.

### В CI падает сохранение кэша pnpm

- **Симптом.** У `quality` успешно завершены проверки документов, установка пропущена, а в `Post Run actions/setup-node` появляется `Path Validation Error`.
- **Причина.** На чистом runner нет каталога pnpm store, когда используется уже проверенная сборка или проверяется только документация. При промахе кэша `setup-node` пытается сохранить отсутствующий каталог.
- **Проверка.** Сверьте состояние шага установки и журнал `setup-node`. Кэш pnpm нужен только в `security`, где установка выполняется всегда. Если это старый запуск, повторите упавший `quality` после того, как `security` успешно сохранил тот же ключ. Ошибка в самом тесте или аудите зависимостей требует отдельной диагностики.

### macOS блокирует нативные Node binaries

- **Симптом:** Vitest или Next.js сообщает `ERR_DLOPEN_FAILED` и `library load disallowed by system policy` для Rollup/SWC.
- **Причина:** нативный бинарник в `node_modules` заблокирован macOS code-signing/quarantine policy после переноса проекта.
- **Диагностика:** проверить конкретный путь из stack trace; не снимать quarantine рекурсивно со всего репозитория.
- **Исправление:** переустановить зависимости локально или разрешить только конкретный подтверждённый бинарник.
- **Проверка:** `pnpm --filter @continuum/shared test` и `pnpm --filter web test` запускаются без startup error.

### Stale Next.js route types после удаления страниц

- **Симптом:** typecheck ссылается на уже удалённые `app/**/page.tsx` внутри `.next/dev/types`.
- **Причина:** dev type cache был создан до удаления routes.
- **Исправление:** удалить только генерируемый `.next/dev/types`, затем выполнить `pnpm --filter web exec next typegen`.
- **Проверка:** `pnpm --filter web typecheck` проходит.

### Docker/OrbStack daemon недоступен

- **Симптом:** `failed to connect to the docker API ... orbstack ... no such file or directory`.
- **Причина:** локальный Docker-compatible daemon не запущен.
- **Исправление:** запустить OrbStack/Docker Desktop и повторить команду.
- **Проверка:** `docker compose config --quiet` и `docker compose -f docker-compose.prod.yml build api` проходят.

### MinIO не стартует из-за занятого порта 9000

- **Симптом:** `Bind for 127.0.0.1:9000 failed: port is already allocated`.
- **Причина:** другой локальный проект уже публикует MinIO на `9000–9001`; внутренний Docker-порт не конфликтует.
- **Исправление:** запустить Continuum с `MINIO_PORT=9100 MINIO_CONSOLE_PORT=9101 S3_PUBLIC_BASE_URL=http://localhost:9100 docker compose up -d minio`.
- **Проверка:** `docker compose ps` показывает `continuum-minio` на `9100–9101`; API использует внутренний `http://minio:9000`.

### Prisma migrate deploy сообщает P3015 после удаления legacy migrations

- **Симптом:** Prisma находит десятки миграций и сообщает `Could not find the migration file at migration.sql`.
- **Причина:** после удаления файлов на диске остались пустые каталоги legacy migrations, которые попали в Docker build context.
- **Исправление:** удалить только пустые каталоги внутри `apps/api/prisma/migrations`, затем пересобрать API image.
- **Проверка.** На пустой одноразовой БД сравните число завершённых миграций с количеством файлов `apps/api/prisma/migrations/*/migration.sql`. Повтор не добавляет записей.

### В локальной сборке runner не читается конфигурация Prisma

- **Симптом.** Команда миграции сообщает `EACCES` для `prisma.config.ts` или чтение манифеста завершается отказом.
- **Причина.** При распаковке исходников с `umask 077` файлы могут получить режим 0600. При копировании в образ их владельцем становится root, а приложение и миграции работают от `node`.
- **Проверка.** Соберите `runner` из архива с такими правами. Под штатным пользователем проверьте чтение конфигурации, манифестов, скриптов и SQL, затем миграции на одноразовой БД. В `/app/apps/api` вызывайте `./node_modules/.bin/prisma migrate deploy`. Утилита pnpm есть на этапе сборки, в runner она отсутствует.
- **Исправление.** Права на чтение задаются для файлов приложения в [Dockerfile](../../apps/api/Dockerfile). При ошибке сверяйте состав образа с [инструкцией выпуска](../../deploy/README.md). Не меняйте права на каталоги с секретами.
