import {
  catalog,
  liveChanges,
  enabled as correctionsEnabled,
  wordVersion,
} from "./wording/catalog.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "./flags.js";
import { texts, languages } from "../../../shared/words/say.js";
import terms from "../../../shared/words/terms.json" with { type: "json" };
import exceptions from "../../../../docs/erp/WORDS_EXCEPTIONS.json" with { type: "json" };

const flag = "ff.core.words1";
export function wordOptions(db, companyId) {
  const row = db
    .prepare(
      "SELECT default_language, words_ask_at_first_sign_in, print_language_choice FROM core_company_profile WHERE company_id=? AND deleted_at IS NULL",
    )
    .get(companyId);
  return {
    defaultLanguage: row?.default_language ?? "en",
    askAtFirstSignIn: !!row?.words_ask_at_first_sign_in,
    printLanguageChoice: row?.print_language_choice !== 0,
  };
}

export function optionColumns(body) {
  const columns = {};
  if (body.defaultLanguage !== undefined) {
    check(languages.includes(body.defaultLanguage), 422, "Choose a language");
    columns.default_language = body.defaultLanguage;
  }
  for (const [key, column] of [
    ["askAtFirstSignIn", "words_ask_at_first_sign_in"],
    ["printLanguageChoice", "print_language_choice"],
  ]) {
    if (body[key] === undefined) continue;
    check(typeof body[key] === "boolean", 422, "Check the language settings");
    columns[column] = Number(body[key]);
  }
  return columns;
}

export function preference({ db, config }, actor) {
  const enabled = isEnabled(db, flag, config.mode, actor.companyId);
  const options = wordOptions(db, actor.companyId);
  const row = db
    .prepare(
      "SELECT language, language_chosen_at FROM iam_users WHERE company_id=? AND id=? AND deleted_at IS NULL",
    )
    .get(actor.companyId, actor.userId);
  return {
    wordsVersion: correctionsEnabled({ db, config }, actor.companyId)
      ? wordVersion(db, actor.companyId)
      : null,
    language: !enabled
      ? "en"
      : row.language_chosen_at || row.language !== "en"
        ? row.language
        : options.defaultLanguage,
    language_chosen_at: row.language_chosen_at,
    askAtFirstSignIn:
      enabled && options.askAtFirstSignIn && !row.language_chosen_at,
    printLanguageChoice: enabled && options.printLanguageChoice,
  };
}

// The caller holds the IAM transaction, including creation of a successful session.
export function chooseLanguage(deps, actor, language, at, first = false) {
  const { db, config } = deps;
  if (!isEnabled(db, flag, config.mode, actor.companyId)) {
    if (first) return;
    check(false, 404, "Language choice disabled");
  }
  check(languages.includes(language), 422, "Choose a language");
  const ids = [actor.companyId, actor.userId];
  const previous = db
    .prepare(
      "SELECT language,language_chosen_at FROM iam_users WHERE company_id=? AND id=? AND deleted_at IS NULL",
    )
    .get(...ids);
  check(previous, 403, "Access denied");
  if (previous.language_chosen_at && (first || previous.language === language))
    return;
  db.prepare(
    "UPDATE iam_users SET language=?,language_chosen_at=?,updated_at=?,updated_by=?,version=version+1 WHERE company_id=? AND id=? AND deleted_at IS NULL",
  ).run(language, at, at, actor.userId, ...ids);
  writeAudit(
    db,
    actor.companyId,
    "iam_users",
    actor.userId,
    previous,
    { language, language_chosen_at: at, event: { action: "language" } },
    actor.userId,
  );
}

const summaryRoutes = [["get", "/core/words/summary", "core.words.view"]];
import { correctionRoutes, mountCorrections } from "./wording/routes.js";
export const wordRoutes = [...summaryRoutes, ...correctionRoutes];
export function mountWords(api, deps) {
  const { db, config } = deps;
  for (const [method, path, permission] of summaryRoutes)
    api[method](path, (req, res) => {
      check(req.actor?.userId, 401, "Sign in required");
      check(can(req.actor, permission), 403, "Access denied");
      check(
        isEnabled(db, flag, config.mode, req.actor.companyId),
        404,
        "Language choice disabled",
      );
      const checked = new Set(
        terms.filter((t) => t.review === "reviewed").map((t) => t.id),
      );
      if (correctionsEnabled(deps, req.actor.companyId)) {
        const current = new Map(
          liveChanges(db, req.actor.companyId).changes.map((r) => [
            r.id + "|" + r.language,
            r,
          ]),
        );
        const rows = db
          .prepare(
            "SELECT word_id,language,text_seen,short_seen FROM core_word_reviews WHERE company_id=? AND deleted_at IS NULL",
          )
          .iterate(req.actor.companyId);
        for (const row of rows) {
          const source = catalog.get(row.word_id);
          const live = current.get(row.word_id + "|" + row.language);
          if (
            source &&
            row.text_seen === (live?.text ?? source[row.language]) &&
            row.short_seen ===
              (live?.short ?? source[row.language + "_short"] ?? "")
          )
            checked.add(row.word_id);
        }
      }
      const reviewed = checked.size;
      const newTexts = [...texts.values()].filter(
        (t) => !t.term && t.state === "new",
      ).length;
      res.set("Cache-Control", "private, no-store").json({
        data: {
          texts: texts.size,
          terms: terms.length,
          reviewed,
          unreviewed: terms.length - reviewed + newTexts,
          exceptions: exceptions.length,
        },
      });
    });
  mountCorrections(api, deps);
}
