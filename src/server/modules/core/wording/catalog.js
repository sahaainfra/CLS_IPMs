import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { texts } from "../../../../shared/words/say.js";
import terms from "../../../../shared/words/terms.json" with { type: "json" };
import { checkWording } from "../../../../shared/words/validation.js";
import rooms from "../../../../shared/words/room.json" with { type: "json" };
import { setWordProvider } from "../../../../shared/words/live.js";
import { check } from "../../eng/validators.js";
import { isEnabled } from "../flags.js";
const contextual = new AsyncLocalStorage();
setWordProvider(() => contextual.getStore());
export const catalog = new Map(terms.map((t) => [t.id, t]));
for (const [key, t] of texts)
  if (!t.term) {
    for (const form of typeof t.en === "string" ? [""] : ["one", "other"]) {
      const id = "text:" + key + (form ? "#" + form : "");
      catalog.set(id, {
        ...t,
        id,
        key,
        form,
        kind: "text",
        group: "Text",
        ...Object.fromEntries(
          ["te", "hi", "en"].map((l) => [l, form ? t[l][form] : t[l]]),
        ),
      });
    }
  }
export const enabled = ({ db, config }, company) =>
  isEnabled(db, "ff.core.words2", config.mode, company) &&
  isEnabled(db, "ff.core.words1", config.mode, company);
export function wordVersion(db, company) {
  return db
    .prepare(
      "SELECT coalesce(max(revision),0) v FROM core_word_changes WHERE company_id=?",
    )
    .get(company).v;
}
export function liveChanges(db, company, since = 0) {
  check(Number.isSafeInteger(since) && since >= 0, 422, "Invalid word version");
  const version = wordVersion(db, company);
  const changes = db
    .prepare(
      `WITH ranked AS (
    SELECT *, row_number() OVER (PARTITION BY word_id,language ORDER BY revision DESC) AS rn
    FROM core_word_changes WHERE company_id=? AND revision>? AND deleted_at IS NULL
  ) SELECT word_id id,language,revision,CASE WHEN state='Undone' THEN old_text ELSE new_text END text,
    CASE WHEN state='Undone' THEN old_short ELSE new_short END short FROM ranked WHERE rn=1 ORDER BY revision`,
    )
    .all(company, since > version ? 0 : since);
  return { version, changes };
}
export function withCompanyWords(deps, company, run) {
  if (!company || !enabled(deps, company)) return run();
  const map = new Map(
    liveChanges(deps.db, company).changes.map((x) => [
      x.id + "|" + x.language,
      x,
    ]),
  );
  return contextual.run(map, run);
}
const fonts = new Map();
function width(value, language, size) {
  if (!fonts.has(language))
    fonts.set(
      language,
      fontkit.create(
        readFileSync(
          new URL(
            "../../../../client/platform/print/fonts/" +
              (language === "te" ? "telugu" : "devanagari") +
              ".ttf",
            import.meta.url,
          ),
        ),
      ),
    );
  const font = fonts.get(language);
  return (font.layout(value).advanceWidth * size) / font.unitsPerEm;
}
export function validateWord(word, language, text, short = "", reason = "") {
  checkWording(check, word, language, text, short, reason);
  const room = Object.hasOwn(rooms, word.id) && rooms[word.id];
  const fits = (value) => !room || width(value, language, room.size) <= room.px;
  check(
    fits(text) || (short && fits(short)),
    422,
    "Too long for " + room?.place + ". Add a short form",
  );
  const duplicate = [...catalog.values()].find(
    (t) =>
      t.group === word.group &&
      t.id !== word.id &&
      t[language] === text &&
      t.en !== word.en,
  );
  return {
    fits: fits(text) ? "Fits" : "Fits with the short form",
    warning: duplicate?.en,
  };
}
export function roomFor(id) {
  return Object.hasOwn(rooms, id) ? rooms[id] : null;
}
