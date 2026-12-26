import { Worker } from "node:worker_threads";
import { catalog } from "./catalog.js";
import { check } from "../../eng/validators.js";

// Page the immutable glossary together with each company's latest values in SQL.
const source = JSON.stringify(
  [...catalog.values()].map((t) => [
    t.id,
    t.no ?? null,
    t.en,
    t.context || t.group,
    t.group,
    t.te,
    t.hi,
    t.te_short || "",
    t.hi_short || "",
    t.kind,
  ]),
);
export const groups = [
  ...new Set([...catalog.values()].map((t) => t.group)),
].sort();
export function register(db, c, q, whole = false) {
  const { language = "te", group = "", state = "", q: term = "" } = q;
  const page = Number(q.page ?? 1),
    size = Number(q.size ?? 50);
  check(
    ["te", "hi"].includes(language) &&
      Number.isSafeInteger(page) &&
      page > 0 &&
      Number.isSafeInteger(size) &&
      size > 0 &&
      size <= 100 &&
      [group, state, term].every(
        (x) => typeof x === "string" && x.length < 300,
      ),
    422,
    "Check the word filters",
  );
  // Parse the immutable files once per connection. No company data is cached.
  if (
    !db
      .prepare("SELECT 1 FROM sqlite_temp_master WHERE name='word_catalog'")
      .get()
  ) {
    db.prepare(
      "CREATE TEMP TABLE word_catalog AS SELECT key AS pos,value ->> 0 AS id,value ->> 1 AS num,value ->> 2 AS en,value ->> 3 AS meaning,value ->> 4 AS category,value ->> 5 AS te,value ->> 6 AS hi,value ->> 7 AS ts,value ->> 8 AS hs,value ->> 9 AS kind FROM json_each(?)",
    ).run(source);
  }
  const rows = db
    .prepare(
      `WITH
 base AS (SELECT * FROM temp.word_catalog),
 history AS MATERIALIZED (SELECT * FROM core_word_changes WHERE company_id=? AND deleted_at IS NULL),
 latest AS (SELECT *,row_number() OVER (PARTITION BY word_id, language ORDER BY revision DESC) AS rn FROM history WHERE revision IS NOT NULL),
 current AS (SELECT word_id, language, state,release_text,pulled_at,CASE WHEN state='Undone' THEN old_text ELSE new_text END AS value, CASE WHEN state='Undone' THEN old_short ELSE new_short END AS short FROM latest WHERE rn=1),
 marks AS (SELECT word_id, max(state='Waiting') waiting, sum(state='Suggested') suggestions FROM history WHERE language=? GROUP BY word_id),
 entries AS (SELECT b.id,b.num,b.en,b.meaning,b.category,b.kind,b.pos,coalesce(t.value,b.te) te,coalesce(h.value,b.hi) hi,coalesce(m.suggestions,0) suggestions,
 CASE WHEN m.waiting THEN 'Waiting' WHEN m.suggestions>0 THEN 'Suggested'
 WHEN x.state='Live' THEN 'Corrected'
 WHEN EXISTS(SELECT 1 FROM core_word_reviews r WHERE r.company_id=? AND r.word_id=b.id AND r.language=? AND r.deleted_at IS NULL AND r.text_seen=coalesce(x.value,b.${language}) AND r.short_seen=coalesce(x.short,b.${language === "te" ? "ts" : "hs"})) THEN 'Checked'
 ELSE 'Not checked' END AS state,
 x.state='Live' AND x.pulled_at IS NULL AND x.release_text<>b.${language} AS conflict
 FROM base b LEFT JOIN current t ON t.word_id=b.id AND t.language='te'
 LEFT JOIN current h ON h.word_id=b.id AND h.language='hi'
 LEFT JOIN current x ON x.word_id=b.id AND x.language=? LEFT JOIN marks m ON m.word_id=b.id)
 SELECT *,count(*) OVER() AS total FROM entries
 WHERE (?='' OR category=?) AND (?='' OR state=?) AND (?='' OR instr(lower(en||' '||te||' '||hi||' '||id),lower(?))>0)
 ORDER BY pos LIMIT ? OFFSET ?`,
    )
    .all(
      c,
      language,
      c,
      language,
      language,
      group,
      group,
      state,
      state,
      term,
      term,
      whole ? -1 : size,
      whole ? 0 : (page - 1) * size,
    );
  return { rows, total: rows[0]?.total ?? 0, groups, page };
}
export function workbook(rows, prepared) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./workbook.js", import.meta.url), {
      workerData: { rows, prepared },
    });
    worker.once("message", (data) => resolve(Buffer.from(data)));
    worker.once("error", reject);
  });
}
