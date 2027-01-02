import { withFinance } from "../../src/server/modules/fin/index.js";
import { writeJournal } from "../../src/server/modules/fin/journals.js";
import { itemPlace } from "../../src/server/modules/fin/posting/parts.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { loadConfig } from "../../src/server/platform/config/index.js";
// The stock from before the ERP (OPS-0001 to 0003) in the books of the demo: one opening
// journal for each paper of Stores, at its cost, so that the stock accounts and the stock
// ledger speak of the same stock (ERP-178). It uses the series OP of the party ledgers, so
// it comes after them. The part runs once.
export function seedFinStock(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const deps = withFinance({ db, config, clock: () => Date.parse("2026-12-18T05:00:00Z") }),
    s = store(deps, { companyId: "CLS", userId: "system" }),
    count = () => s.one("SELECT total_changes() n").n,
    before = count(),
    account = (code) => s.one("SELECT id FROM fin_accounts WHERE company_id=? AND code=?", s.c, code).id;
  return atomic(db, () => {
    for (const o of s.all("SELECT * FROM inv_opening_stock WHERE company_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY reference", s.c)) {
      if (s.one("SELECT 1 FROM fin_journals WHERE company_id=? AND source_type='INV_OPENING' AND source_id=?", s.c, o.id)) continue;
      const parts = new Map();
      for (const l of s.all("SELECT item_id,store_id,value_paise,reduction_paise FROM inv_opening_lines WHERE company_id=? AND opening_id=? AND deleted_at IS NULL ORDER BY position", s.c, o.id)) {
        const place = itemPlace(s, l.item_id),
          key = [place.accounts?.STOCK ?? "130001", place.itemCategory ?? "", l.store_id].join("~"),
          p = parts.get(key) ?? { code: place.accounts?.STOCK ?? "130001", off: place.accounts?.PROVISION ?? "130005", itemCategory: place.itemCategory ?? null, store: l.store_id, paise: 0, reduced: 0 };
        p.paise += l.value_paise;
        p.reduced += l.reduction_paise;
        parts.set(key, p);
      }
      const list = [...parts.values()],
        at = { project: o.project_id },
        reduced = list.filter((p) => p.reduced);
      writeJournal(s, {
        projectId: o.project_id,
        voucherType: "OP",
        kind: "OPENING",
        postingDate: o.as_of,
        module: "fin",
        sourceType: "INV_OPENING",
        sourceId: o.id,
        sourceNo: o.reference,
        sourceKey: "INV_OPENING|" + o.id,
        narration: o.reference + " · Stock from before the ERP",
        lines: [
          ...list.map((p) => ({ ...at, accountId: account(p.code), debitPaise: p.paise, itemCategory: p.itemCategory, store: p.store })),
          ...reduced.map((p) => ({ ...at, accountId: account(p.off), creditPaise: p.reduced, itemCategory: p.itemCategory, store: p.store })),
          { ...at, accountId: account("310001"), creditPaise: list.reduce((n, p) => n + p.paise - p.reduced, 0) },
        ],
      });
    }
    return count() - before;
  });
}
