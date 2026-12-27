"use client";

import type { ChangeEvent, FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type {
  GradeBand,
  LessonArtifact,
  LessonArtifactType,
  LibrarySection,
  TeacherLibrary,
} from "@continuum/shared";
import {
  ArrowLeft,
  CircleCheck,
  ChevronDown,
  ChevronRight,
  FileArchive,
  FileText,
  Pencil,
  Plus,
  Upload,
} from "lucide-react";
import TeacherChrome from '@/features/teacher-shell/TeacherChrome';
import { useTeacherNavigation } from '@/features/teacher-shell/TeacherNavigation';
import { ApiError } from '@/lib/api/client';
import { teacherLibraryApi } from "./teacher-library.api";
import {
  useCreateLesson,
  useCreateSection,
  usePublishSection,
  useTeacherLesson,
  useTeacherLibrary,
  useUpdateLesson,
  useUpdateSection,
  useUploadLessonArtifact,
} from "./use-teacher-library";
import { latestArtifacts, usePublishLesson } from "./use-lesson-publication";
import styles from "./teacher-library.module.css";
import { useMaterialsNavigation } from "./use-materials-navigation";
import LibraryDeleteAction from './LibraryDeleteAction';
import LibraryOrderHandle from './LibraryOrderHandle';
import { useLibraryDrag, useLibraryOrder } from './use-library-order';
import type { LibraryOrderScope } from './library-order';

const gradeTabs: Array<{ code: GradeBand; label: string; number: string }> = [
  { code: "grade_7", number: "7", label: "7 класс" },
  { code: "grade_8", number: "8", label: "8 класс" },
  { code: "grade_9", number: "9", label: "9 класс" },
  { code: "grade_10_11", number: "10–11", label: "10–11 классы" },
];

const formatLabels: Array<{ key: keyof LibrarySection["lessons"][number]["formats"]; label: string }> = [
  { key: "pdf", label: "PDF" },
  { key: "interactive", label: "Интерактив" },
  { key: "tasks", label: "Задачи" },
];

const lessonCount = (count: number) => {
  const lastTwo = count % 100;
  const last = count % 10;
  const noun = lastTwo >= 11 && lastTwo <= 14 ? "занятий" : last === 1 ? "занятие" : last >= 2 && last <= 4 ? "занятия" : "занятий";
  return `${count} ${noun}`;
};

function useTitleForm() {
  const [form, setForm] = useState({ title: "", editing: false });
  const edit = (title = form.title) => setForm({ title, editing: true });
  const cancel = () => setForm((current) => ({ ...current, editing: false }));
  const saved = (submitted: string) => setForm((current) =>
    current.title.trim() === submitted ? { title: "", editing: false } : current,
  );
  return { ...form, edit, cancel, saved };
}

function NewLessonForm({ sectionId, catalogError }: { sectionId: string; catalogError: boolean }) {
  const { title, edit, saved } = useTitleForm();
  const createLesson = useCreateLesson();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedTitle = title.trim();
    if (catalogError || !normalizedTitle) return;
    createLesson.submit({ sectionId, title: normalizedTitle }, () => saved(normalizedTitle));
  };

  return (
    <form className={styles.lessonForm} onSubmit={submit}>
      <Plus aria-hidden="true" size={17} strokeWidth={1.8} />
      <label className={styles.visuallyHidden} htmlFor={`lesson-${sectionId}`}>
        Название нового занятия
      </label>
      <input
        id={`lesson-${sectionId}`}
        value={title}
        onChange={(event) => edit(event.target.value)}
        placeholder="Добавить занятие"
        maxLength={200}
      />
      <button disabled={catalogError || createLesson.isPending || title.trim().length === 0} type="submit">
        {createLesson.isPending ? "Добавляем…" : "Добавить"}
      </button>
      {createLesson.isError ? (
        <span className={styles.formError} role="alert">
          {createLesson.uncertain ? "Ответ не получен. Проверьте список занятий перед повтором." : "Не удалось добавить занятие."}
        </span>
      ) : null}
      {createLesson.dialog}
    </form>
  );
}

