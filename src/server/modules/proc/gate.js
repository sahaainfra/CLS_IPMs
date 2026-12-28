import { entries, gate } from "../bud/ledger.js";
import {
  gateWords,
  orderWords,
  waitsForCode,
} from "../../../shared/procurement.js";
import { mostOf } from "./followUps.js";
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
// What an amendment asks of the budget: only the increase of each budget line
// over the order in force. A decrease always passes.
export function askIncrease(g, before, after) {
  const { lines: budget } = budgetInForce(g),
    first = new Map(before.map((l) => [l.id, l])),
    more = after.map(
      (l) => l.quantity_milli - (first.get(l.id)?.quantity_milli ?? 0),
    ),
    given = releases(
      g,
      after.map((l, i) => ({ ...l, quantity_milli: Math.max(0, more[i]) })),
    ),
    asked = new Map();
  const lines = after.map((line, i) => {
    const name = line.hire_terms
        ? line.description
        : (g.s.find("mdm_items", line.item_id)?.name ?? line.description),
      now = budgetLine(budget, line.wbs_code, {
        id: line.hire_terms ? "-" : (line.item_id ?? "-"),
        name,
      }),
      item = now?.resource ?? name,
      key = line.wbs_code + "\n" + item.toLowerCase(),
      l = {
        ...line,
        item,
        now,
        moreMilli: !now || now.unit === line.unit ? more[i] : 0,
        morePaise:
          line.taxable_paise - (first.get(line.id)?.taxable_paise ?? 0),
        release: given[i],
        key,
      },
      sum = asked.get(key) ?? {
        line: l,
        paise: 0,
        milli: 0,
        back: 0,
        backMilli: 0,
      };
    sum.paise += l.morePaise;
    sum.milli += l.moreMilli;
    sum.back += given[i].paise;
    sum.backMilli += given[i].milli;
    asked.set(key, sum);
    return l;
  });
  for (const sum of asked.values()) {
    const { item, unit, wbs_code } = sum.line,
      amountPaise = Math.max(0, sum.paise),
      quantityMilli = Math.max(0, sum.milli);
    const answer =
      (amountPaise || quantityMilli) &&
      gate(
        g,
        { stage: "PO", wbsCode: wbs_code, item, quantityMilli, amountPaise },
        false,
        false,
        { paise: sum.back, milli: sum.backMilli },
      );
    Object.assign(sum, {
      answer,
      gate_result: answer ? answer.decision : "Allowed",
      gate_words: answer
        ? orderWords(answer, { item, unit })
        : "No increase for the budget",
    });
  }
  return lines.map(({ key, ...l }) => {
    const { answer, gate_result, gate_words } = asked.get(key);
    return { ...l, answer, gate_result, gate_words };
  });
}
const openOrders = ["DRAFT", "RETURNED", "SUBMITTED"];
export const orderLines = (g, orderId) =>
  g.s.all(
    "SELECT * FROM proc_order_lines WHERE company_id=? AND order_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    g.s.c,
    orderId,
  );
