import {
  createWork,
  scope,
  workRfq,
  sendWork,
  quoteWork,
  workList,
  workEnabled,
} from "./workRfqs.js";
import {
  landedRate,
  quoteEnter,
  rfqCreate,
  rfqFlag as flag,
  rfqStates,
  rfqView,
  threeVendorsAbovePaise,
} from "../../../shared/procurement.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { taxBook } from "../mdm/tax.js";
import { store, today } from "../updates/store.js";
import { longDay, paper } from "./print.js";
import { chooseProject, nextNumber, procScope } from "./service.js";
import { creditTerms, onHold, vendorRows } from "./vendors.js";
import {
  askedTerms,
  exceptionsOf,
  saveExceptions,
  templateChoices,
  termsToAsk,
} from "./rfqTerms.js";
export const live = (g, table, column, id) =>
  g.s.all(
    `SELECT * FROM ${table} WHERE company_id=? AND ${column}=? AND deleted_at IS NULL ORDER BY created_at,rowid`,
    g.s.c,
    id,
  );
export const indentLinesOf = (g, rfqLineId) =>
  g.s.all(
    "SELECT l.*,i.reference FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id WHERE l.company_id=? AND l.rfq_line_id=? AND l.deleted_at IS NULL ORDER BY i.reference,l.rowid",
    g.s.c,
    rfqLineId,
  );
// The category that the purchase plan, the item master or the item code names.
export function categoryOf(g, line) {
  const known = (code) =>
    code &&
    g.s.one(
      "SELECT code FROM mdm_catalog WHERE company_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL AND code=?",
      g.s.c,
      code,
    )?.code;
  return (
    known(
      line.plan_line_id &&
        g.s.find("proc_purchase_plan_lines", line.plan_line_id)?.category_code,
    ) ||
    known(
      g.s.one(
        "SELECT c.code FROM mdm_item_specs x JOIN mdm_catalog c ON c.id=x.category_id WHERE x.company_id=? AND x.item_id=? AND x.deleted_at IS NULL",
        g.s.c,
        line.item_id,
      )?.code,
    ) ||
    known(g.s.find("mdm_items", line.item_id)?.code.split("-")[0]) ||
    ""
  );
}
const kindOf = (category) =>
  ({ HIR: "HIRE", SRV: "SERVICE" })[category] ?? "MATERIAL";
// Approved lines that nobody has asked a price for or ordered yet.
export const freeLines = (g) =>
  g.s
    .all(
      `SELECT l.*,i.reference,i.need_by FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id
       WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND i.deleted_at IS NULL AND i.state='APPROVED' AND l.rfq_line_id IS NULL AND l.item_id IS NOT NULL AND l.ordered_milli=0
       AND NOT EXISTS (SELECT 1 FROM proc_order_lines x JOIN proc_orders o ON o.id=x.order_id WHERE x.company_id=l.company_id AND x.indent_line_id=l.id AND x.deleted_at IS NULL AND o.deleted_at IS NULL AND o.state NOT IN ('REJECTED','WITHDRAWN','CANCELLED'))
       ORDER BY i.need_by,i.reference,l.rowid`,
      g.s.c,
      g.projectId,
    )
    .map((l) => {
      const category = categoryOf(g, l);
      return { ...l, category, kind: kindOf(category) };
    });
