import { onSaved } from "../../platform/audit/index.js";
import { store } from "../updates/store.js";
// The papers of the ERP and the links between them. A module says in its file
// doc-links.js what its papers are and from which of its rows a link is read. No
// person types a link: it is written in the save of the row, here only.
/** The steps of money in the order in which they come. A type names its step in
 * each chain it belongs to. The first word of a step is its key. */
export const chains = {
  // The invoice of the supplier and the bill in Accounts are one paper.
  PURCHASE: ["ORDER", "RECEIPT", "ACCOUNTS_BILL", "PAYMENT", "BANK"],
  SUBCONTRACT: ["ORDER", "MEASURE", "BILL", "ACCOUNTS_BILL", "PAYMENT", "BANK"],
  CLIENT: [
    "MEASURE",
    "BILL",
    "CERTIFICATE",
    "TAX_INVOICE",
    "COLLECTION",
    "BANK",
  ],
  DEBIT: ["REASON", "DEBIT_NOTE", "BILL"],
  RECOVERY: ["ISSUE", "RECOVERY", "BILL"],
  PAYROLL: ["RUN", "PAYMENT", "BANK"],
  MACHINE: ["AGREEMENT", "BILL", "PAYMENT", "BANK"],
};
/**
 * @typedef {{module:string,label:string,table:string,right:string,money?:string,page?:string,
 *  steps?:Record<string,string>,names?:string[],papers?:(row:any)=>string[],where?:string,
 *  no?:(row:any)=>string,day?:(row:any)=>string|null,amount?:(row:any)=>number|null,
 *  settled?:(row:any,s:any)=>number,due?:(row:any,s:any)=>string|null,project?:(row:any,s:any)=>string|null,
 *  party?:(s:any,row:any)=>string|null,aside?:boolean,state?:(row:any)=>string,done?:string[]}} DocumentSpec */
/** @type {Map<string,DocumentSpec & {type:string}>} */
export const documents = new Map();
const types = new Map();
/**
 * One kind of paper. `right` opens it in its project and `money` shows its
 * amount; `page` opens one paper by its id; `names` are the other names that the
 * approval, the posting queue or a journal use for it; `aside` is a paper between two
 * steps that carries no money itself: what is open goes past it.
 * @param {string} type @param {DocumentSpec} spec */
export function defineDocument(type, spec) {
  for (const name of [type, ...(spec.names ?? [])]) {
    if (types.has(name)) throw Error("Paper defined twice: " + name);
    types.set(name, type);
  }
  documents.set(type, { type, ...spec });
}
/** The kind of paper by any of its names. @param {string} name */
export const documentOf = (name) =>
  documents.get(types.get(name) ?? "") ?? null;
/** Every name of a kind of paper: its own, and those of its journals. */
export const namesOf = (d) => [d.type, ...(d.names ?? [])];
/** @type {Map<string,{one:string,all:string}[]>} */
const sources = new Map();
const table = "fin_doc_links",
  same = (x) => [x.kind, x.from_type, x.from_id, x.to_type, x.to_id].join("|");
/**
 * Where links come from. `sql` answers source_id, project_id, from_type, from_id,
 * to_type, to_id and, where it knows them, amount_paise, whole, note and kind, for
 * the rows of `source`: ?1 the company, ?2 the id of one row or null for all.
 * A link whose row no longer gives it is taken away.
 * @param {string} source @param {string} sql */
export function defineLinks(source, sql) {
  if (!sources.has(source)) {
    sources.set(source, []);
    onSaved(source, (db, actor, id) => {
      // A link is read from saved rows and can be written again. It never stops
      // the save of a module: the next start of the server writes what is missing.
      db.exec("SAVEPOINT paper_link");
      try {
        linkRow(db, actor, source, id);
        db.exec("RELEASE paper_link");
      } catch (error) {
        db.exec("ROLLBACK TO paper_link; RELEASE paper_link");
        console.error("Link of a paper failed", source, id, error.message);
      }
    });
  }
  // One row is found by its key, never by a walk through the table.
  const row = /\(\?2 IS NULL OR (\w+)\.id=\?2\)/;
  if (!row.test(sql)) throw Error("A link is read by its row: " + source);
  sources
    .get(source)
    .push({ one: sql.replace(row, "$1.id=?2"), all: sql.replace(row, "1") });
}
const wanted = (s, source, id) =>
  sources
    .get(source)
    .flatMap((sql) => (id ? s.all(sql.one, s.c, id) : s.all(sql.all, s.c)))
    // A row that waits for its other paper gives no link yet.
    .filter((r) => r.from_id && r.to_id)
    .map((r) => ({
      project_id: r.project_id,
      kind: r.kind ?? "CHAIN",
      from_type: types.get(r.from_type) ?? r.from_type,
      from_id: r.from_id,
      to_type: types.get(r.to_type) ?? r.to_type,
      to_id: r.to_id,
      amount_paise: r.amount_paise ?? null,
      whole: r.whole ? 1 : 0,
      note: r.note ?? null,
      source_table: source,
      source_id: r.source_id,
    }));
function linkRow(db, actor, source, id) {
  const s = store({ db }, actor),
    links = wanted(s, source, id),
    old = new Map(
      s
        .all(
          `SELECT * FROM ${table} WHERE company_id=? AND source_table=? AND source_id=? AND deleted_at IS NULL`,
          s.c,
          source,
          id,
        )
        .map((r) => [same(r), r]),
    );
  for (const link of links) {
    const was = old.get(same(link));
    old.delete(same(link));
    if (!was) s.save(table, link);
    else if (
      was.amount_paise !== link.amount_paise ||
      was.whole !== link.whole ||
      was.note !== link.note
    )
      s.save(table, link, was);
  }
  for (const gone of old.values())
    s.save(table, { deleted_at: new Date().toISOString() }, gone);
}
/** Links of rows that were saved before this table was there. The server asks
 * once when it starts; a second run finds nothing to write. */
export function completeLinks(deps) {
  let written = 0;
  for (const { id: companyId } of deps.db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    const s = store(deps, { companyId, userId: "system" }),
      there = new Set(
        s
          .all(
            `SELECT source_table,source_id,kind,from_type,from_id,to_type,to_id FROM ${table} WHERE company_id=? AND deleted_at IS NULL`,
            companyId,
          )
          .map((r) => r.source_table + "|" + r.source_id + "|" + same(r)),
      );
    for (const source of sources.keys())
      for (const link of wanted(s, source, null))
        if (!there.has(source + "|" + link.source_id + "|" + same(link))) {
          s.save(table, link);
          written++;
        }
  }
  return written;
}
