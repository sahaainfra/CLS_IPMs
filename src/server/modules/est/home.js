import { costData } from "./cost.js";
import { versions } from "./documents.js";
import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { store, today } from "../updates/store.js";
import { estScope, library, libraryEnabled } from "./library.js";
import { records, safeRecord } from "./service.js";
import {
  analysisView,
  cost,
  view,
  linkFor,
  allocations,
  categories,
  linesOf,
  subtotal,
} from "./provision.js";

const formulas = {
  inProgress: "Draft, submitted and returned estimates and client BOQs",
  unpriced: "Open BOQ items without a price, counted once",
  stale: "Items with a newer released analysis or a changed library rate",
  waiting: "Estimates and rate analyses submitted for approval",
};
const on = (d, c) => isEnabled(d.db, "ff.est.p0901", d.config.mode, c);
export function dashboardScope(deps, actor, projectId) {
  const g = estScope(deps, actor, projectId);
  check(on(deps, g.s.c), 404, "Estimates home disabled");
  return g;
}
export function estimateFile(deps, a, id) {
  const r = store(deps, a).find("est_documents", id);
  if (
    !r ||
    r.kind === "ANALYSIS" ||
    !on(deps, a.companyId) ||
    !libraryEnabled(deps, a.companyId)
  )
    return null;
  const projectId = r.project_id,
    canView = can(a, view, { projectId });
  return {
    projectId,
    name: r.source_code,
    link: linkFor(r),
    canView,
    canAttach:
      canView &&
      can(a, "core.file.attach", { projectId }) &&
      ["DRAFT", "RETURNED"].includes(r.state),
    canRemove: false,
    attachmentKinds: ["PROOF"],
  };
}
function resourceMix(g, r) {
  const projectId = r.project_id;
  check(can(g.actor, cost, { projectId }), 403, "Cost access denied");
  const amounts = allocations(g.s, r);
  const total = amounts.reduce((n, a) => n + a.amount_paise, 0);
  const rows = total
    ? categories.map((category) => {
        const amountPaise =
          amounts.find((a) => a.category === category)?.amount_paise ?? 0;
        return {
          category,
          amountPaise,
          percent: Math.round((amountPaise / total) * 1000) / 10,
        };
      })
    : [];
  return { id: r.id, projectId, code: r.source_code, rows };
}
export function resources(g, id) {
  const r = g.s.find("est_documents", id);
  check(r?.kind === "ESTIMATE", 404, "Estimate unavailable");
  check(
    g.projects.some((p) => p.code === r.project_id),
    403,
    "Project access denied",
  );
  const result = resourceMix(g, r);
  const doc = records(g, true).rows.find((x) => x.id === id);
  result.rates=g.s.all("SELECT DISTINCT r.label,r.rate_paise FROM est_resources r JOIN est_items i ON i.analysis_id=r.analysis_id AND i.company_id=r.company_id JOIN est_sections s ON s.id=i.section_id AND s.company_id=i.company_id WHERE s.estimate_id=? AND r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL AND i.deleted_at IS NULL AND s.deleted_at IS NULL",id,g.s.c,r.project_id)
  const summary = costData(g, doc);
  const types = [
    "MATERIAL",
    "LABOUR",
    "EQUIPMENT",
    "PLANT_CONCRETE",
    "OTHER",
    "SUBCONTRACT",
  ];
  result.resources = summary.waterfall
    .slice(0, types.length)
    .map((x, i) => ({ type: types[i], amountPaise: x.amount }));
  if (!result.rows.length && summary.direct)
    result.rows = summary.waterfall
      .slice(0, types.length)
      .map((x) => ({
        category: x.label,
        amountPaise: x.amount,
        percent: Math.round((x.amount / summary.direct) * 1000) / 10,
      }));
  return result;
}
const newest = (rows) =>
  rows
    .filter(
      (d) =>
        d.kind === "ESTIMATE" &&
        ["DRAFT", "RETURNED", "SUBMITTED"].includes(d.state),
    )
    .sort(
      (a, b) =>
        b.created_at.localeCompare(a.created_at) ||
        b.doc_no.localeCompare(a.doc_no),
    );