function SectionTitle({ section }: { section: LibrarySection }) {
  const updateSection = useUpdateSection();
  const { editing, title, edit, cancel, saved } = useTitleForm();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = title.trim();
    if (!normalized) return;
    updateSection.mutate(
      { sectionId: section.id, title: normalized },
      { onSuccess: () => saved(normalized) },
    );
  };

  if (editing) {
    return (
      <form onSubmit={submit} onClick={(event) => event.stopPropagation()}>
        <div className={styles.inlineEdit}>
          <input
            aria-label="Название раздела"
            autoFocus
            maxLength={160}
            onChange={(event) => edit(event.target.value)}
            value={title}
          />
          <button disabled={updateSection.isPending || !title.trim()} type="submit">Сохранить</button>
          <button className={styles.cancelButton} onClick={cancel} type="button">Отмена</button>
        </div>
        {updateSection.isError && <p className={styles.formError} role="alert">Не удалось сохранить название раздела.</p>}
      </form>
    );
  }

  return (
    <div className={styles.sectionTitleLine}>
      <h2 title={section.title}>{section.title}</h2>
      <button
        aria-label={`Переименовать раздел «${section.title}»`}
        className={styles.iconButton}
        onClick={(event) => {
          event.stopPropagation();
          if (updateSection.isError) updateSection.reset();
          edit(section.title);
        }}
        type="button"
      >
        <Pencil aria-hidden="true" size={16} strokeWidth={1.7} />
      </button>
    </div>
  );
}

type SectionBlockProps = {
  catalogError: boolean;
  section: LibrarySection;
  open: boolean;
  selectedLessonId: string | null;
  onToggle: () => void;
  onSelectLesson: (lessonId: string) => void;
  gradeBand: GradeBand;
  index: number;
  sectionIds: string[];
  pending: boolean;
  drag: ReturnType<typeof useLibraryDrag>;
  onMove: (scope: LibraryOrderScope, id: string, position: number) => void;
};

