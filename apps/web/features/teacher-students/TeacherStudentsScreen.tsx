"use client";

import { useStudentFormFocus } from './use-student-form-focus';
import { useWriteAction } from '@/lib/api/write-owner';
import { useRef, useState } from "react";
import { useBulkDelete } from '@/features/teacher-bulk-actions/use-bulk-delete';
import { SelectionCheckbox } from '@/features/teacher-bulk-actions/BulkActionBar';
import { teacherStudentsQueryKeys } from '@/lib/query/keys';
import { ApiError } from '@/lib/api/client';
import { isWriteUnconfirmed } from '@/lib/api/write-outcome';
import { leavePrompts, useCredentialNavigation, type AccessPhase } from './use-credential-navigation';
import { teacherStudentsApi } from './teacher-students.api';
import { MoreHorizontal } from "lucide-react";
import type { GradeBand, SchoolClass, StudentCredential, TeacherStudent } from "@continuum/shared";
import TeacherChrome from '@/features/teacher-shell/TeacherChrome';
import { useSchoolClasses, useSetStudentAccess, useSetStudentActive, useSetStudentClass, useTeacherStudents, useUpdateSchoolClass, useResetStudentPassword, useDeleteSchoolClass } from "./use-teacher-students";
import BloomActionMenu from '@/components/ui/BloomActionMenu';
import { SchoolClassWizard } from "./SchoolClassWizard";
import StudentCredentials from "./StudentCredentials";
import SingleStudentForm from "./SingleStudentForm";
import StudentSelect from "./StudentSelect";
import DeleteClassPanel from "./DeleteClassPanel";
import StudentNamesForm from "./StudentNamesForm";
import styles from "./teacher-students.module.css";
import ui from "./school-classes.module.css";
import { useConfirmation } from '@/components/ui/useConfirmation';
import SearchField from '@/components/ui/SearchField';

const grades: Array<{ code: GradeBand; short: string; label: string }> = [
  { code: "grade_7", short: "7", label: "7 класс" },
  { code: "grade_8", short: "8", label: "8 класс" },
  { code: "grade_9", short: "9", label: "9 класс" },
  { code: "grade_10_11", short: "10–11", label: "10–11 класс" },
];

type StudentRowsProps = {
  students: TeacherStudent[]; busy: boolean; classes?: SchoolClass[];
  selection?: { ids: Set<string>; toggle: (id: string) => void; canSelect: (id: string) => boolean };
  onSetActive: (student: TeacherStudent) => void;
  onSetAccess: (student: TeacherStudent, gradeBand: GradeBand, enabled: boolean) => void;
  onSetClass?: (student: TeacherStudent, classId: string | null) => void;
  onResetPassword?: (student: TeacherStudent, returnFocus?: () => void) => void;
  onDelete?: (student: TeacherStudent, returnFocus?: () => void) => void;
};
function StudentActions({ student, busy, onSetActive, onSetClass, onResetPassword, onDelete }: Pick<StudentRowsProps, 'busy' | 'onSetActive' | 'onSetClass' | 'onResetPassword' | 'onDelete'> & { student: TeacherStudent }) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <div className={styles.rowActions}><BloomActionMenu triggerRef={trigger} width={218}
    button={{ disabled: busy, 'aria-label': `Действия: ${student.name}` }} actions={[
      { label: 'Изменить данные', run: () => setEditing(true) },
      ...(onResetPassword ? [{ label: 'Сбросить пароль', run: () => onResetPassword(student, () => trigger.current?.focus()) }] : []),
      ...(onSetClass && student.classId ? [{ label: 'Убрать из класса', run: () => onSetClass(student, null) }] : []),
      { label: student.isActive ? 'Отключить' : 'Активировать', run: () => onSetActive(student) },
      ...(onDelete ? [{ label: 'Удалить ученика', danger: true, run: () => onDelete(student, () => trigger.current?.focus()) }] : []),
    ]}><MoreHorizontal size={19} aria-hidden="true" /></BloomActionMenu>{editing && <StudentNamesForm student={student} onClose={() => setEditing(false)} returnFocus={() => trigger.current?.focus()} />}</div>;
}
export function StudentRows({ students, busy, classes = [], selection, onSetActive, onSetAccess, onSetClass, onResetPassword, onDelete }: StudentRowsProps) {
  if (!students.length) return <p className={styles.empty}>Ученики не найдены. Добавьте ученика или измените фильтр.</p>;
  return <ol className={styles.students}>{students.map((student, index) => <li key={student.id}>
    <span className={styles.number}>{selection ? <SelectionCheckbox label={`Выбрать ученика: ${student.name}`} checked={selection.ids.has(student.id)} disabled={busy || !selection.canSelect(student.id)} onChange={() => selection.toggle(student.id)} /> : index + 1}</span>
    <div className={styles.identity}><strong>{student.lastName && student.firstName ? [student.lastName, student.firstName, student.middleName].filter(Boolean).join(" ") : student.name}</strong><span>{student.login}{!student.isActive && " · Отключён"}</span></div>
    {onSetClass && <StudentSelect aria-label={`Класс: ${student.name}`} disabled={busy} value={student.classId ?? ""} onChange={(event) => onSetClass(student, event.target.value || null)}>
      <option value="">Без класса</option>{classes.filter((item) => !item.isArchived || item.id === student.classId).map((item) => <option key={item.id} value={item.id}>{item.title} · {item.academicYear}{item.isArchived ? " · Архив" : ""}</option>)}
    </StudentSelect>}
    <div aria-label={`Доступ к материалам: ${student.name}`} className={styles.grades}>{grades.map((grade) => {
      const enabled = student.gradeBands.includes(grade.code);
      return <button aria-label={`${grade.label}: ${enabled ? "доступ выдан" : "доступ закрыт"}`} aria-pressed={enabled} disabled={busy} key={grade.code} onClick={() => onSetAccess(student, grade.code, !enabled)} type="button">{grade.short}</button>;
    })}</div>
    <StudentActions student={student} busy={busy} onSetActive={onSetActive} onSetClass={onSetClass} onResetPassword={onResetPassword} onDelete={onDelete} />
  </li>)}</ol>;
}

