import { cash } from "../../../shared/rupees.js";
import { fullDate } from "../../../shared/longDate.js";
import { debitKinds } from "../../../shared/debitNotes.js";
import { notPosted } from "../../../shared/subStatements.js";
import { budgetView } from "../../../shared/subcontracts.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { budgetComparison, wordOf } from "./budgetComparison.js";
import { guarantees } from "./financeLedger.js";
import { account as materialAccount } from "./materialLedger.js";
import { materialScope } from "./materialIssues.js";
import { settingOf } from "./values.js";
// The rows of each statement. `x` is one project with its papers and period;
// every figure comes from the paper that made it.
export const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const money = (key, label, width = 17) => ({
    key,
    label,
    type: "money",
    width,
  }),
  text = (key, label, width = 16) => ({ key, label, width }),
  day = (key, label) => ({ key, label, type: "day", width: 13 }),
  quantity = (key, label) => ({ key, label, type: "quantity", width: 13 });
const page = (path, id, project) =>
  path + "?" + new URLSearchParams({ id, project });
const billLink = (b) => page("/ctr/sub-bills", b.id, b.project_id),
  noteLink = (n) => page("/ctr/debit-notes", n.id, n.project_id),
  orderLink = (o) =>
    page(
      o.source === "OPENING" ? "/ctr/opening-work-orders" : "/ctr/work-orders",
      o.id,
      o.project_id,
    );
const within = (x, d) => !!d && d >= x.from && d <= x.to;
export const approved = (rows) => rows.filter((r) => r.state === "APPROVED");
// The amount of one kind of line on a bill.
export const taken = (b, ...codes) =>
  sum(
    b.lines.filter((l) => codes.includes(l.code)),
    "paise",
  );
const taxes = ["CGST", "SGST", "IGST"],
  short = {
    RETENTION: "retention",
    SECURITY: "security deposit",
    ADVANCE: "advance",
    DEBIT: "debit note",
    WAGES: "wages paid on behalf",
    MATERIAL: "material",
    CHARGE: "material on charge",
    TDS: "TDS",
    CESS: "labour cess",
  };
const added = (b) =>
    sum(
      b.lines.filter((l) => l.kind === "ADD"),
      "paise",
    ),
  // A bill below nothing pays nothing. The rest goes to the next bill.
  cut = (b) =>
    sum(
      b.lines.filter((l) => l.kind === "DEDUCT"),
      "paise",
    ) - b.carried_paise;
// The entries that move the balance of the account, up to a day.
export function entriesOf(x) {
  const rows = [];
  const put = (on, row) => rows.push({ project: x.projectId, day: on, ...row });
  for (const b of approved(x.bills)) {
    const gst = taken(b, ...taxes),
      more = added(b) - gst,
      cuts = b.lines.filter((l) => l.kind === "DEDUCT" && l.paise);
    put(b.approved_on, {
      kind: "BILL",
      document: b.reference,
      link: billLink(b),
      order: b.order_no,
      debit: cut(b),
      credit: b.gross_paise + added(b),
      running: b.running_no,
      parts: [
        { name: "Gross", paise: b.gross_paise },
        ...(gst ? [{ name: "GST", paise: gst }] : []),
        ...(more ? [{ name: "Other additions", paise: more }] : []),
        ...cuts.map((l) => ({ name: l.name, paise: -l.paise })),
      ],
      description:
        "RA " +
        b.running_no +
        ": gross " +
        cash(b.gross_paise) +
        (gst ? " + GST " + cash(gst) : "") +
        (more ? " + " + cash(more) : "") +
        (cuts.length
          ? "; less " +
            cuts
              .map((l) => (short[l.code] ?? l.name) + " " + cash(l.paise))
              .join(", ")
          : ""),
    });
    // Finance posts payments on the bill until it keeps a book of them.
    if (b.paid_paise)
      put(b.paid_on, {
        kind: "PAYMENT",
        document: b.reference,
        link: billLink(b),
        order: b.order_no,
        debit: b.paid_paise,
        description: "Paid by Finance",
      });
  }
  for (const n of approved(x.notes)) {
    const bill = x.bills.find((b) => b.id === n.bill_id);
    put(n.day, {
      kind: "NOTE",
      document: n.reference,
      link: noteLink(n),
      order: n.order_no,
      words: n.words,
      taken: bill?.reference ?? null,
      description:
        n.words +
        (bill
          ? " (taken on " + bill.reference + ")"
          : " (not taken on a bill yet)"),
    });
  }
  // An advance is paid, and kept as advance left until the bills take it back.
  // It does not change what is payable.
  for (const a of approved(x.advances))
    put(a.approved_on, {
      kind: "ADVANCE",
      document: a.reference,
      link: page("/ctr/advances", a.id, a.project_id),
      order: a.order_no,
      debit: a.amount_paise,
      credit: a.amount_paise,
      description: "Advance paid, kept under advance left",
    });
  for (const r of approved(x.releases))
    put(r.approved_on, {
      kind: "RELEASE",
      document: r.reference,
      link: page("/ctr/retention", r.id, r.project_id),
      order: r.order_no,
      credit: r.amount_paise,
      description:
        r.kindCode === "SECURITY"
          ? "Security deposit released"
          : "Retention released",
    });
  return rows.sort(
    (a, b) =>
      a.day.localeCompare(b.day) || a.document.localeCompare(b.document),
  );
}
const moved = (rows) => sum(rows, "credit") - sum(rows, "debit");
// The day of the statement on which an amount is open, by the bills.
export const payableOf = (x) =>
  moved(entriesOf(x).filter((r) => r.day <= x.to));
