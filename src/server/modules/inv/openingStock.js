import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  ledgerView,
  openingFlag as flag,
  openingMax,
  openingPath,
  openingRight,
  openingStates,
  openingType,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { cardLink, cardScope } from "../proc/cards.js";
import { chooseProject, invScope, nextNumber, stockItem } from "./service.js";
import { post, valueOf } from "./posting.js";
import { storesOf } from "./stores.js";
const cell = (v) => String(v ?? "").trim();
// "38.420" as a whole number of thousandths. A figure with more decimals is
// refused, not rounded.
function whole(v, decimals) {
  const m = /^(\d{1,12})(?:\.(\d+))?$/.exec(cell(v).replaceAll(",", ""));
  const rest = m?.[2]?.replace(/0+$/, "") ?? "";
  if (!m || rest.length > decimals) return null;
  const n = Number(m[1] + rest.padEnd(decimals, "0"));
  return Number.isSafeInteger(n) ? n : null;
}
class RowError extends Error {}
const must = (ok, word) => {
  if (!ok) throw new RowError(word);
};
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
function reader(g, asOf, chosen) {
  const { s } = g,
    stores = storesOf(g).filter((x) => x.state === "ACTIVE");
  // An item is counted once in each store, and only while the ERP has no
  // movement of it.
  const taken = new Set(
    [
      ...s.all(
        "SELECT DISTINCT store_id,item_id FROM inv_stock_moves WHERE company_id=? AND project_id=?",
        s.c,
        g.projectId,
      ),
      ...s.all(
        `SELECT l.store_id,l.item_id FROM inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id
         WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND o.state NOT IN ('REJECTED','WITHDRAWN')`,
        s.c,
        g.projectId,
      ),
    ].map((r) => r.store_id + "|" + r.item_id),
  );
  return (r) => {
    const place = cell(r.store)
      ? stores.find((x) => same(x.code, cell(r.store)))
      : chosen;
    must(place, "Unknown store");
    const item = stockItem(g, cell(r.item));
    must(item, "Unknown item");
    must(item.in_use, "The item is not active");
    must(
      item.unit && same(cell(r.unit), item.unit),
      "The item's unit is " + (item.unit ?? "not set"),
    );
    const milli = whole(r.quantity, 3),
      rate = whole(r.rate, 2),
      reduction = cell(r.reduction) ? whole(r.reduction, 2) : 0;
    must(milli > 0, "Check the quantity");
    must(rate !== 0, "The rate is 0");
    must(rate > 0, "Check the rate");
    const value = valueOf(milli, rate);
    must(Number.isSafeInteger(value), "The amount is outside the range");
    must(
      reduction !== null && reduction <= value,
      "Check the value reduction so far",
    );
    const bin = cell(r.bin)
      ? s.one(
          "SELECT id FROM inv_bins WHERE company_id=? AND store_id=? AND code=? COLLATE NOCASE AND deleted_at IS NULL",
          s.c,
          place.id,
          cell(r.bin),
        )
      : null;
    must(!cell(r.bin) || bin, "Unknown bin");
    const past = (v, word) => {
      const day = cell(v) || null;
      must(!day || (date(day) && day <= asOf), word);
      return day;
    };
    const lastMovedOn = past(r.lastMovedOn, "Check the last movement date"),
      madeOn = past(r.madeOn, "Check the manufacture date");
    must(!item.shelf_life_days || madeOn, "Enter the manufacture date");
    const key = place.id + "|" + item.id;
    must(!taken.has(key), "The stock of this item is in the ERP already");
    taken.add(key);
    return {
      place,
      item,
      milli,
      rate,
      value,
      reduction,
      lastMovedOn,
      madeOn,
      binId: bin?.id ?? null,
    };
  };
}
// Reads the count sheet. A row with an error is left out, the others become
// one document.
export function importStock(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  const chosen = store(deps, actor).find(
    "inv_stores",
    String(b?.storeId ?? ""),
  );
  check(chosen, 422, "Choose a store");
  const g = invScope(deps, actor, chosen.project_id, openingRight, flag);
  check(chosen.state === "ACTIVE", 422, chosen.name + " is closed");
  check(
    date(b.asOf) && b.asOf <= today(deps),
    422,
    "Check the date of the stock",
  );
  check(
    Array.isArray(b.rows) &&
      b.rows.length > 0 &&
      b.rows.length <= openingMax &&
      b.rows.every((r) => r && typeof r === "object" && !Array.isArray(r)) &&
      typeof b.dryRun === "boolean",
    422,
    "Use a file with 1 to " + openingMax + " items",
  );
  return atomic(deps.db, () => {
    const read = reader(g, b.asOf, chosen),
      good = [];
    const rows = b.rows.map((r, i) => {
      const row = { line: i + 1, item: cell(r.item).slice(0, 60) };
      try {
        const found = read(r);
        good.push(found);
        return {
          ...row,
          ok: true,
          word: "OK",
          itemName: found.item.name,
          store: found.place.code,
          quantityMilli: found.milli,
          unit: found.item.unit,
          ratePaise: found.rate,
          valuePaise: found.value,
        };
      } catch (error) {
        if (!(error instanceof RowError)) throw error;
        return { ...row, ok: false, word: error.message };
      }
    });
    const totals = [...Map.groupBy(good, (r) => r.item.id).values()].map(
      (list) => ({
        item: list[0].item.code,
        name: list[0].item.name,
        unit: list[0].item.unit,
        quantityMilli: list.reduce((n, r) => n + r.milli, 0),
        valuePaise: list.reduce((n, r) => n + r.value, 0),
      }),
    );
    const totalPaise = totals.reduce((n, t) => n + t.valuePaise, 0),
      answer = { rows, ready: good.length, totals, totalPaise, document: null };
    if (b.dryRun) return answer;
    check(good.length, 422, "No row can be imported");
    check(Number.isSafeInteger(totalPaise), 422, "The amount is too large");
    const reference = nextNumber(g, "OPS", key),
      project_id = g.projectId;
    const id = g.s.save("inv_opening_stock", {
      project_id,
      reference,
      as_of: b.asOf,
      amount_paise: totalPaise,
      state: "SUBMITTED",
    });
    for (const [position, r] of good.entries())
      g.s.save("inv_opening_lines", {
        project_id,
        opening_id: id,
        position,
        store_id: r.place.id,
        bin_id: r.binId,
        item_id: r.item.id,
        quantity_milli: r.milli,
        unit: r.item.unit,
        rate_paise: r.rate,
        value_paise: r.value,
        reduction_paise: r.reduction,
        last_moved_on: r.lastMovedOn,
        made_on: r.madeOn,
      });
    workflow(deps).submit(
      actor,
      {
        docType: openingType,
        docId: id,
        docNo: reference,
        projectId: project_id,
        amount: totalPaise,
      },
      key + ":submit",
    );
    return { ...answer, document: { id, reference } };
  });
}
const linesOf = (s, id) =>
  s.all(
    `SELECT l.*,i.code AS item_code,i.name AS item_name,t.code AS store_code,t.name AS store_name,b.code AS bin_code
     FROM inv_opening_lines l JOIN mdm_items i ON i.id=l.item_id JOIN inv_stores t ON t.id=l.store_id LEFT JOIN inv_bins b ON b.id=l.bin_id
     WHERE l.company_id=? AND l.opening_id=? AND l.deleted_at IS NULL ORDER BY l.position`,
    s.c,
    id,
  );
