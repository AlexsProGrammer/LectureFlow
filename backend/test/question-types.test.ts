/** The rules of the question types, without a server. */
import { describe, expect, it } from "vitest";
import { isCorrect, isGraded, numericStats, parseNumber, scaleAverage } from "@lectureflow/shared/questionTypes";
import { QuestionSchema } from "@lectureflow/shared/quiz";
import { choice } from "./quizData.js";

describe("numbers", () => {
  it("accepts a comma or a point", () => {
    expect(["3,5", "3.5", " -2 ", ",5", "7."].map(parseNumber)).toEqual([3.5, 3.5, -2, 0.5, 7]);
    expect(["", "abc", "1.000,5", "1e5", "Infinity", "--1", "."].map(parseNumber)).toEqual(Array(7).fill(null));
  });

  it("is right within the tolerance, despite binary fractions", () => {
    const question = { type: "numeric" as const, correctOptionIds: [], numeric: { value: 0.3, tolerance: 0 } };
    expect(isCorrect(question, { number: 0.1 + 0.2 })).toBe(true);
    expect(isCorrect(question, { number: 0.31 })).toBe(false);
    expect(isCorrect({ ...question, numeric: { value: 10, tolerance: 0.5 } }, { number: 9.5 })).toBe(true);
    expect(isGraded({ ...question, numeric: null })).toBe(false);
  });

  it("has a median and a distribution", () => {
    expect(numericStats([])).toBeNull();
    expect(numericStats([3, 1, 2, 2])).toEqual({
      median: 2,
      buckets: [{ from: 1, to: 1, count: 1 }, { from: 2, to: 2, count: 2 }, { from: 3, to: 3, count: 1 }],
    });
    const many = numericStats(Array.from({ length: 17 }, (_, i) => i))!;
    expect(many.buckets).toHaveLength(8);
    expect(many.buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(17);
  });

  it("averages a scale", () => {
    expect(scaleAverage({})).toBeNull();
    expect(scaleAverage({ "1": 1, "4": 2 })).toBe(3);
  });
});

describe("question schema", () => {
  const base = { content: "?", options: [], correctOptionIds: [] };
  const problems = (question: object) => {
    const result = QuestionSchema.safeParse(question);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it("checks what each type needs", () => {
    expect(problems({ ...base, type: "numeric" })).toEqual([]);
    expect(problems({ ...base, type: "numeric", numeric: { value: NaN, tolerance: 0 } })).toEqual(["NUMBER"]);
    expect(problems({ ...base, type: "numeric", numeric: { value: 1, tolerance: -1 } })).toEqual(["NUMBER"]);
    expect(problems({ ...base, type: "scale" })).toEqual(["REQUIRED"]);
    expect(problems({ ...base, type: "scale", scale: { max: 7 } })).not.toEqual([]);
    expect(problems({ ...base, type: "word_cloud" })).toEqual([]);
    expect(problems({ ...choice("?", ["A", "B", "C"]), type: "true_false" })).toEqual(["TRUE_FALSE_OPTIONS"]);
    expect(problems({ ...choice("?", ["A", "B"]), type: "true_false", correctOptionIds: ["a", "b"] })).toEqual([
      "TOO_MANY_CORRECT",
    ]);
  });
});