export function openingWords(o) {
  if (o.source !== "OPENING") return null;
  return {
    paise: o.carried,
    bill: (o.last_bill_no ?? "").replace(/^RA\s*/i, "RA "),
  };
}
function account(x) {
  const all = entriesOf(x),
    before = all.filter((r) => r.day < x.from),
    now = all.filter((r) => within(x, r.day)),
    old = x.orders.map(openingWords).filter(Boolean),
    certified = sum(old, "paise");
  let balance = moved(before);
  const rows = [
    {
      kind: "OPENING",
      project: x.projectId,
      day: x.from,
      document: "Opening",
      balance: certified && !before.length ? null : balance,
      balanceWord: certified && !before.length ? notPosted : null,
      certified: certified || null,
      upTo: old
        .map((o) => o.bill)
        .filter(Boolean)
        .join(", "),
      description: certified
        ? "Before the ERP: certified " +
          cash(certified) +
          " to " +
          old
            .map((o) => o.bill)
            .filter(Boolean)
            .join(", ") +
          "; payments from Finance's opening balance"
        : "",
    },
    ...now.map((r) => {
      balance += (r.credit ?? 0) - (r.debit ?? 0);
      return { ...r, balance: r.debit || r.credit ? balance : null };
    }),
  ];
  const hold = [
    ...new Set(
      approved(x.bills)
        .filter((b) => b.approved_on <= x.to && b.hold)
        .map((b) => b.hold),
    ),
  ].join(" · ");
  rows.push({
    kind: "CLOSING",
    project: x.projectId,
    day: x.to,
    document: "Closing",
    balance,
    hold,
    description: "Payable" + (hold ? ", on hold: " + hold : ""),
    total: true,
  });
  return {
    columns: [
      day("day", "Date"),
      text("document", "Document", 13),
      text("description", "Description", 54),
      money("debit", "Debit"),
      money("credit", "Credit"),
      money("balance", "Balance"),
    ],
    rows,
    totals: {
      debit: sum(now, "debit"),
      credit: sum(now, "credit"),
      balance,
    },
    closing: balance,
    hold,
  };
}
// The bills of a period: those that wait and those that are approved.
const billsIn = (x) =>
  x.bills
    .filter(
      (b) =>
        ["SUBMITTED", "APPROVED"].includes(b.state) && within(x, b.billed_on),
    )
    .sort(
      (a, b) =>
        a.billed_on.localeCompare(b.billed_on) ||
        a.reference.localeCompare(b.reference),
    );