function useClassRoster() {
  const students = useTeacherStudents();
  const classes = useSchoolClasses();
  async function readRoster(classId: string) {
    const [freshClasses, freshStudents] = await Promise.all([
      classes.refetch({ throwOnError: true }), students.refetch({ throwOnError: true }),
    ]);
    return { schoolClass: freshClasses.data?.classes.find((item) => item.id === classId), students: freshStudents.data?.students };
  }
  return {
    students: students.data?.students,
    classes: classes.data?.classes,
    pending: students.isPending || classes.isPending,
    failed: students.isError || classes.isError,
    retry: () => { void students.refetch(); void classes.refetch(); },
    readRoster,
  };
}

function usePasswordReset() {
  const reset = useResetStudentPassword();
  const uncertain = useRef(new Map<string, string>());
  const [credential, setCredential] = useState<StudentCredential | null>(null);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<AccessPhase>('idle');
  function clear() {
    setCredential(null);
    setPhase(uncertain.current.size ? 'resetUnknown' : 'idle');
  }
  async function run(student: TeacherStudent) {
    const requestId = uncertain.current.get(student.id) ?? crypto.randomUUID();
    setError("");
    setPhase('blocked');
    try {
      const result = await reset.mutateAsync({ studentId: student.id, requestId });
      uncertain.current.delete(student.id);
      if (result.credential) {
        setCredential(result.credential);
        setPhase('password');
      } else {
        clear();
        setError("Пароль уже сброшен. Если не сохранили его, сбросьте ещё раз.");
      }
    } catch (reason) {
      if (isWriteUnconfirmed(reason)) uncertain.current.set(student.id, requestId);
      clear();
      throw reason;
    } finally { reset.reset(); }
  }
  const message = phase === 'resetUnknown' ? leavePrompts.resetUnknown.description : error;
  return { credential, phase, error: message, run, clear, isPending: reset.isPending };
}

function useRosterActions() {
  const setActive = useSetStudentActive();
  const setAccess = useSetStudentAccess();
  const setClass = useSetStudentClass();
  const updateClass = useUpdateSchoolClass();
  const reset = usePasswordReset();
  const deleteClass = useDeleteSchoolClass();
  const pending = setActive.isPending || setAccess.isPending || setClass.isPending || updateClass.isPending || reset.isPending || deleteClass.isPending;
  const conflict = deleteClass.error instanceof ApiError && deleteClass.error.code === "CLASS_ROSTER_CHANGED";
  const error = setActive.error || setAccess.error || setClass.error || updateClass.error || (!conflict && deleteClass.error);
  return { setActive, setAccess, setClass, updateClass, reset, deleteClass, pending, conflict, error };
}

