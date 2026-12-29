// What of a need is asked for and came already. Stores holds the requisitions, the
// issues and the returns; this file only reads them, by the elements that stand on
// the lines of a requisition. It answers the planning (needs.js), and says what of
// the material the work has used against its norm.
import { storesReport } from "../../../shared/stores.js";
import { doneStates } from "../../../shared/site.js";
import { useWords } from "../../../shared/siteRequisitions.js";
import { check } from "../eng/validators.js";
import { share, unitOf } from "../inv/posting.js";
import { wastageOf } from "../inv/standards.js";
import { convert } from "../mdm/units.js";
import { registerCoverSource } from "./needs.js";
import { may } from "./service.js";
const nothing = ["REJECTED", "WITHDRAWN", "CANCELLED"],
  // The rest of these is still on its way. An issued or closed one gives no more.
  going = ["DRAFT", "SUBMITTED", "RETURNED", "BLOCKED", "APPROVED"];
// What left the store for a line and stayed at the work: each return is taken off
// once, by Stores.
const netIssued = `(SELECT coalesce(sum(i.quantity_milli-i.returned_milli),0) FROM inv_issues i JOIN inv_issue_slips d ON d.id=i.slip_id AND d.state='POSTED' AND d.deleted_at IS NULL
  WHERE i.requisition_line_id=l.id AND i.deleted_at IS NULL)`;
const overlap = (a, b, from, to) => Math.max(0, Math.min(b, to) - Math.max(a, from));
// The parts of one line in their order. What was issued is for the first elements,
// so the parts add up to the line to the last thousandth.
export function coverLine(line, parts) {
  const open = going.includes(line.state) ? line.quantity_milli : line.issued_milli;
  let at = 0;
  return parts.map((p) => {
    const from = at,
      to = (at += p.quantity_milli),
      part = (milli) =>
        p.quantity_milli ? share(p.source_milli, milli, p.quantity_milli) : 0,
      supplied = part(overlap(from, to, 0, line.net));
    return {
      key: p.source_key,
      supplied,
      // Too small to count in the unit of the store: it goes with its line.
      open: p.quantity_milli
        ? Math.min(
            p.source_milli - supplied,
            part(overlap(from, to, line.issued_milli, open)),
          )
        : open
          ? p.source_milli
          : 0,
    };
  });
}
export function coverageOf(g, keys) {
  const out = new Map();
  if (!keys.length) return out;
  const rows = g.s.all(
    `SELECT e.*,l.quantity_milli line_milli,l.issued_milli,r.state,${netIssued} net FROM inv_requisition_elements e
     JOIN inv_requisition_lines l ON l.id=e.requisition_line_id AND l.deleted_at IS NULL JOIN inv_requisitions r ON r.id=l.requisition_id AND r.deleted_at IS NULL
     WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL AND r.state NOT IN (${nothing.map((x) => `'${x}'`)})
       AND e.requisition_line_id IN (SELECT requisition_line_id FROM inv_requisition_elements WHERE company_id=? AND project_id=? AND source_key IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL)
     ORDER BY e.requisition_line_id,e.position`,
    g.s.c,
    g.projectId,
    g.s.c,
    g.projectId,
    JSON.stringify(keys),
  );
  for (const parts of Map.groupBy(rows, (r) => r.requisition_line_id).values()) {
    const [l] = parts;
    for (const c of coverLine({ ...l, quantity_milli: l.line_milli }, parts)) {
      const sum = out.get(c.key) ?? { supplied: 0, open: 0 };
      sum.supplied += c.supplied;
      sum.open += c.open;
      out.set(c.key, sum);
    }
  }
  return out;
}
// ---------- ready concrete ----------
// Concrete does not come from Stores. The module that takes it (ERP-105) puts itself
// here: `ask` makes the request of cleared elements, `cover` answers like the source
// above. Until then nothing can be asked for, and the page says so.
let concrete = null;
export function registerConcreteDesk(desk) {
  check(
    !concrete && [desk?.ask, desk?.cover].every((f) => typeof f === "function"),
    409,
    "There is one source already",
  );
  concrete = desk;
  return () => (concrete = null);
}
export const concreteDesk = () => concrete;
// It answers a function that takes the source away again.
export const dropCover = registerCoverSource((g, { item, lines }) => {
  const mix = lines.filter((l) => l.kind === "CONCRETE");
  return new Map([
    ...coverageOf(
      g,
      lines.filter((l) => l.kind === "STORE").map((l) => l.key),
    ),
    ...(concrete && mix.length ? concrete.cover(g, { item, lines: mix }) : []),
  ]);
});
// ---------- the norm of an activity ----------
// The material plan of the approved schedule gives an activity its materials: the
// quantity of a material over the quantity of the activity is the norm.
export function normsOf(g, item) {
  const { s } = g,
    a = item.activity_id && s.find("plan_activities", item.activity_id);
  if (!a) return [];
  return s
    .all(
      "SELECT * FROM plan_resources WHERE company_id=? AND project_id=? AND activity_id=? AND kind='Material' AND deleted_at IS NULL ORDER BY item",
      s.c,
      g.projectId,
      a.id,
    )
    .map((r) => {
      const wbsCode = a.wbs_code ?? item.wbs_code,
        found = itemOf(g, wbsCode, r.item),
        unit = found && unitOf(s, found.id),
        milli = unit ? convert(s, found.id, r.quantity_milli, r.unit, unit) : null;
      return {
        material: r.item,
        wbsCode,
        item: found,
        unit: unit ?? r.unit,
        // So much of the material for so much of the work.
        milli,
        workMilli: a.quantity_milli,
        workUnit: a.unit,
        gap: !found
          ? "The material has no item code"
          : milli === null
            ? "The item master has no factor for this unit"
            : !a.quantity_milli
              ? "The activity has no quantity"
              : null,
      };
    });
}
// The plan names its materials like the master or like the budget.
function itemOf(g, wbsCode, name) {
  const { s } = g;
  return (
    s.one(
      "SELECT * FROM mdm_items WHERE company_id=? AND project_id=? AND lower(name)=lower(?) AND in_use=1 AND deleted_at IS NULL",
      s.c,
      g.projectId,
      name,
    ) ??
    s.one(
      `SELECT i.* FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id AND d.kind='BUDGET' AND d.state='APPROVED' AND d.deleted_at IS NULL
       JOIN mdm_items i ON i.id=l.item_id AND i.in_use=1 AND i.deleted_at IS NULL
       WHERE l.company_id=? AND l.project_id=? AND l.wbs_code=? AND lower(l.resource)=lower(?) AND l.deleted_at IS NULL LIMIT 1`,
      s.c,
      g.projectId,
      wbsCode,
      name,
    ) ??
    null
  );
}
// So much of a material for so much work, with the loss that Stores allows.
export function normQuantity(norm, doneMilli, lossBp = 0) {
  const top = BigInt(norm.milli) * BigInt(doneMilli) * BigInt(10000 + lossBp),
    under = BigInt(norm.workMilli) * 10000n;
  return Number((2n * top + under) / (2n * under));
}
// ---------- used against allowed ----------
// Several items of the desk do one activity, a day each. The material is for the
// activity, so the work and the material of all of them are held together.
export const sameWork = (g, item) =>
  item.activity_id
    ? g.s.all(
        "SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND activity_id=? AND state<>'REJECTED' AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        item.activity_id,
      )
    : [item];
