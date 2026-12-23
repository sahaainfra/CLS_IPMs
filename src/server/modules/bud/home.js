import { entries } from "./ledger.js";
import { financials } from "./views.js";
import { runClose } from "../updates/close.js";
import { isEnabled } from "../core/flags.js";
import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import { today } from "../updates/store.js";
import { list } from "../proj/commercial.js";
import {
  canReadBudgetDocument,
  budgetScope,
  view,
  documents,
  describe,
  budgetMargin,
  current,
  phases,
  sum,
} from "./service.js";
const labels = [
  "Materials",
  "Plant concrete",
  "Labour",
  "Machinery",
  "Subcontract",
  "Other",
  "Site overheads",
  "Contingency and reserve",
];
export function budgetSplit(lines) {
  const values = labels.map(() => 0);
  for (const l of lines) {
    const slot = {
      MATERIAL: 0,
      PLANT_CONCRETE: 1,
      LABOUR: 2,
      EQUIPMENT: 3,
      TRANSPORT: 3,
      SUBCONTRACT: 4,
      OTHER: 5,
      OVERHEAD: 6,
      CONTINGENCY: 7,
      RESERVE: 7,
    }[l.category];
    values[slot] += l.amount_paise;
  }
  return values;
}
function quarters(rows) {
  let net = 0;
  const series = new Map();
  for (const r of rows.sort((a, b) => a.month.localeCompare(b.month))) {
    const key = r.month.slice(0, 4) + " Q" + Math.ceil(+r.month.slice(5) / 3);
    const pt = series.get(key) || { quarter: key, cost: 0, sale: 0 };
    pt.cost += r.cost_paise;
    pt.sale += r.sale_paise;
    net += r.sale_paise - r.cost_paise;
    pt.net = net;
    series.set(key, pt);
  }
  return [...series.values()];
}
export function alerts(g) {
  const d = current(g);
  if (!d) return [];
  const costs = entries(g);
  return budgetMargin(g, d)
    .nodes.map((n) => {
      const rows = costs.filter((r) => r.wbs_code === n.code);
      return { ...n, spent: sum(rows, "open") };
    })
    .filter((n) => n.spent > n.costPaise);
}
// Project readers see revision milestones. Reviewer comments stay with the maker.
function notifications(g, docs, work) {
  const messages = [];
  const visible = new Map(docs.map((d) => [d.id, d]));
  function add(d, at, text) {
    messages.push({
      project: g.projectId,
      id: d.id,
      kind: d.kind,
      at,
      text:
        d.reference +
        (d.kind === "BUDGET" ? " · Rev " + d.revision : "") +
        " · " +
        text,
    });
  }
  for (const d of docs) {
    if (d.kind === "BUDGET" && d.revision > 0) {
      add(d, d.created_at, "Revision started · " + d.reason);
      if (d.state === "APPROVED")
        add(d, d.updated_at, "Revision approved · " + d.reason);
    }
  }
  for (const w of work) {
    if (w.protocol?.canAct?.length)
      add(
        visible.get(w.docId),
        w.protocol.waitingWith.since,
        "Waiting with you",
      );
  }
  const decisions = g.s.all(
    `SELECT i.doc_id,h.action,h.created_at,h.actor_name,h.comment
     FROM wf_history h JOIN wf_instances i ON i.id=h.instance_id AND i.company_id=h.company_id
     WHERE i.company_id=? AND i.project_id=? AND i.submitted_by=? AND i.doc_type LIKE 'BUD_%'
     AND i.deleted_at IS NULL AND h.deleted_at IS NULL AND h.action IN ('approve','return','reject')
     ORDER BY h.created_at DESC,h.ordinal DESC LIMIT 20`,
    g.s.c,
    g.projectId,
    g.s.me,
  );
  for (const event of decisions) {
    const d = visible.get(event.doc_id);
    if (d)
      add(
        d,
        event.created_at,
        event.actor_name +
          " · " +
          { approve: "Approved", return: "Sent back", reject: "Rejected" }[
            event.action
          ] +
          (event.comment ? " · " + event.comment : ""),
      );
  }
  return messages;
}
function group(g) {
  const project = g.projectId,
    docs = documents(g).filter((d) =>
      canReadBudgetDocument(g.deps, g.actor, d),
    ),
    d = current(g),
    work = [];
  const margin = d && financials(g, d, budgetMargin(g, d)),
    info = d && JSON.parse(d.payload);
  const proposal = docs.find(
    (r) => r.kind === "BUDGET" && r.state === "SUBMITTED",
  );
  const preview = proposal && budgetMargin(g, proposal);
  const stepBar = (at) => ({
    steps: ["Prepare", "Check", "Approve", "Locked", "Revise"],
    at,
  });
  const add = (doc, id, title, label, status, at, extra = {}) =>
    work.push({
      project,
      id,
      title,
      label,
      status,
      stepBar: stepBar(at),
      docId: doc?.id,
      reference: doc?.reference,
      link:
        "/bud/budgets?" + new URLSearchParams({ project, id: doc?.id || "" }),
      ...extra,
    });
  for (const r of docs.filter((r) =>
    ["SUBMITTED", "RETURNED"].includes(r.state),
  )) {
    const row = describe(g, r),
      p = row.protocol;
    add(
      r,
      r.id,
      r.kind === "BUDGET"
        ? r.revision
          ? "Budget revision Rev " + r.revision + " · " + r.reason
          : "Original budget"
        : r.reason,
      "Waiting for " + (p.waitingWith?.role || "revision"),
      "Waiting",
      r.state === "RETURNED" ? 0 : 2,
      {
        ...row,
        ...(r.state === "RETURNED" && r.created_by === g.s.me
          ? { title: "Sent back to you · " + p.history.at(-1)?.remark }
          : {}),
        status: "Waiting",
        owner: p.waitingWith?.names.join(", ") || row.owner,
        difference:
          r.kind === "BUDGET" && d ? r.amount_paise - d.amount_paise : null,
      },
    );
  }
  const candidate = proposal || d;
  for (const n of (preview || margin)?.nodes || []) {
    if (n.warning)
      add(
        candidate,
        candidate.id + "-" + n.code,
        n.title,
        "Below target",
        "Below target",
        1,
        {
          owner: g.s.person(candidate.created_by).name,
          reference: n.code,
          pct: n.pct,
          amountPaise: n.costPaise,
        },
      );
  }
  if (d) {
    for (const n of alerts(g))
      add(
        d,
        d.id + "-over-" + n.code,
        n.title,
        "Over budget",
        "Over budget",
        1,
        { reference: n.code, amountPaise: n.spent - n.costPaise },
      );
    const draws = docs.filter(
      (r) =>
        r.kind === "DRAWDOWN" && r.state === "APPROVED" && r.parent_id === d.id,
    );
    if (draws.length)
      add(d, d.id + "-reserve", "Contingency left", "Watch", "Watch", 3, {
        owner: g.s.role("PCMGR", project)?.name,
        amountPaise: margin.contingency,
        originalPaise: margin.contingency + sum(draws),
      });
  }
  const costs = entries(g);
  return {
    project,
    blocked: can(g.actor, "bud.check.view", { projectId: project })
      ? list(g, "bud_checks").filter((x) => x.blocked).length
      : 0,
    work,
    notices: notifications(g, docs, work),
    d,
    margin,
    info,
    preview,
    values: budgetSplit(margin?.lines || []),
    phases: d ? phases(g, d) : [],
    committed: costs.length
      ? sum(
          costs.filter((r) => r.kind === "COMMITTED"),
          "open",
        )
      : null,
    actual: costs.length
      ? sum(
          costs.filter((r) => r.kind === "ACTUAL"),
          "open",
        )
      : null,
  };
}
export function budgetHome(deps, actor, projectId = "all", launch = false) {
  const root = budgetScope(deps, actor),
    available = root.projects.map(({ code, name }) => ({ code, name }));
  if (
    !launch &&
    root.s.option("ui.opt.dash_close") &&
    isEnabled(deps.db, "ff.core.p0104", deps.config.mode, root.s.c)
  )
    runClose(deps, { companyId: root.s.c, userId: "scheduler" });
  return buildHome(actor, {
    module: "bud",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      permission: view,
      projects: available,
      clock: deps.clock,
      load({ projects }) {
        const groups = projects.map((p) =>
          group({ ...root, projectId: p.code }),
        );
        const work = groups.flatMap((g) => g.work);
        const empty = groups.find((g) => g.d && g.actual === null);
        if (empty)
          work.push({
            id: "cost-" + empty.project,
            project: empty.project,
            title: "Committed and actual cost",
            reference: "Purchase, Stores and Finance",
            label: "Comes later",
            status: "Info",
            docId: empty.d.id,
            link: "/bud/budgets?project=" + empty.project + "&id=" + empty.d.id,
            stepBar: {
              steps: ["Prepare", "Check", "Approve", "Locked", "Revise"],
              at: 0,
            },
          });
        const byProject = Object.fromEntries(
          groups.map((g) => [
            g.project,
            {
              open: g.work.filter((r) => r.status !== "Watch").length,
              late: g.work.filter(
                (r) => r.status === "Waiting" && r.due && r.due < today(deps),
              ).length,
            },
          ]),
        );
        if (launch) return { extra: { byProject } };
        const waiting = work.filter(
          (r) => r.status === "Waiting" && r.state === "SUBMITTED",
        );
        const stats = groups.map((g) => ({
          project: g.project,
          blocked: g.blocked,
          live: g.d && {
            id: g.d.id,
            reference: g.d.reference,
            revision: g.d.revision,
            canAmend: can(actor, "bud.budget.amend", { projectId: g.project }),
          },
          cost: g.margin?.costPaise,
          sale: g.margin?.salePaise,
          gst: g.margin?.withGst,
          margin: g.margin?.marginPaise,
          warning: g.margin?.warning,
          target: g.margin?.targetPct,
          waiting: waiting.filter((r) => r.project === g.project).length,
          revision: g.preview && {
            total: g.preview.costPaise,
            pct: g.preview.marginPct,
            revision: g.work.find((r) => r.kind === "BUDGET")?.revision,
          },
          committed: g.committed,
          actual: g.actual,
        }));
        const total = (k) => stats.reduce((n, r) => n + (r[k] ?? 0), 0);
        const link = "/bud/budgets?project=" + projectId;
        return {
          extra: {
            available,
            byProject,
            notices: groups
              .flatMap((g) => g.notices)
              .sort((a, b) => b.at.localeCompare(a.at))
              .slice(0, 20),
            mine: waiting.filter((r) => r.protocol?.canAct?.length).length,
            stats,
            canCreate: projects.some((p) =>
              can(actor, "bud.budget.create", { projectId: p.code }),
            ),
            canChange:
              isEnabled(
                deps.db,
                "ff.bud.p1202",
                deps.config.mode,
                actor.companyId,
              ) &&
              projects.some((p) =>
                can(actor, "bud.change.create", { projectId: p.code }),
              ),
            sale: total("sale"),
            warning: stats.some((r) => r.warning),
            pct: total("sale")
              ? Math.round((total("margin") * 10000) / total("sale")) / 100
              : null,
            cash: quarters(groups.flatMap((g) => g.phases)),
          },
          tiles: ["gst", "cost", "margin", "waiting"].map((key) => ({
            key,
            formula: {
              gst: "Contract sale value plus GST",
              cost: "Approved resource costs, overheads, contingency and reserve",
              margin: "Sale before GST less cost excluding reserve",
              waiting: "Submitted budgets and changes",
            }[key],
            value: key !== "waiting" && !total("sale") ? null : total(key),
            values: stats.map((r) => r[key] ?? null),
            link: link + "&q=" + key,
          })),
          chips: ["All", "Waiting", "Below target", "Over budget"].map((k) => ({
            key: k.toLowerCase(),
            count: work.filter((r) => k === "All" || r.status === k).length,
          })),
          work,
          chart: {
            titleKey: "Cost against sale value by resource",
            sale: total("sale"),
            totals: labels.map((_, i) =>
              groups.reduce((a, g) => a + g.values[i], 0),
            ),
            data: labels.map((label, i) => [
              label,
              ...groups.map((g) => g.values[i]),
            ]),
          },
        };
      },
    },
  });
}
