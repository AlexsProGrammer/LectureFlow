import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@lectureflow/shared/errors";
import { QUESTION_TYPES } from "@lectureflow/shared/questionTypes";
import { QUIZ_PROBLEMS } from "@lectureflow/shared/quiz";

const frontend = fileURLToPath(new URL("../../frontend/src/", import.meta.url));

interface Tree {
  [key: string]: string | Tree;
}
const read = (language: string) => JSON.parse(readFileSync(`${frontend}i18n/locales/${language}.json`, "utf8")) as Tree;

/** Every key as `a.b.c`. */
const keysOf = (tree: Tree, prefix = ""): string[] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [prefix + key] : keysOf(value, `${prefix}${key}.`),
  );

/** The name `t()` is called with: plural forms belong to one. */
const base = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, "");

describe.each(["de", "en"])("%s.json", (language) => {
  const { errors, admin } = read(language) as unknown as {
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

describe("translation files", () => {
  const sources = readdirSync(frontend, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => readFileSync(frontend + file, "utf8"))
    .join("\n");
  const keys = keysOf(read("de"));

  it("have the same keys", () => {
    expect(keysOf(read("en")).sort()).toEqual([...keys].sort());
  });

  it("have no unused keys", () => {
    const literals = new Set([...sources.matchAll(/['"]([\w.]+)['"]/g)].map((match) => match[1]));
    // Keys built from parts, such as `admin.users.roles.${role}`: each part stands for one name.
    const patterns = [...sources.matchAll(/`((?:[\w.]*\$\{[^}`]*\})+[\w.]*)`/g)]
      .filter((match) => /^[\w]+\./.test(match[1]))
      .map((match) => new RegExp(`^${match[1].split(/\$\{[^}]*\}/).map((part) => part.replaceAll(".", "\\.")).join("\\w+")}$`));
    const unused = keys.map(base).filter((key) => !literals.has(key) && !patterns.some((pattern) => pattern.test(key)));
    expect([...new Set(unused)]).toEqual([]);
  });

  it("have every key the app asks for", () => {
    const asked = [...sources.matchAll(/\bt\(\s*'([\w.]+)'/g)].map((match) => match[1]);
    const known = new Set(keys.map(base));
    expect(asked.filter((key) => !known.has(key))).toEqual([]);
  });
});
