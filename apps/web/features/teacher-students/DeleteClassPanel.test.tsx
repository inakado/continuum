import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SessionHidden } from "@/components/ui/SessionPortal";
import DeleteClassPanel from "./DeleteClassPanel";

const schoolClass = { id: "123e4567-e89b-12d3-a456-426614174001", title: "11А", grade: 11, academicYear: 2026, studentCount: 19, isArchived: false };
describe("class deletion confirmation", () => {
  it("invalidates a roster check when the session is being verified, even if the same teacher returns", async () => {
    const students = Array.from({ length: schoolClass.studentCount }, (_, index) => ({ id: String(index), classId: schoolClass.id, lifecycleRevision: 1, isActive: true }));
    const gate = Promise.withResolvers<void>();
    const readRoster = vi.fn(async () => { await gate.promise; return { schoolClass, students }; });
    const onConfirm = vi.fn();
    const form = (hidden: boolean) => <SessionHidden value={hidden}>
      <DeleteClassPanel schoolClass={schoolClass} students={students} readRoster={readRoster}
        busy={false} onConfirm={onConfirm} onCancel={vi.fn()} />
    </SessionHidden>;
    const { rerender } = render(form(false));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Удалить класс и учеников" }));
    expect(readRoster).toHaveBeenCalledOnce();
    rerender(form(true));
    rerender(form(false));
    await act(async () => gate.resolve());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Удалить класс и учеников" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ deleteStudents: true })));
  });
  it("keeps class-only deletion available for a legacy roster without revisions", () => {
    const students = [{ id: "one", classId: schoolClass.id, isActive: true }];
    const onConfirm = vi.fn();
    render(<DeleteClassPanel schoolClass={{ ...schoolClass, studentCount: 1 }} students={students}
      readRoster={vi.fn()} busy={false} onConfirm={onConfirm} onCancel={vi.fn()} />);
    expect(screen.getByRole("checkbox")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Удалить класс" }));
    expect(onConfirm).toHaveBeenCalledWith({ deleteStudents: false });
  });
  it("preserves pupil accounts unless the teacher explicitly opts in", async () => {
    const onConfirm = vi.fn();
    const students = Array.from({ length: schoolClass.studentCount }, (_, index) => ({ id: String(index), classId: schoolClass.id, lifecycleRevision: 1, isActive: true }));
    const readRoster = vi.fn(async () => ({ schoolClass, students }));
    render(<DeleteClassPanel schoolClass={schoolClass} students={students} readRoster={readRoster} busy={false} onConfirm={onConfirm} onCancel={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: "Удалить также аккаунты учеников (19)" })).not.toBeChecked();
    expect(screen.getByText("Ученики сохранят доступ к материалам.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Удалить класс" }));
    expect(onConfirm).toHaveBeenCalledWith({ deleteStudents: false });
    expect(readRoster).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Удалить класс и учеников" }))
      .toHaveAccessibleDescription("Это действие необратимо.");
    expect(screen.queryByText("Ученики сохранят доступ к материалам.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Удалить класс и учеников" }));
    expect(readRoster).toHaveBeenCalledOnce();
    await waitFor(() => expect(onConfirm).toHaveBeenLastCalledWith(expect.objectContaining({ deleteStudents: true })));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});
