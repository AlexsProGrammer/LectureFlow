import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@lectureflow/shared/errors";

describe.each(["de", "en"])("%s.json", (language) => {
  const file = new URL(`../../frontend/src/i18n/locales/${language}.json`, import.meta.url);
  const { errors } = JSON.parse(readFileSync(file, "utf8")) as { errors: Record<string, string> };

  it("has a text for every error code", () => {
    expect([...ERROR_CODES, "UNKNOWN"].filter((code) => !errors[code]?.trim())).toEqual([]);
  });
});
