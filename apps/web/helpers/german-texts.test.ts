/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { localText, setLanguage } from "@plane/i18n";
import { calculateTimeAgo, formatDateRange, renderFormattedDate, setDateLanguage } from "@plane/utils";
import { getWeekNumberByDate } from "@/components/gantt-chart/views/helpers";
import { withLocalStateNames } from "@/helpers/state-name";

const I18N = resolve(import.meta.dirname, "../../../packages/i18n/src");
const texts: Record<string, string> = JSON.parse(readFileSync(join(I18N, "schmidbaur/de-texts.json"), "utf8"));
const terms: Record<string, Record<string, string>> = JSON.parse(
  readFileSync(join(I18N, "schmidbaur/de-terms.json"), "utf8")
);

const sourceFiles = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
const placeholders = (text: string) => [...text.matchAll(/\{[a-z]\w*[,}]/g)].map((match) => match[0]).sort();
const state = (name: string, project = "p") => ({ name, project_id: project });

afterEach(async () => {
  setDateLanguage("en");
  await setLanguage("en");
});

describe("German texts", () => {
  it("has a German text for every localText() in the source code", () => {
    const web = resolve(import.meta.dirname, "..");
    const missing = ["app", "components", "helpers", "hooks"]
      .flatMap((folder) => sourceFiles(join(web, folder)))
      .flatMap((file) => Array.from(readFileSync(file, "utf8").matchAll(/localText\(\s*("(?:[^"\\]|\\.)*")/g)))
      .map((match) => (JSON.parse(match[1]) as string).trim())
      .filter((text) => text !== "" && !(text in texts));
    expect([...new Set(missing)]).toEqual([]);
  });

  it("keeps the placeholders", () => {
    for (const [english, german] of Object.entries(texts)) {
      const known = placeholders(english);
      expect(known, english).toEqual(expect.arrayContaining(placeholders(german)));
    }
  });

  it("replaces only terms that Plane still has, with the same placeholders", () => {
    for (const [namespace, entries] of Object.entries(terms)) {
      const plane = JSON.parse(readFileSync(join(I18N, `locales/de/${namespace}.json`), "utf8"));
      for (const [key, text] of Object.entries(entries)) {
        const original = key.split(".").reduce((value, part) => value?.[part], plane);
        expect(original, `${namespace}: ${key}`).toBeTypeOf("string");
        expect(placeholders(text), key).toEqual(placeholders(original));
        expect(text, key).not.toMatch(/Arbeitselement|Arbeitsaufgabe/);
      }
    }
  });

  it("changes the text with the language and leaves English alone", async () => {
    expect(localText("{count} more", { count: 3 })).toBe("3 more");
    await setLanguage("de");
    expect(localText("{count} more", { count: 3 })).toBe("3 weitere");
    expect(localText(" to the cycle ")).toBe(" zum Zyklus ");
    expect(localText("Not in the list")).toBe("Not in the list");
  });
});

describe("German dates", () => {
  const start = new Date(2026, 11, 28);
  const end = new Date(2027, 0, 13);

  it("writes them the German way once the language is set", () => {
    expect(renderFormattedDate(end)).toBe("Jan 13, 2027");
    setDateLanguage("de");
    expect(renderFormattedDate(end)).toBe("13.01.2027");
    expect(renderFormattedDate(end, "MMM")).toBe("Jan.");
    expect(renderFormattedDate(new Date(2027, 0, 13, 15, 5), "MMM d, yyyy h:mma")).toBe("13.01.2027, 15:05");
    expect(formatDateRange(start, end)).toBe("28.12.2026 – 13.01.2027");
    expect(formatDateRange(new Date(2027, 0, 4), end)).toBe("04.01. – 13.01.2027");
    expect(calculateTimeAgo(new Date(Date.now() - 2 * 3600 * 1000))).toBe("vor etwa 2 Stunden");
  });

  it("counts calendar weeks by ISO 8601, whichever day the week starts on", () => {
    expect(getWeekNumberByDate(start)).toBe(53);
    expect(getWeekNumberByDate(new Date(2027, 0, 4))).toBe(1);
    expect(getWeekNumberByDate(new Date(2027, 0, 3))).toBe(1); // Sunday
    expect(getWeekNumberByDate(new Date(2027, 11, 27))).toBe(52);
  });
});

describe("names of the default states", () => {
  it("translates the default names alone", async () => {
    expect(withLocalStateNames([state("Todo")])[0].name).toBe("Todo");
    await setLanguage("de");
    const names = withLocalStateNames(
      ["Backlog", "Todo", "In Progress", "Done", "Priority"].map((name) => state(name))
    );
    expect(names.map((item) => item.name)).toEqual(["Backlog", "Offen", "In Arbeit", "Erledigt", "Priority"]);
  });

  it("does not give two states of a project the same name", async () => {
    await setLanguage("de");
    const names = withLocalStateNames([state("Todo"), state("Offen"), state("Todo", "q")]).map((item) => item.name);
    expect(names).toEqual(["Todo", "Offen", "Offen"]);
  });
});
