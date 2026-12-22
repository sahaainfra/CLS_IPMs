import { schedule } from "./billing.js";
import { paymentTerms } from "./commercial.js";
import { register } from "./milestones.js";
import { projectData, setupCheck } from "./setup.js";
import { runClose } from "../updates/close.js";
import { isEnabled } from "../core/flags.js";
import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import {
  projectLink,
  steps,
  documentPage,
} from "../../../shared/projectPages.js";
import { today } from "../updates/store.js";
import { access, rows } from "./provision.js";

const tiles = [
  ["done", "Work done weighted by each project’s work units", "projects"],
  ["contract", "Sum of contract values in scope", "projects"],
  ["month", "Milestones due in each project's reporting month", "milestones"],
  ["late", "Open milestones overdue on the reporting date", "milestones"],
  ["setup", "Projects in setup or with missing contract checks", "project"],
  ["attention", "Milestones overdue or at risk today", "project"],
  ["held", "Bill deductions less releases in paise", "project"],
  ["termChecks", "Contract terms requiring review", "project"],
  ["claimable", "Achieved stage values less certified claims", "project"],
  ["stageMonth", "Stages completed this month", "project"],
];
export function progress(g, p) {
  const r = rows(g.s, "proj_progress", p.code)[0];
  return {
    projectId: p.code,
    name: p.name,
    asOf: r?.as_of ?? today(g.deps),
    done: p.done,
    planned: r?.planned ?? null,
    billed: r?.billed ?? null,
    weightMilli: r?.weight_milli ?? 1000,
    contract: p.value_paise,
  };
}
export function operational(g, p) {
  const report = progress(g, p);
  const items = rows(g.s, "proj_records", p.code).filter((r) =>
    ["MILESTONE", "RISK", "CHANGE"].includes(r.kind),
  );
  const instances = new Map(
    g.s
      .all(
        "SELECT doc_id,status FROM wf_instances WHERE company_id=? AND project_id=? AND doc_type LIKE 'PROJ_%' AND deleted_at IS NULL",
        g.s.c,
        p.code,
      )
      .map((i) => [i.doc_id, i.status]),
  );
  const work = items.map((r) => {
    const approval = instances.get(r.id);
    const done =
      ["DONE", "CLOSED"].includes(r.progress_state) ||
      (approval === "APPROVED" && r.kind === "CHANGE") ||
      ["REJECTED", "WITHDRAWN"].includes(approval);
    const daysLate = Math.max(
      0,
      (Date.parse(report.asOf) - Date.parse(r.due_on)) / 86400000,
    );
    const status = done
      ? "Done"
      : approval === "SUBMITTED" || r.state === "DRAFT"
        ? "Progress"
        : daysLate > 0
          ? "Late"
          : r.progress_state === "WAITING"
            ? "Waiting"
            : "Progress";
    return {
      id: r.id,
      project: p.code,
      projectId: p.code,
      owner: g.s.person(r.owner_id)?.name,
      title: r.title,
      kind: r.kind,
      reference: r.reference,
      category: r.category,
      due: r.due_on,
      status,
      daysLate: status === "Late" ? daysLate : 0,
      label: status === "Progress" ? "In progress" : status,
      stepBar: { steps, at: r.stage },
      approval: approval ?? null,
      link: projectLink(r),
      permission: documentPage(r.kind).permission,
      featured: !!r.featured,
      state:
        status === "Late"
          ? daysLate + (daysLate === 1 ? " day late" : " days late")
          : r.description,
    };
  });
  const milestones = work.filter(
    (r) =>
      r.kind === "MILESTONE" &&
      !r.reference.startsWith("F-") &&
      (r.approval === "APPROVED" ||
        (!r.approval && items.find((i) => i.id === r.id).state === "ACTIVE")),
  );
  const month = milestones.filter(
    (r) => r.due.slice(0, 7) === report.asOf.slice(0, 7),
  );
  const late = milestones.filter((r) => r.status === "Late");
  return { report, work, month, late };
}
export function projectHome(deps, actor, projectId = "all", launch = false) {
  const g = access(deps, actor, "home");
  if (
    !launch &&
    g.s.option("ui.opt.dash_close") &&
    isEnabled(deps.db, "ff.core.p0104", deps.config.mode, g.s.c)
  )
    runClose(deps, { companyId: g.s.c, userId: "scheduler" });
  return buildHome(actor, {
    module: "proj",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      permission: "proj.project.view",
      projects: g.projects.map(({ code, name }) => ({ code, name })),
      clock: deps.clock,
      load({ projects }) {
        const groups = projects.map((p) =>
          operational(
            g,
            g.projects.find((r) => r.code === p.code),
          ),
        );
        for (const item of groups) {
          const projectId = item.report.projectId;
          const p =
            !launch &&
            isEnabled(deps.db, "ff.proj.p1001", deps.config.mode, g.s.c) &&
            projectData({
              ...g,
              projectId,
              projects: g.projects.filter((r) => r.code === projectId),
            });
          const board =
            p &&
            register(
              {
                ...g,
                projectId,
                projects: g.projects.filter((r) => r.code === projectId),
              },
              p,
            );
          item.report.attention = board
            ? board.rows.filter((m) => ["Late", "At risk"].includes(m.status))
                .length
            : 0;
          item.report.held = board ? board.totals.heldPaise : 0;
          if (p && can(actor, "proj.baseline_pack.view", { projectId })) {
            const ctx = {
              ...g,
              projectId,
              projects: g.projects.filter((r) => r.code === projectId),
            };
            const billing = schedule(ctx, p);
            item.report.termChecks = paymentTerms(ctx, p).checks.length;
            item.report.claimable = billing.claimablePaise;
            item.report.stageMonth = billing.monthCount;
          }
          const next =
            board &&
            board.rows.find(
              (m) => m.left >= 0 && !m.actual && m.status !== "Waived",
            );
          if (next)
            item.report.next = {
              projectId,
              name: next.name,
              code: next.code,
              left: next.left,
            };
          item.report.setup = Number(
            !p || p.lifecycle === "Setup" || setupCheck(p).missing.length > 0,
          );
        }
        const work = groups.flatMap((group) =>
          group.work
            .filter((r) => r.featured)
            .sort(
              (a, b) =>
                Number(b.kind === "MILESTONE") -
                  Number(a.kind === "MILESTONE") ||
                a.reference.localeCompare(b.reference, "en", { numeric: true }),
            ),
        );
        const byProject = Object.fromEntries(
          projects.map((p) => {
            const local = work.filter((r) => r.project === p.code);
            return [
              p.code,
              {
                open: local.filter((r) => r.status !== "Done").length,
                late: local.filter((r) => r.status === "Late").length,
              },
            ];
          }),
        );
        const extra = {
          nextMilestones: groups.flatMap((g) =>
            g.report.next ? [g.report.next] : [],
          ),
          byProject,
          available: g.projects.map(({ code, name }) => ({ code, name })),
          reportingDays: [...new Set(groups.map((g) => g.report.asOf))],
          canCreate: projects.some((p) =>
            can(actor, "proj.milestone.create", { projectId: p.code }),
          ),
        };
        if (launch) return { extra };
        const weight = groups.reduce((n, g) => n + g.report.weightMilli, 0);
        return {
          extra,
          work,
          tiles: tiles
            .filter(
              ([key]) =>
                !["termChecks", "claimable", "stageMonth"].includes(key) ||
                groups.every((r) => r.report[key] != null),
            )
            .filter(
              ([key]) =>
                !["attention", "held", "setup"].includes(key) ||
                isEnabled(deps.db, "ff.proj.p1001", deps.config.mode, g.s.c),
            )
            .map(([key, formula, page]) => {
              const values = groups.map((g) => g.report[key] ?? g[key].length);
              const value =
                key === "done"
                  ? Math.round(
                      groups.reduce(
                        (n, g) => n + g.report.done * g.report.weightMilli,
                        0,
                      ) / weight,
                    )
                  : values.reduce((a, b) => a + b, 0);
              return {
                key,
                value,
                values,
                formula,
                permission: "proj.project.view",
                link:
                  "/proj/" +
                  page +
                  "?" +
                  new URLSearchParams({ project: projectId, q: key }),
              };
            }),
          chips: ["all", "late", "waiting", "done"].map((key) => ({
            key,
            count: work.filter(
              (r) => key === "all" || r.status.toLowerCase() === key,
            ).length,
          })),
          chart: {
            titleKey: "Work done against plan (%)",
            maximum: 100,
            data: [
              ["Planned", "planned"],
              ["Actual", "done"],
              ["Billed", "billed"],
            ].map(([name, key]) => [name, ...groups.map((g) => g.report[key])]),
          },
        };
      },
    },
  });
}
