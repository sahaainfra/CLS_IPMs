// What the staff of the client measured again. The ERP keeps what stands on the sheet
// that they signed, with a photo of it, and signs nothing for them. The notes may be
// written at the site without signal; the same entry of a phone counts once.
import { allLevels, clientCheckRecord } from "../../../shared/billBook.js";
import { checkLevels } from "../../../shared/billOptions.js";
import { measureFlag as flag, measureView } from "../../../shared/bill.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { offlineFacts } from "../site/service.js";
import { photosOf as shownPhotos } from "../site/desk.js";
import { atomic } from "../updates/store.js";
import { mulDiv, priced, shareOf, sum } from "./calc.js";
import { contractRules } from "./options.js";
import {
  billScope,
  clientPaper,
  dayOf,
  linkPaper,
  recordScope,
  textOf,
  whole,
} from "./service.js";
import { entries, monthOf } from "./siteBook.js";
const table = "bill_mb_checks";
export const checksOf = (g, entryIds) =>
  Map.groupBy(
    g.s.all(
      `SELECT c.*,u.name recorder FROM bill_mb_checks c LEFT JOIN iam_users u ON u.company_id=c.company_id AND u.id=c.updated_by
       WHERE c.company_id=? AND c.entry_id IN (SELECT value FROM json_each(?)) AND c.deleted_at IS NULL ORDER BY c.checked_on,c.created_at`,
      g.s.c,
      JSON.stringify(entryIds),
    ),
    (c) => c.entry_id,
  );
