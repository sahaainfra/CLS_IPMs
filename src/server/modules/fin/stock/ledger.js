// The stock ledger of Stores beside the stock accounts of the books (ERP-178). Both are
// read up to a day and nothing is kept twice. Every paper whose two amounts are not the
// same is named with the reason, so the reasons add up to the difference to the paisa.
import { damagedBin } from "../../../../shared/stores.js";
import { gapWords, provisionAccounts, stockAccounts, stockFlag, stockRight } from "../../../../shared/finStock.js";
import { can } from "../../../platform/authz/index.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { categoryOf } from "../../inv/holds.js";
import { averageRate, unitOf } from "../../inv/posting.js";
import { today } from "../../updates/store.js";
import { finScope } from "../access.js";
const json = JSON.stringify,
  most = 50,
  sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
/** Who reads, which projects, and the day. */
export function stockScope(deps, a, q = {}) {
  const s = finScope(deps, a, stockRight, stockFlag),
    allowed = s
      .all("SELECT * FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code", s.c)
      .filter((p) => can(a, stockRight, { projectId: p.code })),
    asked = q.projectId && q.projectId !== "all" ? String(q.projectId) : null,
    projects = asked ? allowed.filter((p) => p.code === asked) : allowed,
    now = today(deps),
    day = q.day ? String(q.day) : now;
  check(projects.length, 403, "Project access denied");
  check(date(day) && day <= now, 422, "Check the date");
  return { deps, actor: a, s, projects, day, now, codes: json(projects.map((p) => p.code)) };
}
// The accounts of the stock: the usual ones, and those of the item categories.
function accountsOf(s) {
  const named = (column, kind) =>
    s
      .all(`SELECT DISTINCT a.code FROM fin_category_mappings m JOIN fin_accounts a ON a.id=m.${column} WHERE m.company_id=? AND a.kind=? AND m.deleted_at IS NULL`, s.c, kind)
      .map((r) => r.code);
  const provision = new Set([...provisionAccounts, ...named("provision_account_id", "ASSET"), ...named("provision_account_id", "LIABILITY")]);
  return {
    stock: [...new Set([...stockAccounts, ...named("inventory_account_id", "ASSET")])].filter((c) => !provision.has(c)),
    provision: [...provision],
  };
}
// What a move is worth in the book. The moves are never changed, so their sum up to a day
// is the value of that day.
const worth = "CASE WHEN m.out_milli>0 THEN -m.value_paise ELSE m.value_paise END",
  broken = `coalesce(m.bin,'')='${damagedBin}'`;