export function materialUse(g, item) {
  const { s } = g,
    works = sameWork(g, item),
    norms = normsOf(g, item),
    used = s.all(
      `SELECT i.item_id,m.name,m.code,i.unit,sum(i.quantity_milli-i.returned_milli) milli,sum(i.quantity_milli) issued,sum(coalesce(i.value_paise,0)) value FROM inv_issues i
       JOIN inv_issue_slips d ON d.id=i.slip_id AND d.state='POSTED' AND d.acknowledged_at IS NOT NULL AND d.deleted_at IS NULL
       JOIN inv_requisition_lines l ON l.id=i.requisition_line_id JOIN inv_requisitions r ON r.id=l.requisition_id JOIN mdm_items m ON m.id=i.item_id
       WHERE i.company_id=? AND i.project_id=? AND r.source_work_item_id IN (SELECT value FROM json_each(?)) AND i.deleted_at IS NULL GROUP BY i.item_id,i.unit ORDER BY m.name`,
      s.c,
      g.projectId,
      JSON.stringify(works.map((w) => w.id)),
    );
  return used.map((u) => {
    const norm = norms.find((n) => n.item?.id === u.item_id && !n.gap),
      done = norm
        ? works.reduce(
            (n, w) =>
              n + (w.unit === norm.workUnit ? (w.actual_milli ?? 0) : 0),
            0,
          )
        : 0,
      row = {
        itemId: u.item_id,
        item: u.name,
        itemCode: u.code,
        unit: u.unit,
        usedMilli: u.milli,
        doneMilli: norm ? done : null,
        workUnit: norm?.workUnit ?? null,
        allowedMilli: null,
        word: null,
        // Why there is nothing to compare with.
        reason: !norm
          ? "The plan has no norm for this material"
          : !done
            ? "Nothing is done yet"
            : null,
        overMilli: 0,
        overPaise: null,
      };
    if (row.reason) return row;
    const plain = normQuantity(norm, done),
      allowed = normQuantity(norm, done, wastageOf(g, u.item_id)),
      over = Math.max(0, u.milli - allowed);
    return {
      ...row,
      allowedMilli: allowed,
      word: over
        ? useWords.EXCESS
        : u.milli < plain
          ? useWords.SAVING
          : useWords.WITHIN,
      overMilli: over,
      // At the rate of the issues, for those who may see the values of Stores.
      overPaise:
        over && u.issued && may(g, storesReport)
          ? share(u.value, over, u.issued)
          : null,
    };
  });
}
export const canStillAsk = (item) => !doneStates.includes(item.state);
