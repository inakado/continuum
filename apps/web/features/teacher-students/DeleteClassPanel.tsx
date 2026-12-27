"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useWriteVisit } from "@/features/auth/useWriteVisit";
import type { ClassDeletionSnapshot, DeleteSchoolClassInput, SchoolClass, TeacherStudent } from "@continuum/shared";
import styles from "./school-classes.module.css";

type Roster = { schoolClass: SchoolClass | undefined; students: Pick<TeacherStudent, "id" | "classId" | "isActive" | "lifecycleRevision">[] | undefined };

function snapshot({ schoolClass, students }: Roster): ClassDeletionSnapshot | null | "unversioned" {
  if (!schoolClass || !students) return null;
  const { id, title, academicYear, grade, isArchived, studentCount } = schoolClass;
  const members: ClassDeletionSnapshot["students"] = [];
  for (const student of students) {
    if (student.classId !== id) continue;
    if (student.lifecycleRevision === undefined) return "unversioned";
    members.push({ id: student.id, isActive: student.isActive, lifecycleRevision: student.lifecycleRevision });
  }
  if (members.length !== studentCount) return null;
  return { id, title, academicYear, grade, isArchived, students: members.sort((a, b) => a.id.localeCompare(b.id)) };
}

type Props = {
  schoolClass: SchoolClass; students: Roster["students"]; readRoster: () => Promise<Roster>;
  busy: boolean; conflict?: boolean; onConfirm: (input: DeleteSchoolClassInput) => void; onCancel: (reviewRoster: boolean) => void;
};

function useClassDeletion({ schoolClass, students, readRoster, busy, conflict, onConfirm, onCancel }: Props) {
  const [deleteStudents, setDeleteStudents] = useState(false);
  const current = snapshot({ schoolClass, students });
  const [expected] = useState(current);
  const [check, setCheck] = useState<"idle" | "checking" | "failed" | "changed">("idle");
  const pending = useRef<symbol | null>(null);
  const visit = useWriteVisit(schoolClass.id);
  const changed = !expected || conflict || check === "changed" || JSON.stringify(current) !== JSON.stringify(expected);
  const unversioned = expected === "unversioned";
  const checking = check === "checking";

  useLayoutEffect(() => {
    if (!changed) return;
    pending.current = null;
    setCheck("changed");
  }, [changed]);

  async function confirm() {
    if (busy || pending.current || changed) return;
    if (!deleteStudents) return onConfirm({ deleteStudents: false });
    if (!expected || unversioned) return setCheck("failed");
    const signal = visit();
    if (!signal) return setCheck("failed");
    const request = Symbol();
    const cancel = () => {
      if (pending.current !== request) return;
      pending.current = null;
      setCheck("failed");
    };
    signal.addEventListener("abort", cancel, { once: true });
    pending.current = request;
    setCheck("checking");
    try {
      const fresh = await readRoster();
      if (pending.current !== request) return;
      if (JSON.stringify(snapshot(fresh)) !== JSON.stringify(expected)) return setCheck("changed");
      setCheck("idle");
      onConfirm({ deleteStudents: true, expected });
    } catch {
      if (pending.current === request) setCheck("failed");
    } finally {
      signal.removeEventListener("abort", cancel);
      if (pending.current === request) pending.current = null;
    }
  }

  const cancel = () => { pending.current = null; onCancel(changed); };
  const toggle = (checked: boolean) => { setDeleteStudents(checked); setCheck("idle"); };
  return { deleteStudents, check, checking, changed, unversioned, cancel, confirm, toggle };
}

export default function DeleteClassPanel(props: Props) {
  const { schoolClass, busy } = props;
  const { deleteStudents, check, checking, changed, unversioned, cancel, confirm, toggle } = useClassDeletion(props);
  const warningId = useId();
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (changed && !busy) back.current?.focus();
  }, [changed, busy]);
  if (changed) return <section className={styles.deletion} aria-label="Подтверждение удаления класса">
    <div role="alert">
      <h2>Состав класса изменился</h2>
      <p>Проверьте список учеников перед удалением.</p>
    </div>
    <button ref={back} className={styles.secondary} disabled={busy} onClick={cancel}>Вернуться к списку</button>
  </section>;
  return <section className={styles.deletion} aria-label="Подтверждение удаления класса">
    <h2>Удалить класс «{schoolClass.title}»?</h2>
    <label><input type="checkbox" checked={deleteStudents} disabled={busy || checking || unversioned || !schoolClass.studentCount} onChange={(event) => toggle(event.target.checked)} />Удалить также аккаунты учеников ({schoolClass.studentCount})</label>
    {unversioned && <p role="alert">Обновите список, чтобы удалить аккаунты.</p>}
    {deleteStudents ? <p id={warningId} className={styles.error} role="status">Это действие необратимо.</p>
      : schoolClass.studentCount > 0 && <p>Ученики сохранят доступ к материалам.</p>}
    {check === "failed" && <p className={styles.error} role="alert">Не удалось проверить состав класса. Попробуйте ещё раз.</p>}
    <div className={styles.actions}>
      <button className={styles.secondary} disabled={busy} onClick={cancel}>Отмена</button>
      <button className={styles.danger} aria-describedby={deleteStudents ? warningId : undefined} disabled={busy || checking} onClick={() => void confirm()}>
        {busy ? "Удаляем…" : checking ? "Проверяем состав…" : deleteStudents ? "Удалить класс и учеников" : "Удалить класс"}
      </button>
    </div>
  </section>;
}
