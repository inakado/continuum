import { describe, expect, it } from "vitest";
import { BulkCreateStudentsInputSchema, DeleteSchoolClassInputSchema, parseRoster, SchoolClassInputSchema } from "../src/contracts/school-classes";

describe("school class contracts", () => {
  it("parses pasted names without merging namesakes", () => {
    expect(parseRoster("1. Иванов Иван Иванович\r\n\n2. Иванов\tИван\tИванович")).toEqual([
      { lastName: "Иванов", firstName: "Иван", middleName: "Иванович" },
      { lastName: "Иванов", firstName: "Иван", middleName: "Иванович" },
    ]);
  });
  it("keeps incomplete lines visible for correction", () => {
    expect(parseRoster("Петров")).toEqual([{ lastName: "Петров", firstName: "", middleName: "" }]);
  });
  it("requires exactly one target class and bounds the batch", () => {
    const input = { requestId: "123e4567-e89b-12d3-a456-426614174000", students: parseRoster("Иванов Иван") };
    expect(BulkCreateStudentsInputSchema.safeParse(input).success).toBe(false);
    const newClass = { title: "8А", grade: 8, academicYear: 2026 };
    expect(BulkCreateStudentsInputSchema.safeParse({ ...input, newClass }).success).toBe(true);
    expect(BulkCreateStudentsInputSchema.safeParse({ ...input, newClass, classId: input.requestId }).success).toBe(false);
    expect(BulkCreateStudentsInputSchema.safeParse({ ...input, newClass, students: [] }).success).toBe(false);
    expect(SchoolClassInputSchema.safeParse({ ...newClass, grade: 12 }).success).toBe(false);
  });
});

describe("school class deletion", () => {
  const student = { id: "123e4567-e89b-12d3-a456-426614174000", isActive: false, lifecycleRevision: 1 };
  const expected = {
    id: "123e4567-e89b-12d3-a456-426614174001", title: "8А", grade: 8,
    academicYear: 2026, isArchived: false, students: [student],
  };

  it("preserves the default and rejects an unconfirmed destructive request", () => {
    expect(DeleteSchoolClassInputSchema.parse({})).toEqual({ deleteStudents: false });
    expect(DeleteSchoolClassInputSchema.safeParse({ deleteStudents: true }).success).toBe(false);
    expect(DeleteSchoolClassInputSchema.safeParse({ deleteStudents: false, expected }).success).toBe(false);
    expect(DeleteSchoolClassInputSchema.parse({ deleteStudents: true, expected })).toEqual({ deleteStudents: true, expected });
  });

  it("requires unique, complete student identities even across several batches", () => {
    const valid = (students: object[]) => DeleteSchoolClassInputSchema.safeParse({ deleteStudents: true, expected: { ...expected, students } }).success;
    expect(valid([])).toBe(false);
    expect(valid([student, { ...student, isActive: true }])).toBe(false);
    expect(valid([{ ...student, lifecycleRevision: 0 }])).toBe(false);
    expect(valid([{ id: student.id }])).toBe(false);
    expect(valid(Array.from({ length: 101 }, () => ({ ...student, id: crypto.randomUUID() })))).toBe(true);
  });
});