export function listOpening(deps, actor, asked) {
  const { projects, project } = chooseProject(deps, actor, asked, ledgerView),
    g = invScope(deps, actor, project, ledgerView, flag),
    { s } = g;
  return {
    project,
    projects,
    canImport: can(actor, openingRight, { projectId: project }),
    stores: storesOf(g)
      .filter((x) => x.state === "ACTIVE")
      .map((x) => ({ id: x.id, code: x.code, name: x.name })),
    rows: s
      .all(
        "SELECT * FROM inv_opening_stock WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY reference DESC",
        s.c,
        project,
      )
      .map((o) => {
        const lines = linesOf(s, o.id);
        return {
          id: o.id,
          reference: o.reference,
          asOf: o.as_of,
          postedOn: o.posted_on,
          amountPaise: o.amount_paise,
          state: o.state,
          label: openingStates[o.state],
          waitingWith:
            o.state === "SUBMITTED"
              ? (workflow(deps).protocol(actor, {
                  docType: openingType,
                  docId: o.id,
                }).waitingWith?.names ?? [])
              : [],
          stores: [...new Set(lines.map((l) => l.store_name))],
          lines: lines.map((l) => ({
            item: l.item_code,
            name: l.item_name,
            store: l.store_code,
            storeName: l.store_name,
            bin: l.bin_code,
            quantityMilli: l.quantity_milli,
            unit: l.unit,
            ratePaise: l.rate_paise,
            valuePaise: l.value_paise,
            reductionPaise: l.reduction_paise,
            lastMovedOn: l.last_moved_on,
            madeOn: l.made_on,
          })),
        };
      }),
  };
}
export const openingResolver = (deps) => ({
  chain: openingType,
  card(d) {
    const { s } = cardScope(deps, d);
    return {
      amountPaise: s.find("inv_opening_stock", d.doc_id).amount_paise,
      link: cardLink(openingPath, d),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    store(deps, a).find("inv_opening_stock", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, ledgerView, { projectId }),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      o = s.find("inv_opening_stock", d.doc_id);
    return { stock: [o.as_of, o.amount_paise] };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      o = s.find("inv_opening_stock", d.doc_id);
    if (o.state === d.status) return;
    const approved = d.status === "APPROVED";
    s.save(
      "inv_opening_stock",
      { state: d.status, ...(approved && { posted_on: today(deps) }) },
      o,
    );
    if (!approved) return;
    const lines = linesOf(s, o.id);
    // No ledger event: the cost of this stock sits in the orders placed before
    // the ERP and in the opening balances of Finance.
    post(
      { deps, actor, s, projectId: o.project_id },
      {
        docType: openingType,
        docId: o.id,
        docNo: o.reference,
        movedOn: o.as_of,
        lines: lines.map((l) => ({
          lineId: l.id,
          storeId: l.store_id,
          itemId: l.item_id,
          inMilli: l.quantity_milli,
          valuePaise: l.value_paise,
        })),
      },
    );
    for (const l of lines)
      if (l.made_on)
        s.save("inv_lots", {
          project_id: o.project_id,
          store_id: l.store_id,
          item_id: l.item_id,
          made_on: l.made_on,
          source_type: openingType,
          source_id: l.id,
          received_milli: l.quantity_milli,
          quantity_milli: l.quantity_milli,
        });
  },
});
