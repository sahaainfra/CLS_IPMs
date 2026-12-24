import { createHash } from "node:crypto";
import { workflow } from "../../platform/workflow/service.js";
import { list, permitted, flag } from "../proj/commercial.js";
import { check } from "../eng/validators.js";
import {
  current,
  documents,
  budgetScope,
  budgetMargin,
  describe,
} from "./service.js";
import { financials, sharesOf, views } from "./views.js";
import { compare } from "./changes.js";
import { ledger, controls } from "./ledger.js";
import { cashInput, phasing } from "./phasing.js";
import { cashFlow } from "../../../client/modules/bud/cashFlow.js";
import { waitingLine } from "../../../client/modules/bud/ledgerValues.js";
import { bySplit } from "../../../client/modules/bud/budgetSplit.js";
import { distribute, percent } from "../../../client/modules/bud/saleByWbs.js";

import { catalog } from "./catalog.js";
import { todayIST } from "../../../shared/today.js";
const label = (d) => d.reference + " · Rev " + d.revision;
const names = (p) =>
  p?.history
    .map((h) => [h.at && todayIST(h.at), h.by, h.action].join(" "))
    .join(" · ") || "—";
const money = new Set(
  "amount cost sale margin gross afterReserve overhead profit before after difference contingency reserve budget committed actual balance rate generated paid billed received net cumulative gst credit tds afterOffice opening remaining lowest".split(
    " ",
  ),
);
export function budgetReport(deps, actor, key, q = {}, extension) {
  const root = budgetScope(deps, actor, q.projectId || "all");
  const scopes = root.projects.map((p) => ({ ...root, projectId: p.code }));
  const allowed = (r) =>
    scopes.every(
      (g) => permitted(g, r.right) && flag(g, "ff.bud.p120" + r.part),
    );
  const reports = catalog.filter(allowed);
  const formats = ["xlsx", "pdf"].filter((ext) =>
    scopes.every((g) =>
      permitted(g, ext === "pdf" ? "bud.budget.print" : "bud.budget.export"),
    ),
  );
  if (key === "catalog") return { reports, formats };
  const report = catalog.find((r) => r.key === key);
  check(report, 404, "Unknown budget report");
  check(
    allowed(report) && (!extension || formats.includes(extension)),
    403,
    "Report access denied",
  );
  check(
    !q.version || report.part < 3,
    422,
    "Control and office reports use current balances",
  );
  check(!q.toVersion || key === "compare", 422, "Select a comparison report");
  const rows = [],
    gstRows = [],
    versions = [],
    summary = { cost: 0, margin: 0, sale: 0, contingency: 0, waiting: 0 };
  let single,
    stamp = "",
    signoff = null,
    approvals = [];
  const inPeriod = (x) =>
    (!q.from || x >= q.from.slice(0, x.length)) &&
    (!q.to || x.slice(0, 10) <= q.to);
  for (const g of scopes) {
    const docs = documents(g, "BUDGET"),
      live = current(g);
    for (const r of docs)
      versions.push({ project: g.projectId, id: r.id, label: label(r) });
    const pick = (v) => docs.find((d) => d.reference === v || d.id === v);
    const d = q.version
      ? pick(q.version)
      : key === "revision-summary"
        ? docs[0]
        : live;
    if (q.version) check(d, 422, "Choose a version in one project");
    if (!d) continue;
    const m = financials(g, d, budgetMargin(g, d)),
      info = JSON.parse(d.payload);
    const changes = permitted(g, "bud.change.view")
      ? documents(g).filter((x) => x.reference.startsWith("BCR-"))
      : [];
    const active = live && budgetMargin(g, live);
    if (active) {
      summary.cost += active.costPaise;
      summary.sale += active.salePaise;
      summary.margin += active.marginPaise;
      summary.contingency += active.contingency;
    }
    summary.waiting += changes.filter((x) => x.state === "SUBMITTED").length;
    const base = { project: g.projectId, version: label(d) },
      add = (r) => rows.push({ ...base, ...r });
    const one =
      scopes.length === 1 &&
      ![
        "portfolio",
        "revisions",
        "changes",
        "settings",
        "alerts",
        "allocation",
        "shares",
        "months",
        "department",
        "compare",
      ].includes(key);
    if (one) {
      if (d.state === "SUBMITTED")
        stamp =
          "WAITING FOR APPROVAL · the approved version " +
          (live?.reference || "—") +
          " is in force";
      else if (d.state !== "APPROVED") stamp = "NOT APPROVED · " + d.state;
      if (d.state !== "DRAFT") {
        single = { docType: "BUD_BUDGET", docId: d.id };
        const f = workflow(deps);
        signoff = budgetSignoff(f.signoff(actor, single));
        approvals = f.protocol(actor, single).history;
      }
    }
    const split = bySplit(m.lines);
    const totals = {
      sale: m.salePaise,
      gross: m.withGst,
      cost: m.costPaise,
      margin: m.marginPaise,
      pct: m.marginPct,
      afterReserve: m.afterReservePaise,
    };
    if (key === "summary" || key === "resource") {
      for (const [resource, amount] of Object.entries(split))
        add({ resource, amount, share: percent(amount, m.costPaise) });
      if (key === "summary") add({ resource: "Total", ...totals });
    } else if (key === "portfolio") add({ ...totals, status: d.state });
    else if (key === "wbs") {
      const nodes = views(g, m, "wbs").rows;
      for (const n of nodes)
        add({
          code: n.code,
          name: n.name,
          sale: n.sale,
          cost: n.cost,
          margin: n.sale - n.cost,
          pct: n.pct,
          status: n.word,
        });
      const sale = m.salePaise - nodes.reduce((s, n) => s + n.sale, 0);
      if (sale || m.reserve)
        add({
          code: "Unassigned sale and reserve adjustment",
          sale,
          cost: 0,
          margin: sale + m.reserve,
        });
    } else if (["lines", "materials", "labour", "subcontract"].includes(key)) {
      for (const l of m.lines) {
        const filter = {
          materials: ["MATERIAL", "PLANT_CONCRETE"],
          labour: ["LABOUR", "EQUIPMENT", "TRANSPORT"],
          subcontract: ["SUBCONTRACT"],
        }[key];
        if (filter && !filter.includes(l.category)) continue;
        add({
          wbs: l.wbs_code,
          code: l.cost_code,
          resource: l.resource,
          package: l.billing_part,
          quantity: l.quantity_milli / 1000,
          unit: l.unit,
          rate: l.rate_paise,
          amount: l.amount_paise,
          generated: l.generated_paise,
          reason: l.reason,
        });
      }
    } else if (key === "estimate") {
      const build = JSON.parse(
        list(g, "proj_records").find((r) => r.id === info.packId)
          ?.budget_snapshot || "{}",
      ).build;
      add({
        estimate: info.estimate,
        before: build?.["Total cost"],
        overhead: m.ho,
        profit: build?.Profit,
        after: m.costPaise,
      });
    } else if (key === "revisions" || key === "changes") {
      for (const x of (key === "revisions" ? docs : changes)
        .filter((r) => inPeriod(r.created_at))
        .reverse()) {
        const v = describe(g, x);
        const a = x.kind === "BUDGET" ? budgetMargin(g, x) : null;
        add({
          version: a ? label(x) : x.reference,
          date: todayIST(x.created_at),
          kind: x.kind,
          reason: x.reason,
          amount: x.amount_paise,
          margin: a?.marginPaise,
          pct: a?.marginPct ?? v.details.percent,
          status: v.label,
          approvals: names(v.protocol),
          attachment: g.s.one(
            "SELECT 1 FROM core_record_files WHERE company_id=? AND entity_type='bud_documents' AND entity_id=? AND deleted_at IS NULL",
            g.s.c,
            x.id,
          )
            ? "Yes"
            : "No",
        });
      }
    } else if (key === "compare" || key === "revision-summary") {
      const next = q.toVersion ? pick(q.toVersion) : q.version ? d : docs[0],
        prev = q.fromVersion ? pick(q.fromVersion) : pick(next?.parent_id);
      if (next && prev) {
        const c = compare(g, { from: prev.id, to: next.id, by: q.by || "wbs" });
        for (const r of c.rows.filter((x) => key === "compare" || x.difference))
          add({ version: label(prev) + " → " + label(next), ...r });
        if (key === "revision-summary")
          add({
            version: label(next),
            key: next.reason,
            before: prev.amount_paise,
            after: next.amount_paise,
            difference: c.difference,
            reason:
              "Margin " +
              budgetMargin(g, prev).marginPct +
              "% → " +
              budgetMargin(g, next).marginPct +
              "% · " +
              names(describe(g, next).protocol),
          });
      }
    } else if (key === "contingency") {
      const draws = changes.filter(
        (r) =>
          r.kind === "DRAWDOWN" &&
          r.state === "APPROVED" &&
          r.parent_id === d.id,
      );
      let remaining =
        m.contingency + draws.reduce((s, r) => s + r.amount_paise, 0);
      add({ change: "Opening", remaining, reserve: m.reserve });
      for (const r of draws.sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      )) {
        remaining -= r.amount_paise;
        add({
          change: r.reference,
          wbs: JSON.parse(r.payload).target,
          amount: -r.amount_paise,
          remaining,
        });
      }
    } else if (key === "phasing") {
      let cumulative = 0;
      for (const r of phasing(g, d).months) {
        cumulative += r.amount;
        if (inPeriod(r.month))
          for (const l of m.lines)
            add({
              month: r.month,
              wbs: l.wbs_code,
              resource: l.resource,
              cost: r.items[l.id],
              cumulative,
            });
      }
    } else if (key === "cash") {
      const input = cashInput(g, d);
      for (const gst of [false, true]) {
        const plan = cashFlow(input, { gst });
        for (const r of plan?.rows || [])
          if (inPeriod(r.month))
            (gst ? gstRows : rows).push({
              ...base,
              month: r.month,
              paid: r.paid,
              billed: r.billed,
              received: r.received,
              net: r.net,
              cumulative: r.cumulative,
              lowest: r === plan.lowest ? r.cumulative : null,
              tds: r.tds,
            });
      }
    } else if (key === "gst")
      add({
        ...totals,
        gst: m.gst,
        credit: m.credit.total,
        net: m.net,
        tds: m.tds,
        afterOffice: m.afterOffice,
      });
    else if (key.startsWith("ledger-")) {
      for (const l of ledger(g, { by: key.slice(7) }))
        add({
          code: l.code,
          committed: l.committed || null,
          actual: l.actual || null,
          ...(key === "ledger-vendor"
            ? {}
            : { budget: l.budget, balance: l.balance, status: l.level }),
        });
    } else if (key === "alerts") {
      for (const a of controls(g).alerts.filter((a) => inPeriod(a.created_at)))
        add({
          code: a.cost_code,
          level: a.level,
          date: a.created_at,
          told: a.told_to,
          acknowledged: a.ack_by,
        });
    } else if (key === "settings") {
      for (const x of documents(g, "CONFIG")) {
        const c = JSON.parse(x.payload);
        add({
          ...c,
          start: c.start || todayIST(x.created_at),
          status: x.state,
        });
      }
    } else if (["months", "department"].includes(key)) {
      for (const r of documents(g, "DEPARTMENT").filter(
        (r) => r.state === "APPROVED",
      )) {
        const c = JSON.parse(r.payload);
        for (const x of c.departments) {
          if (key === "department")
            add({
              year: c.year,
              department: x.name,
              budget: x.amountPaise,
              actual: null,
            });
          else
            distribute(x.amountPaise, Array(12).fill(1)).forEach((amount, i) =>
              add({
                year: c.year,
                department: x.name,
                month: ((i + 3) % 12) + 1,
                amount,
              }),
            );
        }
      }
    } else {
      const runs = documents(g, "RUN").filter((x) => x.state === "APPROVED");
      if (key === "shares")
        add({
          amount: m.ho,
          status: m.planned ? "Planned" : "Allocated",
          pct: percent(m.ho, m.salePaise),
        });
      else
        for (const r of documents(g, "ALLOCATION").filter(
          (x) => x.state === "APPROVED",
        )) {
          const c = JSON.parse(r.payload);
          for (const x of sharesOf(root, 10000, c).filter((x) =>
            permitted({ ...g, projectId: x.projectId }, "bud.alloc.view"),
          ))
            add({
              rule: r.reference,
              basis: c.method,
              forProject: x.projectId,
              pct: x.pct,
              runs:
                runs
                  .filter((v) => v.parent_id === r.id)
                  .map((v) => v.reference)
                  .join(", ") || "No runs yet",
            });
        }
    }
  }
  const keys = rows.length
    ? [...new Set(rows.flatMap((r) => Object.keys(r)))]
    : ["project", "version", "status"];
  const columns = keys.map((key) => ({
    key,
    label:
      key === "pct"
        ? "%"
        : key
            .replace(/[A-Z]/g, (c) => " " + c)
            .replace(/^./, (c) => c.toUpperCase()),
    type: money.has(key) ? "money" : "text",
    width: money.has(key) ? 20 : 24,
  }));
  const totals = Object.fromEntries(
    keys
      .filter(
        (k) => money.has(k) && !["rate", "cumulative", "remaining"].includes(k),
      )
      .map((k) => [k, rows.reduce((s, r) => s + (r[k] || 0), 0)]),
  );
  if (key === "revision-summary") {
    // The last row for each revision contains its totals, not another change.
    for (const k of ["before", "after", "difference"])
      totals[k] = rows
        .filter((r) => r.reason)
        .reduce((n, r) => n + (r[k] || 0), 0);
  }
  const digest = createHash("sha256")
    .update(JSON.stringify({ rows, gstRows, stamp, approval: approvals }))
    .digest("hex");
  return {
    ...report,
    columns,
    rows,
    totals,
    versions,
    formats,
    summary,
    stamp,
    approvals,
    signoff,
    single,
    digest,
    gstRows,
    notes: !rows.length
      ? "No matching records"
      : key.startsWith("ledger-") && !rows.some((r) => r.committed || r.actual)
        ? waitingLine
        : stamp,
  };
}
export function budgetSignoff(h) {
  return {
    ...h,
    approvedBy: h.approvedBy.filter((s) => ["PM", "FIN"].includes(s.code)),
  };
}
