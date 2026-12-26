import {
  readFileSync,
  readdirSync,
  existsSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openDatabase, transaction } from "../src/server/platform/db/index.js";
import { writeAudit } from "../src/server/platform/audit/index.js";

export function pullWords(db, company, root) {
  const read = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
  const files = new Map([["terms.json", read("terms.json")]]);
  const index = new Map(
    files
      .get("terms.json")
      .map((value) => [value.id, { file: "terms.json", value }]),
  );
  for (const name of readdirSync(join(root, "text")).filter((name) =>
    name.endsWith(".json"),
  )) {
    const file = "text/" + name;
    const data = read(file);
    files.set(file, data);
    for (const [key, value] of Object.entries(data)) {
      if (value.term) continue;
      for (const form of typeof value.en === "string" ? [""] : ["one", "other"])
        index.set("text:" + key + (form ? "#" + form : ""), {
          file,
          value,
          form,
        });
    }
  }
  return transaction(db, () => {
    const changes = db
      .prepare(
        `SELECT * FROM core_word_changes WHERE company_id=? AND revision IS NOT NULL AND pulled_at IS NULL AND deleted_at IS NULL ORDER BY revision`,
      )
      .all(company);
    const touched = new Set();
    for (const row of changes) {
      const entry = index.get(row.word_id);
      if (!entry || entry.value.kind === "never_translated")
        throw Error("Unknown or locked word " + row.word_id);
      const { file, value, form } = entry;
      const language = row.language,
        undo = row.state === "Undone";
      const text = undo ? row.old_text : row.new_text;
      if (form) value[language][form] = text;
      else value[language] = text;
      value[language + "_short"] = (undo ? row.old_short : row.new_short) || "";
      value.wordingReview ??= {};
      value.wordingReview[language] = {
        state: row.state,
        reviewer: undo ? row.undone_by : row.approved_by,
      };
      touched.add(file);
      const at = new Date().toISOString();
      db.prepare(
        "UPDATE core_word_changes SET pulled_at=?, updated_at=?, updated_by='words-pull',version=version+1 WHERE company_id=? AND id=?",
      ).run(at, at, company, row.id);
      writeAudit(
        db,
        company,
        "core_word_changes",
        row.id,
        row,
        { ...row, pulled_at: at, event: { action: "Pulled" } },
        "words-pull",
      );
    }
    for (const file of touched) {
      const path = join(root, file),
        tmp = path + ".tmp-" + process.pid;
      const value = files.get(file);
      const output =
        file === "terms.json"
          ? JSON.stringify(value, null, 1)
          : "{\n" +
            Object.entries(value)
              .map(
                ([id, v]) =>
                  "  " + JSON.stringify(id) + ": " + JSON.stringify(v),
              )
              .join(",\n") +
            "\n}";
      writeFileSync(tmp, output + "\n", { flag: "wx" });
      renameSync(tmp, path);
    }
    return changes.length;
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [, , copy, company] = process.argv;
  if (!company || !copy || !existsSync(copy))
    throw Error("Supply a database copy and company ID");
  const db = openDatabase(copy);
  try {
    console.log("Pulled", pullWords(db, company, resolve("src/shared/words")));
  } finally {
    db.close();
  }
}
