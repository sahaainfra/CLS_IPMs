import test from "node:test";
import assert from "node:assert/strict";
import tokens from "../src/shared/design/design-tokens.json" with { type: "json" };
import { readFileSync } from "node:fs";

const { light, dark, contrast, ...brands } = tokens;
const themes = { light, dark, contrast };
for (const [name, brand] of Object.entries(brands)) {
  themes[name + " light"] = brand.light;
  themes[name + " dark"] = { ...dark, ...brand.dark };
  // High contrast replaces the theme colours it names.
  themes[name + " contrast"] = { ...brand.light, ...contrast };
  themes[name + " dark contrast"] = { ...dark, ...brand.dark, ...contrast };
}

function luminance(hex) {
  const channels = hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255);
  const [r, g, b] = channels.map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
for (const [name, overrides] of Object.entries(themes)) {
  test("T-01 contrast " + name, (t) => {
    const theme = { ...themes.light, ...overrides };
    function check(text, fill, min = 4.5) {
      const a = luminance(theme[text]),
        b = luminance(theme[fill]);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= min, name + " " + text + " on " + fill + " " + ratio);
      return ratio.toFixed(2);
    }
    check("surface", "error");
    for (const status of ["error", "good", "caution"]) check(status, "surface");
    const buttons = [
      "brand.primary",
      "brand.primary-hover",
      "brand.primary-pressed",
    ].map((fill) => check("text.on-primary", fill));
    const link = check("text.link", "surface"),
      focus = check("border.focus", "surface", 3);
    for (const fill of [
      "brand.primary-tint",
      "bg.selected",
      "bg.nav-active",
      "bg.hover",
      "bg.shell-hover",
    ])
      check("brand.primary-text", fill);
    t.diagnostic(
      name +
        " primary/hover/pressed " +
        buttons.join("/") +
        " link " +
        link +
        " focus " +
        focus,
    );
  });
}

test("themes change brand colours only and high contrast comes last", () => {
  assert.deepEqual(Object.keys(brands), ["teal", "violet"]);
  for (const { light: day, dark: night } of Object.values(brands))
    for (const key of Object.keys({ ...day, ...night }))
      assert.match(
        key,
        /^(brand\.|text\.(on-primary|link)$|border\.focus$|bg\.(selected|nav-active)$)/,
      );
  const css = readFileSync("src/client/design-tokens.css", "utf8");
  const last = css.lastIndexOf("@media ");
  assert.ok(
    css
      .slice(last)
      .startsWith("@media (prefers-contrast: more) { :root, :root[data-theme]"),
  );
  // Theme rules apply to screens, so printed pages keep the blue palette.
  for (const line of css
    .split("\n")
    .filter((l) => l.includes(":root[data-theme=")))
    assert.match(line, /^@media screen/);
});