const wordOfBill = (b) =>
  b.state === "SUBMITTED"
    ? "Waiting for approval"
    : b.hold
      ? "On hold"
      : b.paid_paise >= b.net_paise
        ? "Paid"
        : "Approved";
const billHead = (b) => ({
  id: b.id,
  project: b.project_id,
  bill: b.reference,
  link: billLink(b),
  running: b.running_no,
  ra: "RA " + b.running_no,
  day: b.billed_on,
  firm: b.name,
  order: b.order_no,
});
function billwise(x) {
  let gross = 0;
  const rows = billsIn(x).map((b) => {
    const gst = taken(b, ...taxes),
      r = {
        ...billHead(b),
        gross: b.gross_paise,
        gst,
        retention: taken(b, "RETENTION"),
        advance: taken(b, "ADVANCE"),
        material: taken(b, "MATERIAL", "CHARGE"),
        notes: taken(b, "DEBIT", "WAGES"),
        tds: taken(b, "TDS"),
        cess: taken(b, "CESS"),
        net: b.net_paise,
        paid: b.paid_paise || null,
        paidWord: b.paid_paise ? null : notPosted,
        balance: b.net_paise - b.paid_paise,
        status: wordOfBill(b),
        hold: b.hold || "",
        due: b.due_on,
        cgst: taken(b, "CGST"),
        sgst: taken(b, "SGST"),
        igst: taken(b, "IGST"),
      };
    // Security deposit, interest and what the reviewer typed, less additions.
    r.other =
      cut(b) -
      (added(b) - gst) -
      r.retention -
      r.advance -
      r.material -
      r.notes -
      r.tds -
      r.cess;
    gross += r.gross;
    return { ...r, cumulative: gross };
  });
  const totals = {};
  for (const k of [
    "gross",
    "gst",
    "retention",
    "advance",
    "material",
    "notes",
    "tds",
    "cess",
    "other",
    "net",
    "paid",
    "balance",
  ])
    totals[k] = sum(rows, k);
  return {
    columns: [
      text("bill", "Bill", 13),
      text("ra", "RA no", 8),
      text("firm", "Subcontractor", 22),
      day("day", "Date"),
      money("gross", "Gross"),
      money("gst", "GST", 15),
      money("retention", "Retention", 15),
      money("advance", "Advance", 15),
      money("material", "Material", 15),
      money("notes", "Debit notes", 14),
      money("tds", "TDS", 14),
      money("cess", "Labour cess", 14),
      money("other", "Other", 13),
      money("net", "Net payable"),
      money("paid", "Paid", 14),
      money("balance", "Balance"),
      money("cumulative", "Total gross"),
      text("status", "Status", 14),
    ],
    rows,
    totals: {
      ...totals,
      ...(totals.paid
        ? {}
        : { paid: null, paidWord: rows.length ? notPosted : null }),
      cumulative: gross,
    },
  };
}
// The work of each order against its bills, and the budget line it stands on.
function workorder(x) {
  const { deps, actor, projectId } = x,
    seen = can(actor, budgetView, { projectId }),
    q = {
      projectId,
      by: "line",
      workOrderId: x.orderId ?? "",
      subcontractorId: x.firmId ?? "",
    },
    compared = budgetComparison(deps, actor, q),
    rows = x.items.map((i) => ({
      id: i.id,
      project: projectId,
      order: i.reference,
      link: orderLink(x.orders.find((o) => o.id === i.orderId)),
      work: i.description,
      wbs: i.wbs,
      unit: i.unit,
      orderedQty: i.orderMilli + i.pendingMilli,
      billedQty: i.billedMilli,
      ordered: i.orderPaise + i.pendingPaise,
      measured: i.measuredPaise,
      billed: i.billedPaise,
      balance: i.orderPaise + i.pendingPaise - i.billedPaise,
      usedBp: i.orderPaise
        ? Math.round((i.billedPaise * 10000) / i.orderPaise)
        : null,
    }));
  // A change that waits is not in the order yet. It would use the budget too.
  const waiting = x.orders
      .flatMap((o) => o.changes.map((c) => ({ ...c, order: o.reference })))
      .map((c) => ({
        order: c.order,
        revision: c.rev_no,
        paise: c.change_paise,
      })),
    more = sum(waiting, "paise"),
    total = compared.totals;
  const budget = seen
    ? {
        lines: compared.rows.map((r) => ({
          id: r.id,
          wbs: r.title,
          name: r.detail,
          budget: r.budgetPaise,
          ordered: r.orderPaise,
          pending: r.pendingPaise,
          billed: r.billedPaise,
          left: r.leftPaise,
          usedBp: r.usedBp,
          word: r.word,
        })),
        total: {
          budget: total.budgetPaise,
          left: total.leftPaise,
          usedBp: total.usedBp,
          word: total.word,
        },
        // With every change that waits for approval.
        waiting: waiting.length
          ? {
              left: total.budgetPaise - total.forecastPaise - more,
              usedBp: total.budgetPaise
                ? Math.round(
                    ((total.forecastPaise + more) * 10000) / total.budgetPaise,
                  )
                : null,
              word: wordOf(
                total.budgetPaise,
                total.forecastPaise + more,
                settingOf(x.s, projectId, "ctr.budget_warn_pct"),
              ),
            }
          : null,
      }
    : null;
  return {
    columns: [
      text("order", "Work order", 12),
      text("work", "Work", 40),
      text("wbs", "WBS", 15),
      text("unit", "Unit", 7),
      quantity("orderedQty", "Ordered quantity"),
      quantity("billedQty", "Billed quantity"),
      money("ordered", "Ordered"),
      money("measured", "Measured"),
      money("billed", "Billed"),
      money("balance", "Balance to bill"),
      { key: "usedBp", label: "Billed %", type: "percent", width: 10 },
    ],
    rows,
    totals: {
      ordered: sum(rows, "ordered"),
      measured: sum(rows, "measured"),
      billed: sum(rows, "billed"),
      balance: sum(rows, "balance"),
      usedBp: sum(rows, "ordered")
        ? Math.round((sum(rows, "billed") * 10000) / sum(rows, "ordered"))
        : null,
    },
    budget: budget && [{ project: projectId, ...budget }],
    waiting,
  };
}
const statementOf = (rows) => {
  let balance = 0;
  return rows
    .sort((a, b) => (a.day ?? "").localeCompare(b.day ?? ""))
    .map((r) => {
      balance += (r.plus ?? 0) - (r.minus ?? 0);
      return { ...r, balance };
    });
};
// What is kept back from each bill, what was released and what is left.
function retention(x) {
  const rows = [];
  for (const o of x.orders) {
    for (const [code, held, name] of [
      ["RETENTION", o.retention_held_paise, "Retention"],
      ["SECURITY", o.security_held_paise, "Security deposit"],
    ]) {
      if (held)
        rows.push({
          project: x.projectId,
          order: o.reference,
          day: o.last_bill_on || o.ordered_on,
          document: "Before the ERP",
          kindWord: name,
          due: o.retention_due_on,
          plus: held,
        });
      for (const b of approved(x.bills).filter(
        (b) => b.work_order_id === o.id && taken(b, code),
      ))
        rows.push({
          project: x.projectId,
          order: o.reference,
          day: b.approved_on,
          document: b.reference,
          link: billLink(b),
          kindWord: name,
          due: o.retention_due_on,
          plus: taken(b, code),
        });
      for (const r of approved(x.releases).filter(
        (r) => r.work_order_id === o.id && r.kindCode === code,
      ))
        rows.push({
          project: x.projectId,
          order: o.reference,
          day: r.approved_on,
          document: r.reference,
          link: page("/ctr/retention", r.id, r.project_id),
          kindWord: name,
          due: r.due_on,
          minus: r.amount_paise,
        });
    }
  }
  const shown = statementOf(rows.filter((r) => r.day <= x.to));
  return {
    columns: [
      day("day", "Date"),
      text("order", "Work order", 13),
      text("document", "Document", 18),
      text("kindWord", "Kind", 18),
      money("plus", "Held"),
      money("minus", "Released"),
      money("balance", "Balance"),
      day("due", "Release date"),
    ],
    rows: shown,
    totals: {
      plus: sum(shown, "plus"),
      minus: sum(shown, "minus"),
      balance: sum(shown, "plus") - sum(shown, "minus"),
    },
    guarantees: guaranteesOf(x, "RETENTION"),
  };
}
const guaranteesOf = (x, purpose) =>
  x.orders.flatMap((o) =>
    guarantees({ ...x, o })
      .filter((b) => b.purpose === purpose)
      .map((b) => ({
        order: o.reference,
        bank: b.bank,
        number: b.number,
        amount: b.amount,
        validTo: b.validTo,
        word: b.word,
      })),
  );
