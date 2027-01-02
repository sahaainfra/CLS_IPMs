// The bills of a hirer. A rent bill is checked against the pieces and the days that
// we had in the month, a claim for damage or loss against our own approved papers.
// What is passed goes through the approval and then to Accounts, once.
import { emit } from "../../platform/events/index.js";
import {
  billEntity,
  billKinds,
  billLink,
  billStates,
  hireCreate,
  hireType,
  monthName,
  outcomes,
  shutFlag,
  shutView,
  units,
} from "../../../shared/shuttering.js";
import { financialYear } from "../../../shared/numbering.js";
import { invoiceKey } from "../../../shared/serviceBills.js";
import { can } from "../../platform/authz/index.js";
import { dayOf, partnerName, partnerOf, textOf } from "../engg/service.js";
import {
  dropPaper,
  paperResolver,
  protocolOf,
  sendForApproval,
} from "../engg/papers.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import {
  countTds,
  defaultSection,
  supplierFacts,
  tdsOf,
} from "../fin/apTax.js";
import { valueOf } from "../inv/posting.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import {
  heldNow,
  hirersOf,
  itemsOfHirer,
  lastOf,
  mainWork,
  rentOf,
} from "./rent.js";
import { proofOf, recordedOf } from "./returns.js";
import {
  hireOn,
  inList,
  likeOf,
  may,
  nextNumber,
  pageOf,
  recordScope,
  seesMoney,
  shutProjects,
  shutScope,
} from "./service.js";
const storeOf = (deps, companyId) => store(deps, { companyId });
// The cost code of everything on hire, the same as in the supplier bills.
const rentCode = "PLT-HIRE",
  table = billEntity,
  linesTable = "shut_hire_bill_lines";
export const billLinesOf = (s, id) =>
  s.all(
    `SELECT * FROM ${linesTable} WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position`,
    s.c,
    id,
  );
// Amounts are for those who read the Stores ledger and for those who check a bill.
const seesBills = (actor, projectId) =>
  seesMoney(actor, projectId) || may(actor, hireCreate, projectId);
const switchedOn = (g) =>
  check(
    hireOn(g.s, g.projectId),
    409,
    "The check of hire bills is switched off for this project",
  );
