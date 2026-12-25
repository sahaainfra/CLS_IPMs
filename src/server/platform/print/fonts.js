import { readFile } from "node:fs/promises";
const latin = (weight) =>
    import.meta.resolve(
      `@fontsource/noto-sans-telugu/files/noto-sans-telugu-latin-${weight}-normal.woff`,
    ),
  own = (name) =>
    new URL(
      "../../../client/platform/print/fonts/" + name + ".ttf",
      import.meta.url,
    );
const paths = {
  la: latin(400),
  laBold: latin(700),
  te: own("telugu"),
  hi: own("devanagari"),
};
let loaded;
// The bytes are read once and stay in memory.
export const printFonts = () =>
  (loaded ??= Promise.all(
    Object.entries(paths).map(async ([key, path]) => [
      key,
      new Uint8Array(await readFile(new URL(path))),
    ]),
  ).then(Object.fromEntries));
// The list that toPdf() takes.
export async function reportFonts() {
  const { la, laBold, te, hi } = await printFonts();
  return [la, te, hi, laBold];
}
