# Континуум

Платформа для занятий по физике. Преподаватель публикует материалы, назначает и проверяет работы. Ученик открывает доступные занятия, сдаёт ответы и фотографии, получает оценки и разборы.

## Локальный запуск

Для разработки нужны Node.js 24, pnpm 10.11.1 через Corepack и Docker с Compose. Перед первым запуском сверяйтесь с [настройками окружения, зависимостей и БД](documents/DEVELOPMENT.md).

1. `pnpm dev:infra` запускает PostgreSQL и MinIO.
2. `pnpm dev:backend` запускает API в Docker. При переходе на Alpine сначала пересоберите образ по [инструкции](documents/DEVELOPMENT.md#образ-api-для-разработки).
3. `pnpm dev:web` запускает сайт на `http://localhost:3001`.
4. `pnpm smoke` проверяет готовность API и страницу входа.

## Документация

- [Карта документов](documents/DOCS-INDEX.md) и [архитектура](documents/ARCHITECTURE.md).
- [Разработка и тесты](documents/DEVELOPMENT.md) и [диагностика](documents/ops/TROUBLESHOOTING.md).
- [Инструкция Reviewer](documents/REVIEWER-CLIENT.md) и [готовый архив](output/continuum-reviewer-client.zip) с обеими инструкциями. Для передачи используйте ZIP целиком.
- [Безопасность](documents/SECURITY.md) и [порядок выпуска](deploy/README.md).