const amount = (v, words) => {
  const n = v ?? 0;
  check(Number.isSafeInteger(n) && n >= 0 && n <= 1e13, 422, words);
  return n;
};
const count = (v, words) => {
  if (v === null || v === undefined || v === "") return null;
  check(Number.isSafeInteger(v) && v >= 0 && v <= 1e13, 422, words);
  return v;
};
const isPeriod = (v) => typeof v === "string" && date(v + "-01");
// A month is billed when it is over, or when nothing of the hirer is left with us.
function periodOf(g, b, vendor) {
  check(isPeriod(b.period), 422, "Choose the month");
  check(
    b.period < g.day.slice(0, 7) ||
      (b.period === g.day.slice(0, 7) && !heldNow(g.s, g.projectId, vendor.id)),
    422,
    "The month is not over and pieces of this hirer are still with us",
  );
  return b.period;
}
// What is passed for a line: the smaller of the two figures, unless the person who
// checks it says another one. More than our own figure needs a reason, and more
// than the bill is never passed.
function passedOf(l, billed, expected, name) {
  const passed = count(l?.passedPaise, "Check the amount") ?? Math.min(billed, expected);
  check(passed <= billed, 422, name + ": more than the bill is not passed");
  const reason = textOf(l?.reason, "The text is too long", { most: 300 });
  check(
    passed <= expected || reason,
    422,
    name + ": say why more than our own figure is passed",
  );
  return { passed_paise: passed, reason };
}
const givenOf = (b) => {
  check(Array.isArray(b.lines) && b.lines.length <= 100, 422, "Add a line");
  return b.lines;
};
function rentLines(g, b, vendor, period) {
  const items = itemsOfHirer(g.s, g.projectId, vendor.id),
    given = givenOf(b),
    by = new Map(given.map((l) => [l?.itemId, l]));
  check(
    by.size === given.length && given.every((l) => items.some((i) => i.id === l?.itemId)),
    422,
    "Choose an item of this hirer, once each",
  );
  return items.flatMap((i) => {
    const own = rentOf(g.s, i, period),
      l = by.get(i.id);
    if (!l && !own.heldMilli && !own.shortMilli) return [];
    const billed = amount(l?.billedPaise, "Check the amount");
    return [
      {
        item_id: i.id,
        billed_milli: count(l?.billedMilli, "Check the days"),
        billed_paise: billed,
        held_milli: own.heldMilli,
        short_milli: own.shortMilli,
        idle_milli: own.idleMilli,
        ranges_json: JSON.stringify(own.ranges),
        rate_paise: i.rate_paise,
        rate_basis: i.rate_basis,
        expected_paise: own.expectedPaise,
        ...passedOf(l, billed, own.expectedPaise, i.name),
      },
    ];
  });
}
function claimLines(g, b, vendor, self) {
  const items = new Map(
      itemsOfHirer(g.s, g.projectId, vendor.id).map((i) => [i.id, i]),
    ),
    given = givenOf(b);
  check(given.length, 422, "Add a line");
  check(
    new Set(given.map((l) => l?.itemId + "|" + l?.outcome)).size === given.length &&
      given.every((l) => items.has(l?.itemId)),
    422,
    "Choose an item of this hirer, once each",
  );
  return given.map((l) => {
    const i = items.get(l.itemId);
    check(["SCRAP", "LOST"].includes(l.outcome), 422, "Choose damaged or missing");
    const claimed = count(l.billedMilli, "Enter the pieces");
    check(
      claimed > 0 && (i.unit === "M2" || claimed % 1000 === 0),
      422,
      "Enter the pieces",
    );
    const held = Math.min(claimed, recordedOf(g.s, i, l.outcome, self)),
      rate = l.outcome === "LOST" ? i.loss_paise : i.damage_paise,
      expected = rate === null ? 0 : valueOf(held, rate),
      billed = amount(l.billedPaise, "Check the amount");
    return {
      item_id: i.id,
      outcome: l.outcome,
      billed_milli: claimed,
      billed_paise: billed,
      held_milli: held,
      rate_paise: rate,
      expected_paise: expected,
      ...passedOf(l, billed, expected, i.name),
    };
  });
}
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
// The tax of the bill follows what is passed of it.
const taxShare = (tax, passed, billed) =>
  billed ? Number((2n * BigInt(tax) * BigInt(passed) + BigInt(billed)) / (2n * BigInt(billed))) : 0;