export function details(g, r) {
  const project = r.project_id;
  const allowed = (key) => can(g.actor, key, { projectId: project });
  const analysis = r.kind === "ANALYSIS",
    review = r.kind === "REVIEW";
  const done = ["RELEASED", "REJECTED", "WITHDRAWN"].includes(r.state),
    waiting = r.state === "SUBMITTED";
  const steps = review
    ? ["Published", "Checked", "Released"]
    : ["Draft", "In approval", analysis ? "Released" : "Approved"];
  const step = done ? 2 : waiting || review ? 1 : 0;
  const label =
    { RETURNED: "Returned", REJECTED: "Rejected", WITHDRAWN: "Withdrawn" }[
      r.state
    ] || steps[step];
  const status = done
    ? "Done"
    : waiting
      ? "Waiting"
      : r.due_on < today(g.deps)
        ? "Late"
        : "Progress";
  const items = linesOf(r);
  const selling = r.selling_paise ?? r.unit_paise;
  const money =
    allowed(cost) && selling
      ? {
          sellingPaise: selling,
          margin:
            Math.round(
              ((selling -
                (r.direct_paise ??
                  (r.kind === "ESTIMATE"
                    ? costData(g, r).cost
                    : subtotal(items)))) /
                selling) *
                1000,
            ) / 10,
        }
      : {};
  const files =
    !analysis &&
    !review &&
    isEnabled(g.deps.db, "ff.core.files", g.deps.config.mode, g.s.c) &&
    allowed("core.file.view");
  return {
    id: r.id,
    project,
    projectId: project,
    kind: r.kind,
    code: r.source_code,
    title: r.title,
    owner: r.owner,
    due: r.due_on,
    basisDay: r.basis_day,
    region: r.region,
    tender: r.settings.tender,
    itemCount: items.length,
    canEdit:
      allowed("est.estimate.edit") &&
      allowed(cost) &&
      ["DRAFT", "RETURNED"].includes(r.state),
    version: r.version,
    revision: r.revision,
    state: r.state,
    approval: r.approval ?? null,
    status,
    label,
    stepBar: { steps, at: step },
    nextStep: done
      ? "Complete"
      : waiting
        ? "Await approval"
        : review
          ? "Review machine rate"
          : r.kind === "BOQ"
            ? "Check client quantities"
            : analysis
              ? "Check resources"
              : "Price BOQ items",
    link: linkFor(r),
    permission: analysis ? analysisView : view,
    files,
    canPhoto: files && estimateFile(g.deps, g.actor, r.id)?.canAttach,
    canReprice:
      r.kind === "ESTIMATE" &&
      ["DRAFT", "RETURNED"].includes(r.state) &&
      allowed("est.estimate.edit") &&
      items.some((i) => i.newer),
    unpriced: items.filter((i) => i.unpriced).length,
    stale: items.filter((i) => i.stale).length,
    ...money,
  };
}
export function list(g, { filter = "", id }) {
  check(
    ["", "inProgress", "waiting", "stale", "unpriced", "analyses"].includes(
      filter,
    ),
    422,
    "Unknown estimate filter",
  );
  if (filter === "analyses")
    check(
      g.projects.every((p) =>
        can(g.actor, analysisView, { projectId: p.code }),
      ),
      403,
      "Analysis access denied",
    );
  const { rows } = records(g, true);
  const items = ["stale", "unpriced"].includes(filter);
  // A record opened directly can also be a client BOQ or a closed estimate.
  const direct =
    items &&
    id &&
    rows.find((r) => r.id === id && ["BOQ", "ESTIMATE"].includes(r.kind));
  const selected = items
    ? direct && (direct.kind === "BOQ" || !newest(rows).includes(direct))
      ? [direct]
      : newest(rows)
    : rows.filter((r) =>
        filter === "waiting"
          ? r.state === "SUBMITTED"
          : filter === "inProgress"
            ? r.kind !== "ANALYSIS" &&
              ["DRAFT", "SUBMITTED", "RETURNED"].includes(r.state)
            : filter === "analyses"
              ? r.kind === "ANALYSIS"
              : true,
      );
  const record = id
    ? selected.find((r) => r.id === id)
    : items
      ? (selected.find((r) => linesOf(r).some((i) => i[filter])) ?? selected[0])
      : null;
  check(!id || record, 404, "Record unavailable");
  return {
    projects: g.projects,
    rows: selected
      .filter((r) => filter || id || ["ESTIMATE", "BOQ"].includes(r.kind))
      .map((r) => ({
        ...details(g, r),
        availableVersions:
          r.kind === "ESTIMATE"
            ? g.s
                .all(
                  "SELECT revision FROM est_versions WHERE company_id=? AND estimate_id=? AND deleted_at IS NULL ORDER BY revision DESC",
                  g.s.c,
                  r.id,
                )
                .map((x) => x.revision)
            : [],
        ...(r.kind === "ESTIMATE" ? { sellingValue: r.selling_paise } : {}),
      })),
    record: record ? safeRecord(g.actor, record) : null,
    versions:
      record?.kind === "ESTIMATE"
        ? versions(g, record).map(({ revision, count, selling }) => ({
            revision,
            count,
            selling,
          }))
        : [],
    history: record?.approval
      ? g.s.all(
          "SELECT h.action,h.created_at,u.name FROM wf_history h JOIN wf_instances w ON w.id=h.instance_id LEFT JOIN iam_users u ON u.id=h.created_by AND u.company_id=w.company_id WHERE w.company_id=? AND w.doc_id=? AND w.project_id=? AND w.deleted_at IS NULL ORDER BY h.created_at",
          g.s.c,
          record.id,
          record.project_id,
        )
      : [],
  };
}
const tabs = {
  materials: (r) => !!r.gstCode,
  machines: (r) => ["MACHINE", "MACHINERY"].includes(r.sourceKind),
  plant: (r) => r.sourceKind === "PLANT",
  labour: (r) => r.sourceKind === "WAGE",
};
export function rates(g, q) {
  const data = library(g, q);
  if (q.tab) {
    check(Object.hasOwn(tabs, q.tab), 422, "Choose a rate category");
    data.rows = data.rows.filter(tabs[q.tab]);
  }
  return data;
}
function summaries(g) {
  const projects = g.projects.filter((p) =>
    can(g.actor, "est.rate.view", { projectId: p.code }),
  );
  if (!projects.length) return [];
  const rows = library({ ...g, projects }, {}).rows;
  return Object.entries(tabs).map(([tab, match]) => {
    const group = rows
      .filter(match)
      .sort((a, b) => b.effective.localeCompare(a.effective));
    return {
      tab,
      count: group.length,
      date: group[0]?.effective,
      grades: [...new Set(group.map((r) => r.grade).filter(Boolean))].sort(),
    };
  });
}