export const checkView = (g, c) => ({
  id: c.id,
  version: c.version,
  level: c.level,
  name: c.checked_by_name,
  firm: c.checked_by_firm,
  checkedOn: c.checked_on,
  place: c.place,
  checkedMilli: c.checked_milli,
  differenceMilli: c.difference_milli,
  reason: c.reason,
  recordedBy: c.recorder ?? null,
  enteredOffline: !!c.entered_offline,
  sheet: shownPhotos(g, [c.file_id])[c.file_id] ?? null,
  can: c.created_by === g.actor.userId,
});
// What an entry is worth: its quantity at the rate, or its share of the stage.
export function valueOf(g, e) {
  if (e.stage_id) {
    const { amount_paise: whole } = g.s.find("proj_payment_stages", e.stage_id);
    return shareOf(whole ?? 0, Math.round(e.quantity_milli / 10));
  }
  return e.rate_paise ? priced(e.quantity_milli, e.rate_paise) : 0;
}
// A check of one level. The person who recorded it can correct it (with its version)
// while the client has not certified the bill.
export function recordCheck(deps, { actor, params, body: b = {} }, key) {
  const { row, ...g } = recordScope(deps, actor, entries, params?.id, clientCheckRecord, flag),
    old = g.s.one(
      "SELECT * FROM bill_mb_checks WHERE company_id=? AND entry_id=? AND level=? AND deleted_at IS NULL",
      g.s.c,
      row.id,
      String(b.level ?? ""),
    ),
    bill =
      row.item_id &&
      g.s.one(
        "SELECT b.state FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.id=?",
        row.item_id,
      );
  check(row.state === "APPROVED", 409, "Only an approved entry is checked with the client");
  check(Object.hasOwn(allLevels, b.level ?? ""), 422, "Choose who checked");
  check(!old || b.version !== undefined, 409, "This level has checked the entry already");
  check(!old || old.created_by === actor.userId, 403, "Only the person who recorded it corrects it");
  check(!old || old.version === b.version, 409, "Record changed");
  check(!old || bill?.state !== "CERTIFIED", 409, "The client certified this bill already");
  check(whole(b.checkedMilli), 422, "Enter the checked quantity");
  check(!row.stage_id || b.checkedMilli <= 100000, 422, "A stage is done up to 100 %");
  const difference = row.quantity_milli - b.checkedMilli,
    reason = textOf(b.reason, "The reason is too long", { most: 300 }),
    file =
      old && b.photoIds === undefined && b.fileId === undefined
        ? old.file_id
        : clientPaper(g, b.fileId ?? b.photoIds?.[0], "Add a photo of the signed sheet");
  check(!difference || reason?.length >= 5, 422, "Give a reason for the difference");
  return atomic(deps.db, () => {
    const fields = {
        level: b.level,
        checked_by_name: textOf(b.name, "Write who checked", { needed: true, most: 80 }),
        checked_by_firm: textOf(b.firm, "Write the firm", { needed: true, most: 120 }),
        checked_on: dayOf(b.checkedOn, "Check the day", { needed: true, latest: g.day }),
        place: textOf(b.place, "Check the place"),
        checked_milli: b.checkedMilli,
        difference_milli: difference,
        reason: difference ? reason : null,
        file_id: file,
      },
      id = g.s.save(
        table,
        old
          ? fields
          : { project_id: g.projectId, entry_id: row.id, ...fields, ...offlineFacts(g, b.offline) },
        old,
      );
    check(fields.checked_on >= row.measured_on, 422, "The check comes after the measurement");
    if (file !== old?.file_id) linkPaper(g, table, id, file, row.reference, key);
    // The last check stands on the entry too.
    const last = checksOf(g, [row.id]).get(row.id).at(-1);
    g.s.save(
      entries,
      {
        checked_on: last.checked_on,
        checked_by_name: last.checked_by_name,
        checked_by_firm: last.checked_by_firm,
        check_level: last.level,
        checked_milli: last.checked_milli,
        check_note: last.reason,
        check_file_id: last.file_id,
      },
      row,
    );
    return {
      id: row.id,
      reference: row.reference,
      check: checkView(g, checksOf(g, [row.id]).get(row.id).find((c) => c.id === id)),
    };
  });
}
// ---------- the share that is checked ----------
// By value, for each level, against the share that the contract states. Without a rule
// the page says so and judges nothing.
export function sharesOf(g, opt, list, checks) {
  const rule = opt("client_check_pct"),
    all = sum(list.map((e) => ({ amountPaise: valueOf(g, e) })));
  return Object.entries(allLevels).map(([level, label]) => {
    const done = sum(
        list
          .filter((e) => checks.get(e.id)?.some((c) => c.level === level))
          .map((e) => ({ amountPaise: valueOf(g, e) })),
      ),
      needBp = Object.hasOwn(checkLevels, level) && rule ? rule[level] * 100 : null,
      shareBp = mulDiv(done, 10000, all);
    return {
      level,
      label,
      needBp,
      shareBp,
      donePaise: done,
      allPaise: all,
      // A share is reached in whole paise, not in its rounded per cent.
      word: !needBp ? "NO_RULE" : all && BigInt(done) * 10000n >= BigInt(all) * BigInt(needBp) ? "ON_PLAN" : "SHORT",
    };
  });
}
export function listChecks(deps, { actor, query: q = {} }) {
  const g = billScope(deps, actor, q.projectId, measureView, flag),
    time = monthOf(g, q),
    { opt } = contractRules(g),
    list = g.s.all(
      `SELECT e.*,b.reference bill FROM bill_mb_entries e LEFT JOIN bill_client_bill_items i ON i.id=e.item_id LEFT JOIN bill_bills b ON b.id=i.bill_id
       WHERE e.company_id=? AND e.project_id=? AND e.state='APPROVED' AND e.measured_on BETWEEN ? AND ? AND e.deleted_at IS NULL ORDER BY e.measured_on,e.reference LIMIT 500`,
      g.s.c,
      g.projectId,
      time.from,
      time.to,
    ),
    checks = checksOf(g, list.map((e) => e.id)),
    records = can(actor, clientCheckRecord, { projectId: g.projectId });
  return {
    ...time,
    projectId: g.projectId,
    today: g.day,
    rows: list.map((e) => ({
      id: e.id,
      reference: e.reference,
      itemCode: e.item_code,
      description: e.description,
      place: e.place,
      unit: e.unit,
      quantityMilli: e.quantity_milli,
      amountPaise: valueOf(g, e),
      measuredOn: e.measured_on,
      bill: e.bill ?? null,
      checks: (checks.get(e.id) ?? []).map((c) => checkView(g, c)),
    })),
    checked: list.filter((e) => checks.has(e.id)).length,
    shares: sharesOf(g, opt, list, checks),
    can: { record: records },
  };
}
export const routes = [
  ["get", "/bill/client-checks", measureView, listChecks],
  ["post", "/bill/mb-entries/:id/check", clientCheckRecord, recordCheck],
];