function filterRoster(catalog: ReturnType<typeof useClassRoster>, classFilter: string, search: string) {
  const schoolClasses = catalog.classes ?? [];
  const selected = schoolClasses.find((item) => item.id === classFilter);
  const filter = selected?.id ?? (classFilter === "none" ? "none" : "all");
  const query = search.toLocaleLowerCase("ru");
  const roster = (catalog.students ?? []).filter((student) =>
    (filter === "all" || (filter === "none" ? !student.classId : student.classId === filter)) &&
    `${student.name} ${student.login}`.toLocaleLowerCase("ru").includes(query));
  const initialClassId = selected && !selected.isArchived ? selected.id : "new";
  return { schoolClasses, selected, filter, roster, initialClassId };
}

function ClassFilter({ schoolClasses, value, onChange }: {
  schoolClasses: SchoolClass[];
  value: string;
  onChange: (value: string) => void;
}) {
  const currentClasses = schoolClasses.filter((item) => !item.isArchived);
  const archivedClasses = schoolClasses.filter((item) => item.isArchived);
  return <label>Класс<StudentSelect value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="all">Все ученики</option><option value="none">Без класса</option>
    {currentClasses.length > 0 && <optgroup label="Текущие классы">
      {currentClasses.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.academicYear}–{item.academicYear + 1}</option>)}
    </optgroup>}
    {archivedClasses.length > 0 && <optgroup label="Архивные классы">
      {archivedClasses.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.academicYear}–{item.academicYear + 1} · Архив</option>)}
    </optgroup>}
  </StudentSelect></label>;
}