function advance(x) {
  const rows = [];
  for (const o of x.orders) {
    if (o.advance_paid_paise)
      rows.push({
        project: x.projectId,
        order: o.reference,
        day: o.advance_paid_on || o.ordered_on,
        document: "Before the ERP",
        kindWord: "Advance paid",
        plus: o.advance_paid_paise,
      });
    if (o.advance_recovered_paise)
      rows.push({
        project: x.projectId,
        order: o.reference,
        day: o.last_bill_on || o.ordered_on,
        document: "Before the ERP",
        kindWord: "Taken back from bills",
        minus: o.advance_recovered_paise,
      });
    for (const a of approved(x.advances).filter(
      (a) => a.work_order_id === o.id,
    ))
      rows.push({
        project: x.projectId,
        order: o.reference,
        day: a.approved_on,
        document: a.reference,
        link: page("/ctr/advances", a.id, a.project_id),
        kindWord: "Advance paid",
        plus: a.amount_paise,
      });
    for (const b of approved(x.bills).filter(
      (b) => b.work_order_id === o.id && taken(b, "ADVANCE"),
    ))
      rows.push({
        project: x.projectId,
        order: o.reference,
        day: b.approved_on,
        document: b.reference,
        link: billLink(b),
        kindWord: "Taken back from bills",
        minus: taken(b, "ADVANCE"),
      });
  }
  const shown = statementOf(rows.filter((r) => r.day <= x.to));
  return {
    columns: [
      day("day", "Date"),
      text("order", "Work order", 13),
      text("document", "Document", 18),
      text("kindWord", "Kind", 24),
      money("plus", "Paid"),
      money("minus", "Recovered"),
      money("balance", "Advance left"),
    ],
    rows: shown,
    totals: {
      plus: sum(shown, "plus"),
      minus: sum(shown, "minus"),
      balance: sum(shown, "plus") - sum(shown, "minus"),
    },
    guarantees: guaranteesOf(x, "ADVANCE"),
  };
}
const recoveryPages = {
  MATERIAL: "/ctr/material-recons",
  DEBIT: "/ctr/debit-notes",
  WAGES: "/ctr/debit-notes",
};
// What a bill took back, and what is approved and waits for a bill.
function recoveries(x) {
  const rows = [],
    head = (d, more) => ({
      project: x.projectId,
      order: d.order_no,
      firm: d.name,
      ...more,
    });
  for (const b of billsIn(x))
    for (const l of b.lines.filter((l) =>
      ["MATERIAL", "CHARGE", "DEBIT", "WAGES"].includes(l.code),
    )) {
      const note = x.notes.find((n) => n.id === l.source_id);
      rows.push(
        head(b, {
          day: b.billed_on,
          kindWord: note ? debitKinds[note.kindCode]?.label : l.name,
          document: l.source_type,
          ...(recoveryPages[l.code] &&
            l.source_id && {
              link: page(recoveryPages[l.code], l.source_id, x.projectId),
            }),
          words: l.note || "",
          amount: l.paise,
          bill: b.reference,
          status: wordOfBill(b),
        }),
      );
    }
  const wait = (d, more) =>
    rows.push(
      head(d, {
        day: d.day ?? d.period_to,
        ...more,
        bill: "",
        status: "Not on a bill yet",
      }),
    );
  for (const n of approved(x.notes).filter(
    (n) => !n.bill_id && !x.onBills.has(n.id) && within(x, n.day),
  ))
    wait(n, {
      kindWord: debitKinds[n.kindCode]?.label,
      document: n.reference,
      link: noteLink(n),
      words: n.words,
      amount: n.amount_paise + n.tax_paise,
    });
  for (const a of approved(x.accounts).filter(
    (a) =>
      a.recovery_paise &&
      !a.bill_id &&
      !x.onBills.has(a.id) &&
      within(x, a.period_to),
  ))
    wait(a, {
      kindWord: "Free-issue excess",
      document: a.reference,
      link: page("/ctr/material-recons", a.id, x.projectId),
      words: "",
      amount: a.recovery_paise,
    });
  rows.sort((a, b) => a.day.localeCompare(b.day));
  const byKind = Object.entries(
    Object.groupBy(rows, (r) => r.kindWord ?? "Other"),
  ).map(([name, own]) => ({ name, paise: sum(own, "amount") }));
  return {
    columns: [
      day("day", "Date"),
      text("document", "Document", 13),
      text("kindWord", "Kind", 22),
      text("words", "Reason", 44),
      text("firm", "Subcontractor", 22),
      money("amount", "Amount"),
      text("bill", "Taken on", 13),
      text("status", "Status", 20),
    ],
    rows,
    totals: { amount: sum(rows, "amount") },
    byKind,
  };
}
// The quarter of the financial year: Q3 2026-27.
export function quarterOf(d) {
  const [y, m] = d.split("-").map(Number),
    first = m < 4 ? y - 1 : y;
  return (
    "Q" +
    (m < 4 ? 4 : Math.floor((m - 4) / 3) + 1) +
    " " +
    first +
    "-" +
    String(first + 1).slice(2)
  );
}
function tds(x) {
  const rows = billsIn(x)
    .filter((b) => b.lines.some((l) => l.code === "TDS"))
    .map((b) => {
      const l = b.lines.find((l) => l.code === "TDS");
      return {
        ...billHead(b),
        quarter: quarterOf(b.billed_on),
        section: x.section(b.firm, b.billed_on),
        rateBp: l.rate_bp,
        base: l.base_paise,
        tds: l.paise,
        deposited: notPosted,
        certificate: notPosted,
        status: wordOfBill(b),
      };
    });
  return {
    columns: [
      text("bill", "Bill", 13),
      day("day", "Date"),
      text("firm", "Subcontractor", 24),
      text("quarter", "Quarter", 12),
      text("section", "Section", 10),
      { key: "rateBp", label: "Rate", type: "percent", width: 9 },
      money("base", "Base"),
      money("tds", "TDS"),
      text("deposited", "Deposited", 16),
      text("certificate", "Certificate", 16),
      text("status", "Status", 18),
    ],
    rows,
    totals: {
      base: sum(rows, "base"),
      tds: sum(rows, "tds"),
      deposited: rows.length ? notPosted : "",
    },
    adviser: true,
  };
}
export const quartersOf = (rows) =>
  Object.entries(Object.groupBy(rows, (r) => r.quarter)).map(([name, own]) => ({
    name,
    base: sum(own, "base"),
    paise: sum(own, "tds"),
  }));
