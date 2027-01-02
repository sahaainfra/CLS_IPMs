import { demoProjects } from "../core/demo.js";
import { assignedItems, summarize } from "./repository.js";
import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { orderView } from "../../../shared/procurement.js";
import { ctrNeeds, workOrdersThisMonth } from "../ctr/home.js";
import { billNeeds } from "../bill/home.js";
import { enggNeeds } from "../engg/needs.js";
import { invNeeds } from "../inv/home.js";
import { procNeeds, spendThisMonth } from "../proc/home.js";
import { needSources } from "./needSources.js";

function approval(row) {
  const {
    id,
    project,
    docId,
    docType,
    docNo,
    status,
    amount,
    since,
    updatedAt = since,
    due,
    stepBar,
    step,
    card,
  } = row;
  return {
    id,
    project,
    docId,
    docType,
    docNo,
    status,
    amount,
    since,
    due,
    stepBar,
    card,
    kind: "approval",
    updatedAt,
    module: row.module.toLowerCase(),
    title: docNo,
    detail: step,
    statusWord: status === "RETURNED" ? "Sent back" : "Waiting for approval",
    link:
      "/work/approvals?" +
      new URLSearchParams({ id: docId, project, q: docType }),
  };
}

// The approvals list pages through the older finished ones.
export const finishedShown = 200;
export function uiHome(deps) {
  const { db, config, clock = Date.now } = deps;
  const flow = workflow(deps),
    media = files(deps);
  return function home(actor, projectId = "all") {
    const permission = "ui.home.view";
    check(actor?.userId && actor.companyId, 401, "Sign in required");
    const enabled = (flag) => isEnabled(db, flag, config.mode, actor.companyId);
    check(enabled("ff.ui.home"), 404, "Home disabled");
    check(can(actor, permission), 403, "Home access denied");
    const projects = deps.listProjects
      ? deps.listProjects(actor)
      : demoProjects(deps, actor);
    return buildHome(actor, {
      module: "ui",
      projectId,
      sections: {
        permission,
        clock,
        projects,
        load: ({ projects, asOf }) => {
          const work = [];
          let finished = 0;
          const today = new Date(Date.parse(asOf) + 19800000)
            .toISOString()
            .slice(0, 10);
          const photosEnabled =
            enabled("ff.core.files") &&
            projects.some((p) =>
              can(actor, "core.file.view", { projectId: p.code }),
            );
          const estimatesEnabled = [
            "ff.est.register",
            "ff.mdm.register",
            "ff.est.p0901",
          ].every(enabled);
          const approvalsEnabled =
            enabled("ff.workflow.protocol") &&
            can(actor, "workflow.protocol.view");
          for (const { code } of projects) {
            if (
              approvalsEnabled &&
              can(actor, "workflow.protocol.view", { projectId: code })
            ) {
              for (const status of ["waiting", "sent-back", "done"]) {
                for (const row of flow.homeItems(actor, status, code)) {
                  if (row.docType.startsWith("EST_") && !estimatesEnabled)
                    continue;
                  work.push({
                    ...approval(row),
                    ...(row.docType === "CORE_SERIES"
                      ? { module: "company" }
                      : {}),
                    done: status === "done",
                    ...(status === "done"
                      ? {
                          statusWord:
                            row.status[0] + row.status.slice(1).toLowerCase(),
                        }
                      : {}),
                  });
                }
              }
            }
            const items = assignedItems(
              db,
              actor,
              code,
              new Date(asOf).toLocaleDateString("en-CA", {
                timeZone: "Asia/Kolkata",
              }),
            );
            for (const { permission, completed_at, ...item } of items) {
              if (!can(actor, permission, { projectId: code })) continue;
              if (
                item.module === "proj" &&
                item.link.startsWith("/proj/") &&
                (!enabled("ff.proj.p1004") ||
                  (item.link.startsWith("/proj/action-tracker") &&
                    !enabled("ff.proj.coordination")))
              )
                continue;
              if (item.module === "est" && !estimatesEnabled) continue;
              if (item.module === "pay" && !enabled("ff.pay.p0801")) continue;
              if (item.module === "mdm" && !enabled("ff.mdm.p0603")) continue;
              if (
                item.module === "rmc" &&
                (!enabled("ff.rmc.p2002") ||
                  !enabled("ff.rmc.register") ||
                  work.some(
                    (r) =>
                      r.docType === "RMC_POUR" &&
                      !r.done &&
                      r.docId === item.id,
                  ))
              )
                continue;
              if (
                item.module === "plant" &&
                (!enabled("ff.plant.p1701") || !enabled("ff.plant.register"))
              )
                continue;
              const status = completed_at
                ? "DONE"
                : item.kind === "task"
                  ? "OPEN"
                  : "ALERT";
              work.push({
                ...item,
                done: !!completed_at,
                status,
                statusWord: completed_at
                  ? "Done"
                  : status === "OPEN"
                    ? "Open"
                    : "Attention",
                stepBar: { steps: ["Open", "Done"], at: completed_at ? 1 : 0 },
              });
            }
            for (const item of [
              ...procNeeds(deps, actor, code),
              ...invNeeds(deps, actor, code),
              ...ctrNeeds(deps, actor, code),
              ...billNeeds(deps, actor, code),
              ...enggNeeds(deps, actor, code),
              ...needSources.flatMap((source) => source(deps, actor, code)),
            ])
              work.push({
                ...item,
                done: false,
                status: "ALERT",
                statusWord: "Attention",
                stepBar: { steps: ["Open", "Done"], at: 0 },
              });
            if (
              photosEnabled &&
              can(actor, "core.file.view", { projectId: code })
            )
              for (const f of media.photosToCheck(actor, code)) {
                work.push({
                  done: false,
                  id: f.id,
                  module: "core",
                  project: code,
                  kind: "photo",
                  title: f.name,
                  detail: f.linked
                    ? "Check photo time or GPS"
                    : "Unlinked photo",
                  status: f.linked ? "CHECK" : "UNLINKED",
                  statusWord: "To check",
                  due: null,
                  since: f.received_at,
                  stepBar: { steps: ["Uploaded", "Linked"], at: 0 },
                  link:
                    "/work/files?" +
                    new URLSearchParams({ id: f.id, project: code }),
                });
              }
          }
          for (const r of work)
            r.late =
              !r.done &&
              !!r.due &&
              (r.due.length === 10 ? r.due < today : r.due < asOf);
          work.sort(
            (a, b) =>
              (b.due ?? "").localeCompare(a.due ?? "") ||
              (b.since ?? "").localeCompare(a.since ?? "") ||
              a.id.localeCompare(b.id),
          );
          const { counts, byProject, byModule } = summarize(work);
          const codes = projects.map((p) => p.code),
            spent = [spendThisMonth, workOrdersThisMonth]
              .map((read) => read(deps, actor, codes))
              .filter((n) => n !== null),
            spend = spent.length ? spent.reduce((n, v) => n + v, 0) : null;
          const totals = {
            needsYou: counts.all - counts.done,
            lateItems: counts.late,
            ...(photosEnabled ? { photosToCheck: counts.photos } : {}),
            spendThisMonth: spend,
            ...(spend === null
              ? { spendReason: "Comes with Procurement" }
              : {}),
          };
          const tile = (key, value, chip, tone = "neutral") => ({
            key,
            labelKey: "ui.home." + key,
            value,
            unit: "count",
            tone,
            link: "/work?chip=" + chip,
          });
          return {
            tiles: [
              {
                ...tile("needsYou", totals.needsYou, "All"),
                link: "/work?tab=open",
              },
              tile("lateItems", counts.late, "Late", "attention"),
              ...(photosEnabled
                ? [
                    {
                      ...tile("photosToCheck", () => counts.photos, "All"),
                      permission: "core.file.view",
                      link: "/work?tab=photos",
                    },
                  ]
                : []),
              {
                ...tile("spendThisMonth", spend, "All"),
                unit: "paise",
                ...(spend === null
                  ? { reason: totals.spendReason, link: null }
                  : { permission: orderView, link: "/proc" }),
              },
            ],
            chips: ["all", "late", "waiting", "done"].map((key) => ({
              key,
              count: counts[key],
            })),
            // The counts cover everything. The list holds the latest finished
            // approvals only.
            work: work.filter(
              (r) =>
                !r.done || r.kind !== "approval" || ++finished <= finishedShown,
            ),
            chart: {
              kind: "bar",
              titleKey: "ui.home.chart",
              series: projects.map(({ code }) => ({
                key: code,
                points: ["open", "late"].map((key) => ({
                  key,
                  value: byProject[code]?.[key] ?? 0,
                })),
              })),
            },
            extra: { totals, byModule, byProject },
          };
        },
      },
    });
  };
}
