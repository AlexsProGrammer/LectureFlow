/**
 * Sets the access settings of one test file. The configuration is read once per
 * file, so call this through `vi.hoisted`, before anything imports the app.
 */
import { readFileSync } from "node:fs";
import { parse } from "dotenv";

export const example = (name: "private" | "university") =>
  parse(readFileSync(new URL(`../../docs/examples/${name}.env`, import.meta.url)));

export function useSettings(settings: Record<string, string>) {
  Object.assign(process.env, settings);
}