function gst(x) {
  const rows = billsIn(x)
    .filter((b) => b.invoice_no || taken(b, ...taxes))
    .map((b) => {
      const seen = b.figures.comparison ?? [],
        value = (key) => seen.find((c) => c.key === key),
        theirs = (key) =>
          value(key)?.theirs ?? b.figures.input?.invoice?.[key] ?? null,
        tax = ["cgst", "sgst", "igst"],
        invoice = tax.reduce((n, k) => n + (theirs(k) ?? 0), 0),
        ours = taken(b, ...taxes);
      return {
        ...billHead(b),
        invoice: b.invoice_no || "",
        invoiceWord: b.invoice_no ? null : "No invoice yet",
        invoiceOn: b.invoice_on,
        taxable: theirs("taxable"),
        cgst: theirs("cgst"),
        sgst: theirs("sgst"),
        igst: theirs("igst"),
        ours,
        difference: b.invoice_no ? invoice - ours : null,
        credit: notPosted,
      };
    });
  const totals = {};
  for (const k of ["taxable", "cgst", "sgst", "igst", "ours", "difference"])
    totals[k] = sum(rows, k);
  return {
    columns: [
      text("invoice", "Invoice", 18),
      day("invoiceOn", "Invoice date"),
      text("bill", "Bill", 13),
      text("firm", "Subcontractor", 22),
      money("taxable", "Taxable value"),
      money("cgst", "CGST", 14),
      money("sgst", "SGST", 14),
      money("igst", "IGST", 14),
      money("ours", "Our GST", 15),
      money("difference", "Difference", 14),
      text("credit", "Input credit", 15),
    ],
    rows,
    totals,
    adviser: true,
  };
}
// The free-issue account of each material, then every slip and return of it.
function material(x) {
  const { deps, actor } = x,
    rows = [];
  check(
    can(actor, "ctr.matrecon.view", { projectId: x.projectId }),
    403,
    "Subcontracts access denied",
  );
  for (const o of x.orders) {
    const g = materialScope(deps, actor, o.id),
      a = materialAccount({ ...g, day: x.to }, { from: x.from, to: x.to });
    for (const f of a.rows) {
      const slips = a.issues.filter(
        (i) => i.itemId === f.itemId && (!f.wbs || i.wbs === f.wbs),
      );
      if (!f.opening && !f.issued && !slips.length) continue;
      rows.push({
        kind: "ITEM",
        project: x.projectId,
        order: o.reference,
        document: f.name,
        detail: f.word,
        unit: f.unit,
        opening: f.opening,
        issued: f.issued,
        returned: f.returned,
        allowed: f.allowed,
        pending: f.pending,
        excess: f.excess,
        total: true,
      });
      for (const l of slips) {
        rows.push({
          kind: "ISSUE",
          project: x.projectId,
          order: o.reference,
          day: l.day,
          document: l.reference,
          link: page("/inv/issues", l.slipId, x.projectId),
          detail: [l.receiver, l.receipt].filter(Boolean).join(" · "),
          unit: l.unit,
          issued: l.quantity,
          pending: l.pending || null,
          status: l.pendingWord ?? "",
          due: l.due,
        });
        for (const r of l.returns)
          rows.push({
            kind: "RETURN",
            project: x.projectId,
            order: o.reference,
            day: r.day,
            document: r.reference,
            link: page("/inv/returns", r.id, x.projectId),
            detail: [
              r.condition === "GOOD" ? "Good" : "Damaged",
              r.receivedBy || r.acknowledgedBy,
            ]
              .filter(Boolean)
              .join(" · "),
            unit: l.unit,
            returned: r.quantity,
          });
      }
      for (const t of f.tickets)
        rows.push({
          kind: "ISSUE",
          project: x.projectId,
          order: o.reference,
          day: t.day,
          document: t.number,
          detail: t.element,
          unit: f.unit,
          issued: t.quantity,
        });
    }
  }
  const recovered = x.bills
    .filter((b) => ["SUBMITTED", "APPROVED"].includes(b.state))
    .map((b) => ({
      name: b.reference,
      link: billLink(b),
      paise: taken(b, "MATERIAL", "CHARGE"),
    }))
    .filter((r) => r.paise);
  return {
    columns: [
      day("day", "Date"),
      text("document", "Document", 26),
      text("detail", "Detail", 34),
      text("unit", "Unit", 8),
      quantity("opening", "Opening"),
      quantity("issued", "Issued"),
      quantity("returned", "Returned"),
      quantity("allowed", "Allowed"),
      quantity("pending", "Pending"),
      quantity("excess", "Excess"),
      text("status", "Status", 14),
    ],
    rows,
    totals: {},
    recovered,
  };
}
export const makers = {
  account,
  billwise,
  workorder,
  retention,
  advance,
  recoveries,
  tds,
  gst,
  material,
};
export const dayWords = (d) => (d ? fullDate(d) : "");
