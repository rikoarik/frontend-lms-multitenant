import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LOCALE_COOKIE } from "./config";
import { I18nProvider, useI18n } from "./provider";
import { interpolate, translate } from "./messages";
import { idCatalog } from "./catalog/id";

describe("message catalog", () => {
  it("returns the English source string for en", () => {
    expect(translate("en", "Sign in")).toBe("Sign in");
  });

  it("returns Indonesian for a translated key", () => {
    expect(translate("id", "Sign in")).toBe("Masuk");
    expect(translate("id", "Interface language")).toBe("Bahasa antarmuka");
  });

  it("falls back to English when a key is not translated", () => {
    expect(translate("id", "This phrase is intentionally not in the catalog")).toBe(
      "This phrase is intentionally not in the catalog",
    );
  });

  it("interpolates named placeholders", () => {
    expect(interpolate("Open {id} · page {page}", { id: "row_1", page: 2 })).toBe("Open row_1 · page 2");
    expect(translate("id", "Open {id}", { id: "row_1" })).toBe("Buka row_1");
  });

  it("keeps unknown placeholders instead of rendering undefined", () => {
    expect(interpolate("Hello {name}", {})).toBe("Hello {name}");
  });

  it("does not contain an empty translation", () => {
    for (const [key, value] of Object.entries(idCatalog)) {
      expect(key.trim().length, `empty key with value ${value}`).toBeGreaterThan(0);
      expect(value.trim().length, `empty translation for key: ${key}`).toBeGreaterThan(0);
    }
  });
});

function LocaleProbe() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="copy">{t("Sign in")}</span>
      <button type="button" onClick={() => setLocale("id")}>
        switch
      </button>
    </div>
  );
}

describe("I18nProvider", () => {
  it("persists the selected locale in the lms.locale cookie and updates document lang", async () => {
    document.cookie = `${LOCALE_COOKIE}=; Path=/; Max-Age=0`;
    const user = userEvent.setup();
    render(
      <I18nProvider initialLocale="en">
        <LocaleProbe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("locale")).toHaveTextContent("en");
    expect(screen.getByTestId("copy")).toHaveTextContent("Sign in");

    await user.click(screen.getByRole("button", { name: "switch" }));

    expect(screen.getByTestId("locale")).toHaveTextContent("id");
    expect(screen.getByTestId("copy")).toHaveTextContent("Masuk");
    expect(document.cookie).toContain(`${LOCALE_COOKIE}=id`);
    expect(document.documentElement.lang).toBe("id");
    document.cookie = `${LOCALE_COOKIE}=; Path=/; Max-Age=0`;
    document.documentElement.lang = "en";
  });

  it("renders English copy outside a provider instead of crashing", () => {
    render(<LocaleProbe />);
    expect(screen.getByTestId("locale")).toHaveTextContent("en");
    expect(screen.getByTestId("copy")).toHaveTextContent("Sign in");
  });
});

function sourceFiles(dir: string): string[] {
  const output: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (["node_modules", ".next", "e2e", "test-results", "playwright-report"].includes(entry)) continue;
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) output.push(...sourceFiles(path));
    else if (/\.(tsx|ts)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) output.push(path);
  }
  return output;
}

describe("catalog coverage", () => {
  it("translates every t(\"…\") literal used in authored source", () => {
    const root = join(process.cwd(), "app");
    const files = [
      ...sourceFiles(root),
      ...sourceFiles(join(process.cwd(), "components")),
      ...sourceFiles(join(process.cwd(), "features")),
    ];
    const missing: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)+)"\s*[,)]/g)) {
        const key = match[1] ?? "";
        if (!(key in idCatalog)) missing.push(`${relative(process.cwd(), file)}: ${key}`);
      }
    }
    expect(missing, `Missing Indonesian translations:\n${missing.join("\n")}`).toEqual([]);
  });
});
