import { column, count, text, table, sum, groups, person } from "./costs.js";
import { check } from "../eng/validators.js";
import { stamp, recordChange } from "../hr/repository.js";
import { can } from "../../platform/authz/index.js";
import { enabled } from "./reportRuns.js";
export function addWorking(deps, actor, id, input) {
  const { db } = deps;
  const line = db
    .prepare(
      "SELECT r.project_id AS projectId,l.employer_pf AS pf FROM pay_lines l JOIN pay_runs r ON r.id=l.run_id WHERE l.company_id=? AND l.id=?",
    )
    .get(actor.companyId, id);
  check(
    enabled(deps, actor) && line && can(actor, "pay.payroll.create", line),
    403,
  );
  const {
    state,
    pfWages,
    eps,
    esiWages,
    esiLimit,
    taxable,
    lopAmount,
    bank,
    tail,
    ifsc,
    batch,
  } = input;
  check(
    [pfWages, eps, esiWages, esiLimit, taxable, lopAmount].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) && eps <= line.pf,
  );
  check(
    /^[A-Z]{2}$/.test(state) &&
      (!bank || (/^\d{4}$/.test(tail) && /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))),
  );
  if (
    db
      .prepare(
        `INSERT INTO pay_statement_details(id,company_id,state_code,pf_wages,eps,esi_wages,esi_limit,taxable,lop_amount,bank_name,account_tail,ifsc,batch_no,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
      )
      .run(
        id,
        actor.companyId,
        state,
        pfWages,
        eps,
        esiWages,
        esiLimit,
        taxable,
        lopAmount,
        bank,
        tail,
        ifsc,
        batch,
        ...stamp(actor),
      ).changes
  )
    recordChange(db, actor, "pay_statement_details", id);
}
export const aliases = {
  "professional-tax": "pt",
  cash: "cash-pay",
  attendance: "attendance-vs-pay",
};
const layouts = {
  pf: "pfWages pf epf eps employerPf total due",
  esi: "esiWages coverage esi employerEsi total",
  pt: "state gross professionalTax",
  tds: "taxable tds ytd",
  "bank-transfer": "bankName account ifsc batch net",
  "cash-pay": "net signature",
  "no-bank": "bank net",
  "attendance-vs-pay": "length days present lop hours gross match",
  lop: "lop lopAmount",
  overtime: "hours overtime",
};
const labels = {
  pfWages: "PF wages",
  pf: "Employee PF",
  epf: "EPF",
  eps: "EPS",
  employerPf: "Employer PF",
  total: "Total",
  due: "Due date",
  esiWages: "ESI wages",
  coverage: "Coverage",
  esi: "Employee ESI",
  employerEsi: "Employer ESI",
  state: "State",
  gross: "Gross",
  professionalTax: "PT",
  taxable: "Taxable pay",
  tds: "TDS this month",
  ytd: "TDS year to date",
  bankName: "Bank",
  account: "Account",
  ifsc: "IFSC",
  batch: "Transfer batch",
  net: "Net pay",
  signature: "Signature or thumb",
  bank: "Bank verification",
  length: "Days in month",
  days: "Payable days",
  present: "Paid days",
  lop: "LOP days",
  hours: "OT hours",
  match: "Check",
  lopAmount: "LOP amount",
  overtime: "OT amount",
};
export const statementKey = (key) => Object.hasOwn(layouts, key);
export function statement(key, lines) {
  const cols = [
    text("name", "Person"),
    text("period", "Month"),
    text("projectId", "Project"),
    ...layouts[key].split(" ").map((k) => {
      const factory = ["length", "days", "present", "lop", "hours"].includes(k)
        ? count
        : [
              "due",
              "coverage",
              "state",
              "bankName",
              "account",
              "ifsc",
              "batch",
              "signature",
              "bank",
              "match",
            ].includes(k)
          ? text
          : column;
      return factory(k, labels[k]);
    }),
  ];
  const rows = lines.map((r) => {
    const [year, month] = r.period.split("-").map(Number);
    const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const due = new Date(Date.UTC(year, month, 15)).toISOString().slice(0, 10);
    const covered = r.esiWages != null && r.esiWages <= r.esiLimit;
    const data = {
      ...r.components,
      ...r,
      name: person(r),
      length,
      due,
      coverage:
        r.esiWages == null ? "Unknown" : covered ? "Covered" : "Not covered",
      epf: r.eps == null ? null : r.employerPf - r.eps,
      account: r.tail ? "•••• " + r.tail : "",
      signature: "",
      match: r.days === r.present ? "Matched" : "Check days",
    };
    if (key === "esi" && !covered) {
      data.esi = 0;
      data.employerEsi = 0;
    }
    data.total =
      key === "pf" ? data.pf + r.employerPf : data.esi + data.employerEsi;
    return Object.fromEntries(cols.map((c) => [c.key, data[c.key] ?? null]));
  });
  const result = table(cols, rows);
  if (key === "tds") {
    const ends = groups(
      rows,
      (r) =>
        r.name +
        "|" +
        r.projectId +
        "|" +
        (Number(r.period.slice(0, 4)) - (r.period.slice(-2) < "04" ? 1 : 0)),
    ).map(({ items }) => items.at(-1));
    result.totals.ytd = sum(ends, "ytd");
  }
  if (key === "bank-transfer") {
    rows.sort((a, b) => a.bankName.localeCompare(b.bankName));
    result.subtotals = groups(rows, (r) => r.bankName).map(
      ({ label, items }) => ({ name: label, net: sum(items, "net") }),
    );
    result.notes = result.subtotals
      .map((r) => r.name + " ₹" + (r.net / 100).toLocaleString("en-IN"))
      .join(" · ");
  }
  if (key === "attendance-vs-pay") result.totals.length = null;
  return result;
}
export function filterStatement(key, rows, query) {
  for (const field of ["state", "bank"])
    if (query[field])
      check(typeof query[field] === "string" && query[field].length <= 80);
  return rows.filter((r) => {
    const verified = r.bank === "Verified" && r.tail && r.bankName && r.ifsc;
    switch (key) {
      case "pt":
        return !query.state || r.state === query.state;
      case "bank-transfer":
        return (
          r.mode === "Bank" &&
          verified &&
          r.batch &&
          (!query.bank || query.bank === r.bankName)
        );
      case "cash-pay":
        return r.mode === "Cash" || !verified;
      case "no-bank":
        return !verified;
      case "overtime":
        return r.hours > 0;
      case "lop":
        return r.lop > 0;
      default:
        return true;
    }
  });
}
