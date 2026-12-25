import { gate } from "../bud/ledger.js";
import { gateWords, waitsForCode } from "../../../shared/procurement.js";
import { budgetInForce, budgetLine } from "./service.js";
// Asks the budget for one line of a procurement document. `before` is what
// earlier lines of the same document take from the same budget line.
export function gateOf(g, line, { stage = "PR", before = undefined } = {}) {
  const { milli = 0, paise = 0 } = before ?? {};
  const answer = gate(
    g,
    {
      stage,
      wbsCode: line.wbsCode,
      item: line.item,
      quantityMilli: line.quantityMilli + milli,
      amountPaise: line.amountPaise + paise,
    },
    false,
    false,
  );
  return {
    result: answer.decision,
    words: gateWords(answer, line, before),
    found: answer.found,
    blocked: answer.blocked,
    leftMilli: answer.quantityLeft - milli,
    leftPaise: answer.balance - paise,
    // What the button for a budget revision needs.
    revision: {
      reasonType: answer.reasonType,
      wbsCode: line.wbsCode,
      item: line.item,
      budgetId: answer.budgetId,
      open: answer.open && {
        id: answer.open.id,
        revision: answer.open.revision,
      },
      canAmend: answer.canAmend && !!answer.budgetId,
    },
  };
}
const openIndents = ["DRAFT", "RETURNED", "SUBMITTED"];
const indentLines = (g, where, ...values) =>
  g.s.all(
    `SELECT l.*,i.state AS indent_state FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id
     WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND i.deleted_at IS NULL AND ${where} ORDER BY l.created_at,l.rowid`,
    g.s.c,
    g.projectId,
    ...values,
  );
// Asks the budget again for every line of an indent that is not decided yet,
// keeps what changed and gives the answers. Lines share what the budget has
// left, in their order. A line that was split counts before its rest.
export function askIndent(g, indentId, keep = true) {
  const { lines: budget } = budgetInForce(g),
    taken = new Map(),
    out = [];
  const take = (key, l) => {
    const t = taken.get(key) ?? { milli: 0, paise: 0 };
    taken.set(key, {
      milli: t.milli + l.quantity_milli,
      paise: t.paise + l.amount_paise,
    });
  };
  for (const line of indentLines(g, "l.indent_id=?", indentId)) {
    const item = line.item_id && g.s.find("mdm_items", line.item_id),
      name = item?.name || line.description,
      now = budgetLine(budget, line.wbs_code, {
        id: line.item_id ?? "-",
        name,
      }),
      resource = now?.resource ?? name,
      rate = now?.rate_paise ?? line.expected_rate_paise,
      amount = Math.round((line.quantity_milli * rate) / 1000),
      key = line.wbs_code + "\n" + resource.toLowerCase();
    if (line.split_from_id)
      for (const first of indentLines(g, "l.id=?", line.split_from_id))
        if (
          first.indent_id !== indentId &&
          openIndents.includes(first.indent_state)
        )
          take(key, first);
    // Without an item code nothing can be bought, so the budget waits too.
    const answer =
      item &&
      gateOf(
        g,
        {
          wbsCode: line.wbs_code,
          item: resource,
          unit: line.unit,
          quantityMilli: line.quantity_milli,
          amountPaise: amount,
        },
        { before: taken.get(key) },
      );
    if (answer) take(key, { ...line, amount_paise: amount });
    const next = {
      budget_line_id: now?.id ?? null,
      cost_code: now?.cost_code || costCodeOf(g, item?.code) || null,
      budget_rate_paise: now?.rate_paise ?? 0,
      amount_paise: amount,
      gate_result: answer?.result ?? null,
      gate_words: answer?.words ?? waitsForCode,
      left_after_milli:
        now && answer ? answer.leftMilli - line.quantity_milli : null,
      left_after_paise: now && answer ? answer.leftPaise - amount : null,
    };
    if (keep && Object.entries(next).some(([k, v]) => line[k] !== v))
      g.s.save(
        "proc_indent_lines",
        next,
        g.s.find("proc_indent_lines", line.id),
      );
    out.push({ ...line, ...next, item, answer });
  }
  return out;
}
export function askOpenIndents(g) {
  for (const { id } of g.s.all(
    "SELECT id FROM proc_indents WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state IN ('DRAFT','RETURNED','SUBMITTED') ORDER BY created_at,rowid",
    g.s.c,
    g.projectId,
  ))
    askIndent(g, id);
}
// The cost code that Finance gave the category of an item. An item code starts
// with the code of its category.
function costCodeOf(g, itemCode) {
  return (
    itemCode &&
    g.s.one(
      `SELECT c.code FROM fin_category_mappings m JOIN fin_cost_codes c ON c.id=m.cost_code_id, json_each(m.item_categories) j
       WHERE m.company_id=? AND m.deleted_at IS NULL AND j.value=?`,
      g.s.c,
      itemCode.split("-")[0],
    )?.code
  );
}