function SectionBlock({ section, open, catalogError, selectedLessonId, onToggle, onSelectLesson, gradeBand, index, sectionIds, pending, drag, onMove }: SectionBlockProps) {
  const publishSection = usePublishSection();
  const sectionScope: LibraryOrderScope = { kind: 'sections', gradeBand };
  const lessonScope: LibraryOrderScope = { kind: 'lessons', sectionId: section.id };

  return (
    <section className={styles.section} data-order-drop={drag.edge(sectionScope, index)}
      onDragOver={(event) => drag.over(event, sectionScope, index)} onDrop={(event) => drag.drop(event, sectionScope, sectionIds, index)}>
      <div className={styles.sectionHeading} data-library-order-header>
        <LibraryOrderHandle label={`раздел «${section.title}»`} index={index} count={sectionIds.length} disabled={pending}
          onMove={(to) => onMove(sectionScope, section.id, to)} onDragStart={(event) => drag.start(event, sectionScope, section.id)} onDragEnd={drag.end} />
        <button
          aria-expanded={open}
          aria-label={`${open ? "Свернуть" : "Развернуть"} раздел «${section.title}»`}
          className={styles.sectionToggle}
          onClick={onToggle}
          type="button"
        >
          {open ? <ChevronDown aria-hidden="true" size={20} /> : <ChevronRight aria-hidden="true" size={20} />}
        </button>
        <SectionTitle section={section} />
        <span className={styles.sectionMeta}>
          {section.status === "published" ? (
            <span className={styles.published} title="Опубликован">
              <CircleCheck size={16} aria-hidden="true" />
              <span>Опубликован</span>
            </span>
          ) : "Черновик"}
          <span>{lessonCount(section.lessons.length)}</span>
        </span>
        {section.status === "draft" ? (
          <button
            className={styles.textAction}
            disabled={publishSection.isPending}
            onClick={() => publishSection.mutate(section.id)}
            type="button"
          >
            Опубликовать
          </button>
        ) : null}
        <LibraryDeleteAction icon target={{ kind: 'section', section, id: section.id, expectedIds: section.lessons.map((lesson) => lesson.id) }} title={section.title} />
      </div>
      {publishSection.isError && <p className={styles.formError} role="alert">Не удалось опубликовать раздел.</p>}

      {open ? (
        <div className={styles.sectionBody}>
          <ol className={styles.lessons} aria-label={`Занятия раздела «${section.title}»`}>
            {section.lessons.map((lesson, index) => (
              <li key={lesson.id} className={lesson.id === selectedLessonId ? styles.selectedLesson : undefined} data-library-order-header data-order-drop={drag.edge(lessonScope, index)}
                onDragOver={(event) => drag.over(event, lessonScope, index)} onDrop={(event) => drag.drop(event, lessonScope, section.lessons.map((item) => item.id), index)}>
                <LibraryOrderHandle label={`занятие «${lesson.title}»`} index={index} count={section.lessons.length} disabled={pending}
                  onMove={(to) => onMove(lessonScope, lesson.id, to)} onDragStart={(event) => drag.start(event, lessonScope, lesson.id)} onDragEnd={drag.end} />
                <button data-lesson-id={lesson.id} className={styles.lessonSelect} onClick={() => onSelectLesson(lesson.id)} type="button">
                  <span className={styles.number}>{index + 1}</span>
                  <span className={styles.lessonTitle}>{lesson.title}</span>
                  <span className={styles.formatColumns}>
                    {formatLabels.map((format) => (
                      <span className={styles.formatSlot} key={format.key}>
                        {lesson.formats[format.key] ? format.label : ""}
                      </span>
                    ))}
                  </span>
                  <span className={styles.lessonStatus}>
                    {lesson.status === "published" ? "Опубликовано" : "Черновик"}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <NewLessonForm sectionId={section.id} catalogError={catalogError} />
        </div>
      ) : null}
    </section>
  );
}

type ArtifactSlotProps = {
  artifact?: LessonArtifact;
  publishing: boolean;
  lessonId: string;
  type: LessonArtifactType;
  title: string;
  versions?: LessonArtifact[];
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

function ArtifactSlot({ artifact, lessonId, type, title, publishing, versions = [] }: ArtifactSlotProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadArtifact = useUploadLessonArtifact(lessonId);
  const busy = publishing || uploadArtifact.isPending;
  const view = useArtifactOpen(artifact);
  const isInteractive = type === "interactive";
  const uploadError = uploadMessage(uploadArtifact.error, isInteractive);

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    uploadArtifact.mutate({ lessonId, type, file });
    event.target.value = "";
  };

  return (
    <section className={styles.artifactSlot}>
      <h3>{title}</h3>
      {artifact ? (
        <div className={styles.artifactFile}>
          {isInteractive ? (
            <FileArchive aria-hidden="true" size={32} strokeWidth={1.5} />
          ) : (
            <FileText aria-hidden="true" size={32} strokeWidth={1.5} />
          )}
          <div>
            <strong>{artifact.filename}</strong>
            <span>Версия {artifact.version}{artifact.status === "draft" ? " · черновик" : ""}</span>
          </div>
        </div>
      ) : (
        <div className={styles.artifactEmpty}>
          <Upload aria-hidden="true" size={25} strokeWidth={1.5} />
          <span>{isInteractive ? "Интерактивная лекция не добавлена" : "PDF-файл не добавлен"}</span>
        </div>
      )}
      {isInteractive ? <p className={styles.artifactNote}>Загрузите пакет лекции, проверьте предпросмотр и опубликуйте занятие.</p> : null}
      <div className={styles.artifactActions}>
        <input
          accept={isInteractive ? ".zip,application/zip,application/x-zip-compressed" : ".pdf,application/pdf"}
          aria-label={`${title}: выберите файл`}
          className={styles.visuallyHidden}
          disabled={busy}
          onChange={upload}
          ref={inputRef}
          type="file"
        />
        <button disabled={busy} onClick={() => inputRef.current?.click()} type="button">
          {uploadArtifact.isPending ? "Загружаем…" : artifact ? "Заменить" : isInteractive ? "Загрузить пакет" : "Загрузить PDF"}
        </button>
        {artifact && isInteractive ? <Link className={styles.previewLink} href={`/teacher/materials/interactive/${artifact.id}`}>Предпросмотр</Link> : null}
        {artifact ? <button disabled={view.opening} onClick={() => void view.open()} type="button">{view.label}</button> : null}
        {artifact && type !== 'interactive' && <LibraryDeleteAction disabled={busy} target={{ kind: type, id: lessonId, expectedIds: versions.filter((file) => file.type === type).map((file) => file.id) }} title={artifact.filename} />}
      </div>
      {view.error && <p className={styles.formError} role="alert">{view.error} Попробуйте ещё раз.</p>}
      {uploadError && <p className={styles.formError} role="alert">{uploadError}</p>}
    </section>
  );
}

function LessonInspector({ lessonId, sectionStatus }: { lessonId: string | null; sectionStatus: LibrarySection["status"] | null }) {
  const query = useTeacherLesson(lessonId);
  const updateLesson = useUpdateLesson();
  const publishLesson = usePublishLesson(query.data);
  const { editing, title, edit, cancel, saved } = useTitleForm();

  if (!lessonId) {
    return <aside className={styles.inspectorEmpty}>Выберите занятие, чтобы добавить материалы.</aside>;
  }
  if (query.isPending) return <aside className={styles.inspectorEmpty}>Загружаем занятие…</aside>;
  const readError = <div className={styles.state} role="alert">
    <span>{query.data ? "Не удалось обновить занятие." : "Не удалось загрузить занятие."}</span>
    <button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>Повторить</button>
  </div>;
  if (!query.data) return <aside className={styles.inspectorEmpty}>{readError}</aside>;

  const latest = latestArtifacts(query.data.artifacts);
  const hasDraft = query.data.status === "draft" || Object.values(latest).some((artifact) => artifact.status === "draft");

  const saveTitle = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = title.trim();
    if (!normalized) return;
    updateLesson.mutate(
      { lessonId, title: normalized },
      { onSuccess: () => saved(normalized) },
    );
  };

  return (
    <aside className={styles.inspector}>
      <div className={styles.inspectorHeader}>
        {editing ? (
          <form className={styles.inspectorTitleEdit} onSubmit={saveTitle}>
            <input aria-label="Название занятия" autoFocus maxLength={200} onChange={(event) => edit(event.target.value)} value={title} />
            <button disabled={updateLesson.isPending || !title.trim()} type="submit">Сохранить</button>
            <button className={styles.cancelButton} onClick={cancel} type="button">Отмена</button>
            {updateLesson.isError && <p className={styles.formError} role="alert">Не удалось сохранить название занятия.</p>}
          </form>
        ) : (
          <div className={styles.inspectorTitle}>
            <h2>{query.data.title}</h2>
            <button
              aria-label="Переименовать занятие"
              className={styles.iconButton}
              onClick={() => {
                if (updateLesson.isError) updateLesson.reset();
                edit(query.data.title);
              }}
              type="button"
            >
              <Pencil aria-hidden="true" size={17} strokeWidth={1.7} />
            </button>
          </div>
        )}
        <div className={styles.inspectorState}>
          <span>{query.data.status === "published" ? "Опубликовано" : "Черновик"}</span>
          {hasDraft ? (
            <button
              disabled={publishLesson.isPending || publishLesson.uploading || sectionStatus !== "published"}
              onClick={() => publishLesson.publish(lessonId)}
              title={sectionStatus === "draft" ? "Сначала опубликуйте раздел" : undefined}
              type="button"
            >
              {publishLesson.isPending ? "Публикуем…" : "Опубликовать"}
            </button>
          ) : null}
        </div>
      </div>
      {query.isError && readError}
      {publishLesson.error && <p className={styles.formError} role="alert">{publishLesson.error}</p>}

      <ArtifactSlot publishing={publishLesson.isPending} artifact={latest.pdf} lessonId={lessonId} title="Конспект PDF" type="pdf" versions={query.data.artifacts} />
      <ArtifactSlot publishing={publishLesson.isPending} artifact={latest.interactive} lessonId={lessonId} title="Интерактивная лекция" type="interactive" />
      <ArtifactSlot publishing={publishLesson.isPending} artifact={latest.tasks_pdf} lessonId={lessonId} title="Задачи PDF" type="tasks_pdf" versions={query.data.artifacts} />
      <div className={styles.deleteLesson}><LibraryDeleteAction disabled={publishLesson.isPending} target={{ kind: 'lesson', id: lessonId, expectedIds: query.data.artifacts.map((file) => file.id) }} title={query.data.title} /></div>
    </aside>
  );
}

type NewSectionProps = {
  form: ReturnType<typeof useTitleForm>;
  grade: GradeBand;
  catalogError: boolean;
  onCreated: (id: string) => void;
};

function NewSectionForm({ form, grade, catalogError, onCreated }: NewSectionProps) {
  const createSection = useCreateSection();
  if (!form.editing) return null;
  const submitSection = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedTitle = form.title.trim();
    if (catalogError || !normalizedTitle) return;
    createSection.submit({ gradeBand: grade, title: normalizedTitle }, (section) => {
      form.saved(normalizedTitle);
      onCreated(section.id);
    });
  };

  return (
    <form className={styles.sectionForm} onSubmit={submitSection}>
      <label htmlFor="section-title">Название раздела</label>
      <input
        autoFocus
        id="section-title"
        maxLength={160}
        onChange={(event) => form.edit(event.target.value)}
        placeholder="Например, Механика"
        value={form.title}
      />
      <button disabled={catalogError || createSection.isPending || !form.title.trim()} type="submit">
        {createSection.isPending ? "Создаём…" : "Создать"}
      </button>
      <button className={styles.cancelButton} onClick={form.cancel} type="button">Отмена</button>
      {createSection.isError && <span className={styles.formError} role="alert">
        {createSection.uncertain ? "Ответ не получен. Проверьте список разделов перед повтором." : "Не удалось создать раздел."}
      </span>}
      {createSection.dialog}
    </form>
  );
}

function useMaterialSelection(library: TeacherLibrary | undefined, navigation: ReturnType<typeof useMaterialsNavigation>) {
  const { grade: selectedGrade, lesson: selectedLessonId, section: expandedSectionId } = navigation.current;
  const activeGrade = library?.gradeBands.find((band) => band.code === selectedGrade);
  const allLessons = useMemo(
    () => activeGrade?.sections.flatMap((section) => section.lessons) ?? [],
    [activeGrade],
  );
  const resolvedLessonId = allLessons.some((lesson) => lesson.id === selectedLessonId)
    ? selectedLessonId
    : (allLessons[0]?.id ?? null);
  const selectedSection = activeGrade?.sections.find((section) =>
    section.lessons.some((lesson) => lesson.id === resolvedLessonId),
  );
  const resolvedExpandedSectionId = expandedSectionId === "none" ? null : expandedSectionId && activeGrade?.sections.some((section) => section.id === expandedSectionId)
    ? expandedSectionId
    : (selectedSection?.id ?? activeGrade?.sections[0]?.id ?? null);
  const inspectorId = navigation.detail && resolvedLessonId !== selectedLessonId ? null : resolvedLessonId;
  return { activeGrade, resolvedLessonId, selectedSection, resolvedExpandedSectionId, inspectorId };
}

export default function TeacherMaterialsScreen() {
  const library = useTeacherLibrary();
  const order = useLibraryOrder(library.data);
  const navigation = useMaterialsNavigation(Boolean(library.data));
  const { grade: selectedGrade, lesson: selectedLessonId } = navigation.current;
  const gradeNav = useTeacherNavigation(selectedGrade, 'local');
  const sectionForm = useTitleForm();

  const { activeGrade, resolvedLessonId, selectedSection, resolvedExpandedSectionId, inspectorId } =
    useMaterialSelection(order.library, navigation);
  const { detail, back } = navigation;
  useEffect(() => {
    if (detail && library.data && resolvedLessonId !== selectedLessonId) back();
  }, [detail, library.data, resolvedLessonId, selectedLessonId, back]);

  const move = (scope: LibraryOrderScope, id: string, position: number) => {
    if (order.move(scope, id, position)) {
      navigation.update({ lesson: resolvedLessonId, section: resolvedExpandedSectionId ?? 'none' });
    }
  };
  const drag = useLibraryDrag(move);

  return (
    <div className={styles.page} data-mobile-detail={detail || undefined}>
      <TeacherChrome active="materials" />
      <div className={styles.catalogTools}>
        <nav ref={gradeNav} aria-label="Классы" className={styles.gradeNav}>
          {gradeTabs.map((grade) => (
            <button
              aria-current={selectedGrade === grade.code ? "page" : undefined}
              aria-label={grade.label}
              key={grade.code}
              onClick={() => {
                if (selectedGrade !== grade.code) navigation.update({ grade: grade.code, lesson: null, section: null });
              }}
              type="button"
            >
              {grade.number}<span aria-hidden="true" />
            </button>
          ))}
        </nav>
        <button className={styles.primaryButton} onClick={() => sectionForm.edit()} type="button">
          <Plus size={16} aria-hidden="true" />Добавить раздел
        </button>
      </div>

      <main className={styles.workspace}>
        <div ref={navigation.catalog} className={styles.catalogPane} onKeyDown={(event) => { if (event.key === 'Escape') drag.end(); }}>
          <h1 className={styles.catalogTitle} tabIndex={-1}>Материалы</h1>
          <p className={styles.visuallyHidden} id="library-order-help">Перетащите раздел или занятие за ручку слева. Нажмите на ручку для меню; с клавиатуры — стрелки ↑ ↓.</p>
          <div className={styles.orderInfo}>
            <span role="status" aria-live="polite">{order.message}</span>
          </div>
          {order.error ? <p className={styles.orderError} role="alert">{order.error}</p> : null}

          <NewSectionForm form={sectionForm} grade={selectedGrade} catalogError={library.isError}
            onCreated={(id) => navigation.update({ section: id })} />

          {library.isPending ? <div className={styles.state}>Загружаем материалы…</div> : null}
          {library.isError ? (
            <div className={styles.state} role="alert">
              <span>Не удалось загрузить материалы.</span>
              <button onClick={() => void library.refetch()} type="button">Повторить</button>
            </div>
          ) : null}
          {activeGrade ? (
            activeGrade.sections.length === 0 ? (
              <div className={styles.emptyState}>
                <h2>В этом классе пока нет разделов</h2>
                <button onClick={() => sectionForm.edit()} type="button">Добавить первый раздел</button>
              </div>
            ) : (
              <div className={styles.sections}>
                {activeGrade.sections.map((section, index) => (
                  <SectionBlock
                    key={section.id}
                    catalogError={library.isError}
                    gradeBand={selectedGrade}
                    index={index}
                    sectionIds={activeGrade.sections.map((item) => item.id)}
                    pending={order.pending}
                    drag={drag}
                    onMove={move}
                    onSelectLesson={(lessonId) => navigation.select(section.id, lessonId)}
                    onToggle={() => navigation.update({ section: resolvedExpandedSectionId === section.id ? "none" : section.id })}
                    open={resolvedExpandedSectionId === section.id}
                    section={section}
                    selectedLessonId={resolvedLessonId}
                  />
                ))}
              </div>
            )
          ) : null}
        </div>
        <div className={styles.lessonPane} onKeyDown={event => {
          if (detail && event.key === 'Escape' && !event.defaultPrevented && event.target instanceof Element && !event.target.closest('[role="dialog"], [role="menu"], form')) back();
        }}>
          {detail && <button ref={navigation.backButton} type="button" className={styles.mobileBack}
            aria-label="К списку занятий" title="К списку занятий" onClick={back}><ArrowLeft size={18} aria-hidden="true" /></button>}
          {(!navigation.mobile || detail) && <LessonInspector key={inspectorId} lessonId={inspectorId} sectionStatus={selectedSection?.status ?? null} />}
        </div>
      </main>
    </div>
  );
}