/** Every item of every store on the day: quantity, cost, and what was taken off it. */
export function cellsOn(g) {
  const { s, codes, day } = g,
    off = new Map(
      reductions(g)
        .filter((r) => r.day <= day)
        .reduce((all, r) => all.set(r.store + "~" + r.item, (all.get(r.store + "~" + r.item) ?? 0) + r.paise), new Map()),
    );
  return s
    .all(
      `SELECT m.project_id project,m.store_id storeId,x.name store,m.item_id itemId,i.code,i.name item,
        sum(CASE WHEN ${broken} THEN 0 ELSE m.in_milli-m.out_milli END) milli,sum(CASE WHEN ${broken} THEN 0 ELSE ${worth} END) costPaise,
        sum(CASE WHEN ${broken} THEN m.in_milli-m.out_milli ELSE 0 END) damagedMilli,sum(CASE WHEN ${broken} THEN ${worth} ELSE 0 END) damagedPaise
       FROM inv_stock_moves m JOIN inv_stores x ON x.id=m.store_id JOIN mdm_items i ON i.id=m.item_id
       WHERE m.company_id=? AND m.project_id IN (SELECT value FROM json_each(?)) AND m.moved_on<=? AND m.deleted_at IS NULL GROUP BY m.store_id,m.item_id ORDER BY x.code,i.name,i.code`,
      s.c,
      codes,
      day,
    )
    .filter((r) => r.milli || r.costPaise || r.damagedMilli || r.damagedPaise)
    .map((r) => {
      const provisionPaise = off.get(r.storeId + "~" + r.itemId) ?? 0;
      return { ...r, provisionPaise, netPaise: r.costPaise + r.damagedPaise - provisionPaise };
    });
}
// What Finance took off the value of an item: with the opening stock, by an approved month,
// less what left with the stock. The same three as `reducedOf` of Stores, with their days.
const reductions = ({ s, codes }) =>
  s.all(
    `SELECT l.project_id project,l.store_id store,l.item_id item,o.id doc,o.reference no,o.as_of day,l.reduction_paise paise FROM inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id
      WHERE l.company_id=?1 AND l.project_id IN (SELECT value FROM json_each(?2)) AND l.reduction_paise<>0 AND o.state='APPROVED' AND l.deleted_at IS NULL AND o.deleted_at IS NULL
     UNION ALL SELECT l.project_id,l.store_id,l.item_id,d.id,d.reference,d.posted_on,l.posted_paise FROM inv_value_reduction_lines l JOIN inv_value_reductions d ON d.id=l.reduction_id
      WHERE l.company_id=?1 AND l.project_id IN (SELECT value FROM json_each(?2)) AND l.posted_paise<>0 AND d.state='APPROVED' AND l.deleted_at IS NULL AND d.deleted_at IS NULL
     UNION ALL SELECT project_id,store_id,item_id,doc_id,doc_no,moved_on,-amount_paise FROM inv_reduction_releases
      WHERE company_id=?1 AND project_id IN (SELECT value FROM json_each(?2)) AND deleted_at IS NULL`,
    s.c,
    codes,
  );
// A transfer that left and has not arrived is stock of the company, on its way to the store
// that asked for it. The books carry it there from the day it left.
export const onTheRoad = ({ s, codes, day }) =>
  s.all(
    `SELECT t.to_project_id project,t.id doc,t.reference no,t.dispatched_on day,a.name fromStore,b.name toStore,sum(l.value_paise) paise
     FROM inv_transfers t JOIN inv_transfer_lines l ON l.transfer_id=t.id AND l.deleted_at IS NULL JOIN inv_stores a ON a.id=t.from_store_id JOIN inv_stores b ON b.id=t.to_store_id
     WHERE t.company_id=? AND t.to_project_id IN (SELECT value FROM json_each(?)) AND t.dispatched_on<=? AND (t.received_on IS NULL OR t.received_on>?) AND t.deleted_at IS NULL GROUP BY t.id ORDER BY t.reference`,
    s.c,
    codes,
    day,
    day,
  );
// The entries of these accounts by paper, up to the day and in all.
const entries = ({ s, codes, day }, accounts) =>
  s.all(
    `SELECT l.project_id project,j.source_id doc,min(j.source_no) no,min(j.posting_date) day,sum(CASE WHEN j.posting_date<=? THEN l.debit_paise-l.credit_paise ELSE 0 END) paise,sum(l.debit_paise-l.credit_paise) ever
     FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
     WHERE l.company_id=? AND l.project_id IN (SELECT value FROM json_each(?)) AND a.code IN (SELECT value FROM json_each(?)) GROUP BY 1,2`,
    day,
    s.c,
    codes,
    json(accounts),
  );
const inStores = ({ s, codes, day }) =>
  s.all(
    `SELECT m.project_id project,m.doc_id doc,min(m.doc_no) no,min(m.moved_on) day,max(m.doc_type='INV_OPENING') opening,sum(CASE WHEN m.moved_on<=? THEN ${worth} ELSE 0 END) paise,sum(${worth}) ever
     FROM inv_stock_moves m WHERE m.company_id=? AND m.project_id IN (SELECT value FROM json_each(?)) AND m.deleted_at IS NULL GROUP BY 1,2`,
    day,
    s.c,
    codes,
  );
