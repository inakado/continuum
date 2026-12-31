import type { LessonArtifact, LessonArtifactType } from "@continuum/shared";
import { FileText, ListChecks, Plus, Presentation } from "lucide-react";
import styles from "./teacher-library.module.css";

export const materials = {
  pdf: { title: "Конспект PDF", Icon: FileText, action: "Загрузить PDF" },
  interactive: { title: "Интерактивная лекция", Icon: Presentation, action: "Загрузить ZIP" },
  tasks_pdf: { title: "Задачи PDF", Icon: ListChecks, action: "Загрузить PDF" },
};

export default function MaterialSummary({ type, artifact, pending, descriptionId }: {
  type: LessonArtifactType;
  artifact?: Pick<LessonArtifact, "filename" | "version" | "status">;
  pending: boolean;
  descriptionId: string;
}) {
  const { title, Icon, action } = materials[type];
  return (
    <>
      <Icon size={23} strokeWidth={1.65} aria-hidden="true" />
      <span className={styles.materialText}>
        <strong>{title}</strong>{" "}
        <span id={descriptionId} aria-live="polite">
          {pending ? "Загружаем…" : artifact ? (
            <><span>{artifact.filename}</span> · Версия {artifact.version}{artifact.status === "draft" && " · черновик"}</>
          ) : action}
        </span>
      </span>
      {!artifact && <Plus size={20} strokeWidth={1.65} aria-hidden="true" />}
    </>
  );
}
