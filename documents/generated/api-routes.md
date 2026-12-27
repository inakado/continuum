# generated/api-routes

Статус: сгенерированный каталог HTTP routes из Nest controllers. Не редактировать вручную.

## Source of truth

- `apps/api/src/**/*controller.ts`
- Regenerate: `pnpm docs:generate`
- Drift check: `pnpm docs:check:generated`

## Routes

| Method | Path | Handler | Source |
| --- | --- | --- | --- |
| `GET` | `/assessment-solutions/:id` | `list` | `apps/api/src/assessment-assignments/solutions.controller.ts:17` |
| `DELETE` | `/assessment-solutions/:id/items/:taskId/photos/:photoId` | `remove` | `apps/api/src/assessment-assignments/solutions.controller.ts:39` |
| `GET` | `/assessment-solutions/:id/items/:taskId/photos/:photoId` | `photo` | `apps/api/src/assessment-assignments/solutions.controller.ts:25` |
| `PUT` | `/assessment-solutions/:id/items/:taskId/photos/:photoId` | `upload` | `apps/api/src/assessment-assignments/solutions.controller.ts:31` |
| `GET` | `/assessment-solutions/:id/items/:taskId/review` | `review` | `apps/api/src/assessment-assignments/solutions.controller.ts:20` |
| `GET` | `/health` | `health` | `apps/api/src/health.controller.ts:8` |
| `GET` | `/me` | `getMe` | `apps/api/src/auth/auth-me.controller.ts:15` |
| `DELETE` | `/me/sessions/:id` | `revokeSession` | `apps/api/src/auth/auth-me.controller.ts:9` |
| `GET` | `/ready` | `ready` | `apps/api/src/ready.controller.ts:11` |
| `GET` | `/reviewer/v1/assignments` | `assignments` | `apps/api/src/reviewer/reviewer.controller.ts:14` |
| `GET` | `/reviewer/v1/assignments/:id/solutions` | `solutions` | `apps/api/src/reviewer/reviewer.controller.ts:15` |
| `GET` | `/reviewer/v1/me` | `me` | `apps/api/src/reviewer/reviewer.controller.ts:13` |
| `POST` | `/reviewer/v1/publications` | `publish` | `apps/api/src/reviewer/reviewer.controller.ts:23` |
| `GET` | `/reviewer/v1/publications/:id` | `publication` | `apps/api/src/reviewer/reviewer.controller.ts:24` |
| `PUT` | `/reviewer/v1/reports/:id` | `reserve` | `apps/api/src/reviewer/reviewer.controller.ts:19` |
| `GET` | `/reviewer/v1/reports/:id/file` | `report` | `apps/api/src/reviewer/reviewer.controller.ts:21` |
| `PUT` | `/reviewer/v1/reports/:id/file` | `upload` | `apps/api/src/reviewer/reviewer.controller.ts:20` |
| `GET` | `/reviewer/v1/solutions/:id` | `detail` | `apps/api/src/reviewer/reviewer.controller.ts:16` |
| `PUT` | `/reviewer/v1/solutions/:id/draft` | `draft` | `apps/api/src/reviewer/reviewer.controller.ts:22` |
| `GET` | `/reviewer/v1/solutions/:id/images/:name` | `image` | `apps/api/src/reviewer/reviewer.controller.ts:18` |
| `GET` | `/reviewer/v1/solutions/:id/photos/:photoId` | `photo` | `apps/api/src/reviewer/reviewer.controller.ts:17` |
| `GET` | `/student/assessment-works` | `list` | `apps/api/src/assessment-assignments/student-attempts.controller.ts:17` |
| `GET` | `/student/assessment-works/:id` | `detail` | `apps/api/src/assessment-assignments/student-attempts.controller.ts:23` |
| `PATCH` | `/student/assessment-works/:id/answers/:taskId` | `save` | `apps/api/src/assessment-assignments/student-attempts.controller.ts:30` |
| `GET` | `/student/assessment-works/:id/availability` | `availability` | `apps/api/src/assessment-assignments/student-attempts.controller.ts:20` |
| `POST` | `/student/assessment-works/:id/finish` | `finish` | `apps/api/src/assessment-assignments/student-attempts.controller.ts:33` |
| `GET` | `/student/assessment-works/:id/items/:taskId/images/:name` | `image` | `apps/api/src/assessment-assignments/student-attempts.controller.ts:37` |
| `POST` | `/student/assessment-works/:id/start` | `start` | `apps/api/src/assessment-assignments/student-attempts.controller.ts:26` |
| `POST` | `/student/feedback` | `submit` | `apps/api/src/feedback/student-feedback.controller.ts:18` |
| `GET` | `/student/library` | `getLibrary` | `apps/api/src/library/student-library.controller.ts:18` |
| `GET` | `/student/library/artifacts/:id/content` | `getPdfContent` | `apps/api/src/library/student-library.controller.ts:31` |
| `GET` | `/student/library/artifacts/:id/interactive` | `getInteractive` | `apps/api/src/library/student-library.controller.ts:50` |
| `GET` | `/student/library/artifacts/:id/view` | `getArtifactView` | `apps/api/src/library/student-library.controller.ts:41` |
| `GET` | `/student/library/lessons/:id` | `getLesson` | `apps/api/src/library/student-library.controller.ts:23` |
| `GET` | `/teacher/assessment-assignments` | `list` | `apps/api/src/assessment-assignments/teacher-assignments.controller.ts:28` |
| `GET` | `/teacher/assessment-assignments/:id` | `report` | `apps/api/src/assessment-assignments/teacher-assignments.controller.ts:39` |
| `DELETE` | `/teacher/assessment-assignments/classes/:id` | `revoke` | `apps/api/src/assessment-assignments/teacher-assignments.controller.ts:23` |
| `GET` | `/teacher/assessment-assignments/classes/:id/revocation` | `revocation` | `apps/api/src/assessment-assignments/teacher-assignments.controller.ts:20` |
| `POST` | `/teacher/assessment-assignments/works/:id` | `assign` | `apps/api/src/assessment-assignments/teacher-assignments.controller.ts:34` |
| `GET` | `/teacher/assessment-assignments/works/:id/prepare` | `prepare` | `apps/api/src/assessment-assignments/teacher-assignments.controller.ts:31` |
| `GET` | `/teacher/assessment-bank` | `list` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:28` |
| `GET` | `/teacher/assessment-bank/export` | `export` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:108` |
| `DELETE` | `/teacher/assessment-bank/imports/:id` | `discard` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:104` |
| `POST` | `/teacher/assessment-bank/imports/:id/confirm` | `confirm` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:100` |
| `GET` | `/teacher/assessment-bank/imports/:id/duplicates` | `duplicateHints` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:24` |
| `GET` | `/teacher/assessment-bank/imports/:id/tasks/:stableId` | `previewTask` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:89` |
| `GET` | `/teacher/assessment-bank/imports/:id/tasks/:stableId/images/:name` | `previewImage` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:93` |
| `POST` | `/teacher/assessment-bank/imports/preview` | `preview` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:81` |
| `DELETE` | `/teacher/assessment-bank/tasks/:id` | `remove` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:44` |
| `GET` | `/teacher/assessment-bank/tasks/:id` | `view` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:32` |
| `POST` | `/teacher/assessment-bank/tasks/:id/correct` | `correct` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:59` |
| `POST` | `/teacher/assessment-bank/tasks/:id/correction-preview` | `correctionPreview` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:52` |
| `GET` | `/teacher/assessment-bank/tasks/:id/export` | `exportTask` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:66` |
| `GET` | `/teacher/assessment-bank/tasks/:id/images/:name` | `image` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:74` |
| `POST` | `/teacher/assessment-bank/tasks/:id/restore` | `restore` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:48` |
| `POST` | `/teacher/assessment-bank/tasks/bulk-delete` | `removeMany` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:36` |
| `POST` | `/teacher/assessment-bank/tasks/bulk-restore` | `restoreMany` | `apps/api/src/assessment-bank/teacher-assessment-bank.controller.ts:40` |
| `GET` | `/teacher/assessment-statistics/:id` | `report` | `apps/api/src/assessment-assignments/teacher-statistics.controller.ts:16` |
| `GET` | `/teacher/assessment-statistics/:id/items/:taskId` | `detail` | `apps/api/src/assessment-assignments/teacher-statistics.controller.ts:19` |
| `GET` | `/teacher/assessment-works` | `list` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:19` |
| `POST` | `/teacher/assessment-works` | `create` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:22` |
| `DELETE` | `/teacher/assessment-works/:id` | `remove` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:47` |
| `GET` | `/teacher/assessment-works/:id` | `detail` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:25` |
| `PATCH` | `/teacher/assessment-works/:id` | `update` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:28` |
| `PATCH` | `/teacher/assessment-works/:id/archive` | `archive` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:44` |
| `POST` | `/teacher/assessment-works/:id/check-answer` | `checkAnswer` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:34` |
| `POST` | `/teacher/assessment-works/:id/copy` | `copy` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:38` |
| `POST` | `/teacher/assessment-works/:id/versions` | `freeze` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:31` |
| `GET` | `/teacher/assessment-works/:id/versions/:number` | `version` | `apps/api/src/assessment-works/teacher-assessment-works.controller.ts:41` |
| `GET` | `/teacher/classes` | `getClasses` | `apps/api/src/identity-access/teacher-classes.controller.ts:23` |
| `POST` | `/teacher/classes` | `createClass` | `apps/api/src/identity-access/teacher-classes.controller.ts:26` |
| `DELETE` | `/teacher/classes/:id` | `deleteClass` | `apps/api/src/identity-access/teacher-classes.controller.ts:41` |
| `PATCH` | `/teacher/classes/:id` | `updateClass` | `apps/api/src/identity-access/teacher-classes.controller.ts:30` |
| `POST` | `/teacher/classes/students` | `createStudents` | `apps/api/src/identity-access/teacher-classes.controller.ts:35` |
| `GET` | `/teacher/feedback` | `list` | `apps/api/src/feedback/teacher-feedback.controller.ts:24` |
| `PATCH` | `/teacher/feedback/:id` | `update` | `apps/api/src/feedback/teacher-feedback.controller.ts:44` |
| `GET` | `/teacher/feedback/:id/image` | `image` | `apps/api/src/feedback/teacher-feedback.controller.ts:36` |
| `GET` | `/teacher/feedback/unread` | `unread` | `apps/api/src/feedback/teacher-feedback.controller.ts:18` |
| `GET` | `/teacher/library` | `getLibrary` | `apps/api/src/library/teacher-library.controller.ts:75` |
| `PUT` | `/teacher/library/access-grants` | `setAccessGrant` | `apps/api/src/library/teacher-library.controller.ts:179` |
| `GET` | `/teacher/library/artifacts/:id/content` | `getPdfContent` | `apps/api/src/library/teacher-library.controller.ts:145` |
| `GET` | `/teacher/library/artifacts/:id/interactive` | `getInteractive` | `apps/api/src/library/teacher-library.controller.ts:173` |
| `GET` | `/teacher/library/artifacts/:id/view` | `getArtifactView` | `apps/api/src/library/teacher-library.controller.ts:155` |
| `POST` | `/teacher/library/lessons` | `createLesson` | `apps/api/src/library/teacher-library.controller.ts:113` |
| `DELETE` | `/teacher/library/lessons/:id` | `deleteLesson` | `apps/api/src/library/teacher-library.controller.ts:66` |
| `GET` | `/teacher/library/lessons/:id` | `getLesson` | `apps/api/src/library/teacher-library.controller.ts:80` |
| `PATCH` | `/teacher/library/lessons/:id` | `updateLesson` | `apps/api/src/library/teacher-library.controller.ts:121` |
| `DELETE` | `/teacher/library/lessons/:id/artifacts/:type` | `deletePdf` | `apps/api/src/library/teacher-library.controller.ts:70` |
| `PUT` | `/teacher/library/lessons/:id/artifacts/upload` | `uploadArtifact` | `apps/api/src/library/teacher-library.controller.ts:130` |
| `PATCH` | `/teacher/library/lessons/:id/publish` | `publishLesson` | `apps/api/src/library/teacher-library.controller.ts:164` |
| `POST` | `/teacher/library/sections` | `createSection` | `apps/api/src/library/teacher-library.controller.ts:88` |
| `DELETE` | `/teacher/library/sections/:id` | `deleteSection` | `apps/api/src/library/teacher-library.controller.ts:61` |
| `PATCH` | `/teacher/library/sections/:id` | `updateSection` | `apps/api/src/library/teacher-library.controller.ts:96` |
| `GET` | `/teacher/library/sections/:id/deletion-preview` | `sectionDeletionPreview` | `apps/api/src/library/teacher-library.controller.ts:55` |
| `PUT` | `/teacher/library/sections/:id/lessons/order` | `reorderLessons` | `apps/api/src/library/teacher-library.controller.ts:50` |
| `PATCH` | `/teacher/library/sections/:id/publish` | `publishSection` | `apps/api/src/library/teacher-library.controller.ts:105` |
| `PUT` | `/teacher/library/sections/order` | `reorderSections` | `apps/api/src/library/teacher-library.controller.ts:45` |
| `GET` | `/teacher/reviewer-access/keys` | `keys` | `apps/api/src/reviewer/reviewer-keys.controller.ts:15` |
| `POST` | `/teacher/reviewer-access/keys` | `create` | `apps/api/src/reviewer/reviewer-keys.controller.ts:16` |
| `DELETE` | `/teacher/reviewer-access/keys/:id` | `revoke` | `apps/api/src/reviewer/reviewer-keys.controller.ts:17` |
| `GET` | `/teacher/reviewer-access/targets` | `targets` | `apps/api/src/reviewer/reviewer-keys.controller.ts:18` |
| `GET` | `/teacher/students` | `getStudents` | `apps/api/src/identity-access/teacher-students.controller.ts:38` |
| `POST` | `/teacher/students` | `createStudent` | `apps/api/src/identity-access/teacher-students.controller.ts:43` |
| `DELETE` | `/teacher/students/:id` | `deleteStudent` | `apps/api/src/identity-access/teacher-students.controller.ts:93` |
| `PATCH` | `/teacher/students/:id/active` | `setStudentActive` | `apps/api/src/identity-access/teacher-students.controller.ts:51` |
| `PATCH` | `/teacher/students/:id/class` | `setClass` | `apps/api/src/identity-access/teacher-students.controller.ts:68` |
| `PATCH` | `/teacher/students/:id/names` | `updateNames` | `apps/api/src/identity-access/teacher-students.controller.ts:60` |
| `POST` | `/teacher/students/:id/password-reset` | `resetPassword` | `apps/api/src/identity-access/teacher-students.controller.ts:74` |
| `POST` | `/teacher/students/bulk-delete` | `removeMany` | `apps/api/src/identity-access/teacher-students.controller.ts:81` |
| `POST` | `/teacher/students/bulk-restore` | `restoreMany` | `apps/api/src/identity-access/teacher-students.controller.ts:87` |
