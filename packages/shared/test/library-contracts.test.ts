import { describe, expect, it } from "vitest";
import {
  CreateLessonInputSchema,
  DeleteLibrarySectionInputSchema,
  DeleteLibraryInputSchema,
  GradeBandSchema,
  LessonDetailSchema,
  StudentLibrarySchema,
  UploadLessonArtifactQuerySchema,
  ReorderLibraryInputSchema,
  ReorderSectionsInputSchema,
} from "../src/contracts/library";

const id = "123e4567-e89b-12d3-a456-426614174000";

describe("library contracts", () => {
  it("requires the reviewed section revision only for section deletion", () => {
    const input = { expectedIds: [id], expectedRevision: "a".repeat(64) };
    expect(DeleteLibrarySectionInputSchema.parse(input)).toEqual(input);
    expect(DeleteLibraryInputSchema.safeParse(input).success).toBe(false);
    for (const invalid of [{ expectedIds: [] }, { ...input, expectedRevision: " " },
      { ...input, expectedIds: [id, id] }, { ...input, extra: true }]) {
      expect(DeleteLibrarySectionInputSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('accepts only a complete, unique permutation and a supported ordering scope', () => {
    const second = '123e4567-e89b-12d3-a456-426614174001';
    const foreign = '123e4567-e89b-12d3-a456-426614174002';
    const valid = { expectedIds: [id, second], orderedIds: [second, id] };
    expect(ReorderSectionsInputSchema.parse({ ...valid, gradeBand: 'grade_8' }).orderedIds).toEqual([second, id]);
    for (const input of [
      { ...valid, orderedIds: [second] }, { ...valid, orderedIds: [id, id] },
      { ...valid, orderedIds: [id, foreign] }, { ...valid, expectedIds: [id, id] },
      { expectedIds: [], orderedIds: [] }, { ...valid, unexpected: true },
    ]) expect(ReorderLibraryInputSchema.safeParse(input).success).toBe(false);
    expect(ReorderSectionsInputSchema.safeParse({ ...valid, gradeBand: 'grade_10' }).success).toBe(false);
  });
  it("fixes the supported grade bands", () => {
    expect(GradeBandSchema.options).toEqual([
      "grade_7",
      "grade_8",
      "grade_9",
      "grade_10_11",
    ]);
    expect(GradeBandSchema.safeParse("grade_10").success).toBe(false);
  });

  it("accepts a dense student catalog payload", () => {
    const parsed = StudentLibrarySchema.parse({
      gradeBands: [
        {
          code: "grade_10_11",
          sections: [
            {
              id,
              gradeBand: "grade_10_11",
              title: "Механика",
              description: null,
              status: "published",
              sortOrder: 0,
              lessons: [
                {
                  id,
                  title: "Кинематика",
                  description: null,
                  status: "published",
                  sortOrder: 0,
                  formats: { pdf: true, interactive: true, tasks: true },
                },
              ],
            },
          ],
        },
      ],
    });

    expect(parsed.gradeBands[0]?.sections[0]?.lessons[0]?.title).toBe("Кинематика");
  });

  it("keeps lesson artifacts free from legacy progress fields", () => {
    const parsed = LessonDetailSchema.parse({
      id,
      title: "Кинематика",
      description: null,
      status: "published",
      sortOrder: 0,
      formats: { pdf: true, interactive: false, tasks: true },
      section: { id, gradeBand: "grade_10_11", title: "Механика" },
      artifacts: [
        {
          id,
          type: "pdf",
          version: 1,
          filename: "kinematics.pdf",
          contentType: "application/pdf",
          sizeBytes: 42,
          status: "published",
          isActive: true,
          publishedAt: "2026-09-23T00:00:00.000Z",
        },
        {
          id,
          type: "tasks_pdf",
          version: 1,
          filename: "kinematics-tasks.pdf",
          contentType: "application/pdf",
          sizeBytes: 58,
          status: "published",
          isActive: true,
          publishedAt: "2026-09-23T00:00:00.000Z",
        },
      ],
    });

    expect(parsed.artifacts[0]?.type).toBe("pdf");
    expect(parsed.artifacts[1]?.type).toBe("tasks_pdf");
    expect("completionPercent" in parsed).toBe(false);
  });

  it("rejects blank lesson titles", () => {
    expect(
      CreateLessonInputSchema.safeParse({ sectionId: id, title: "   " }).success,
    ).toBe(false);
  });

  it("validates file upload metadata from the query string", () => {
    expect(UploadLessonArtifactQuerySchema.parse({
      type: "tasks_pdf",
      filename: "Задачи.pdf",
      sizeBytes: "42",
    }).sizeBytes).toBe(42);
    expect(UploadLessonArtifactQuerySchema.safeParse({
      type: "tasks_pdf",
      filename: "Задачи.pdf",
      sizeBytes: "0",
    }).success).toBe(false);
  });
});
