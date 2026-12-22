import {snapshot as budgetSnapshot} from "../bud/baseline.js"
import { applyWbs } from "./boqFromEstimate.js";
import { approveTerms } from "./commercial.js";
import { contractResolvers } from "./amendments.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { store } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import {
  documentPage,
  projectFlag,
  projectLink,
  projectPage,
} from "../../../shared/projectPages.js";
import { parseProjectId } from "../../platform/widgets/home.js";

export const writers = {
  ISSUE: "proj.coordination.create",
  LAYER: "proj.coordination.create",
  TEAM: "proj.coordination.create",
  STAKEHOLDER: "proj.coordination.create",
  MEETING: "proj.coordination.create",
  ACTION: "proj.coordination.create",
  SETUP: "proj.project.create",
  AWARD: "proj.project.create",
  PACK: "proj.baseline_pack.create",
  VERSION: "proj.version.create",
  WBS: "proj.wbs.create",
  SITE: "proj.wbs.create",
  PACKAGE: "proj.wbs.create",
  MILESTONE: "proj.milestone.create",
  CHANGE: "proj.milestone.create",
  RISK: "proj.milestone.create",
};
export const enabled = (deps, company) =>
  isEnabled(deps.db, projectFlag, deps.config.mode, company);
export function access(deps, actor, key, projectId = "all", write = false) {
  check(actor?.userId, 401, "Sign in required");
  check(enabled(deps, actor.companyId), 404, "Projects disabled");
  const s = store(deps, actor),
    page = projectPage(key);
  check(
    isEnabled(deps.db, page.flag, deps.config.mode, s.c),
    404,
    "Project page disabled",
  );
  parseProjectId(projectId);
  check(!write || projectId !== "all", 422, "Choose one project");
  const projects = s
    .all(
      "SELECT * FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter(
      ({ code }) =>
        (projectId === "all" || code === projectId) &&
        can(actor, page.permission, { projectId: code }) &&
        (!write || can(actor, writers[page.kind], { projectId: code })),
    );
  check(projects.length, 403, "Project access denied");
  return { deps, actor, s, page, projects, projectId };
}
export function rows(s, table, code) {
  return s.all(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY created_at,id",
    s.c,
    code,
  );
}
export function hasWbsBaseline(s, projectId) {
  return !!s.one(
    "SELECT b.id FROM proj_wbs_baselines b JOIN proj_records r ON r.company_id=b.company_id AND r.project_id=b.project_id AND r.id=b.record_id WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL AND r.deleted_at IS NULL AND r.state='APPROVED' LIMIT 1",
    s.c,
    projectId,
  );
}
export function ownerPermission(s, projectId, r) {
  if (r.kind === "CHANGE" && r.category === "WBS" && r.setup)
    return "proj.wbs.manage";
  if (
    r.kind === "VERSION" &&
    s.one(
      "SELECT id FROM proj_boq_items WHERE company_id=? AND project_id=? AND record_id=? AND deleted_at IS NULL LIMIT 1",
      s.c,
      projectId,
      r.id,
    )
  )
    return "proj.boq.import";
  return writers[r.kind];
}
export function own(g, table, id) {
  check(valid(id), 422, "Choose a record");
  const row = g.s.find(table, id);
  check(
    row && row.project_id === g.projectId,
    422,
    "Check the project reference",
  );
  return row;
}
export function track(s, r) {
  if (r.kind === "ACTION") {
    if (r.state !== "APPROVED" || r.progress_state === "CLOSED")
      return s.finish(r.id);
  } else if (!r.featured) return;
  s.assign(
    r.id,
    r.owner_id,
    r.project_id,
    "proj",
    r.title,
    r.reference,
    r.due_on,
    projectLink(r),
    documentPage(r.kind).permission,
  );
  if (
    ["DONE", "CLOSED"].includes(r.progress_state) ||
    ["REJECTED", "WITHDRAWN"].includes(r.state) ||
    (r.kind === "CHANGE" && r.state === "APPROVED")
  )
    s.finish(r.id);
}
export function setProgress(s, project, values) {
  const { asOf, planned, billed, weightMilli, done } = values;
  const previous = rows(s, "proj_progress", project.code)[0];
  s.save(
    "proj_progress",
    {
      project_id: project.code,
      as_of: asOf,
      planned,
      billed,
      weight_milli: weightMilli,
    },
    previous,
  );
  if (project.done !== done) s.save("proj_projects", { done }, project);
}
function applySetup(s, r) {
  const project = s.one(
    "SELECT * FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    r.project_id,
  );
  const inputs = JSON.parse(r.setup);
  const prev = rows(s, "proj_progress", r.project_id)[0];
  check(
    inputs.progressVersion === (prev?.version ?? 0) &&
      inputs.projectVersion === project.version,
    409,
    "Project has changed",
  );
  setProgress(s, project, inputs);
}
export function withProjects(deps) {
  const resolver = (kind) => ({
    chain:
      kind === "PACK"
        ? "STANDARD_PROJECT"
        : kind === "CHANGE"
          ? "PLAN_LIGHT"
          : "STANDARD_PROJECT_NO_MONEY",
    canView(a, id, projectId) {
      const r = store(deps, a).find("proj_records", id);
      return (
        r?.kind === kind &&
        r.project_id === projectId &&
        enabled(deps, a.companyId) &&
        isEnabled(
          deps.db,
          documentPage(kind).flag,
          deps.config.mode,
          a.companyId,
        ) &&
        ((kind === "PACK" &&
          a.roles.some(
            (r) =>
              r.code === "ACCMGR" &&
              (!r.projectId || r.projectId === projectId),
          )) ||
          can(
            a,
            kind === "SETUP"
              ? "proj.project.view"
              : documentPage(kind).permission,
            { projectId },
          ))
      );
    },
    details(d) {
      const r = store(deps, { companyId: d.company_id }).find(
        "proj_records",
        d.doc_id,
      );
      return {
        project: [
          r.reference,
          r.title,
          r.description,
          r.due_on,
          r.owner_id,
          r.category,
          r.setup ?? "",
          ...(kind === "PACK"
            ? rows(
                store(deps, { companyId: d.company_id }),
                "proj_clauses",
                r.project_id,
              )
                .filter((c) => c.pack_id === r.id)
                .map((c) => c.title + " " + c.summary)
            : []),
          r.amount_paise == null ? "" : (r.amount_paise / 100).toFixed(2),
        ],
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find("proj_records", d.doc_id);
      if (d.status === r.state) return;
      if (
        d.status === "APPROVED" &&
        kind === "PACK" &&
        r.setup &&
        r.category === "Terms amendment"
      )
        approveTerms({ ...access(deps, a, "project", r.project_id), s }, r);
      if (
        d.status === "APPROVED" &&
        kind === "CHANGE" &&
        r.setup &&
        r.category === "WBS"
      )
        applyWbs(
          { ...access(deps, a, "project", r.project_id), s },
          JSON.parse(r.setup),
        );
      if (d.status === "APPROVED" && kind === "SETUP") applySetup(s, r);
      const data=kind==="PACK"&&d.status==="APPROVED"?{budget_snapshot:JSON.stringify(budgetSnapshot({s,projectId:r.project_id},r))}:{}
      s.save("proj_records", { state: d.status,...data }, r);
      track(s, { ...r, state: d.status });
    },
  });
  const kinds = Object.keys(writers).filter(
    (k) => !["SITE", "WBS"].includes(k),
  );
  return {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      proj_baseline_packs: (actor, id) => {
        const s = store(deps, actor),
          r = s.find("proj_records", id),
          projectId = r?.project_id;
        return {
          projectId,
          purpose: "OTHER",
          approved: r?.state === "APPROVED",
          canView:
            r?.kind === "PACK" &&
            enabled(deps, s.c) &&
            isEnabled(deps.db, "ff.proj.p1001", deps.config.mode, s.c) &&
            can(actor, "proj.baseline_pack.view", { projectId }),
          canAttach: can(actor, "proj.baseline_pack.edit", { projectId }),
          attachmentKinds: ["CLAUSE_PHOTO"],
          approvedKinds: ["CLAUSE_PHOTO"],
        };
      },
      proj_milestones: (actor, id) => {
        const s = store(deps, actor);
        const r = s.one(
          "SELECT d.project_id,m.actual,c.approval FROM proj_records d JOIN proj_milestones m ON m.record_id=d.id AND m.company_id=d.company_id JOIN proj_contracts c ON c.company_id=d.company_id AND c.project_id=d.project_id WHERE d.company_id=? AND d.id=? AND d.deleted_at IS NULL AND m.deleted_at IS NULL AND c.deleted_at IS NULL",
          s.c,
          id,
        );
        const projectId = r?.project_id;
        return {
          projectId,
          purpose: "MILESTONE",
          canView:
            !!r &&
            enabled(deps, s.c) &&
            isEnabled(deps.db, "ff.proj.p1001", deps.config.mode, s.c) &&
            can(actor, "proj.project.view", { projectId }),
          canAttach:
            r?.approval === "APPROVED" &&
            can(actor, "proj.milestone.manage", { projectId }),
          approved: !!r?.actual,
          attachmentKinds: ["MILESTONE"],
          approvedKinds: ["MILESTONE"],
        };
      },
      proj_projects: (actor, id) => {
        const s = store(deps, actor);
        const r = s.one(
          "SELECT code FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          id,
        );
        const approved =
          rows(s, "proj_contracts", id)[0]?.approval === "APPROVED";
        return {
          projectId: id,
          purpose: "OTHER",
          canView:
            !!r &&
            enabled(deps, s.c) &&
            isEnabled(deps.db, "ff.proj.p1001", deps.config.mode, s.c) &&
            can(actor, "proj.project.view", { projectId: id }),
          canAttach: can(actor, "proj.project.amend", { projectId: id }),
          approved,
          attachmentKinds: ["AGREEMENT"],
          approvedKinds: ["AGREEMENT"],
        };
      },
    },
    workflowResolvers: {
      ...contractResolvers(deps),
      ...deps.workflowResolvers,
      ...Object.fromEntries(kinds.map((k) => ["PROJ_" + k, resolver(k)])),
    },
  };
}
export function decision(g, b, key, session) {
  const r = own(g, "proj_records", b.id);
  check(g.page.kind === r.kind, 422, "Incorrect document");
  check(Number.isInteger(b.version), 422, "Supply the record version");
  check(b.version === r.version, 409, "Record changed");
  const f = workflow(g.deps),
    docType = "PROJ_" + r.kind,
    docId = r.id;
  if (b.action === "submit") {
    check(
      can(g.actor, ownerPermission(g.s, g.projectId, r), {
        projectId: g.projectId,
      }) && r.created_by === g.s.me,
      403,
      "Only the maker can submit",
    );
    check(["DRAFT", "RETURNED"].includes(r.state), 409, "Already submitted");
    if (r.kind === "VERSION")
      check(
        !rows(g.s, "proj_boq_items", g.projectId).some(
          (i) => i.record_id === r.id && !i.line_id,
        ),
        422,
        "Map BOQ items first",
      );
    if (r.state === "DRAFT")
      return f.submit(
        g.actor,
        {
          projectId: r.project_id,
          docType,
          docId,
          docNo: r.reference,
          amount: r.amount_paise ?? 0,
        },
        key,
      );
    const p = f.protocol(g.actor, { docType, docId });
    return f.transition(g.actor, p.instanceId, "resubmit", {}, key, session);
  }
  check(
    ["approve", "return", "reject"].includes(b.action),
    422,
    "Choose an action",
  );
  check(r.state === "SUBMITTED", 409, "Document is not pending");
  const p = f.protocol(g.actor, { docType, docId });
  check(p.canAct.includes(b.action), 403, "Approval denied");
  return f.transition(
    g.actor,
    p.taskId,
    "act",
    { action: b.action, comment: b.comment ?? "" },
    key,
    session,
  );
}