// Two papers of Stores that are one in the books: the loss of a transfer is written off with
// a paper of its own while the stock left with the transfer, and goods that go back to their
// vendor leave with a gate pass while the books put the receipt right.
const onePaper = (s) =>
  new Map(
    s
      .all(
        `SELECT DISTINCT l.adjustment_id id,t.transfer_id paper FROM inv_adjustment_lines l JOIN inv_transfer_lines t ON t.id=l.transfer_line_id WHERE l.company_id=?1 AND l.deleted_at IS NULL
         UNION ALL SELECT id,grn_id FROM inv_grn_returns WHERE company_id=?1 AND deleted_at IS NULL`,
        s.c,
      )
      .map((r) => [r.id, r.paper]),
  );
// One paper after the other: what Stores says, what the books say, and why they differ.
function gaps(g, ours, books) {
  const same = onePaper(g.s),
    papers = new Map(),
    take = (rows, side) => {
      for (const r of rows) {
        const doc = same.get(r.doc) ?? r.doc,
          key = r.project + "~" + doc,
          p = papers.get(key) ?? { project: r.project, doc, no: r.no, day: r.day, opening: 0, stores: 0, books: 0, storesEver: 0, booksEver: 0, moved: false, entered: false };
        p[side] += r.paise;
        p[side + "Ever"] += r.ever;
        p[side === "stores" ? "moved" : "entered"] = true;
        if (r.opening) p.opening = 1;
        papers.set(key, p);
      }
    };
  take(ours, "stores");
  take(books, "books");
  const wrong = [...papers.values()].filter((p) => p.stores !== p.books),
    queue = Map.groupBy(
      g.s.all(
        "SELECT doc_id doc,state,failure_reason why FROM core_posting_queue WHERE company_id=? AND doc_id IN (SELECT value FROM json_each(?)) AND journal_id IS NULL AND deleted_at IS NULL",
        g.s.c,
        json(wrong.map((p) => p.doc)),
      ),
      (r) => same.get(r.doc) ?? r.doc,
    );
  return wrong.map((p) => {
    const open = queue.get(p.doc) ?? [],
      failed = open.find((r) => r.state === "FAILED"),
      kind =
        p.opening && !p.entered
          ? "OPENING"
          : failed
            ? "FAILED"
            : open.length
              ? "WAITING"
              : p.storesEver === p.booksEver
                ? "DAY"
                : !p.entered
                  ? "NO_ENTRY"
                  : !p.moved
                    ? "NO_MOVE"
                    : "AMOUNT";
    return { project: p.project, doc: p.doc, no: p.no, day: p.day, kind, storesPaise: p.stores, booksPaise: p.books, differencePaise: p.stores - p.books };
  });
}
const grouped = (rows) =>
  Object.keys(gapWords).flatMap((kind) => {
    const list = rows.filter((r) => r.kind === kind);
    return list.length
      ? [
          {
            kind,
            count: list.length,
            differencePaise: sum(list, "differencePaise"),
            papers: list
              .sort((a, b) => a.day.localeCompare(b.day) || a.no.localeCompare(b.no, "en", { numeric: true }))
              .slice(0, most)
              .map(({ project, kind: _, ...r }) => r),
          },
        ]
      : [];
  });
/** One side of the comparison for a project: the stock at cost, or the value reduction. */
function side(project, ours, books, gap) {
  const own = (rows) => rows.filter((r) => r.project === project),
    storesPaise = sum(own(ours), "paise"),
    booksPaise = sum(own(books), "paise");
  return {
    storesPaise,
    booksPaise,
    differencePaise: storesPaise - booksPaise,
    // Two papers that miss each other by the same amount are still two mistakes.
    state: !own(books).length ? (own(ours).length ? "EMPTY" : "EQUAL") : own(gap).length ? "DIFFERENCE" : "EQUAL",
    reasons: grouped(own(gap)),
  };
}
/** The closing stock of a day by project, store and category, and the same figure in the
 * books. Also for the drawing power and the statements. */
