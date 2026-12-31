import type { QuestionInput } from "@lectureflow/shared";

/** A choice question; option IDs are `a`, `b`, … in the order given. */
export function choice(content: string, texts = ["A", "B"], correct: string[] = []): QuestionInput {
  return {
    type: correct.length > 1 ? "multiple_choice" : "single_choice",
    content,
    options: texts.map((text, i) => ({ id: "abcdefghij"[i], text })),
    correctOptionIds: correct,
  };
}

export const openText = (content: string): QuestionInput => ({
  type: "open_text",
  content,
  options: [],
  correctOptionIds: [],
});
