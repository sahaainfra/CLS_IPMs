import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { Folder } from "lucide-react";
import ts from "typescript";
import tokens from "../src/shared/design/design-tokens.json" with { type: "json" };

// Load only the workdesk JSX for the render tests. No bundler server or port.
const desk = new URL("../src/client/platform/workdesk/", import.meta.url);
const hooks = registerHooks({
  resolve(path, context, resolve) {
    if (context.parentURL?.startsWith(desk.href) && path === "./DeskParts") {
      return resolve(path + ".jsx", context);
    }
    return resolve(path, context);
  },
  load(url, context, load) {
    if (!url.startsWith(desk.href) || !url.endsWith(".jsx"))
      return load(url, context);
    const { outputText } = ts.transpileModule(
      readFileSync(new URL(url), "utf8"),
      {
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
        fileName: url,
      },
    );
    return { format: "module", shortCircuit: true, source: outputText };
  },
});
const { PageHeader } =
  await import("../src/client/platform/workdesk/PageHeader.jsx");
const { DeskSection, RecordLink, DeskTabs, moduleGlyph } =
  await import("../src/client/platform/workdesk/DeskParts.jsx");
hooks.deregister();

test("Module glyphs follow the workspace path and ignore project and tab parameters", () => {
  assert.equal(
    moduleGlyph("#/admin/items/item?project=all"),
    moduleGlyph("/mdm/home"),
  );
  assert.equal(moduleGlyph("#/admin/roles?tab=role"), moduleGlyph("/iam/home"));
  assert.notEqual(moduleGlyph("#/pay/home"), moduleGlyph("#/ctr/advances"));
  assert.equal(moduleGlyph("#/unknown/path"), Folder);
  assert.equal(moduleGlyph("#/constructor"), Folder);
  for (const group of [
    "mis-close",
    "plan",
    "safety",
    "exit",
    "training",
    "finance",
    "bill",
    "billing",
    "tenders",
    "work",
    "quality",
    "admin",
    "agentic",
    "calendar",
    "proc",
    "drawings",
    "inv",
    "bud",
    "proj",
    "rmc",
  ]) {
    assert.notEqual(moduleGlyph("/" + group), Folder, group);
  }
});

test("PageHeader renders one static title, a separate switch and reachable primary command", () => {
  const html = render(
    h(PageHeader, {
      title: "జీతాలు",
      back() {},
      switcher: h("select", { "aria-label": "Choose page" }),
      primary: h("button", null, "Add"),
      secondary: h("button", null, "Review"),
      more: h("button", null, "Other"),
    }),
  );
  assert.equal(html.match(/<h1\b/g)?.length, 1);
  assert.match(html, /<h1>జీతాలు<\/h1>.*<select/);
  assert.match(html, /aria-label="Back"/);
  assert.match(
    html,
    />Add<.*>Review<.*aria-haspopup="dialog".*<dialog.*>Other</,
  );
});
test("The sign-in form has a title separate from the product banner", () => {
  const html = render(h(PageHeader, { formTitle: true, title: "Sign in" }));
  assert.match(html, /<h1>Sign in<\/h1>/);
  assert.doesNotMatch(html, /<header/);
});
test("Two folded sections keep distinct targets, warnings and counts", () => {
  const group = (n) =>
    h(
      DeskSection,
      {
        title: "Details",
        icon: Folder,
        count: n,
        summary: "On hold",
        initial: false,
      },
      "Evidence",
    );
  const html = render(h("main", null, group(0), group(3)));
  const ids = Array.from(
    html.matchAll(/aria-expanded="false" aria-controls="([^"]+)"/g),
    (m) => m[1],
  );
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.ok(html.includes('id="' + id + '" hidden=""'));
  assert.equal(html.match(/On hold/g)?.length, 2);
  assert.match(html, /deskCount">0</);
});
test("An unauthorized name has no link and choices retain accessible state", () => {
  const person = (permitted) =>
    render(h(RecordLink, { onOpen: permitted ? () => {} : null }, "Firm"));
  assert.equal(person(false), "<strong>Firm</strong>");
  assert.match(person(true), /<button type="button".*Firm/);
  const tabs = render(
    h(
      DeskTabs,
      { label: "Records" },
      h("button", { "aria-pressed": true }, "All"),
    ),
  );
  assert.match(tabs, /role="group" aria-label="Records".*aria-pressed="true"/);
});
test("Product page titles come from the shared header", () => {
  const titles = globSync("src/client/**/*.jsx").filter((file) =>
    /<h1\b/i.test(readFileSync(file, "utf8")),
  );
  assert.deepEqual(titles, ["src/client/platform/workdesk/PageHeader.jsx"]);
});
function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
test("Desk text contrast is at least 4.5 across all title stops, controls and company palettes", () => {
  for (const [name, palette] of Object.entries(tokens)) {
    const variants = palette.light
      ? Object.entries(palette)
      : [[name, palette]];
    for (const [mode, colors] of variants) {
      for (const key of [
        "start",
        "middle",
        "end",
        "tail",
        "record",
        "section",
        "strip",
        "icon",
      ]) {
        for (const fg of ["heading", "action"]) {
          const a = luminance(colors["brand.desk." + key]),
            b = luminance(colors["brand.desk." + fg]);
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          assert.ok(ratio >= 4.5, [name, mode, key, fg, ratio].join(" "));
        }
      }
    }
  }
});