export function closingStock(g) {
  const { s, projects, day } = g,
    accounts = accountsOf(s),
    cells = cellsOn(g),
    road = onTheRoad(g),
    moves = [...inStores(g), ...road.map((r) => ({ ...r, ever: 0 }))],
    stock = entries(g, accounts.stock),
    stockGaps = gaps(g, moves, stock),
    taken = [...Map.groupBy(reductions(g), (r) => r.project + "~" + r.doc).values()].map(([r, ...more]) => {
      const all = [r, ...more];
      return { project: r.project, doc: r.doc, no: r.no, day: r.day, paise: sum(all.filter((x) => x.day <= day), "paise"), ever: sum(all, "paise") };
    }),
    // The account of the reductions stands on the credit side.
    provision = entries(g, accounts.provision).map((r) => ({ ...r, paise: -r.paise, ever: -r.ever })),
    provisionGaps = gaps(g, taken, provision),
    // The category as Stores finds it: the one of the item, or of its code.
    kinds = new Map([...new Set(cells.map((r) => r.itemId))].map((id) => [id, categoryOf({ s }, s.find("mdm_items", id))])),
    totals = (rows) => ({
      items: rows.length,
      costPaise: sum(rows, "costPaise"),
      damagedPaise: sum(rows, "damagedPaise"),
      provisionPaise: sum(rows, "provisionPaise"),
      netPaise: sum(rows, "netPaise"),
    });
  return projects.map(({ code, name }) => {
    const own = cells.filter((r) => r.project === code),
      way = road.filter((r) => r.project === code).map(({ project: _, ...r }) => r),
      roadPaise = sum(way, "paise"),
      all = totals(own);
    return {
      id: code,
      name,
      ...all,
      roadPaise,
      netPaise: all.netPaise + roadPaise,
      road: way,
      stores: [...Map.groupBy(own, (r) => r.storeId)].map(([id, rows]) => ({ id, name: rows[0].store, ...totals(rows) })),
      categories: [...Map.groupBy(own, (r) => kinds.get(r.itemId)?.code ?? "")]
        .map(([category, rows]) => ({ code: category, name: kinds.get(rows[0].itemId)?.name ?? "Without a category", ...totals(rows) }))
        .sort((a, b) => b.netPaise - a.netPaise),
      stock: side(code, moves, stock, stockGaps),
      provision: side(code, taken, provision, provisionGaps),
    };
  });
}
/** GET /fin/stock/valuation: the value of each project with its check, or the items of one
 * store. */
export function valuation(deps, a, q = {}) {
  const g = stockScope(deps, a, q),
    { s, day, now } = g;
  if (q.storeId) {
    const rows = cellsOn(g).filter((r) => r.storeId === q.storeId),
      place = s.find("inv_stores", String(q.storeId)),
      size = 50,
      page = Number(q.page ?? 1);
    check(place && g.projects.some((p) => p.code === place.project_id), 403, "Project access denied");
    check(Number.isSafeInteger(page) && page > 0, 422, "Check the page");
    return {
      day,
      store: { id: place.id, name: place.name },
      total: rows.length,
      page,
      more: rows.length > page * size,
      costPaise: sum(rows, "costPaise"),
      provisionPaise: sum(rows, "provisionPaise"),
      netPaise: sum(rows, "netPaise"),
      rows: rows.slice((page - 1) * size, page * size).map((r) => ({
        itemId: r.itemId,
        code: r.code,
        item: r.item,
        unit: unitOf(s, r.itemId),
        quantityMilli: r.milli,
        ratePaise: averageRate(Math.max(0, r.costPaise), r.milli),
        costPaise: r.costPaise,
        damagedMilli: r.damagedMilli,
        damagedPaise: r.damagedPaise,
        provisionPaise: r.provisionPaise,
        netPaise: r.netPaise,
      })),
    };
  }
  const rows = closingStock(g);
  return {
    day,
    today: now,
    projects: rows,
    totals: Object.fromEntries(["costPaise", "damagedPaise", "roadPaise", "provisionPaise", "netPaise"].map((k) => [k, sum(rows, k)])),
  };
}
