import {
  delayContext,
  syncBaseline,
  submission,
  visible,
  kinds,
  nextBaselineNo,
} from "./revisions.js";
import { materialResolver } from "./material.js";
import { budgetScope } from "../bud/service.js";
import { network } from "./network.js";
import { can } from "../../platform/authz/index.js";
import { defineEvent, emit } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
import { issueNumber } from "../core/numbering/index.js";
import { store, instant } from "../updates/store.js";
import { check, valid } from "../eng/validators.js";
import { workflow } from "../../platform/workflow/service.js";
import { parseProjectId } from "../../platform/widgets/home.js";
import { date } from "../hr/validators.js";
import { checkMaterial } from "./field.js";
import { projectMilestones, writeForecast } from "./milestones.js";
import { milestoneLink } from "../../../shared/milestoneLink.js";
import { nodes } from "./wbs.js";
import { offset } from "../updates/store.js";
import { files } from "../core/files/service.js";
export const view = "plan.schedule.view",
  flag = "ff.plan.p1301";
// Site work puts the days of an approved weekly plan on the desk of their owners.
defineEvent("plan.weekly_plan.approved", {
  module: "plan",
  fields: ["projectId", "docId", "docNo", "makerId"],
});
const series = { SCHEDULE: "SCH", BASELINE: "BL", WEEKLY: "WP", DELAY: "DL" };
export function scope(deps, actor, projectId = "all", right = view) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Planning disabled",
  );
  parseProjectId(projectId);
  const s = store(deps, actor);
  const available = s
    .all(
      "SELECT code,name,end_date FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(actor, view, { projectId: p.code }));
  const projects = available.filter(
    (p) =>
      (projectId === "all" || projectId === p.code) &&
      can(actor, right, { projectId: p.code }),
  );
  check(projects.length, 403, "Planning access denied");
  return { s, deps, actor, projectId, projects, available };
}
export const rows = (g, table) =>
  g.s.all(
    "SELECT * FROM plan_" +
      table +
      " WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
export function withPlan(deps) {
  const visibility = (a, d) =>
    d &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, view, { projectId: d.project_id }) &&
    (d.kind !== "BASELINE" ||
      visible({
        actor: a,
        deps,
        projectId: d.project_id,
        s: { c: a.companyId },
      })) &&
    (!["WEEKLY", "DELAY"].includes(d.kind) ||
      (can(
        a,
        d.kind === "WEEKLY" ? "plan.weekly_plan.view" : "plan.delay.view",
        { projectId: d.project_id },
      ) &&
        isEnabled(
          deps.db,
          d.kind === "WEEKLY" ? "ff.plan.p1304" : "ff.plan.p1305",
          deps.config.mode,
          a.companyId,
        )));
  const resolvers = { PLAN_MATERIAL: materialResolver(deps) };
  for (const kind of Object.keys(series)) {
    const chain = "PLAN_" + kind;
    const delay = (actor, id) => {
      const s = store(deps, actor),
        doc = s.find("plan_documents", id);
      check(
        doc?.kind === "DELAY" && visibility(actor, doc),
        403,
        "Cannot read delay",
      );
      return delayContext({ deps, s, actor, projectId: doc.project_id }, doc);
    };
    resolvers[chain] = {
      ...(kind === "DELAY"
        ? { delayContext: delay, resubmitContext: (a, d) => delay(a, d.doc_id) }
        : {}),
      chain,
      canView(a, id, project) {
        const d = store(deps, a).find("plan_documents", id);
        return d?.kind === kind && project === d.project_id && visibility(a, d);
      },
      ...(kind === "BASELINE"
        ? {
            resubmitContext(a, instance) {
              const s = store(deps, a);
              return submission(
                { s, deps, actor: a, projectId: instance.project_id },
                s.find("plan_documents", instance.doc_id),
              );
            },
            withdrawReturned: true,
          }
        : {}),
      onDecision(a, instance) {
        const s = store(deps, a),
          d = s.find("plan_documents", instance.doc_id);
        check(
          d?.kind === kind &&
            d.project_id === instance.project_id &&
            visibility(a, d),
          403,
          "Wrong project",
        );
        if (d.state === instance.status) return;
        const group = { s, projectId: d.project_id, deps, actor: a };
        if (
          ["SCHEDULE", "BASELINE"].includes(kind) &&
          instance.status === "APPROVED"
        ) {
          for (const r of rows(
            { s, projectId: d.project_id },
            "documents",
          ).filter((x) => x.kind === kind && x.state === "APPROVED")) {
            check(
              kind === "SCHEDULE" || r.baseline_no < d.baseline_no,
              409,
              "Newer baseline already approved",
            );
            s.save("plan_documents", { state: "SUPERSEDED" }, r);
            if (kind === "BASELINE")
              syncBaseline(group, s.find("plan_documents", r.id));
          }
        }
        if (kind === "SCHEDULE" && instance.status === "APPROVED") {
          const g = { s, projectId: d.project_id, deps, actor: a };
          writeForecast(
            g,
            rows(g, "activities").filter((r) => r.schedule_id === d.id),
          );
        }
        s.save("plan_documents", { state: instance.status }, d);
        if (kind === "WEEKLY" && instance.status === "APPROVED")
          emit(deps, a, "plan.weekly_plan.approved", {
            projectId: d.project_id,
            docId: d.id,
            docNo: d.reference,
            makerId: d.created_by,
          });
        if (kind === "BASELINE")
          syncBaseline(group, s.find("plan_documents", d.id), instance);
      },
    };
  }
  return {
    ...deps,
    workflowResolvers: { ...deps.workflowResolvers, ...resolvers },
    fileResolvers: {
      ...deps.fileResolvers,
      ...Object.fromEntries(
        ["plan_activities", "plan_constraints"].map((table) => [
          table,
          (a, id) => {
            const r = store(deps, a).find(table, id);
            if (!r || !visibility(a, r)) return null;
            const projectId = r.project_id;
            const right =
              table === "plan_constraints" ? "plan.constraint.view" : view;
            if (!can(a, right, { projectId })) return null;
            return {
              projectId,
              canView: true,
              canAttach: can(a, "core.file.attach", { projectId }),
              approved: true,
              attachmentKinds: ["PROOF"],
              approvedKinds: ["PROOF"],
            };
          },
        ]),
      ),
      plan_commitments(a, id) {
        const s = store(deps, a),
          line = s.find("plan_commitments", id),
          d = line && s.find("plan_documents", line.weekly_id);
        if (!visibility(a, d) || line.project_id !== d.project_id) return null;
        const projectId = d.project_id;
        return {
          projectId,
          purpose: "PROGRESS",
          canView: true,
          canAttach:
            d.state === "APPROVED" &&
            (!JSON.parse(d.payload).closed || line.done === 1) &&
            can(a, "plan.weekly_plan.record", { projectId }),
          approved: true,
          attachmentKinds: ["PROGRESS"],
          approvedKinds: ["PROGRESS"],
        };
      },
      plan_documents(a, id) {
        const d = store(deps, a).find("plan_documents", id);
        if (!visibility(a, d)) return null;
        const editable = ["DRAFT", "RETURNED"].includes(d.state);
        return {
          projectId: d.project_id,
          canView: true,
          canAttach:
            ((["WEEKLY", "DELAY", "SCHEDULE"].includes(d.kind) &&
              !["CANCELLED", "SUPERSEDED"].includes(d.state)) ||
              (d.kind === "BASELINE" &&
                (d.state === "APPROVED" ||
                  (d.state === "SUBMITTED" &&
                    protocol(
                      {
                        deps: { ...deps, workflowResolvers: resolvers },
                        actor: a,
                      },
                      d,
                    )?.canAct.includes("return")) ||
                  (editable &&
                    d.created_by === a.userId &&
                    can(a, "plan.baseline.create", {
                      projectId: d.project_id,
                    }))))) &&
            can(a, "core.file.attach", { projectId: d.project_id }),
          approved: !editable,
          approvedKinds: ["PROOF"],
          attachmentKinds: ["PROOF"],
        };
      },
    },
  };
}
export function protocol(g, d) {
  return d.state === "DRAFT"
    ? null
    : workflow(g.deps).protocol(g.actor, {
        docType: "PLAN_" + d.kind,
        docId: d.id,
      });
}
export function planning(
  deps,
  actor,
  projectId,
  right = "plan.schedule.create",
) {
  const g = scope(deps, actor, projectId, right),
    { s } = g;
  check(projectId !== "all", 422, "Choose project");
  const save = (t, data) =>
    s.save("plan_" + t, { project_id: projectId, ...data });
  function number(series, key) {
    return issueNumber(deps.db, {
      companyId: s.c,
      projectId,
      actor,
      series,
      requestKey: key,
      at: new Date(instant(deps)),
    });
  }
  function create(
    kind,
    title,
    payload,
    finish_date = null,
    baseline_no = null,
  ) {
    check(
      Object.hasOwn(series, kind) &&
        valid(title) &&
        (!finish_date || date(finish_date)),
      422,
      "Invalid planning record",
    );
    let seriesKey = title;
    if (kind === "BASELINE") {
      const previous = rows(g, "documents").filter((x) => x.kind === kind);
      check(
        visible(g) && can(actor, "plan.baseline.create", { projectId }),
        403,
        "Baseline access denied",
      );
      check(
        Object.hasOwn(kinds, payload.revisionType) &&
          (payload.revisionType === "ORIGINAL") ===
            !previous.some((r) => r.state === "APPROVED") &&
          date(finish_date),
        422,
        "Invalid revision kind or completion",
      );
      check(
        !previous.some((x) =>
          ["SUBMITTED", "DRAFT", "RETURNED"].includes(x.state),
        ) && baseline_no === nextBaselineNo(previous),
        409,
        "Baseline already open",
      );
      seriesKey = s.one(
        "SELECT COUNT(*) AS issued FROM plan_documents WHERE company_id=? AND project_id=? AND kind='BASELINE'",
        s.c,
        projectId,
      ).issued;
    }
    const reference = number(
      series[kind],
      projectId + "-" + kind + "-" + seriesKey,
    );
    check(
      !rows(g, "documents").some((d) => d.reference === reference),
      409,
      "This reference has already been issued. Choose another title",
    );
    const id = save("documents", {
      kind,
      title,
      reference,
      state: "DRAFT",
      finish_date,
      baseline_no,
      payload: JSON.stringify(payload),
    });
    if (kind === "BASELINE") syncBaseline(g, s.find("plan_documents", id));
    return id;
  }
  function submit(id) {
    const d = s.find("plan_documents", id);
    check(
      d && d.project_id === projectId && d.created_by === s.me,
      403,
      "Maker only",
    );
    const f = workflow(deps),
      p = JSON.parse(d.payload);
    if (d.state === "RETURNED")
      return f.transition(
        actor,
        protocol(g, d).instanceId,
        "resubmit",
        {},
        "again-" + id + "-" + d.version,
      );
    check(d.state === "DRAFT", 409, "Already submitted");
    return f.submit(
      actor,
      {
        docType: "PLAN_" + d.kind,
        docId: id,
        docNo: d.reference,
        amount: 0,
        projectId,
        revisionType: p.revisionType,
        impactDays: p.impactDays || 0,
        baselineContext: d.kind === "BASELINE" ? submission(g, d) : undefined,
      },
      "submit-" + id,
    );
  }
  function calendar(name, holidays) {
    check(holidays.every(date), 422, "Invalid holiday");
    return save("calendars", {
      name,
      off_day: 0,
      holidays: JSON.stringify(holidays),
    });
  }
  function generate(schedule, activities, links) {
    const doc = s.find("plan_documents", schedule);
    check(
      doc?.project_id === projectId &&
        doc.kind === "SCHEDULE" &&
        doc.state === "DRAFT",
      409,
      "Schedule locked",
    );
    const wbs = new Map(nodes(g).map((n) => [n.code, n]));
    const ms = projectMilestones(g);
    const graph = new Map();
    for (const a of activities) {
      check(
        !graph.has(a.code) &&
          date(a.starts) &&
          date(a.finish) &&
          a.finish >= a.starts &&
          (!a.wbs_code || wbs.has(a.wbs_code)),
        422,
        "Invalid activity " + a.code,
      );
      const node = wbs.get(a.wbs_code),
        m = milestoneLink(a, ms);
      a.wbs_node_id = node?.id || null;
      a.activity_type =
        a.activity_type || (a.milestone || m ? "Milestone" : "Task");
      a.crew = a.crew || actor.name;
      if (m)
        Object.assign(a, {
          project_milestone_id: m.id,
          milestone: m.code,
          contract_date: m.due_on,
        });
      graph.set(a.code, { a, parents: [] });
    }
    for (const [from, to] of links) {
      check(
        graph.has(from) && graph.has(to) && from !== to,
        422,
        "Invalid dependency",
      );
      graph.get(to).parents.push(graph.get(from));
      save("links", {
        schedule_id: schedule,
        predecessor: from,
        successor: to,
      });
    }
    const calculated = network(
      activities,
      links.map(([predecessor, successor]) => ({ predecessor, successor })),
    );
    s.save("plan_documents", { finish_date: calculated.finish }, doc);
    return activities.map((a, i) =>
      save("activities", {
        schedule_id: schedule,
        ...a,
        critical: calculated.activities[i].critical,
      }),
    );
  }
  function constraint(activity_id, kind, title, owner, due, request) {
    const a = s.find("plan_activities", activity_id);
    check(
      a?.project_id === projectId && date(due) && s.person(owner),
      422,
      "Invalid constraint",
    );
    const answer =
      request &&
      checkMaterial(
        budgetScope(deps, s.person(owner), projectId, "bud.check.use"),
        request,
      );
    return save("constraints", {
      activity_id,
      kind,
      title,
      owner,
      due,
      state: "OPEN",
      ...answer,
    });
  }
  function weekly(id, ids, reasons, done) {
    check(
      s.find("plan_documents", id)?.project_id === projectId &&
        done + reasons.length <= ids.length,
      422,
      "Invalid weekly plan",
    );
    ids.forEach((activity_id, i) => {
      check(
        s.find("plan_activities", activity_id)?.project_id === projectId,
        422,
        "Outside project",
      );
      const { week, closed } = JSON.parse(s.find("plan_documents", id).payload);
      const a = s.find("plan_activities", activity_id);
      save("commitments", {
        planned_on:
          a.starts >= week && a.starts <= offset(week, 6)
            ? a.starts
            : offset(week, i % 6),
        progress_bp: i < done ? 10000 : closed ? 0 : null,
        weekly_id: id,
        activity_id,
        done: +(i < done),
        miss: reasons[i - done] || null,
      });
    });
  }
  function progress(schedule_id, day, actual_bp) {
    check(
      s.find("plan_documents", schedule_id)?.project_id === projectId &&
        date(day) &&
        Number.isInteger(actual_bp) &&
        actual_bp >= 0 &&
        actual_bp <= 10000,
      422,
      "Invalid progress",
    );
    save("progress", { schedule_id, day, actual_bp });
  }
  return {
    create,
    submit,
    calendar,
    generate,
    constraint,
    weekly,
    progress,
    number,
    withdraw: (instance, d) =>
      workflow(deps).transition(
        actor,
        instance,
        "withdraw",
        {},
        "withdraw-" + d.id + "-" + d.version,
      ),
  };
}
export function evidence(deps, a, entityId, caption, bytes, index, facts = {}) {
  const d = store(deps, a).find("plan_documents", entityId);
  const f = files(deps),
    pdf = index <= 0,
    key = entityId + "-" + caption + "-" + index;
  const file = f[pdf ? "generatedPdf" : "generatedSitePhoto"](
    a,
    {
      projectId: d.project_id,
      ...facts,
      name: pdf ? caption + ".pdf" : "site-" + index + ".png",
    },
    bytes,
    key,
  );
  f.attach(
    a,
    {
      entityType: "plan_documents",
      entityId,
      fileId: file.id,
      caption,
      kind: "PROOF",
    },
    key + "-attach",
  );
}
