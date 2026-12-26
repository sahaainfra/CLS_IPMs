import { createHash } from "node:crypto";
import { catalog, validateWord } from "./catalog.js";
import { check } from "../../eng/validators.js";
const byNo = new Map(
  [...catalog.values()].filter((w) => w.no).map((w) => [w.no, w.id]),
);
function readMarks({ text, rows }) {
  const marks = [];
  if (Array.isArray(rows)) {
    check(
      rows.length > 1 && rows.length <= 10001 && rows.every(Array.isArray),
      422,
      "Check the Words sheet",
    );
    const [headers, ...values] = rows;
    const columns = [
      "No.",
      "id",
      "Telugu OK?",
      "Correct Telugu",
      "Hindi OK?",
      "Correct Hindi",
      "Checked by",
    ];
    check(
      columns.every((name) => headers.includes(name)),
      422,
      "Check the Words columns",
    );
    for (const row of values) {
      const get = (k) => String(row[headers.indexOf(k)] ?? "").trim();
      const id = get("id"),
        reviewer = get("Checked by");
      if (
        row.some(
          (x) =>
            (typeof x !== "string" && typeof x !== "number") ||
            /^\s*[=+@]/.test(String(x)),
        )
      ) {
        marks.push({ id, error: "Formula in cell" });
        continue;
      }
      for (const [language, name] of [
        ["te", "Telugu"],
        ["hi", "Hindi"],
      ]) {
        const wording = get("Correct " + name),
          ok = get(name + " OK?");
        if (!wording && !/^(?:yes|ok|true|1|right|✓|choice)$/i.test(ok))
          continue;
        marks.push({
          id,
          language,
          reviewer,
          wording,
          answer: /choice/i.test(ok) ? "Choice" : "Right",
          seen: get(name),
          no: get("No."),
        });
      }
    }
  } else {
    check(
      typeof text === "string",
      422,
      "Paste the marks or choose a Words sheet",
    );
    const [header, ...lines] = text.trim().split(/\r?\n/);
    const reviewer = header
      .match(/^ERP words 23 Dec\s*\|\s*(.+)$/)?.[1]
      ?.trim();
    check(reviewer, 422, "Check the marking page title and name");
    for (const line of lines) {
      if (!line.trim()) continue;
      const range = line.match(/^(te|hi) ok:\s*(.*)$/i);
      if (range) {
        for (const part of range[2].split(",")) {
          const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
          check(
            match &&
              +match[1] > 0 &&
              +(match[2] ?? match[1]) >= +match[1] &&
              +(match[2] ?? match[1]) <= byNo.size,
            422,
            "Check the word numbers",
          );
          for (let n = +match[1]; n <= +(match[2] ?? match[1]); n++) {
            check(marks.length < 10000, 422, "Too many marks");
            marks.push({
              id: byNo.get(n),
              language: range[1].toLowerCase(),
              reviewer,
              answer: "Right",
            });
          }
        }
      } else {
        const parts = line.split("|").map((x) => x.trim());
        const [id, language, wording, seen] = parts;
        marks.push({
          id,
          language,
          wording,
          seen,
          reviewer,
          error:
            parts.length !== 4 || !wording || !seen
              ? "Check the marked line"
              : undefined,
        });
      }
    }
  }
  check(
    marks.length > 0 && marks.length <= 10000,
    422,
    "Check the number of marks",
  );
  return marks;
}
export function marks(deps, actor, service, b, confirm) {
  service.access();
  const seen = new Set(),
    results = [];
  const existing = new Set(
    deps.db
      .prepare(
        "SELECT import_key k FROM core_word_reviews WHERE company_id=? AND import_key IS NOT NULL UNION SELECT import_key k FROM core_word_changes WHERE company_id=? AND import_key IS NOT NULL",
      )
      .all(actor.companyId, actor.companyId)
      .map((r) => r.k),
  );
  for (const item of readMarks(b)) {
    const { id, language, wording, reviewer } = item;
    const row = { id, language, wording: wording || "", reviewer };
    results.push(row);
    try {
      check(!item.error, 422, item.error);
      const { word, text } = service.current(id, language);
      row.current = text;
      check(reviewer && reviewer.length <= 160, 422, "Name the reviewer");
      check(!item.no || word.no === Number(item.no), 422, "Wrong word number");
      const key = createHash("sha256")
        .update(
          JSON.stringify([
            id,
            language,
            wording || item.answer,
            reviewer,
            item.seen || "",
          ]),
        )
        .digest("hex");
      if (existing.has(key)) {
        row.state = "Already imported";
        continue;
      }
      check(!item.seen || item.seen === text, 422, "Wording has changed");
      check(!seen.has(id + ":" + language), 422, "Repeated word");
      seen.add(id + ":" + language);
      if (wording) {
        service.requirePerson(language, "edit");
        validateWord(catalog.get(id), language, wording);
        check(wording !== text, 422, "Wording is unchanged");
        row.state = "Waiting";
      } else row.state = item.answer;
      row.key = key;
    } catch (e) {
      if (!e.status) throw e;
      row.error = e.message;
    }
  }
  const digest = createHash("sha256")
    .update(JSON.stringify(results))
    .digest("hex");
  let added = 0;
  if (confirm) {
    const pending = results.filter((row) => row.key);
    if (pending.length)
      check(digest === b.preview, 409, "Preview the current wording again");
    for (const row of pending) {
      const { id, language, wording, reviewer, current, key } = row;
      if (wording)
        service.propose(
          id,
          {
            language,
            text: wording,
            textSeen: current,
            reason: "Marked by " + reviewer,
          },
          false,
          key,
        );
      else
        service.review(
          id,
          { language, textSeen: current, reviewer, answer: row.state },
          key,
        );
      added++;
    }
  }
  return { rows: results, preview: digest, added };
}
