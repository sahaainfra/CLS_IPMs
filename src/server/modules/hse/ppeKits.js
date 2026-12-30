// Which equipment a worker needs and has. The Safety Manager says which stock item is
// which equipment and what the kit of a trade holds; a permit type names its own.
import { rulesEdit, ppeFlag, workerView } from "../../../shared/hse.js";
import { dueDays, ppeNames, ppeWord } from "../../../shared/hsePpe.js";
import { isEnabled } from "../core/flags.js";
import { listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { openStores, stockLeft } from "../inv/safetyIssue.js";
import { unitOf } from "../inv/posting.js";
import { may, sameVersion, wholeOf } from "../site/service.js";
import { atomic, offset } from "../updates/store.js";
import { hseScope, onlineOnly } from "./service.js";
const items = "hse_ppe_items",
  kits = "hse_ppe_kits",
  keyOf = (trade) => String(trade ?? "").trim().toLowerCase();
// The names of the common list and the ones that the permit types use.
const namesOf = (g) => [
  ...new Set([
    ...ppeNames,
    ...g.s
      .all("SELECT ppe_json FROM hse_permit_types WHERE company_id=? AND deleted_at IS NULL", g.s.c)
      .flatMap((t) => JSON.parse(t.ppe_json)),
  ]),
];
export const ppeItems = (g) =>
  g.s.all(
    `SELECT x.*,i.code,i.name FROM hse_ppe_items x JOIN mdm_items i ON i.id=x.item_id
     WHERE x.company_id=? AND x.project_id=? AND x.state='ACTIVE' AND x.deleted_at IS NULL ORDER BY x.ppe,x.size,i.name`,
    g.s.c,
    g.projectId,
  );
// ---------- what is needed ----------
export function kitsOf(g) {
  const rows = g.s.all(
      `SELECT k.*,c.source clause_source,c.clause_no FROM hse_ppe_kits k LEFT JOIN hse_contract_clauses c ON c.id=k.clause_id AND c.deleted_at IS NULL
       WHERE k.company_id=? AND k.project_id=? AND k.deleted_at IS NULL ORDER BY k.trade_key`,
      g.s.c,
      g.projectId,
    ),
    list = rows.map((k) => ({
      id: k.id,
      version: k.version,
      trade: k.trade,
      ppe: JSON.parse(k.ppe_json),
      clausePpe: JSON.parse(k.clause_ppe_json),
      clauseId: k.clause_no ? k.clause_id : null,
      clause: k.clause_no ? k.clause_source + " · " + k.clause_no : null,
    })),
    by = new Map(list.map((k) => [keyOf(k.trade), k]));
  return {
    list,
    // The kit of the trade, or the one for every worker. null: no kit is entered.
    of(trade) {
      const k = by.get(keyOf(trade)) ?? by.get("");
      return k ? [...new Set([...k.ppe, ...(k.clause ? k.clausePpe : [])])] : null;
    },
  };
}
// What each worker has now: worker → equipment → the newest piece.
export function heldBy(g, ids) {
  const out = new Map(ids.map((id) => [id, new Map()]));
  for (const x of g.s.all(
    `SELECT id,version,worker_id,ppe,day,due_on FROM hse_ppe_issues WHERE company_id=? AND project_id=? AND state='GIVEN' AND deleted_at IS NULL
       AND worker_id IN (SELECT value FROM json_each(?)) ORDER BY day,rowid`,
    g.s.c,
    g.projectId,
    JSON.stringify(ids),
  ))
    out.get(x.worker_id).set(x.ppe, x);
  return out;
}
export const soonOf = (g) => offset(g.day, dueDays);
// The kit of each worker, piece by piece. complete: every piece is there.
export function kitStates(g, workers) {
  const all = kitsOf(g),
    held = heldBy(g, workers.map((w) => w.id));
  return new Map(
    workers.map((w) => {
      const own = held.get(w.id),
        kit = all.of(w.trade)?.map((ppe) => {
          const x = own.get(ppe);
          return {
            ppe,
            has: !!x,
            dueOn: x?.due_on ?? null,
            word: x ? ppeWord({ state: "GIVEN", dueOn: x.due_on }, g.day, soonOf(g)) : "Not issued",
          };
        });
      return [w.id, { kit: kit ?? [], complete: kit ? kit.every((x) => x.has) : null }];
    }),
  );
}
// What of a permit type a worker does not have. Equipment that the project has not
// entered yet is not asked for.
export function ppeMissing(g, type, workers) {
  const none = new Map(workers.map((w) => [w.id, []]));
  if (!isEnabled(g.deps.db, ppeFlag, g.deps.config.mode, g.s.c)) return none;
  const kept = new Set(ppeItems(g).map((x) => x.ppe)),
    asked = JSON.parse(type.ppe_json).filter((ppe) => kept.has(ppe));
  if (!asked.length) return none;
  const held = heldBy(g, workers.map((w) => w.id));
  return new Map(
    workers.map((w) => [w.id, asked.filter((ppe) => !held.get(w.id).has(ppe)).map((ppe) => ppe + ": not issued")]),
  );
}
// Who was let in today and has not the whole kit of the trade.
export function withoutKit(g) {
  const here = g.s.all(
      `SELECT DISTINCT w.id,w.code,w.name,w.trade,w.subcontractor_id FROM hse_gate_scans x JOIN hse_workers w ON w.id=x.worker_id
       WHERE x.company_id=? AND x.project_id=? AND x.day=? AND x.result='ALLOWED' AND x.deleted_at IS NULL AND w.state='ACTIVE' ORDER BY w.code`,
      g.s.c,
      g.projectId,
      g.day,
    ),
    states = kitStates(g, here);
  return here
    .filter((w) => states.get(w.id).complete === false)
    .map((w) => ({ ...w, missing: states.get(w.id).kit.filter((x) => !x.has).map((x) => x.ppe) }));
}
// ---------- the page ----------
export const itemView = (g, stores) => (x) => ({
  id: x.id,
  version: x.version,
  ppe: x.ppe,
  size: x.size,
  itemId: x.item_id,
  code: x.code,
  name: x.name,
  unit: unitOf(g.s, x.item_id),
  replaceDays: x.replace_days,
  stock: Object.fromEntries(stores.map((p) => [p.id, stockLeft(g, p.id, x.item_id)])),
});
function kitsPage(g) {
  const stores = openStores(g),
    edit = may(g, rulesEdit),
    { list } = kitsOf(g);
  return {
    projectId: g.projectId,
    stores,
    items: ppeItems(g).map(itemView(g, stores)),
    kits: list,
    permits: g.s
      .all("SELECT code,title,ppe_json FROM hse_permit_types WHERE company_id=? AND deleted_at IS NULL ORDER BY code", g.s.c)
      .map((t) => ({ code: t.code, title: t.title, ppe: JSON.parse(t.ppe_json) })),
    can: { edit },
    // The choices of the two forms.
    ...(edit && {
      names: namesOf(g),
      trades: g.s
        .all(
          "SELECT DISTINCT trade FROM hse_workers WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY trade",
          g.s.c,
          g.projectId,
        )
        .map((x) => x.trade),
      clauses: g.s.all(
        "SELECT id,source||' · '||clause_no name,asks FROM hse_contract_clauses WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY source,clause_no",
        g.s.c,
        g.projectId,
      ),
      stockItems: g.s.all(
        `SELECT DISTINCT i.id,i.code,i.name FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id
         WHERE k.company_id=? AND k.project_id=? AND k.deleted_at IS NULL AND i.deleted_at IS NULL ORDER BY i.name`,
        g.s.c,
        g.projectId,
      ),
    }),
  };
}
export const listKits = (deps, { actor, query: q }) =>
  kitsPage(hseScope(deps, actor, q?.projectId, workerView, ppeFlag));
const pick = (g, list, message) => {
  const names = namesOf(g),
    out = [...new Set(listOf(list, message, 20))];
  check(out.every((x) => names.includes(x)), 422, message);
  return out;
};
export function saveKit(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, rulesEdit, ppeFlag);
  onlineOnly(b);
  const trade = textOf(b.trade, "Check the trade", { most: 60 }) ?? "",
    ppe = pick(g, b.ppe, "Choose the equipment"),
    more = pick(g, b.clausePpe, "Choose the equipment"),
    clause = b.clauseId ? valid(b.clauseId) && g.s.find("hse_contract_clauses", b.clauseId) : null,
    old = g.s.one(
      "SELECT * FROM hse_ppe_kits WHERE company_id=? AND project_id=? AND trade_key=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      keyOf(trade),
    );
  check(ppe.length, 422, "Choose the equipment");
  check(!b.clauseId || clause?.project_id === g.projectId, 422, "Choose a clause of this project");
  check(!more.length || clause, 422, "Name the clause of the contract that asks for it");
  if (old) sameVersion(old, b, () => kitsPage(g));
  return atomic(deps.db, () => {
    g.s.save(
      kits,
      {
        project_id: g.projectId,
        trade,
        trade_key: keyOf(trade),
        ppe_json: JSON.stringify(ppe),
        clause_ppe_json: JSON.stringify(more),
        clause_id: clause?.id ?? null,
      },
      old,
    );
    return kitsPage(g);
  });
}
export function saveItem(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, rulesEdit, ppeFlag);
  onlineOnly(b);
  const [ppe] = pick(g, [b.ppe], "Choose the equipment"),
    item = valid(b.itemId) && g.s.find("mdm_items", b.itemId),
    days = wholeOf(b.replaceDays, "Write after how many days it is replaced", { most: 3650 }),
    old = item && g.s.one("SELECT * FROM hse_ppe_items WHERE company_id=? AND project_id=? AND item_id=?", g.s.c, g.projectId, item.id);
  check(item?.project_id === g.projectId, 422, "Choose an item of Stores");
  check(unitOf(g.s, item.id), 422, item.name + " has no stock unit yet");
  check(days !== 0, 422, "Write after how many days it is replaced");
  if (old) sameVersion(old, b, () => kitsPage(g));
  return atomic(deps.db, () => {
    g.s.save(
      items,
      {
        project_id: g.projectId,
        ppe,
        item_id: item.id,
        size: textOf(b.size, "Check the size", { most: 20 }) ?? "",
        replace_days: days,
        state: b.stopped ? "STOPPED" : "ACTIVE",
      },
      old,
    );
    return kitsPage(g);
  });
}
export const routes = [
  ["get", "/hse/ppe-kits", workerView, listKits],
  ["put", "/hse/ppe-kits", rulesEdit, saveKit],
  ["put", "/hse/ppe-items", rulesEdit, saveItem],
];