function fieldsOf(g, b, old = null) {
  const kind = old?.kind ?? b.kind;
  check(Object.hasOwn(billKinds, kind ?? ""), 422, "Choose rent or a claim");
  const vendor = partnerOf(g, old?.vendor_id ?? b.vendorId, "Choose the hirer");
  check(
    vendor && hirersOf(g.s, [g.projectId]).some((h) => h.vendorId === vendor.id),
    422,
    "Choose the hirer",
  );
  const period = kind === "RENT" ? periodOf(g, b, vendor) : null,
    lines =
      kind === "RENT"
        ? rentLines(g, b, vendor, period)
        : claimLines(g, b, vendor, old?.id ?? ""),
    wbs =
      b.wbsCode ||
      (kind === "RENT"
        ? (old?.wbs_code ?? mainWork(g.s, g.projectId, vendor.id, lastOf(period)))
        : null),
    billed = sum(lines, "billed_paise"),
    passed = sum(lines, "passed_paise"),
    billOn = dayOf(b.billOn, "Check the date of the bill", {
      needed: true,
      latest: g.day,
    }),
    [cgst, sgst, igst] = ["cgstPaise", "sgstPaise", "igstPaise"].map((k) =>
      amount(b[k], "Check the tax"),
    );
  check(billed > 0, 422, "Enter what the hirer billed");
  check(
    kind === "CLAIM" ||
      (wbs &&
        g.s.one(
          "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          g.s.c,
          g.projectId,
          wbs,
        )),
    422,
    "Choose the work that carries the rent",
  );
  check(!period || billOn >= period + "-01", 422, "Check the date of the bill");
  check(!igst || (!cgst && !sgst), 422, "A bill has CGST and SGST, or IGST");
  check(cgst === sgst, 422, "CGST and SGST are the same amount");
  const taxes = {
    passed_cgst_paise: taxShare(cgst, passed, billed),
    passed_sgst_paise: taxShare(sgst, passed, billed),
    passed_igst_paise: taxShare(igst, passed, billed),
  };
  return {
    lines,
    row: {
      project_id: g.projectId,
      kind,
      vendor_id: vendor.id,
      period,
      wbs_code: kind === "RENT" ? wbs : null,
      bill_no: textOf(b.billNo, "Enter the number of the bill", {
        needed: true,
        most: 40,
      }),
      bill_on: billOn,
      billed_paise: billed,
      cgst_paise: cgst,
      sgst_paise: sgst,
      igst_paise: igst,
      expected_paise: sum(lines, "expected_paise"),
      passed_paise: passed,
      ...taxes,
      total_paise: Object.values(taxes).reduce((n, v) => n + v, passed),
      note: textOf(b.note, "The note is too long", { most: 300 }),
    },
  };
}
const codeOf = (s, vendorId) => s.find("mdm_catalog", vendorId).code;
// The tax that we hold back from the rent, by the dated master of Accounts and
// counted with the other bills of the hirer in the year. A claim is no rent.
export const tdsFor = (s, row) => {
  if (row.kind !== "RENT" || !row.passed_paise) return null;
  const partnerCode = codeOf(s, row.vendor_id);
  return tdsOf(s, {
    projectId: row.project_id,
    partnerCode,
    code: defaultSection(s, "HIRE", supplierFacts(s, partnerCode, row.bill_on)),
    day: row.bill_on,
    amountPaise: row.passed_paise,
  });
};
function onlyOne(g, row, self = "") {
  const { s } = g,
    vendorCode = codeOf(s, row.vendor_id),
    year = (day) => financialYear(day + "T06:30:00Z"),
    [key, fy] = [invoiceKey(row.bill_no), year(row.bill_on)],
    // A number of a hirer is used once in a financial year, for rent or a claim.
    twice = s
      .all(
        `SELECT reference,bill_no,bill_on FROM ${table} WHERE company_id=? AND vendor_id=? AND id<>? AND deleted_at IS NULL`,
        s.c,
        row.vendor_id,
        self,
      )
      .find((b) => invoiceKey(b.bill_no) === key && year(b.bill_on) === fy)?.reference,
    // The same bill among the supplier bills of Accounts (ERP-164).
    entered = s.one(
      "SELECT number FROM fin_ap_bills WHERE company_id=? AND partner_code=? AND financial_year=? AND invoice_key=? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
      s.c,
      vendorCode,
      fy,
      key,
    )?.number;
  check(key, 422, "Enter the number of the bill");
  check(!twice && !entered, 409, "This bill is there already: " + (twice ?? entered));
  const month =
    row.period &&
    s.one(
      `SELECT reference FROM ${table} WHERE company_id=? AND vendor_id=? AND project_id=? AND period=? AND id<>? AND deleted_at IS NULL`,
      s.c,
      row.vendor_id,
      g.projectId,
      row.period,
      self,
    )?.reference;
  check(!month, 409, "This month of the hirer has its bill already: " + month);
}
function writeLines(g, id, lines) {
  for (const old of billLinesOf(g.s, id))
    g.s.save(linesTable, { deleted_at: instant(g.deps) }, old);
  lines.forEach((l, position) =>
    g.s.save(linesTable, { project_id: g.projectId, bill_id: id, position, ...l }),
  );
}
function send(g, id, key) {
  const row = g.s.find(table, id);
  g.s.save(table, { state: "SUBMITTED", sent_back: null }, row);
  sendForApproval(
    g,
    { type: hireType, id, number: row.reference, amount: row.total_paise },
    key + ":send",
  );
}
export function createBill(deps, { actor, body: b }, key) {
  const g = shutScope(deps, actor, b?.projectId, hireCreate);
  switchedOn(g);
  return atomic(deps.db, () => {
    const { row, lines } = fieldsOf(g, b);
    onlyOne(g, row);
    const id = g.s.save(table, {
      ...row,
      reference: nextNumber(g, key, {
        series: "SHUT_HIRE",
        prefix: "SHB",
        createPermission: hireCreate,
      }),
      state: "DRAFT",
    });
    writeLines(g, id, lines);
    if (b.send) send(g, id, key);
    return oneBill(deps, { actor, params: { id } });
  });
}
// A draft belongs to its maker.
function draftOf(deps, actor, id) {
  const g = recordScope(deps, actor, table, id, hireCreate);
  check(g.row.created_by === actor.userId, 403, "Only the maker can do this");
  check(g.row.state === "DRAFT", 409, "Only a draft can be changed");
  return g;
}
export function changeBill(deps, { actor, params, body: b }, key) {
  const g = draftOf(deps, actor, params.id),
    { row: old } = g;
  switchedOn(g);
  check(b?.version === old.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const { row, lines } = fieldsOf(g, b, old);
    onlyOne(g, row, old.id);
    g.s.save(table, row, old);
    writeLines(g, old.id, lines);
    if (b.send) send(g, old.id, key);
    return oneBill(deps, { actor, params });
  });
}
// Our own figures as they are now: a movement that was entered late changes them,
// also with an item that is not on the bill.
function sameAsNow(s, row) {
  const lines = billLinesOf(s, row.id),
    items = itemsOfHirer(s, row.project_id, row.vendor_id);
  if (row.kind === "CLAIM")
    return lines.every((l) => {
      const i = items.find((x) => x.id === l.item_id);
      return (
        Math.min(l.billed_milli, recordedOf(s, i, l.outcome, row.id)) ===
        l.held_milli
      );
    });
  return items.every((i) => {
    const now = rentOf(s, i, row.period),
      l = lines.find((x) => x.item_id === i.id);
    return (
      now.heldMilli === (l?.held_milli ?? 0) &&
      now.shortMilli === (l?.short_milli ?? 0) &&
      now.expectedPaise === (l?.expected_paise ?? 0)
    );
  });
}
export function sendBill(deps, { actor, params }, key) {
  const g = draftOf(deps, actor, params.id);
  switchedOn(g);
  check(
    sameAsNow(g.s, g.row),
    409,
    "The movements changed since this bill was checked. Open it and save it again",
  );
  return atomic(deps.db, () => {
    send(g, g.row.id, key);
    return oneBill(deps, { actor, params });
  });
}
// A draft that nobody needs goes, and its number stays used.
export function dropBill(deps, { actor, params }, key) {
  const g = draftOf(deps, actor, params.id);
  return atomic(deps.db, () => {
    dropPaper(g, hireType, g.row.id, key + ":drop");
    g.s.save(table, { deleted_at: instant(deps) }, g.s.find(table, g.row.id));
    return { id: g.row.id };
  });
}
export const hireResolver = (deps) => {
  const base = paperResolver(deps, {
    type: hireType,
    table,
    right: shutView,
    flag: shutFlag,
    waiting: "SUBMITTED",
    link: billLink,
    send: sendBill,
    withdrawReturned: true,
    approved(g, row) {
      const day = today(g.deps),
        facts = {
          docType: hireType,
          docId: row.id,
          docNo: row.reference,
          projectId: row.project_id,
        },
        tds = tdsFor(g.s, row);
      check(!tds?.missing, 409, tds?.why);
      g.s.save(
        table,
        {
          state: "APPROVED",
          approved_on: day,
          tds_code: tds?.code ?? null,
          tds_paise: tds?.tdsPaise ?? 0,
        },
        row,
      );
      if (tds)
        countTds(g.s, tds, {
          projectId: row.project_id,
          partnerCode: codeOf(g.s, row.vendor_id),
          source: "BILL",
          id: row.id,
          no: row.reference,
          day: row.bill_on,
          amountPaise: row.passed_paise,
        });
      emit(g.deps, g.actor, "shut.hire_bill.approved", facts);
      if (row.total_paise)
        emit(g.deps, g.actor, "shut.hire_bill.passed", {
          ...facts,
          amountPaise: row.total_paise,
          postingDate: day,
          // The cost code of the budget entry below: a cost of a work needs both.
          wbsCode: row.wbs_code,
          costCode: rentCode,
          party: codeOf(g.s, row.vendor_id),
        });
      // The rent is a cost of its work in the budget, like a bill of Accounts.
      if (row.wbs_code && row.passed_paise)
        emit(g.deps, g.actor, "ap.bill.posted", {
          projectId: row.project_id,
          docNo: row.reference,
          eventId: row.id,
          wbsCode: row.wbs_code,
          costCode: rentCode,
          vendor: partnerName(g.s, row.vendor_id),
          amountPaise: row.passed_paise,
        });
    },
    returned: (g, row, words) =>
      g.s.save(table, { state: "DRAFT", sent_back: words }, row),
  });
  return {
    ...base,
    card(d) {
      const s = storeOf(deps, d.company_id),
        row = s.find(table, d.doc_id);
      return {
        vendor: partnerName(s, row.vendor_id),
        amountPaise: row.total_paise,
        note: billKinds[row.kind] + (row.period ? " " + row.period : ""),
        link: billLink(d),
      };
    },
    beforeAction(actor, d, task, action, body) {
      base.beforeAction(actor, d, task, action, body);
      const s = storeOf(deps, actor.companyId),
        row = s.find(table, d.doc_id);
      check(
        action !== "approve" || sameAsNow(s, row),
        409,
        "The movements changed since this bill was checked. Send it back",
      );
    },
  };
};
// ---------- reading ----------
const headOf = (s, r, money) => ({
  id: r.id,
  version: r.version,
  reference: r.reference,
  project: r.project_id,
  kind: r.kind,
  kindLabel: billKinds[r.kind],
  vendorId: r.vendor_id,
  vendor: r.vendor ?? partnerName(s, r.vendor_id),
  period: r.period,
  wbsCode: r.wbs_code,
  billNo: r.bill_no,
  billOn: r.bill_on,
  state: r.state,
  label: billStates[r.state],
  ...(money && {
    billedPaise: r.billed_paise,
    expectedPaise: r.expected_paise,
    differencePaise: r.billed_paise - r.expected_paise,
    passedPaise: r.passed_paise,
    totalPaise: r.total_paise,
  }),
});
export function oneBill(deps, { actor, params }) {
  const { row: r, ...g } = recordScope(deps, actor, table, params.id),
    { s } = g,
    money = seesBills(actor, r.project_id),
    protocol = protocolOf(g, hireType, r.id),
    tds =
      r.state === "APPROVED"
        ? { code: r.tds_code, tdsPaise: r.tds_paise }
        : tdsFor(s, r),
    mine = r.created_by === actor.userId && may(actor, hireCreate, r.project_id);
  return {
    ...headOf(s, r, money),
    note: r.note,
    sentBack: r.sent_back,
    madeBy: s.person(r.created_by)?.name ?? null,
    approvedOn: r.approved_on,
    ...(money && {
      cgstPaise: r.cgst_paise,
      sgstPaise: r.sgst_paise,
      igstPaise: r.igst_paise,
      taxPaise: r.total_paise - r.passed_paise,
      tdsCode: tds?.code ?? null,
      tdsPaise: tds?.tdsPaise ?? 0,
      netPaise: r.total_paise - (tds?.tdsPaise ?? 0),
    }),
    lines: billLinesOf(s, r.id).map((l) => {
      const i = s.find("shut_items", l.item_id);
      return {
        id: l.id,
        itemId: i.id,
        item: i.name,
        unitLabel: units[i.unit],
        outcome: l.outcome,
        outcomeLabel: l.outcome && outcomes[l.outcome],
        billedMilli: l.billed_milli,
        heldMilli: l.held_milli,
        shortMilli: l.short_milli,
        idleMilli: l.idle_milli,
        ranges: JSON.parse(l.ranges_json).map((x) => ({
          ...x,
          to: offset(x.until, -1),
        })),
        reason: l.reason,
        rateBasis: l.rate_basis,
        noRate: l.rate_paise === null,
        ...(money && {
          ratePaise: l.rate_paise,
          billedPaise: l.billed_paise,
          expectedPaise: l.expected_paise,
          differencePaise: l.billed_paise - l.expected_paise,
          passedPaise: l.passed_paise,
        }),
        // The photos and the words that a claim is checked against.
        papers: r.kind === "CLAIM" ? proofOf(s, i) : [],
      };
    }),
    docType: protocol ? hireType : null,
    waitingWith: protocol?.waitingWith?.names ?? [],
    canChange: mine && r.state === "DRAFT" && hireOn(s, r.project_id),
  };
}
// The hirers with rent in a month and no bill of it yet.
const unbilled = (s, codes, period) =>
  hirersOf(s, codes)
    .filter(
      (h) =>
        h.first <= lastOf(period) &&
        !s.one(
          `SELECT 1 FROM ${table} WHERE company_id=? AND project_id=? AND vendor_id=? AND period=? AND kind='RENT' AND deleted_at IS NULL`,
          s.c,
          h.project,
          h.vendorId,
          period,
        ),
    )
    .map((h) => ({
      project: h.project,
      vendorId: h.vendorId,
      vendor: h.name,
      period,
      expected: itemsOfHirer(s, h.project, h.vendorId).reduce(
        (n, i) => n + rentOf(s, i, period).expectedPaise,
        0,
      ),
    }))
    .filter((d) => d.expected);
