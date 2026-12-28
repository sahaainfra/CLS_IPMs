import { indentStates } from "../../../shared/procurement.js";
import { convert } from "../mdm/units.js";
import { unitOf } from "./posting.js";
// What will bring a material that the store does not have: transfers on the
// road, open deliveries of approved orders, orders still being made, and
// indents. The first that is enough covers the rest.
const orderWords = (o) =>
  o.gate_words?.startsWith("Waiting for a revision")
    ? "Waiting for a revision"
    : o.gate_result === "Blocked"
      ? "Blocked by budget"
      : {
          DRAFT: "Draft",
          RETURNED: "Sent back",
          SUBMITTED: "Waiting for approval",
        }[o.state];
export function sources(g, itemId, wbsCode) {
  const { s } = g,
    here = [s.c, g.projectId, itemId];
  const road = s
    .all(
      `SELECT t.id,t.reference,l.unit,sum(l.dispatched_milli-l.received_milli-l.damaged_milli) AS milli FROM inv_transfer_lines l
       JOIN inv_transfers t ON t.id=l.transfer_id WHERE t.company_id=? AND t.to_project_id=? AND coalesce(l.to_item_id,l.item_id)=?
       AND t.state='DISPATCHED' AND t.deleted_at IS NULL AND l.deleted_at IS NULL GROUP BY t.id,t.reference,l.unit ORDER BY t.reference`,
      ...here,
    )
    .map((t) => ({ ...t, kind: "TRANSFER", words: "In transit" }));
  const due = s
    .all(
      `SELECT o.id,o.reference,l.unit,l.wbs_code,min(x.due_on) AS due_on,sum(x.quantity_milli-x.received_milli-x.short_milli) AS milli FROM proc_order_schedules x
       JOIN proc_order_lines l ON l.id=x.order_line_id JOIN proc_orders o ON o.id=l.order_id
       WHERE x.company_id=? AND x.project_id=? AND l.item_id=? AND o.type IN ('PO','OPENING') AND o.state IN ('APPROVED','ISSUED')
       AND x.state IN ('OPEN','PART') AND x.deleted_at IS NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL
       GROUP BY o.id,o.reference,l.unit,l.wbs_code ORDER BY due_on,o.reference`,
      ...here,
    )
    .map((o) => ({ ...o, kind: "ORDER", words: "On order" }));
  const making = s
    .all(
      `SELECT o.id,o.reference,o.state,l.unit,l.wbs_code,l.indent_line_id,l.quantity_milli AS milli,l.gate_result,l.gate_words FROM proc_order_lines l
       JOIN proc_orders o ON o.id=l.order_id WHERE l.company_id=? AND l.project_id=? AND l.item_id=? AND o.type='PO'
       AND o.state IN ('DRAFT','RETURNED','SUBMITTED') AND l.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY o.reference`,
      ...here,
    )
    .map((o) => ({ ...o, kind: "ORDER", words: orderWords(o) }));
  const inOrder = new Map();
  for (const o of making)
    inOrder.set(
      o.indent_line_id,
      (inOrder.get(o.indent_line_id) ?? 0) + o.milli,
    );
  const asked = s
    .all(
      `SELECT l.id AS line_id,i.id,i.reference,i.state,l.unit,l.wbs_code,l.quantity_milli-l.ordered_milli AS milli,l.gate_result FROM proc_indent_lines l
       JOIN proc_indents i ON i.id=l.indent_id WHERE l.company_id=? AND l.project_id=? AND l.item_id=?
       AND i.state IN ('DRAFT','RETURNED','SUBMITTED','APPROVED') AND l.deleted_at IS NULL AND i.deleted_at IS NULL ORDER BY i.reference`,
      ...here,
    )
    .map((i) => ({
      ...i,
      kind: "INDENT",
      milli: i.milli - (inOrder.get(i.line_id) ?? 0),
      words:
        i.gate_result === "Blocked" && i.state !== "APPROVED"
          ? "Blocked by budget"
          : indentStates[i.state],
    }));
  // What is bought for the same work comes first.
  const near = (list) =>
    [...list].sort(
      (a, b) => Number(b.wbs_code === wbsCode) - Number(a.wbs_code === wbsCode),
    );
  return [...road, ...due, ...near(making), ...near(asked)].filter(
    (x) => x.milli > 0,
  );
}
export function coverOf(g, { itemId, wbsCode, restMilli }) {
  const unit = unitOf(g.s, itemId),
    cover = [];
  let left = restMilli;
  if (left > 0)
    for (const x of sources(g, itemId, wbsCode)) {
      if (!left) break;
      // An order in a unit that the item has no factor for is named. It cannot
      // be compared, so nothing more is bought before a person has looked at it.
      const here = convert(g.s, itemId, x.milli, x.unit, unit),
        same = here !== null,
        takes = same ? Math.min(left, here) : left;
      left -= takes;
      cover.push({
        kind: x.kind,
        id: x.id,
        reference: x.reference,
        coversMilli: same ? takes : null,
        openMilli: x.milli,
        unit: x.unit,
        on: x.due_on ?? null,
        words: x.words,
      });
    }
  return { cover, uncoveredMilli: left };
}
