import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { date } from "../hr/validators.js";
import { check, valid } from "../eng/validators.js";
import { budgetSignoff } from "../bud/reports.js";
import { currencies, paymentTerms, tdsSections } from "../mdm/commonLists.js";
import {
  changeType,
  coaView,
  dimensions,
  fieldLabels,
  laws,
  resourceTypes,
  rules,
  showValue,
} from "../../../shared/finance.js";
import { setupReports } from "../../../shared/financeReports.js";
import { fullDate } from "../../../shared/longDate.js";
import { todayIST } from "../../../shared/today.js";
import { finScope } from "./access.js";
import { listChanges } from "./changes.js";
import {
  gstSettings,
  listAccounts,
  listBankAccounts,
  listCostCodes,
  listMappings,
} from "./service.js";
import { mappingOf } from "./wbsMapping.js";
const flag = "ff.mdm.p0605";
const percent = (milli) =>
  milli == null ? null : showValue(milli, "rateMilli");
const text = (key, label, width = 20) => ({ key, label, width, type: "text" }),
  money = (key, label) => ({ key, label, width: 20, type: "money" });
const project = text("project", "Project", 12),
  status = text("status", "Status", 16);
// Records that wait for their first approval are not masters yet.
const approved = (list) => list.filter((r) => r.state !== "PROPOSED");
const word = (r) => (r.state === "BLOCKED" ? "Blocked" : "Active");
const count = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
function accounts({ deps, a }) {
  const { rows } = listAccounts(deps, a),
    all = approved(rows),
    name = (code) => {
      const r = all.find((x) => x.code === code);
      return r ? r.code + " · " + r.name : null;
    };
  return all
    .filter((r) => r.level === "ACCOUNT")
    .map((r) => {
      const schedule = all.find((x) => x.code === r.parent);
      return {
        group: name(schedule.parent),
        schedule: name(r.parent),
        code: r.code,
        name: r.name,
        dimensions: r.dimensions,
        status: word(r),
      };
    });
}
const reports = {
  "chart-of-accounts"(c) {
    const rows = accounts(c).map(({ dimensions: _, ...r }) => r);
    const groups = new Set(rows.map((r) => r.group)),
      schedules = new Set(rows.map((r) => r.schedule));
    return {
      columns: [
        text("group", "Group", 22),
        text("schedule", "Schedule III group", 30),
        text("code", "Account", 12),
        text("name", "Name", 34),
        status,
      ],
      rows,
      totals: {
        group: count(groups.size, "group"),
        schedule: count(schedules.size, "group"),
        code: count(rows.length, "account"),
      },
    };
  },
  "dimension-rules"(c) {
    const rows = accounts(c).map((r) => ({
      code: r.code,
      name: r.name,
      ...Object.fromEntries(
        dimensions.map(([key]) => [
          key,
          rules[r.dimensions[key] ?? "OPTIONAL"],
        ]),
      ),
    }));
    return {
      columns: [
        text("code", "Account", 12),
        text("name", "Name", 28),
        ...dimensions.map(([key, label]) => text(key, label, 14)),
      ],
      rows,
      totals: { code: count(rows.length, "account") },
    };
  },
  "cost-codes"({ deps, a }) {
    const { heads, rows: codes } = listCostCodes(deps, a, { withUsage: true }),
      known = heads.filter((h) => !h.waiting),
      of = (code) => known.find((h) => h.code === code);
    const rows = [];
    for (const top of known.filter((h) => !h.parent)) {
      const own = approved(codes).filter(
        (r) => r.head === top.code || of(r.head)?.parent === top.code,
      );
      const base = {
        head: top.code + " · " + top.name,
        costClass: top.classLabel,
      };
      if (!own.length) rows.push(base);
      for (const r of own)
        rows.push({
          ...base,
          below: r.head === top.code ? null : r.head + " · " + of(r.head).name,
          code: r.code,
          name: r.name,
          account: r.account,
          used: r.usage.reduce((n, u) => n + u.lines, 0),
          status: word(r),
        });
    }
    return {
      columns: [
        text("head", "Cost head", 24),
        text("below", "Head below it", 36),
        text("code", "Cost code", 13),
        text("name", "Name", 28),
        text("costClass", "Class", 15),
        text("account", "Expense account", 14),
        { ...text("used", "Budget lines", 12), type: "number" },
        status,
      ],
      rows,
      totals: {
        head: count(new Set(rows.map((r) => r.head)).size, "head"),
        code: count(rows.filter((r) => r.code).length, "code"),
        used: rows.reduce((n, r) => n + (r.used ?? 0), 0),
      },
    };
  },
  "category-mapping"({ deps, a }) {
    const list = listMappings(deps, a),
      rows = approved(list.rows).map((r) => ({
        name: r.name,
        items: r.itemNames.join(", ") || null,
        stock: r.inventoryAccount || null,
        expense: r.expenseAccount,
        costCode: r.costCode,
        words: r.words,
      }));
    return {
      columns: [
        text("name", "Category", 24),
        text("items", "Item Master categories", 30),
        text("stock", "Stock account", 14),
        text("expense", "Expense account", 14),
        text("costCode", "Cost code", 14),
        text("words", "Words to match", 34),
      ],
      rows,
      totals: { name: count(rows.length, "category", "categories") },
      notes: list.unmapped.length
        ? "Not mapped: " + list.unmapped.map((c) => c.name).join(", ")
        : "",
    };
  },
  "wbs-mapping": mappingReport,
  "tds-sections"({ deps, a }) {
    const list = tdsSections(deps, a),
      rows = approved(list.rows).flatMap((r) =>
        r.history.map((h) => ({
          law: laws[h.law],
          section: h.section,
          section2025: h.section2025 || null,
          nature: h.nature,
          individual: percent(h.individualMilli),
          other: percent(h.otherMilli),
          threshold: h.thresholdPaise,
          from: fullDate(h.effectiveFrom),
          status: word(h),
        })),
      );
    return {
      columns: [
        text("law", "Law", 14),
        text("section", "Section", 12),
        text("section2025", "Section, Act of 2025", 16),
        text("nature", "Nature of payment", 32),
        text("individual", "Individual or HUF", 13),
        text("other", "Others", 11),
        money("threshold", "Threshold"),
        text("from", "From", 14),
        status,
      ],
      rows,
      totals: { section: count(approved(list.rows).length, "section") },
      notes: list.note,
    };
  },
  "gst-settings"({ deps, a }) {
    const { rows: list, clientTdsMilli } = gstSettings(deps, a),
      rows = approved(list).map((r) => ({
        gstin: r.gstin,
        state: r.stateName,
        address: r.address,
        projects: r.projects.join(", "),
        works: r.worksGstCode + " · " + percent(r.worksRateMilli),
        tds: r.clientTdsProjects.length
          ? r.clientTdsProjects.join(", ") + " · " + percent(clientTdsMilli)
          : null,
        from: fullDate(r.effectiveFrom),
        status: word(r),
      }));
    return {
      columns: [
        text("gstin", "GSTIN", 22),
        text("state", "State", 16),
        text("address", "Address", 34),
        text("projects", "Projects", 18),
        text("works", "Works contract", 18),
        text("tds", "Client GST TDS", 18),
        text("from", "From", 14),
        status,
      ],
      rows,
      totals: { gstin: count(rows.length, "registration") },
      notes: "Rates: confirm with tax adviser",
    };
  },
  "bank-accounts"({ deps, a }) {
    const rows = approved(listBankAccounts(deps, a).rows).map((r) => ({
      bank: r.bank,
      branch: r.branch,
      ifsc: r.ifsc,
      number: "ending " + r.ending,
      type: r.type,
      account: r.account,
      main: r.main ? "Yes" : "No",
      projects: r.projects.join(", ") || null,
      status: r.label === "Blocked" ? "Blocked" : word(r),
    }));
    return {
      columns: [
        text("bank", "Bank", 26),
        text("branch", "Branch", 22),
        text("ifsc", "IFSC", 16),
        text("number", "Account number", 16),
        text("type", "Type", 18),
        text("account", "Account", 12),
        text("main", "Main", 8),
        text("projects", "Projects", 18),
        status,
      ],
      rows,
      totals: { bank: count(rows.length, "account") },
    };
  },
  currencies({ deps, a, inPeriod }) {
    const list = approved(currencies(deps, a).rows),
      rows = list.flatMap((c) => {
        const base = {
          code: c.code,
          name: c.name,
          base: c.base ? "Yes" : "No",
          status: word(c),
        };
        const rates = c.rates.filter((r) => inPeriod(r.on));
        return rates.length
          ? rates.map((r) => ({
              ...base,
              on: fullDate(r.on),
              rate: r.ratePaise,
              source: r.source,
            }))
          : [base];
      });
    return {
      columns: [
        text("code", "Currency", 12),
        text("name", "Name", 26),
        text("base", "Base currency", 14),
        text("on", "Rate of", 16),
        money("rate", "Rate"),
        text("source", "Source", 28),
        status,
      ],
      rows,
      totals: {
        code: count(list.length, "currency", "currencies"),
        on: count(rows.filter((r) => r.on).length, "rate"),
      },
    };
  },
  "payment-terms"({ deps, a }) {
    const rows = approved(paymentTerms(deps, a).rows).map((r) => ({
      code: r.code,
      name: r.name,
      days: r.days,
      event: r.event,
      advance: percent(r.advanceMilli),
      retention: percent(r.retentionMilli),
      used: r.contracts.length,
      status: word(r),
    }));
    return {
      columns: [
        text("code", "Code", 14),
        text("name", "Name", 34),
        { ...text("days", "Days", 9), type: "number" },
        text("event", "Counted from", 28),
        text("advance", "Advance", 12),
        text("retention", "Retention", 12),
        { ...text("used", "Contracts", 11), type: "number" },
        status,
      ],
      rows,
      totals: {
        code: count(rows.length, "term"),
        used: rows.reduce((n, r) => n + r.used, 0),
      },
    };
  },
  "financial-years"({ s, projects }) {
    const rows = s
      .all(
        "SELECT project_id AS project,year_code AS year,starts_on,ends_on,state FROM core_financial_years WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY project_id,starts_on DESC",
        s.c,
        JSON.stringify(projects),
      )
      .map((r) => ({
        project: r.project,
        year: r.year,
        from: fullDate(r.starts_on),
        to: fullDate(r.ends_on),
        status: r.state,
      }));
    return {
      columns: [
        project,
        text("year", "Financial year", 20),
        text("from", "From", 20),
        text("to", "To", 20),
        status,
      ],
      rows,
      totals: { year: count(rows.length, "year") },
    };
  },
  changes({ deps, a, inPeriod }) {
    const list = listChanges(deps, a)
      .rows.filter((c) => inPeriod(todayIST(c.createdAt)))
      .reverse();
    const rows = list.flatMap((c) => {
      const { steps } = workflow(deps).protocol(a, {
        docType: changeType,
        docId: c.id,
      });
      const base = {
        reference: c.reference,
        day: fullDate(c.createdAt),
        maker: c.maker,
        reason: c.reason,
        approvals:
          steps
            .filter((p) => p.by && p.state === "APPROVED")
            .map((p) => p.by + ", " + fullDate(p.at))
            .join(" · ") || null,
        status: c.state === "SUBMITTED" ? "WAITING" : c.label,
      };
      return c.items.map((i) => ({
        ...base,
        what: i.label + " " + i.key,
        change: i.changes
          .filter(
            (x) => showValue(x.old, x.field) !== showValue(x.new, x.field),
          )
          .map(
            (x) =>
              (fieldLabels[x.field] ?? x.field) +
              ": " +
              showValue(x.old, x.field) +
              " → " +
              showValue(x.new, x.field),
          )
          .join("; "),
      }));
    });
    const waiting = list.filter((c) => c.state === "SUBMITTED");
    return {
      columns: [
        text("reference", "Request", 10),
        text("day", "Date", 13),
        text("what", "What", 22),
        text("change", "Old → new", 44),
        text("reason", "Reason", 30),
        text("maker", "Generated by", 15),
        text("approvals", "Approvals", 28),
        text("status", "Status", 14),
      ],
      rows,
      totals: {
        reference: count(list.length, "request"),
        what: count(rows.length, "record"),
      },
      stamp: waiting.length
        ? "WAITING: " + waiting.map((c) => c.reference).join(", ")
        : "",
      signoff: null,
    };
  },
};
// The lines of the budget with their code before and after, then the cost heads.
// A mapping that was made is read from its budget revision, else it is a proposal.
function mappingReport({ deps, a, projects }) {
  const rows = [],
    notes = [];
  let signoff = null,
    lines = 0,
    moved = 0,
    totalPaise = 0;
  for (const code of projects) {
    const data = mappingOf(deps, a, code);
    if (!data) continue;
    const { done } = data;
    for (const l of data.lines)
      rows.push({
        project: code,
        wbs: l.wbs || null,
        resource: l.resource,
        type:
          resourceTypes[l.type] ??
          { CONTINGENCY: "Contingency", RESERVE: "Reserve" }[l.type],
        before: l.from || null,
        after: l.to || null,
        amount: l.amountPaise,
      });
    for (const h of data.heads)
      rows.push({
        project: code,
        resource:
          "Total · " + (/^\d/.test(h.head) ? h.head + " · " : "") + h.name,
        headBefore: h.beforePaise,
        headAfter: h.afterPaise,
      });
    lines += data.lines.length;
    moved += data.lines.filter((l) => l.from !== l.to).length;
    totalPaise += data.totalPaise;
    notes.push(
      code +
        ": " +
        (done
          ? done.reference +
            " Rev " +
            done.revision +
            (done.state === "SUBMITTED"
              ? ", WAITING FOR APPROVAL"
              : ", approved")
          : "PROPOSED, no budget revision yet") +
        ", margin " +
        data.marginPct +
        "%",
    );
    if (projects.length === 1 && done && done.state !== "SUBMITTED")
      signoff = budgetSignoff(
        workflow(deps).signoff(a, { docType: "BUD_BUDGET", docId: done.id }),
      );
  }
  return {
    columns: [
      project,
      text("wbs", "WBS", 11),
      text("resource", "Resource", 34),
      text("type", "Type", 20),
      text("before", "Code before", 13),
      text("after", "Code after", 13),
      money("amount", "Amount"),
      money("headBefore", "Cost head before"),
      money("headAfter", "Cost head after"),
    ],
    rows,
    totals: {
      resource: count(lines, "line"),
      after: moved + " moved",
      amount: totalPaise,
      headBefore: totalPaise,
      headAfter: totalPaise,
    },
    notes: notes.join(". "),
    signoff,
  };
}
// The approval that last changed the masters of a report signs it.
function lastApproval(deps, a, s, kinds) {
  const c = s.one(
    `SELECT c.id,c.reference FROM fin_changes c WHERE c.company_id=? AND c.state='APPROVED' AND c.deleted_at IS NULL
 AND EXISTS(SELECT 1 FROM fin_change_items i WHERE i.change_id=c.id AND i.deleted_at IS NULL AND i.kind IN (SELECT value FROM json_each(?)))
 ORDER BY c.approved_at DESC,c.reference DESC LIMIT 1`,
    s.c,
    JSON.stringify(kinds),
  );
  return (
    c && {
      reference: c.reference,
      ...workflow(deps).signoff(a, { docType: changeType, docId: c.id }),
    }
  );
}
export function setupReport(deps, a, key, q = {}) {
  const s = finScope(deps, a, coaView, flag),
    all = q.projectId === undefined || q.projectId === "all";
  check(
    all || (valid(q.projectId) && can(a, coaView, { projectId: q.projectId })),
    403,
    "Project access denied",
  );
  check(
    (!q.from || date(q.from)) &&
      (!q.to || date(q.to)) &&
      (!q.from || !q.to || q.from <= q.to),
    422,
    "Check the period",
  );
  const allowed = (r) =>
    can(a, r.permission) &&
    isEnabled(deps.db, r.flag, deps.config.mode, a.companyId);
  if (key === "catalog")
    return {
      reports: setupReports
        .filter(allowed)
        .map((r) => ({ key: r.key, title: r.title })),
    };
  const report = setupReports.find((r) => r.key === key);
  check(report, 404, "Unknown report");
  check(allowed(report), 403, "Report access denied");
  const { kinds, ...about } = report;
  const projects = s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .map((p) => p.code)
    .filter(
      (code) =>
        (all || code === q.projectId) &&
        can(a, report.permission, { projectId: code }),
    );
  const data = reports[key]({
    deps,
    a,
    s,
    projects,
    inPeriod: (day) => (!q.from || day >= q.from) && (!q.to || day <= q.to),
  });
  const last = kinds.length ? lastApproval(deps, a, s, kinds) : null;
  const signoff = data.signoff ?? last ?? null;
  const notes = [
    data.notes,
    last && "Last approved change of these masters: " + last.reference,
    !data.rows.length && "No matching records",
  ]
    .filter(Boolean)
    .join(". ");
  const result = { stamp: "", ...data, notes, signoff };
  return {
    ...about,
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