export default function TeacherStudentsScreen() {
  const removeManyRequest = useWriteAction(teacherStudentsApi.removeMany);
  const restoreManyRequest = useWriteAction(teacherStudentsApi.restoreMany);
  const confirmation = useConfirmation();
  const catalog = useClassRoster();
  const { setActive, setAccess, setClass, updateClass, reset, deleteClass, pending, conflict, error } = useRosterActions();
  const [classFilter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"list" | "single" | "bulk">("list");
  const focus = useStudentFormFocus(mode);
  const [editingClass, setEditingClass] = useState(false);
  const [deletingClass, setDeletingClass] = useState(false);
  const rosterHeading = useRef<HTMLHeadingElement>(null);
  const [wizardPhase, setWizardPhase] = useState<AccessPhase>('idle');
  const navigation = useCredentialNavigation(wizardPhase, reset.phase, Boolean(confirmation.dialog), () => {
    setMode('list');
    setWizardPhase('idle');
    reset.clear();
  });
  const { schoolClasses, selected, filter, roster, initialClassId } = filterRoster(catalog, classFilter, search);

  const bulk = useBulkDelete({ scope: JSON.stringify([filter, search]), items: roster, queryKey: teacherStudentsQueryKeys.all(), label: student => student.name,
    title: 'Удалить выбранных учеников?', description: 'Ученики не смогут войти. Их данные сохранятся. Удаление можно отменить.',
    remove: items => removeManyRequest({ items: items.map(student => ({ id: student.id, expectedRevision: student.lifecycleRevision ?? 1 })) }),
    restore: receipt => restoreManyRequest(receipt),
  });
  const busy = pending || bulk.busy;

  function changeFilter(value: string) { setFilter(value); setEditingClass(false); setDeletingClass(false); }

  return <div className={styles.page} onClickCapture={navigation.onClickCapture}>
    <TeacherChrome active="students" beforeLogout={navigation.beforeLogout} />
    <main ref={focus.main} className={styles.main}>
      {mode === "bulk" ? <SchoolClassWizard classes={schoolClasses} initialClassId={initialClassId} onPhaseChange={setWizardPhase}
        onClose={(id) => { setWizardPhase('idle'); setMode("list"); if (id) changeFilter(id); }} /> : reset.credential ?
        <StudentCredentials credentials={[reset.credential]} classTitle={selected?.title ?? "Ученик"} onDone={() => confirmation.ask(leavePrompts.password, reset.clear)} /> : mode === "single" ?
        <SingleStudentForm onClose={() => setMode("list")} /> : <div className={ui.workspace}>
        <h1 className={styles.title}>Ученики и доступы</h1>
        <div className={ui.filters}>
          <ClassFilter schoolClasses={schoolClasses} value={filter} onChange={changeFilter} />
          <label>Поиск<SearchField label="Поиск" placeholder="ФИО или логин" value={search} onValueChange={setSearch} /></label>
          <div className={ui.actions}>
            <button ref={focus.single} className={ui.secondary} onClick={() => setMode("single")}>Добавить ученика</button>
            <button ref={focus.bulk} className={ui.primary} disabled={!catalog.classes} onClick={() => setMode("bulk")}>Добавить списком</button>
          </div>
        </div>
        {selected && <div className={ui.classHeading}><div><h2>{selected.title}{selected.isArchived ? " · Архив" : ""}</h2><p>{selected.grade} класс · {selected.academicYear}–{selected.academicYear + 1} · Учеников: {selected.studentCount}</p></div><div className={ui.actions}>
          <button className={ui.back} onClick={() => setEditingClass(!editingClass)}>{editingClass ? "Отменить" : "Изменить класс"}</button>
          <button className={ui.back} disabled={busy} onClick={() => { if (selected.isArchived) updateClass.mutate({ id: selected.id, input: { isArchived: false } }); else confirmation.ask({ title: 'Архивировать класс?', description: `В архивный класс «${selected.title}» нельзя добавлять учеников. Все доступы сохранятся.`, confirmText: 'В архив' }, () => updateClass.mutateAsync({ id: selected.id, input: { isArchived: true } })); }}>{selected.isArchived ? "Восстановить" : "В архив"}</button>
          <button className={ui.dangerLink} disabled={busy || !catalog.students} onClick={() => { deleteClass.reset(); setDeletingClass(!deletingClass); setEditingClass(false); }}>Удалить класс</button>
        </div></div>}
        {deletingClass && selected && <DeleteClassPanel key={selected.id} schoolClass={selected} students={catalog.students} busy={busy} conflict={conflict}
          readRoster={() => catalog.readRoster(selected.id)}
          onCancel={(reviewRoster) => {
            setDeletingClass(false);
            if (reviewRoster) {
              setSearch("");
              rosterHeading.current?.focus();
            }
          }}
          onConfirm={(input) => deleteClass.mutate({ id: selected.id, ...input }, { onSuccess: () => changeFilter("all") })} />}
        {editingClass && selected && <form key={selected.id} className={ui.toolbar} onSubmit={(event) => {
          event.preventDefault(); const form = new FormData(event.currentTarget);
          updateClass.mutate({ id: selected.id, input: { title: String(form.get("title")).trim(), grade: Number(form.get("grade")), academicYear: Number(form.get("year")) } }, { onSuccess: () => setEditingClass(false) });
        }}><label>Название<input name="title" defaultValue={selected.title} maxLength={40} required /></label><label>Параллель<StudentSelect name="grade" defaultValue={selected.grade}>{[7, 8, 9, 10, 11].map((value) => <option key={value} value={value}>{value} класс</option>)}</StudentSelect></label><label>Начало учебного года<input name="year" type="number" min={2020} max={2100} defaultValue={selected.academicYear} required /></label><button className={ui.primary} disabled={busy}>Сохранить</button></form>}
        {bulk.notices}
        {error && <p className={ui.error} role="alert">{error.message}</p>}{reset.error && <p className={ui.error} role="alert">{reset.error}</p>}
        {catalog.pending ? <p className={styles.empty}>Загружаем учеников и классы…</p> : catalog.failed ? <div className={ui.notice} role="alert">Не удалось загрузить данные. <button className={ui.back} onClick={catalog.retry}>Повторить</button></div> : <section className={styles.roster}>
          <h2 className={styles.title} ref={rosterHeading} tabIndex={-1}>Ученики</h2>
          <div className={styles.rosterHeading}>{bulk.bar}<span>Всего: {roster.length}</span></div>
          <StudentRows selection={bulk} students={roster} classes={schoolClasses} busy={busy} onDelete={(student, returnFocus) => bulk.ask([student], returnFocus)} onSetClass={(student, classId) => setClass.mutate({ studentId: student.id, classId })} onResetPassword={(student, returnFocus) => confirmation.ask({ title: 'Сбросить пароль?', description: `${student.name} выйдет из аккаунта на всех устройствах. Передайте ученику новый пароль.`, confirmText: 'Сбросить пароль', destructive: true, returnFocus }, () => reset.run(student))} onSetActive={(student) => setActive.mutate({ studentId: student.id, input: { isActive: !student.isActive } })} onSetAccess={(student, gradeBand, enabled) => setAccess.mutate({ studentId: student.id, gradeBand, enabled })} />
        </section>}
      </div>}
    </main>
    {confirmation.dialog}{bulk.dialog}{navigation.dialog}
  </div>;
}