// The days of credit a vendor normally gives, or null while nobody has set them.
export function usualCredit(g) {
  const rows = vendorRows(g.s, today(g.deps)).filter(
    (v) => v.creditDays !== null,
  );
  return (vendorId) => {
    const days = rows.filter((v) => v.id === vendorId).map((v) => v.creditDays);
    return days.length ? Math.max(...days) : null;
  };
}
// What a new request can take: the lines, and the vendors of their categories.
export function rfqStart(deps, actor, projectId) {
  check(actor?.userId, 401, "Sign in required");
  const { projects, project } = chooseProject(
    deps,
    actor,
    projectId,
    rfqCreate,
  );
  check(project, 403, "Procurement access denied");
  const g = procScope(deps, actor, project, rfqCreate, flag);
  return {
    projects,
    project,
    lines: freeLines(g).map((l) => ({
      id: l.id,
      indent: l.reference,
      item: l.description,
      category: l.category,
      kind: l.kind,
      quantityMilli: l.quantity_milli,
      unit: l.unit,
      amountPaise: l.amount_paise,
      needBy: l.need_by,
    })),
    vendors: vendorRows(g.s, today(deps)),
    templates: templateChoices(g),
  };
}
export function createRfq(deps, actor, b, key) {
  if (b?.kind === "WORK") return createWork(deps, actor, b, key);
  const g = procScope(deps, actor, b?.projectId, rfqCreate, flag),
    { s } = g;
  const list = (v, word) => {
    check(
      Array.isArray(v) &&
        v.length > 0 &&
        v.length <= 100 &&
        v.every((x) => valid(x)) &&
        new Set(v).size === v.length,
      422,
      word,
    );
    return v;
  };
  const free = freeLines(g),
    lines = list(b.lines, "Choose the indent lines").map((id) =>
      free.find((l) => l.id === id),
    );
  check(
    lines.every(Boolean),
    409,
    "A line is not approved, or has a request already",
  );
  const [{ kind }] = lines;
  check(
    lines.every((l) => l.kind === kind) && (!b.kind || b.kind === kind),
    422,
    "Ask for material, hire and services in separate requests",
  );
  const approved = vendorRows(s, today(deps)),
    vendors = list(b.vendors, "Choose the vendors").map((id) => {
      const vendor = s.find("mdm_catalog", id);
      check(vendor?.page === "partners", 422, "Choose an approved vendor");
      const hold = onHold(s, vendor);
      check(!hold, 422, vendor.name + " · On hold: " + hold);
      check(
        approved.some(
          (v) =>
            v.id === id &&
            v.state === "APPROVED" &&
            lines.some((l) => !l.category || l.category === v.category),
        ),
        422,
        vendor.name + " is not on the approved list of this category",
      );
      return vendor;
    });
  check(
    date(b.closesOn) && b.closesOn >= today(deps),
    422,
    "Choose the due date",
  );
  const text = (v, max) => {
    check(
      v === undefined || (typeof v === "string" && v.length <= max),
      422,
      "The text is too long",
    );
    return v?.trim() || null;
  };
  const terms = text(b.terms, 500),
    reason = text(b.reason, 300),
    amount = lines.reduce((n, l) => n + l.amount_paise, 0);
  if (
    kind === "MATERIAL" &&
    amount > threeVendorsAbovePaise &&
    vendors.length < 3
  )
    check(
      reason?.length >= 10,
      422,
      "Fewer than three vendors: give the reason in 10 letters or more",
    );
  const id = s.save("proc_rfqs", {
    ...termsToAsk(g, kind, lines, b.templateId),
    project_id: g.projectId,
    reference: nextNumber(g, "RFQ", key),
    kind,
    closes_on: b.closesOn,
    terms,
    few_reason: reason,
    state: "DRAFT",
  });
  // The same item in the same unit is asked for once.
  const groups = Map.groupBy(lines, (l) => l.item_id + "\n" + l.unit);
  for (const group of groups.values()) {
    const line = s.save("proc_rfq_lines", {
      project_id: g.projectId,
      rfq_id: id,
      indent_line_id: group.length === 1 ? group[0].id : null,
      item_id: group[0].item_id,
      description: group[0].description,
      quantity_milli: group.reduce((n, l) => n + l.quantity_milli, 0),
      unit: group[0].unit,
    });
    for (const l of group)
      s.save(
        "proc_indent_lines",
        { rfq_line_id: line },
        s.find("proc_indent_lines", l.id),
      );
  }
  for (const vendor of vendors)
    s.save("proc_rfq_vendors", {
      project_id: g.projectId,
      rfq_id: id,
      vendor_id: vendor.id,
    });
  return oneRfq(deps, actor, id);
}
// A request with the right asked for. Another project's request answers 403.
function rfqScope(deps, actor, id, right) {
  check(actor?.userId, 401, "Sign in required");
  const rfq = store(deps, actor).one(
    "SELECT * FROM proc_rfqs WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(rfq, 404, "Request unavailable");
  if (rfq.kind === "WORK")
    return { g: scope(deps, actor, rfq.project_id, right), rfq };
  return { g: procScope(deps, actor, rfq.project_id, right, flag), rfq };
}
export function sendRfq(deps, actor, id) {
  const { g, rfq } = rfqScope(deps, actor, id, rfqCreate),
    day = today(deps);
  if (rfq.kind === "WORK") return sendWork(g, rfq);
  check(rfq.state === "DRAFT", 409, "The request was sent already");
  for (const row of live(g, "proc_rfq_vendors", "rfq_id", rfq.id)) {
    const vendor = g.s.find("mdm_catalog", row.vendor_id),
      hold = onHold(g.s, vendor);
    check(!hold, 422, vendor.name + " · On hold: " + hold);
    g.s.save("proc_rfq_vendors", { sent_on: day }, row);
  }
  g.s.save("proc_rfqs", { state: "SENT", sent_on: day }, rfq);
  return oneRfq(deps, actor, rfq.id);
}
export function closeRfq(deps, actor, id) {
  const { g, rfq } = rfqScope(deps, actor, id, rfqCreate);
  check(rfq.state === "SENT", 409, "Only a sent request can be closed");
  check(
    live(g, "proc_quotes", "rfq_id", rfq.id).length,
    409,
    "Enter one quotation first",
  );
  if (rfq.kind === "WORK") {
    const work = workRfq(g, rfq);
    check(
      work.vendors.some((v) => v.quote?.lines.length === work.lines.length),
      409,
      "Choose a subcontractor who quoted every line",
    );
  }
  g.s.save("proc_rfqs", { state: "CLOSED", closed_on: today(deps) }, rfq);
  return oneRfq(deps, actor, rfq.id);
}
const whole = (n, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n >= 0 && n <= max;
function saveQuote(g, rfq, vendorId, b, old = null) {
  const { s } = g,
    quotedOn = b.quotedOn ?? today(g.deps);
  check(
    date(quotedOn) && quotedOn <= today(g.deps),
    422,
    "Check the date of the quotation",
  );
  check(
    b.validTo == null || (date(b.validTo) && b.validTo >= quotedOn),
    422,
    "Check the date the quotation ends",
  );
  check(whole(b.creditDays, 365), 422, "Enter the days of credit");
  check(whole(b.deliveryDays, 1000), 422, "Enter the delivery days");
  check(
    b.note === undefined ||
      (typeof b.note === "string" && b.note.length <= 500),
    422,
    "The text is too long",
  );
  const asked = live(g, "proc_rfq_lines", "rfq_id", rfq.id),
    { current } = taxBook(s, g.projectId, today(g.deps));
  check(
    Array.isArray(b.lines) &&
      b.lines.length > 0 &&
      new Set(b.lines.map((l) => l?.lineId)).size === b.lines.length,
    422,
    "Enter a rate",
  );
  const id = s.save(
    "proc_quotes",
    {
      quoted_on: quotedOn,
      valid_to: b.validTo ?? null,
      credit_days: b.creditDays,
      payment_term_id:
        creditTerms(s).find((t) => t.days === b.creditDays)?.id ?? null,
      delivery_days: b.deliveryDays,
      note: b.note?.trim() || null,
      ...(!old && {
        project_id: g.projectId,
        rfq_id: rfq.id,
        vendor_id: vendorId,
      }),
    },
    old,
  );
  const before = old ? live(g, "proc_quote_lines", "quote_id", old.id) : [];
  for (const l of b.lines) {
    check(
      asked.some((x) => x.id === l.lineId),
      422,
      "Line unavailable",
    );
    check(whole(l.ratePaise) && l.ratePaise > 0, 422, "Enter a rate");
    check(
      whole(l.freightPaise ?? 0) && whole(l.otherPaise ?? 0),
      422,
      "Check the freight and other charges",
    );
    check(whole(landedRate(l)), 422, "Enter a rate");
    // GST is optional: some vendors are not registered.
    check(
      !l.gstCode || (current.has(l.gstCode) && !current.get(l.gstCode).closed),
      422,
      "Choose a GST code in force",
    );
    s.save(
      "proc_quote_lines",
      {
        rate_paise: l.ratePaise,
        freight_paise: l.freightPaise ?? 0,
        other_paise: l.otherPaise ?? 0,
        gst_code: l.gstCode || null,
        landed_paise: landedRate(l),
        project_id: g.projectId,
        quote_id: id,
        rfq_line_id: l.lineId,
      },
      before.find((x) => x.rfq_line_id === l.lineId),
    );
  }
  if (b.exceptions !== undefined) saveExceptions(g, rfq, id, b.exceptions);
  for (const line of before)
    if (!b.lines.some((l) => l.lineId === line.rfq_line_id))
      s.save(
        "proc_quote_lines",
        { deleted_at: new Date(g.deps.clock?.() ?? Date.now()).toISOString() },
        line,
      );
}
const openForQuotes = (rfq) =>
  check(
    rfq.state === "SENT",
    409,
    rfq.state === "CLOSED"
      ? "The request is closed. No more quotations"
      : "Send the request first",
  );
export function addQuote(deps, actor, id, b) {
  const { g, rfq } = rfqScope(deps, actor, id, quoteEnter);
  if (rfq.kind === "WORK") return quoteWork(g, rfq, b);
  openForQuotes(rfq);
  check(
    live(g, "proc_rfq_vendors", "rfq_id", rfq.id).some(
      (v) => v.vendor_id === b?.vendorId,
    ),
    422,
    "Choose a vendor of this request",
  );
  check(
    !live(g, "proc_quotes", "rfq_id", rfq.id).some(
      (q) => q.vendor_id === b.vendorId,
    ),
    409,
    "This vendor has a quotation. Change it",
  );
  saveQuote(g, rfq, b.vendorId, b);
  return oneRfq(deps, actor, rfq.id);
}
export function changeQuote(deps, actor, id, b) {
  check(actor?.userId, 401, "Sign in required");
  const quote = store(deps, actor).find("proc_quotes", String(id));
  check(quote, 404, "Quotation unavailable");
  const { g, rfq } = rfqScope(deps, actor, quote.rfq_id, quoteEnter);
  check(rfq.kind !== "WORK", 409, "Use the work quotation");
  openForQuotes(rfq);
  check(b?.version === quote.version, 409, "Record changed");
  saveQuote(g, rfq, quote.vendor_id, b, quote);
  return oneRfq(deps, actor, rfq.id);
}
const summary = (g, rfq) => {
  const lines = live(g, "proc_rfq_lines", "rfq_id", rfq.id);
  return {
    id: rfq.id,
    reference: rfq.reference,
    project: rfq.project_id,
    kind: rfq.kind,
    items: lines.map((l) => l.description),
    vendors: live(g, "proc_rfq_vendors", "rfq_id", rfq.id).map(
      (v) => g.s.find("mdm_catalog", v.vendor_id).name,
    ),
    sentOn: rfq.sent_on,
    closesOn: rfq.closes_on,
    quotes: live(g, "proc_quotes", "rfq_id", rfq.id).length,
    state: rfq.state,
    label: rfqStates[rfq.state],
  };
};
export function listRfqs(
  deps,
  actor,
  { projectId = "all", status, kind, page, size } = {},
) {
  if (kind === "WORK")
    return workList(deps, actor, { projectId, status, page, size });
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, projectId, rfqView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Procurement access denied");
  check(
    !status || Object.hasOwn(rfqStates, status),
    422,
    "Choose a status of the list",
  );
  return {
    workEnabled: chosen.some((p) => workEnabled(deps, actor, p.code)),
    projects,
    canCreate: chosen.some((p) => can(actor, rfqCreate, { projectId: p.code })),
    rows: chosen
      .flatMap(({ code }) => {
        const g = procScope(deps, actor, code, rfqView, flag);
        return live(g, "proc_rfqs", "project_id", code)
          .filter((r) => r.kind !== "WORK")
          .map((r) => summary(g, r));
      })
      .filter((r) => r.state !== "CANCELLED" && (!status || r.state === status))
      .sort((a, b) => b.reference.localeCompare(a.reference)),
  };
}
export function oneRfq(deps, actor, id) {
  const work = rfqScope(deps, actor, id, rfqView);
  if (work.rfq.kind === "WORK") return workRfq(work.g, work.rfq);
  const { g, rfq } = work,
    { s } = g,
    { current } = taxBook(s, g.projectId, today(deps)),
    may = (right) => can(actor, right, { projectId: g.projectId }),
    rows = live(g, "proc_quotes", "rfq_id", rfq.id).map((q) => ({
      q,
      lines: live(g, "proc_quote_lines", "quote_id", q.id),
    })),
    lines = live(g, "proc_rfq_lines", "rfq_id", rfq.id),
    lowest = new Map(
      lines.map((l) => [
        l.id,
        Math.min(
          ...rows
            .flatMap((r) => r.lines)
            .filter((x) => x.rfq_line_id === l.id)
            .map((x) => x.landed_paise),
        ),
      ]),
    ),
    credit = usualCredit(g);
  return {
    ...summary(g, rfq),
    terms: rfq.terms,
    orderTerms: askedTerms(g, rfq),
    reason: rfq.few_reason,
    closedOn: rfq.closed_on,
    canSend: rfq.state === "DRAFT" && may(rfqCreate),
    comparison: can(actor, "proc.cs.view", { projectId: g.projectId })
      ? (s.one(
          "SELECT id,reference FROM proc_comparisons WHERE company_id=? AND rfq_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
          s.c,
          rfq.id,
        ) ?? null)
      : null,
    canCompare:
      rfq.state === "CLOSED" &&
      may("proc.cs.create") &&
      !s.one(
        "SELECT 1 FROM proc_comparisons WHERE company_id=? AND rfq_id=? AND deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN')",
        s.c,
        rfq.id,
      ),
    canClose: rfq.state === "SENT" && rows.length > 0 && may(rfqCreate),
    canQuote: rfq.state === "SENT" && may(quoteEnter),
    canPrint: rfq.state !== "DRAFT",
    canAttach: rfq.state !== "CLOSED" && may(rfqCreate),
    today: today(deps),
    gst: [...current.values()]
      .filter((r) => !r.closed)
      .map((r) => ({ code: r.code, rate: r.rate })),
    lines: lines.map((l) => {
      const from = indentLinesOf(g, l.id),
        item = s.find("mdm_items", l.item_id);
      return {
        id: l.id,
        item: l.description,
        itemCode: item?.code,
        gstCode: current.has(item?.gst_code) ? item.gst_code : "",
        quantityMilli: l.quantity_milli,
        unit: l.unit,
        budgetPaise: from.reduce((n, x) => n + x.amount_paise, 0),
        indents: from.map((x) => ({
          id: x.indent_id,
          reference: x.reference,
          wbsCode: x.wbs_code,
        })),
      };
    }),
    vendorRows: live(g, "proc_rfq_vendors", "rfq_id", rfq.id).map((v) => ({
      id: v.vendor_id,
      name: s.find("mdm_catalog", v.vendor_id).name,
      hold: onHold(s, s.find("mdm_catalog", v.vendor_id)),
      sentOn: v.sent_on,
      quoted: rows.some((r) => r.q.vendor_id === v.vendor_id),
    })),
    quoteRows: rows.map(({ q, lines }) => {
      const usual = credit(q.vendor_id);
      return {
        id: q.id,
        version: q.version,
        vendorId: q.vendor_id,
        vendor: s.find("mdm_catalog", q.vendor_id).name,
        quotedOn: q.quoted_on,
        validTo: q.valid_to,
        creditDays: q.credit_days,
        shorterCredit: usual !== null && q.credit_days < usual,
        deliveryDays: q.delivery_days,
        note: q.note,
        exceptions: exceptionsOf(g, rfq, q.id),
        lines: lines.map((l) => ({
          lineId: l.rfq_line_id,
          ratePaise: l.rate_paise,
          freightPaise: l.freight_paise,
          otherPaise: l.other_paise,
          landedPaise: l.landed_paise,
          gstCode: l.gst_code,
          gstRate: current.get(l.gst_code)?.rate ?? null,
          lowest: l.landed_paise === lowest.get(l.rfq_line_id),
        })),
      };
    }),
  };
}
// The clauses the order will have, so that the vendor quotes against them.
const rfqTermsText = (terms) =>
  terms && {
    terms: terms.groups.map(({ title, clauses }) => ({ title, clauses })),
    termsSource:
      "Terms: " + terms.template + ", library version " + terms.libraryNo,
  };
// The request for one vendor. It names nobody else and shows no rates.
export async function rfqPdf(deps, actor, id, vendorId, q) {
  const { g, rfq } = rfqScope(deps, actor, id, rfqView);
  check(rfq.kind !== "WORK", 409, "Use the work quotation");
  check(rfq.state !== "DRAFT", 409, "Send the request first");
  check(
    live(g, "proc_rfq_vendors", "rfq_id", rfq.id).some(
      (v) => v.vendor_id === vendorId,
    ),
    404,
    "Choose a vendor of this request",
  );
  const vendor = g.s.find("mdm_catalog", vendorId),
    project = g.s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      g.s.c,
      g.projectId,
    ).name;
  const made = await paper(g, {
    q,
    formatNo: "CLS/PUR/F-04",
    reportKey: "proc-rfq",
    filters: { rfqId: rfq.id, vendorId },
    // A request needs no approval. The vendor signs the rates.
    marks: [],
    issued: true,
    issueType: "PROC_RFQ",
    issueId: rfq.id,
    outside: vendor.name,
    data: {
      number: rfq.reference,
      party: "Vendor: " + vendor.name,
      boxes: [
        [
          {
            title: "TO",
            name: vendor.name,
            rows: [["Number", vendor.code]],
            region: "vendor",
          },
          {
            title: "DETAILS",
            region: "number",
            rows: [
              ["Number", rfq.reference],
              ["Date", longDay(rfq.sent_on)],
              ["Reply by", longDay(rfq.closes_on)],
              ["Project", project],
              ["Terms", rfq.terms],
            ],
          },
        ],
      ],
      columns: [
        { k: "no", label: "No.", type: "num" },
        { k: "item", label: "Item description", min: 50 },
        { k: "qty", label: "Quantity", type: "qty" },
        { k: "unit", label: "Unit", nowrap: true },
        // The vendor writes here.
        { k: "rate", label: "Your rate ₹", min: 24, weight: 0.3 },
        { k: "freight", label: "Freight ₹", min: 22, weight: 0.3 },
        { k: "gst", label: "GST %", min: 16, weight: 0.2 },
      ],
      lines: live(g, "proc_rfq_lines", "rfq_id", rfq.id).map((l, i) => ({
        no: i + 1,
        item: [
          { t: l.description, bold: true },
          { t: g.s.find("mdm_items", l.item_id)?.code, soft: true },
        ],
        qty: l.quantity_milli,
        unit: l.unit,
      })),
      ...rfqTermsText(askedTerms(g, rfq, vendor)),
    },
  });
  return { ...made, fileName: rfq.reference + "-" + vendor.code + ".pdf" };
}
// Papers of a request, and the paper a vendor's quotation came on.
export const rfqFiles = (deps) => (actor, id) => {
  const rfq = store(deps, actor).find("proc_rfqs", id);
  return (
    rfq &&
    (rfq.kind !== "WORK" || workEnabled(deps, actor, rfq.project_id)) &&
    papers(actor, rfq, rfqCreate, rfq.state !== "CLOSED")
  );
};
export const quoteFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    quote = s.find("proc_quotes", id),
    rfq = quote && s.find("proc_rfqs", quote.rfq_id);
  return (
    rfq &&
    (rfq.kind !== "WORK" || workEnabled(deps, actor, rfq.project_id)) &&
    papers(actor, rfq, quoteEnter, rfq.state === "SENT")
  );
};
const papers = (actor, rfq, right, open) => {
  const projectId = rfq.project_id;
  return {
    projectId,
    purpose: "OTHER",
    canView: can(actor, rfqView, { projectId }),
    canAttach: open && can(actor, right, { projectId }),
  };
};