export function estHome(deps, actor, projectId = "all", launch = false) {
  const g = dashboardScope(deps, actor);
  return buildHome(actor, {
    module: "est",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      projects: g.projects,
      clock: deps.clock,
      permission: view,
      load({ projects }) {
        const groups = projects.map((p) =>
          records({ ...g, projects: [p] }, true),
        );
        const work = groups.flatMap((group) =>
          group.rows
            .filter((r) => !r.settings.supporting)
            .sort(
              (a, b) =>
                (a.kind === "ESTIMATE" ? 0 : 1) -
                  (b.kind === "ESTIMATE" ? 0 : 1) ||
                a.source_code.localeCompare(b.source_code),
            )
            .map((r) => details(g, r)),
        );
        const byProject = Object.fromEntries(
          projects.map(({ code }) => {
            const rows = work.filter((r) => r.project === code);
            return [
              code,
              {
                open: rows.filter((r) => r.status !== "Done").length,
                late: rows.filter((r) => r.status === "Late").length,
              },
            ];
          }),
        );
        if (launch) return { extra: { byProject } };
        const all = (key) =>
          projects.every((p) => can(actor, key, { projectId: p.code }));
        const data = all(cost)
          ? groups.flatMap((group) => {
              const r = newest(group.rows)[0];
              return r ? [resourceMix(g, r)] : [];
            })
          : null;
        const tiles = Object.entries(formulas).map(([key, formula]) => {
          const values = groups.map((group) => group.totals[key]);
          const path = ["stale", "unpriced"].includes(key)
            ? "/est/estimate"
            : "/est/estimates";
          return {
            key,
            formula,
            values,
            value: values.reduce((n, v) => n + v, 0),
            permission: view,
            link:
              path + "?" + new URLSearchParams({ q: key, project: projectId }),
          };
        });
        return {
          tiles,
          work,
          extra: {
            available: g.projects,
            byProject,
            canCreate: all("est.estimate.create"),
            rates: summaries({ ...g, projects }),
          },
          chips: ["all", "late", "waiting", "done"].map((key) => ({
            key,
            count: work.filter(
              (r) => key === "all" || key === r.status.toLowerCase(),
            ).length,
          })),
          chart: data
            ? {
                titleKey: "What the estimate is made of (%)",
                categories,
                data: data
                  .filter((r) => r.rows.length)
                  .map((r) => [r.projectId, ...r.rows.map((a) => a.percent)]),
              }
            : null,
        };
      },
    },
  });
}
