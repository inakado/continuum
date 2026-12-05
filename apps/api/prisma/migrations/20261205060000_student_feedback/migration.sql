CREATE TABLE "feedback_reports" (
  "id" UUID PRIMARY KEY,
  "student_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "request_id" UUID NOT NULL,
  "category" TEXT NOT NULL,
  "context" TEXT NOT NULL,
  "comment" TEXT NOT NULL,
  "image" BYTEA,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "read" BOOLEAN NOT NULL DEFAULT false,
  "completed" BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX "feedback_reports_student_id_request_id_key" ON "feedback_reports"("student_id", "request_id");
CREATE INDEX "feedback_reports_completed_read_idx" ON "feedback_reports"("completed", "read");
CREATE INDEX "feedback_reports_created_at_idx" ON "feedback_reports"("created_at");
