import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@lectureflow/shared/errors";
import { QUESTION_TYPES, QUIZ_PROBLEMS } from "@lectureflow/shared/quiz";

describe.each(["de", "en"])("%s.json", (language) => {
  const file = new URL(`../../frontend/src/i18n/locales/${language}.json`, import.meta.url);
  const { errors, admin } = JSON.parse(readFileSync(file, "utf8")) as {
    errors: Record<string, string>;
    admin: { quizEditor: { types: Record<string, string>; problems: Record<string, string> } };
  };

  it("has a text for every error code", () => {
    expect([...ERROR_CODES, "UNKNOWN"].filter((code) => !errors[code]?.trim())).toEqual([]);
  });

  it("has a text for every question type and every problem of a quiz", () => {
    expect(QUIZ_PROBLEMS.filter((code) => !admin.quizEditor.problems[code]?.trim())).toEqual([]);
    expect(QUESTION_TYPES.filter((type) => !admin.quizEditor.types[type]?.trim())).toEqual([]);
  });
});
