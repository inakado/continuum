import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SchoolClassWizard } from "./SchoolClassWizard";
import { credentialsCsv } from "./student-credentials";
import { ApiError } from "@/lib/api/client";

const mutation = vi.hoisted(() => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false }));
vi.mock("./use-teacher-students", () => ({ useBulkCreateStudents: () => mutation }));
const id = "123e4567-e89b-12d3-a456-426614174000";
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function start() {
  render(<SchoolClassWizard classes={[]} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Название" }), { target: { value: "8А" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Список учеников" }), { target: { value: "Иванов Иван Иванович\nИванов Иван Иванович" } });
  fireEvent.click(screen.getByRole("button", { name: /Проверить список/ }));
}
describe("bulk student workflow", () => {
  it("does not create before review; permits namesakes and edited names", async () => {
    start(); expect(mutation.mutateAsync).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "Имя, строка 2" }), { target: { value: "Пётр" } });
    mutation.mutateAsync.mockResolvedValue({ classId: id, studentIds: [id], credentials: [{ id, name: "Иванов Иван", login: "s.demo", password: "demo-password" }], replayed: false });
    fireEvent.click(screen.getByRole("button", { name: "Создать класс и учеников" }));
    await screen.findByText("Доступы готовы");
    expect(mutation.mutateAsync.mock.calls[0][0].students).toHaveLength(2);
    expect(mutation.mutateAsync.mock.calls[0][0].students[1].firstName).toBe("Пётр");
    expect(screen.getAllByText("demo-password")).toHaveLength(2); // Table and print-only card.
  });
  it("retries an uncertain result with the same key and frozen payload", async () => {
    start(); mutation.mutateAsync.mockRejectedValueOnce(new TypeError("Соединение прервано"));
    fireEvent.click(screen.getByRole("button", { name: "Создать класс и учеников" }));
    await screen.findByText("Соединение прервано");
    expect(screen.getByRole("textbox", { name: "Имя, строка 1" })).toBeDisabled();
    mutation.mutateAsync.mockResolvedValueOnce({ classId: id, studentIds: [id], credentials: null, replayed: true });
    fireEvent.click(screen.getByRole("button", { name: "Повторить запрос" }));
    await screen.findByText("Ученики уже созданы");
    expect(mutation.mutateAsync.mock.calls[0][0]).toEqual(mutation.mutateAsync.mock.calls[1][0]);
    expect(screen.queryByRole("button", { name: /Скачать/ })).not.toBeInTheDocument();
  });
  it('keeps the uncertain request on cancellation of the close confirmation', async () => {
    start(); mutation.mutateAsync.mockRejectedValueOnce(new TypeError('Соединение прервано'));
    fireEvent.click(screen.getByRole('button', { name: 'Создать класс и учеников' }));
    await screen.findByText('Соединение прервано');
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(/Пароли могут стать недоступны.*без дубликатов/);
    fireEvent.click(screen.getByRole('button', { name: 'Вернуться' }));
    expect(screen.getByRole('button', { name: 'Повторить запрос' })).toBeVisible();
    expect(mutation.mutateAsync).toHaveBeenCalledOnce();
  });
  it.each([401, 408, 429])("retains the first uncertain roster after HTTP %i on retry", async (status) => {
    const schoolClass = { id, title: "8А", grade: 8, academicYear: 2026, studentCount: 1, isArchived: false };
    render(<SchoolClassWizard classes={[schoolClass]} initialClassId={id} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Список учеников"), { target: { value: "Иванов Иван" } });
    fireEvent.click(screen.getByRole("button", { name: /Проверить список/ }));
    mutation.mutateAsync.mockRejectedValueOnce(new TypeError("Нет ответа"))
      .mockRejectedValueOnce(new ApiError(status, "Ошибка повтора"))
      .mockResolvedValueOnce({ classId: id, studentIds: [id], credentials: null, replayed: true });
    fireEvent.click(screen.getByRole("button", { name: "Создать учеников" }));
    fireEvent.click(await screen.findByRole("button", { name: "Повторить запрос" }));
    await screen.findByText("Ошибка повтора");
    expect(screen.getByLabelText("Имя, строка 1")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Повторить запрос" }));
    await screen.findByText("Ученики уже созданы");
    const [first, second, third] = mutation.mutateAsync.mock.calls;
    expect(second[0]).toEqual(first[0]);
    expect(third[0]).toEqual(first[0]);
  });
  it("freezes the roster on a first request timeout", async () => {
    start();
    mutation.mutateAsync.mockRejectedValueOnce(new ApiError(408, "Таймаут"));
    fireEvent.click(screen.getByRole("button", { name: "Создать класс и учеников" }));
    await screen.findByText("Таймаут");
    expect(screen.getByLabelText("Имя, строка 1")).toBeDisabled();
  });
  it("permits correction after a definite validation conflict", async () => {
    start(); mutation.mutateAsync.mockRejectedValueOnce(new ApiError(409, "Класс уже есть", "CLASS_TITLE_TAKEN"));
    fireEvent.click(screen.getByRole("button", { name: "Создать класс и учеников" }));
    await screen.findByText("Класс уже есть");
    await waitFor(() => expect(screen.getByRole("button", { name: "Назад" })).toBeEnabled());
  });
  it("preserves an issued password even when its random part begins with a minus", () => {
    const password = "s" + "-" + "x".repeat(15);
    const csv = credentialsCsv([{ id, name: "Ученик", login: "demo", password }], "8А");
    expect(csv.split("\r\n")[1].split(";").at(-1)).toBe(`"${password}"`);
  });
  it("exports Russian CSV with formula protection and quoted cells", () => {
    const csv = credentialsCsv([{ id, name: '=HYPERLINK("bad")', login: "s.demo", password: "demo" }], "8А");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(csv).toContain('"Начальный пароль"');
  });
});