// What each line gives back of its indent's commitment, for the quantity it takes.
export function releases(g, lines) {
  const open = new Map(
    entries(g)
      .filter((r) => r.kind === "COMMITTED")
      .map((r) => [r.event_id, { paise: r.open, milli: r.openQty }]),
  );
  return lines.map((l) => {
    const left = l.indent_line_id && open.get(l.indent_line_id);
    if (!left?.milli) return { paise: 0, milli: 0 };
    const milli = Math.min(l.quantity_milli, left.milli),
      paise =
        milli === left.milli
          ? left.paise
          : Math.round((left.paise * milli) / left.milli);
    left.paise -= paise;
    left.milli -= milli;
    return { paise, milli };
  });
}
// Material that came before its order stands in the actual cost already. The
// order that is planned for it is asked for the difference only.
export function receivedBefore(g, lines) {
  const planned = g.s.all(
    `SELECT k.order_line_id,k.quantity_milli,k.linked_order_milli,l.event_id,l.accepted_milli-l.linked_milli-l.returned_milli-l.closed_milli AS left_milli
     FROM inv_grn_order_links k JOIN inv_grn_lines l ON l.id=k.grn_line_id
     WHERE k.company_id=? AND k.project_id=? AND k.state='PLANNED' AND k.deleted_at IS NULL AND l.event_id IS NOT NULL`,
    g.s.c,
    g.projectId,
  );
  if (!planned.length) return lines.map(() => ({ paise: 0, milli: 0 }));
  const open = new Map(entries(g).map((r) => [r.event_id, r]));
  return lines.map((l) => {
    const back = { paise: 0, milli: 0 };
    for (const k of planned.filter((x) => x.order_line_id === l.id)) {
      const e = open.get(k.event_id);
      // Only what stands on the same line of the budget gives room there.
      if (
        e?.kind !== "ACTUAL" ||
        e.wbs_code !== l.wbs_code ||
        e.item !== l.item
      )
        continue;
      // An order that is smaller than the receipt takes its own quantity only.
      const part = Math.min(
        1,
        // Both in the store's unit, by what the plan counted in the order's.
        Math.min(
          k.quantity_milli,
          mostOf(g, l.quantity_milli) *
            (k.quantity_milli / (k.linked_order_milli ?? k.quantity_milli)),
        ) / k.left_milli,
      );
      back.paise += Math.round(e.open * part);
      back.milli += Math.round(e.openQty * part);
    }
    return back;
  });
}
// Asks the budget for every line of an order that is not decided yet: its value
// without GST, against what is left once the indent's commitment is back.
export function askOrder(g, orderId, keep = true) {
  const { lines: budget } = budgetInForce(g),
    lines = orderLines(g, orderId),
    given = releases(g, lines),
    taken = new Map(),
    // A hire or a service is named by its budget line, goods by their item.
    names = lines.map((line) => {
      const name = line.hire_terms
          ? line.description
          : (g.s.find("mdm_items", line.item_id)?.name ?? line.description),
        now = budgetLine(budget, line.wbs_code, {
          id: line.hire_terms ? "-" : (line.item_id ?? "-"),
          name,
        });
      return { now, item: now?.resource ?? name };
    }),
    before = receivedBefore(
      g,
      lines.map((l, i) => ({ ...l, item: names[i].item })),
    );
  return lines.map((line, i) => {
    const { now, item } = names[i],
      // A lump sum of the budget has no quantity to compare.
      milli = !now || now.unit === line.unit ? line.quantity_milli : 0,
      key = line.wbs_code + "\n" + item.toLowerCase(),
      sum = taken.get(key) ?? {
        paise: 0,
        milli: 0,
        back: 0,
        backMilli: 0,
        received: 0,
      };
    sum.paise += line.taxable_paise;
    sum.milli += milli;
    sum.back += given[i].paise + before[i].paise;
    sum.backMilli += given[i].milli + before[i].milli;
    sum.received += before[i].paise;
    taken.set(key, sum);
    const answer = gate(
        g,
        {
          stage: "PO",
          wbsCode: line.wbs_code,
          item,
          quantityMilli: sum.milli,
          amountPaise: sum.paise,
        },
        false,
        false,
        { paise: sum.back, milli: sum.backMilli, received: sum.received },
      ),
      next = {
        budget_line_id: now?.id ?? line.budget_line_id,
        cost_code: now?.cost_code ?? line.cost_code,
        gate_result: answer.decision,
        gate_words: orderWords(answer, { item, unit: line.unit }),
      };
    if (keep && Object.entries(next).some(([k, v]) => line[k] !== v))
      g.s.save("proc_order_lines", next, line);
    return { ...line, ...next, item, now, milli, release: given[i], answer };
  });
}
// The same question for one line that is not saved.
export function askLine(g, { unit, ...line }) {
  const answer = gate(g, { stage: "PO", ...line }, false, false);
  return {
    result: answer.decision,
    words: orderWords(answer, { item: line.item, unit }),
  };
}
export function askOpenOrders(g) {
  for (const { id } of g.s.all(
    `SELECT id FROM proc_orders WHERE company_id=? AND project_id=? AND type<>'OPENING' AND deleted_at IS NULL AND state IN ('${openOrders.join("','")}') ORDER BY created_at,rowid`,
    g.s.c,
    g.projectId,
  ))
    askOrder(g, id);
}
