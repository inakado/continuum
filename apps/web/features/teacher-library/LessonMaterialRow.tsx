"use client";

import { type ChangeEvent, useId, useRef, useState } from "react";
import Link from "next/link";
import type { LessonArtifact, LessonArtifactType } from "@continuum/shared";
import { Download, FileText, ListChecks, Plus, Presentation, RefreshCw } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import LibraryDeleteAction from "./LibraryDeleteAction";
import { teacherLibraryApi } from "./teacher-library.api";
import { useUploadLessonArtifact } from "./use-teacher-library";
import styles from "./teacher-library.module.css";

const materials = {
  pdf: { title: "Конспект PDF", Icon: FileText, action: "Загрузить PDF" },
  interactive: { title: "Интерактивная лекция", Icon: Presentation, action: "Загрузить ZIP" },
  tasks_pdf: { title: "Задачи PDF", Icon: ListChecks, action: "Загрузить PDF" },
};

type Props = {
  artifact?: LessonArtifact;
  publishing: boolean;
  lessonId: string;
  type: LessonArtifactType;
  versions: LessonArtifact[];
};

function useArtifactOpen(artifact?: LessonArtifact) {
  const [opening, setOpening] = useState(false);
  const [openErrorId, setOpenErrorId] = useState<string | null>(null);
  const isInteractive = artifact?.type === "interactive";

  const open = async () => {
    if (!artifact) return;
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setOpenErrorId(null);
    setOpening(true);
    try {
      const result = await teacherLibraryApi.getArtifactView(artifact.id);
      if (tab) tab.location.replace(result.url);
      else window.location.assign(result.url);
    } catch {
      tab?.close();
      setOpenErrorId(artifact.id);
    } finally {
      setOpening(false);
    }
  };

  const label = opening ? "Открываем…" : isInteractive ? "Скачать пакет" : "Открыть PDF";
  const error = openErrorId === artifact?.id
    ? isInteractive ? "Не удалось скачать пакет." : "Не удалось открыть PDF."
    : null;
  return { open, opening, label, error };
}

function uploadMessage(error: Error | null, interactive: boolean) {
  if (!error) return null;
  if (error instanceof ApiError && (interactive || error.code === 'REQUEST_NOT_SENT')) return error.message;
  return "Не удалось загрузить файл.";
}

function MaterialSummary({ type, artifact, pending, descriptionId }: {
  type: LessonArtifactType;
  artifact?: LessonArtifact;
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

export default function LessonMaterialRow({ artifact, lessonId, type, publishing, versions }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const descriptionId = useId();
  const uploadArtifact = useUploadLessonArtifact(lessonId);
  const busy = publishing || uploadArtifact.isPending;
  const view = useArtifactOpen(artifact);
  const interactive = type === "interactive";
  const uploadError = uploadMessage(uploadArtifact.error, interactive);
  const { title } = materials[type];

  function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    uploadArtifact.mutate({ lessonId, type, file });
    event.target.value = "";
  }

  const pickFile = () => inputRef.current?.click();
  const summary = <MaterialSummary type={type} artifact={artifact} pending={uploadArtifact.isPending} descriptionId={descriptionId} />;
  const replace = `Заменить · ${title}`;
  return (
    <div>
      <input
        hidden
        accept={interactive ? ".zip,application/zip,application/x-zip-compressed" : ".pdf,application/pdf"}
        aria-label={`${title}: выберите файл`}
        disabled={busy}
        onChange={upload}
        ref={inputRef}
        type="file"
      />
      <div className={styles.materialRow}>
        {!artifact ? (
          <button className={styles.materialMain} type="button" disabled={busy} onClick={pickFile}>{summary}</button>
        ) : interactive ? (
          <Link className={styles.materialMain} href={`/teacher/materials/interactive/${artifact.id}`}
            aria-label={`Предпросмотр · ${title}`} aria-describedby={descriptionId} title="Предпросмотр">
            {summary}
          </Link>
        ) : (
          <button className={styles.materialMain} type="button" disabled={view.opening} onClick={view.open}
            aria-label={`${view.label} · ${title}`} aria-describedby={descriptionId} title={view.label}>
            {summary}
          </button>
        )}
        {artifact && (
          <>
            <button type="button" className={styles.materialAction} disabled={busy} onClick={pickFile} aria-label={replace} title={replace}>
              <RefreshCw size={16} strokeWidth={1.7} aria-hidden="true" />
            </button>
            {interactive ? (
              <button type="button" className={styles.materialAction} disabled={view.opening} onClick={view.open}
                title={view.label} aria-label={view.label}>
                <Download size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
            ) : (
              <LibraryDeleteAction
                icon
                disabled={busy}
                target={{ kind: type, id: lessonId, expectedIds: versions.filter(file => file.type === type).map(file => file.id) }}
                title={artifact.filename}
              />
            )}
          </>
        )}
      </div>
      {view.error && <p className={styles.formError} role="alert">{view.error} Попробуйте ещё раз.</p>}
      {uploadError && <p className={styles.formError} role="alert">{uploadError}</p>}
    </div>
  );
}
