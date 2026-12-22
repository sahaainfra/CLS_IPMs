import { flag } from "./commercial.js";
import { achieveStage } from "./billing.js";
import { importRows, makePack } from "./boqFromEstimate.js";
import { money } from "./money.js";
import { outstandingAdvance } from "./advances.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { store } from "../updates/store.js";
import { register, writeMilestones, controlTower } from "./milestones.js";
import { check } from "../eng/validators.js";
import { today, instant } from "../updates/store.js";
import { access, rows } from "./provision.js";
import { requestChange, history } from "./amendments.js";
import {
  baseline,
  options,
  projectData,
  requireRight,
  saveSetup,
  setupCheck,
  validate,
} from "./setup.js";
import { importBoq } from "./boq.js";
import { letterhead } from "../core/reports.js";
import { reportEntries } from "../../../shared/reportSignOff.js";
import {
  toClauses,
  withTax,
  plus,
} from "../../../client/modules/proj/contractTerms.js";
export const contractRoutes = [
  ["get", "/project-options", "options"],
  ["get", "/award-candidates", "awards"],
  ["get", "/project-prefill", "prefill"],
  ["post", "/setup-check", "preview"],
  ["post", "/baseline-packs", "clauses"],
  ["post", "/versions/import", "import"],
  ["get", "/projects/:id", "summary"],
  ["patch", "/projects/:id", "edit"],
  ["get", "/projects/:id/setup-check", "check"],
  ["post", "/projects/:id/amend", "CONTRACT"],
  ["post", "/projects/:id/transitions", "MOVE"],
  ["get", "/projects/:id/history", "history"],
  ["post", "/projects/:id/eot", "EOT"],
  ["get", "/projects/:id/eot", "extensions"],
  ["get", "/projects/:id/print", "print"],
  ["get", "/projects/:id/milestones", "milestoneList"],
  ["post", "/projects/:id/milestones/micro", "micro"],
  ["post", "/projects/:id/milestones/usual", "usual"],
  ["patch", "/milestones/:id", "editMilestone"],
  ["delete", "/milestones/:id", "removeMilestone"],
  ["post", "/projects/:id/milestones", "milestone"],
  ["patch", "/projects/:id/milestones/:code", "achieve"],
].map(([method, path, key]) => [method, "/proj" + path, key]);
contractRoutes.push(["get", "/bill/control-tower", "controlTower"]);
function awards(g) {
  return g.projects.flatMap((p) =>
    rows(g.s, "proj_records", p.code)
      .filter(
        (r) =>
          r.kind === "AWARD" &&
          r.state === "APPROVED" &&
          r.category === "Tender",
      )
      .map((r) => ({
        id: r.id,
        number: r.reference,
        name: r.title,
        valuePaise: r.amount_paise,
        projectId: r.project_id,
      })),
  );
}
export function contractVersion(g, b) {
  requireRight(g, "version.create");
  check(
    b.vtype === "CONTRACT" && typeof b.commit === "boolean",
    422,
    "Confirm the contract import",
  );
  const result = importBoq(g, {
    ...b,
    title: b.title || "Contract quantities",
    description: b.description || "Contract BOQ",
    due: b.due || today(g.deps),
    preview: !b.commit,
  });
  if (b.commit)
    g.s.save("proj_contract_versions", {
      project_id: g.projectId,
      record_id: result.id,
      vtype: "CONTRACT",
    });
  return result;
}
function grantTeam(g, p) {
  const { s, projectId } = g;
  // Assign only existing role holders to the newly created project.
  for (const [user, role] of [
    [p.team.manager, "PM"],
    [p.team.director, "DIR"],
    [s.role("PD", p.sourceProject)?.id, "PD"],
  ]) {
    const a = s.person(user);
    if (
      !a ||
      !a.roles.some((r) => r.code === role) ||
      a.roles.some(
        (r) => r.code === role && (!r.projectId || r.projectId === projectId),
      )
    )
      continue;
    s.save("iam_assignments", {
      project_id: projectId,
      user_id: user,
      role_code: role,
    });
  }
}
function newProject(g, p, create) {
  validate(g, p);
  const { s, deps } = g,
    { basics: b, contract: c } = p;
  check(
    !s.one(
      "SELECT id FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      b.code,
    ),
    409,
    "Project code already exists",
  );
  if (p.tenderId)
    check(
      awards(g).some((r) => r.id === p.tenderId),
      422,
      "Choose an awarded tender",
    );
  const projectId = b.code;
  // Demo project controls users are scoped to both examples. Add only the new project to their scope.
  if (
    deps.config.demo &&
    ["development", "test"].includes(deps.config.mode) &&
    s.c === "CLS" &&
    !can(g.actor, "proj.project.create", { projectId }) &&
    g.actor.roles.some((r) => r.code === "PCMGR")
  ) {
    s.save("iam_assignments", {
      project_id: projectId,
      user_id: s.me,
      role_code: "PCMGR",
    });
  }
  const actor = s.person(s.me);
  create(deps.db, actor, {
    code: projectId,
    name: b.name,
    work: b.sector,
    place: b.location,
    client: options(g).clients.find((x) => x.code === c.client).name,
    valuePaise: c.valuePaise,
    startDate: c.start,
    endDate: c.completion,
    done: 0,
    wbs: [p.setup.template || b.sector],
    site: p.sites[0].name,
    store: p.sites[0].name + " store",
  });
  const ctx = access(deps, actor, "wizard", projectId, true);
  grantTeam(ctx, { ...p, sourceProject: g.projects[0].code });
  return ctx;
}
export function report(g, p) {
  const { s, actor, projectId: id } = g,
    o = options(g);
  const historyRows = history(g);
  const rights = (k) => can(actor, "proj." + k, { projectId: id });
  const versions = rows(s, "proj_contract_versions", id);
  const wbs = rows(s, "proj_wbs", id);
  const lines = rows(s, "proj_boq_lines", id)
    .filter((l) => versions.some((v) => v.record_id === l.record_id))
    .map((l) => ({ ...l, wbs: wbs.find((w) => w.id === l.wbs_id)?.code }));
  const end = plus(today(g.deps), 0, 90);
  return {
    ...p,
    terms: rights("baseline_pack.view") ? p.terms : {},
    defects: rights("baseline_pack.view") ? p.defects : [],
    guarantees:
      flag(g, "ff.ctr.p2102") &&
      can(actor, "ctr.bank_guarantee.view", { projectId: id })
        ? p.guarantees
        : [],
    canTerms: rights("baseline_pack.view"),
    canManageWbs: rights("wbs.manage"),
    canMap: rights("boq.map"),
    versions: rights("version.view")
      ? rows(s, "proj_records", id)
          .filter(
            (r) =>
              r.kind === "VERSION" &&
              versions.some(
                (v) => v.record_id === r.id && v.vtype === "CONTRACT",
              ),
          )
          .map((r) => ({
            id: r.id,
            title: r.title,
            state: r.state,
            pack: rows(s, "proj_records", id).find(
              (d) => d.kind === "PACK" && d.source_id === r.id,
            )?.state,
          }))
      : [],
    tender: p.tenderId
      ? s
          .all(
            "SELECT reference,project_id FROM proj_records WHERE company_id=? AND id=? AND kind='AWARD' AND state='APPROVED' AND deleted_at IS NULL",
            s.c,
            p.tenderId,
          )
          .find((a) =>
            can(actor, "proj.project.view", { projectId: a.project_id }),
          )
      : null,
    clientName: g.projects[0].client,
    consultantName: o.consultants.find((a) => a.code === p.contract.consultant)
      ?.name,
    fundingName: o.partners.find((a) => a.code === p.contract.funding)?.name,
    manager: s.person(p.team.manager)?.name,
    director: s.person(p.team.director)?.name,
    check: setupCheck(p),
    advanceToRecoverPaise: outstandingAdvance(g),
    today: today(g.deps),
    history: historyRows,
    extensions: rows(s, "proj_eot", id),
    lines: rights("version.view") ? lines : [],
    wbs: rights("wbs.view") ? wbs : [],
    checklists: o.checklists,
    canAmend: rights("project.amend"),
    canMove: rights("project.transition"),
    canEdit: rights("project.create"),
    canPack: rights("baseline_pack.create"),
    due90: p.milestones.filter(
      (m) =>
        m.paymentLinked &&
        !m.actual &&
        m.planned >= today(g.deps) &&
        m.planned <= end,
    ).length,
    unmapped:
      lines.filter((l) => !l.wbs).length +
      rows(s, "proj_boq_items", id).filter((i) => !i.line_id).length,
    files: can(actor, "core.file.view", { projectId: id })
      ? s.all(
          "SELECT file_id,kind FROM core_record_files WHERE company_id=? AND entity_type='proj_projects' AND entity_id=? AND deleted_at IS NULL",
          s.c,
          id,
        )
      : [],
  };
}
export function contractScope(deps, req, key) {
  const { actor, query, params } = req,
    b = req.body || {};
  check(actor?.userId, 401, "Sign in required");
  let project = params.id;
  if (["editMilestone", "removeMilestone"].includes(key)) {
    const s = store(deps, actor);
    project = s.one(
      "SELECT project_id FROM proj_records WHERE company_id=? AND kind IN ('MILESTONE','PAYMENT_STAGE') AND id=?",
      s.c,
      params.id,
    )?.project_id;
    check(project, 404, "Milestone not found");
  }
  check(
    !project ||
      ((!b.projectId || b.projectId === project) &&
        (!query.projectId || query.projectId === project)),
    422,
    "Project references disagree",
  );
  const wizard = ["create", "options", "awards", "prefill", "preview"].includes(
    key,
  );
  const id = project || b.projectId || query.projectId || "all";
  check(!params.id || params.id !== "all", 422, "Choose one project");
  check(wizard || id !== "all", 422, "Choose a project");
  const g = access(
    deps,
    actor,
    wizard ? "wizard" : key === "import" ? "boq-import" : "project",
    id,
  );
  const permission = {
    edit: "project.create",
    milestone: "milestone.manage",
    micro: "milestone.manage",
    usual: "milestone.manage",
    achieve: "milestone.manage",
    editMilestone: "milestone.manage",
    removeMilestone: "milestone.manage",
    CONTRACT: "project.amend",
    EOT: "project.amend",
    MOVE: b.to === "Mobilisation" ? "project.create" : "project.transition",
    clauses: "baseline_pack.create",
    import:
      b.rows || b.stageId || b.estimateId ? "boq.import" : "version.create",
  }[key];
  if (permission) requireRight(g, permission);
  return g;
}
export function contractAction(g, req, key, create) {
  const { deps, actor, projectId: id } = g;
  const { query, params } = req,
    b = req.body || {},
    requestKey = req.get("Idempotency-Key");
  if (key === "controlTower") {
    const tower = controlTower(g),
      summary = money(g, query);
    return {
      ...tower,
      months: summary.months,
      receivedPaise: summary.receivedPaise,
      duePaise: summary.duePaise,
      collectedPaise: summary.collectedPaise,
      ...(!summary.hint
        ? { billedPaise: summary.billedPaise, billedPct: summary.billedPct }
        : {}),
    };
  }
  if (
    ["editMilestone", "removeMilestone"].includes(key) &&
    g.s.find("proj_records", params.id)?.kind === "PAYMENT_STAGE"
  ) {
    check(key === "editMilestone", 422, "Stages belong to the schedule");
    return achieveStage(g, params.id, b);
  }
  if (key === "import" && (b.rows || b.stageId || b.estimateId))
    return importRows(g, b);
  if (key === "clauses" && b.versionId) return makePack(g, b);
  if (key === "options") return options(g);
  if (key === "awards") return awards(g);
  if (key === "prefill") {
    const r = awards(g).find((r) => r.id === query.tenderId);
    check(r, 404, "No awarded tender");
    return r;
  }
  if (key === "preview") {
    validate(g, b);
    return setupCheck(b);
  }
  if (key === "import") return contractVersion(g, b);
  if (key === "clauses") return baseline(g, b.clauses);
  if (key === "create") g = newProject(g, b, create);
  const fresh = () => access(deps, g.actor, "project", g.projectId);
  const p = projectData(g),
    old = rows(g.s, "proj_contracts", g.projectId)[0];
  if (["create", "edit"].includes(key)) {
    requireRight(g, "project.create");
    check(
      !old || (old.approval === "DRAFT" && old.created_by === g.s.me),
      409,
      "Use an approved amendment",
    );
    check(!old || b.version === old.version, 409, "Project changed");
    const input = p
      ? {
          ...p,
          ...b,
          basics: { ...p.basics, ...b.basics },
          contract: { ...p.contract, ...b.contract },
          tenderId: p.tenderId,
        }
      : b;
    check(
      input.basics?.code === g.projectId,
      422,
      "Project code cannot change",
    );
    check(
      !p ||
        p.sites.every((site) => input.sites?.some?.((r) => r?.id === site.id)),
      422,
      "Keep existing sites on this project",
    );
    const result = saveSetup(g, input, old);
    if (can(g.actor, "proj.baseline_pack.create", { projectId: g.projectId }))
      baseline(fresh(), toClauses(input.terms));
    if (b.submit) {
      grantTeam(g, { ...input, sourceProject: g.projectId });
      const wf = requestChange(
        fresh(),
        "ACTIVATE",
        { ticked: b.ticked },
        requestKey,
      );
      return { ...result, approval: wf.status, taskId: wf.taskId };
    }
    return result;
  }
  check(p, 404, "Contract setup is incomplete");
  if (key === "check") return setupCheck(p);
  if (key === "summary") return report(g, p);
  if (key === "history") return history(g);
  if (key === "extensions") return rows(g.s, "proj_eot", id);
  if (key === "print") {
    const last = rows(g.s, "proj_amendments", id)
      .filter((a) => a.status === "APPROVED")
      .sort((a, b) => a.ordinal - b.ordinal)
      .at(-1);
    const doc =
      last &&
      g.s.one(
        "SELECT doc_type AS docType,doc_id AS docId FROM wf_instances WHERE company_id=? AND doc_id=?",
        g.s.c,
        last.id,
      );
    const approved = doc ? workflow(deps).signoff(actor, doc) : null;
    return {
      header: letterhead(deps.db, g.s.c),
      signOff: reportEntries({ ...actor, at: instant(deps) }, approved, [
        "Project controls",
        "Project manager",
        "Director",
      ]),
      project: p.basics,
      contract: p.contract,
      client: g.projects[0].client,
      withGST: withTax(p.contract),
    };
  }
  if (key === "milestoneList") return register(g, p);
  if (
    [
      "micro",
      "usual",
      "milestone",
      "achieve",
      "editMilestone",
      "removeMilestone",
    ].includes(key)
  )
    return writeMilestones(g, p, key, b, params);
  return requestChange(
    g,
    key === "MOVE" && b.to === "Mobilisation" ? "ACTIVATE" : key,
    b,
    requestKey,
  );
}