// Those of the last month, for the pages.
export const dueOf = (s, x, codes) =>
  codes.length
    ? unbilled(s, codes, offset(x.day.slice(0, 7) + "-01", -1).slice(0, 7)).map(
        ({ expected, ...d }) => ({
          ...d,
          ...(seesBills(x.actor, d.project) && { expectedPaise: expected }),
        }),
      )
    : [];
// The lines of the month close: a bill that is missing, or not passed yet.
export const dueBills = (s, projectId, period) => [
  ...unbilled(s, [projectId], period).map(
    (d) => d.vendor + " · No hire bill for " + monthName(period),
  ),
  ...s
    .all(
      `SELECT reference,state FROM ${table} WHERE company_id=? AND project_id=? AND state<>'APPROVED' AND coalesce(period,substr(bill_on,1,7))<=? AND deleted_at IS NULL ORDER BY reference`,
      s.c,
      projectId,
      period,
    )
    .map((r) => r.reference + " · " + billStates[r.state]),
];
export function listBills(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s } = x,
    codes = x.chosen.filter((p) => hireOn(s, p.code)).map((p) => p.code),
    { kind = "", state = "", vendorId = "" } = query,
    like = likeOf(query.q),
    paging = pageOf({ page: query.page, size: query.size });
  check(!kind || Object.hasOwn(billKinds, kind), 422, "Choose rent or a claim");
  check(!state || Object.hasOwn(billStates, state), 422, "Check the filter");
  if (!codes.length)
    return {
      off: true,
      projects: x.projects,
      hirers: [],
      rows: [],
      due: [],
      canCreate: false,
      page: { page: 1, size: paging.size, total: 0 },
    };
  const twice = (v) => [v, v],
    where = `FROM ${table} b JOIN mdm_catalog v ON v.id=b.vendor_id WHERE b.company_id=? AND b.project_id IN (${inList(codes)}) AND b.deleted_at IS NULL
      AND (?='' OR b.kind=?) AND (?='' OR b.state=?) AND (?='' OR b.vendor_id=?) AND (b.reference LIKE ? ESCAPE '\\' OR b.bill_no LIKE ? ESCAPE '\\' OR v.name LIKE ? ESCAPE '\\')`,
    args = [s.c, ...codes, ...twice(kind), ...twice(state), ...twice(vendorId), like, like, like];
  return {
    projects: x.projects,
    hirers: [
      ...new Map(hirersOf(s, codes).map((h) => [h.vendorId, h.name])),
    ].map(([id, name]) => ({ id, name })),
    canCreate: codes.some((code) => may(actor, hireCreate, code)),
    due: dueOf(s, x, codes),
    rows: s
      .all(
        `SELECT b.*,v.name AS vendor ${where} ORDER BY b.bill_on DESC,b.reference DESC LIMIT ? OFFSET ?`,
        ...args,
        paging.size,
        paging.skip,
      )
      .map((r) => headOf(s, r, seesBills(actor, r.project_id))),
    page: {
      page: paging.page,
      size: paging.size,
      total: s.one(`SELECT count(*) AS n ${where}`, ...args).n,
    },
  };
}
// What the form starts with: the hirers, and our own figures for the choice.
export function billStart(deps, { actor, query = {} }) {
  const { projects, chosen } = shutProjects(deps, actor, query.projectId, hireCreate),
    g = shutScope(deps, actor, chosen[0].code, hireCreate),
    { s, projectId } = g;
  switchedOn(g);
  const hirers = hirersOf(s, [projectId]),
    hirer = query.vendorId
      ? hirers.find((h) => h.vendorId === query.vendorId)
      : hirers[0],
    last = offset(g.day.slice(0, 7) + "-01", -1).slice(0, 7),
    period = query.period || last;
  check(!query.vendorId || hirer, 422, "Choose the hirer");
  check(isPeriod(period), 422, "Choose the month");
  const items = hirer ? itemsOfHirer(s, projectId, hirer.vendorId) : [],
    self = valid(query.billId) ? query.billId : "";
  return {
    projects,
    project: projectId,
    day: g.day,
    period,
    lastPeriod: g.day.slice(0, 7),
    vendorId: hirer?.vendorId ?? null,
    wbsCode:
      hirer && mainWork(s, projectId, hirer.vendorId, lastOf(period)),
    works: s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      projectId,
    ),
    hirers: hirers.map((h) => ({ id: h.vendorId, name: h.name })),
    items: items.map((i) => {
      const own = rentOf(s, i, period);
      return {
        id: i.id,
        code: i.code,
        name: i.name,
        unit: i.unit,
        unitLabel: units[i.unit],
        ratePaise: i.rate_paise,
        rateBasis: i.rate_basis,
        minimumDays: i.minimum_days,
        ...own,
        ranges: own.ranges.map((x) => ({ ...x, to: offset(x.until, -1) })),
        damagePaise: i.damage_paise,
        lossPaise: i.loss_paise,
        damagedMilli: recordedOf(s, i, "SCRAP", self),
        lostMilli: recordedOf(s, i, "LOST", self),
      };
    }),
  };
}
export const billFiles = (deps) => (actor, id) => {
  const row = valid(id) && storeOf(deps, actor.companyId).find(table, id);
  return row
    ? {
        projectId: row.project_id,
        canView: can(actor, shutView, { projectId: row.project_id }),
        canAttach: false,
        hides: !seesBills(actor, row.project_id),
      }
    : null;
};
export const routes = [
  ["get", "/shut/hire-bills", shutView, listBills],
  ["get", "/shut/hire-bills/start", hireCreate, billStart],
  ["get", "/shut/hire-bills/:id", shutView, oneBill],
  ["post", "/shut/hire-bills", hireCreate, createBill, 201],
  ["put", "/shut/hire-bills/:id", hireCreate, changeBill],
  ["post", "/shut/hire-bills/:id/send", hireCreate, sendBill],
  ["post", "/shut/hire-bills/:id/drop", hireCreate, dropBill],
];
