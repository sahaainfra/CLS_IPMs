import { readFileSync, writeFileSync } from "node:fs";
const dir = "src/shared/design/";
const themes = JSON.parse(readFileSync(dir + "design-tokens.json", "utf8"));
const rules = (theme) =>
  Object.entries(theme)
    .map(
      ([name, value]) =>
        "  --" + name.replaceAll(".", "-") + ": " + value + ";",
    )
    .join("\n");
writeFileSync(
  "src/client/design-tokens.css",
  Object.entries(themes)
    .map(
      ([key, theme]) =>
        (key === "light"
          ? ":root"
          : "@media (prefers-" +
            (key === "dark" ? "color-scheme: dark" : "contrast: more") +
            ") { :root") +
        " {\n" +
        rules(theme) +
        "\n}" +
        (key === "light" ? "" : " }"),
    )
    .join("\n") + "\n",
);
writeFileSync(
  dir + "tailwind.preset.js",
  "export default " +
    JSON.stringify(
      {
        theme: {
          extend: {
            colors: Object.fromEntries(
              Object.keys(themes.light).map((k) => [
                k.replaceAll(".", "-"),
                "var(--" + k.replaceAll(".", "-") + ")",
              ]),
            ),
          },
        },
      },
      null,
      2,
    ) +
    "\n",
);
