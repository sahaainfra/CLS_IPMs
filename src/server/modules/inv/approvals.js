import { cash } from "../../../shared/rupees.js";
import {
  aboveHours,
  adjustType,
  approvalFlag as flag,
  approvalLimits,
  countType,
  gatepassType,
  issueFlag,
  issuesPath,
  ledgerView,
  measuredUnits,
  papers,
  stepKind,
  storesHome,
  transferFlag,
  transferType,
  transfersPath,
} from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { limitsOf } from "./protocol.js";
import { chooseProject, quantity } from "./service.js";
import { holds, stepsOfChain } from "./transferRead.js";
const enabled = (deps, actor, key = flag) =>
  isEnabled(deps.db, key, deps.config.mode, actor.companyId);
const signed = (milli) => (milli < 0 ? "−" : "+") + quantity(Math.abs(milli));
// What a paper is about, in the one line that decides it. The value stands
// apart, for the people who may see values.
const lineSql = {
  inv_requisitions: [
    "inv_requisition_lines",
    "requisition_id",
    "quantity_milli",
  ],
  inv_grns: ["inv_grn_lines", "grn_id", "accepted_milli"],
  inv_issue_slips: ["inv_issues", "slip_id", "quantity_milli"],
  inv_returns: ["inv_return_lines", "return_id", "quantity_milli"],
  inv_transfers: ["inv_transfer_lines", "transfer_id", "quantity_milli"],
  inv_adjustments: ["inv_adjustment_lines", "adjustment_id", "quantity_milli"],
};
function factOf(s, docType, id, card) {
  const { entity } = papers[docType];
  if (docType === gatepassType)
    return s
      .all(
        "SELECT description,quantity_milli,unit FROM inv_gate_pass_lines WHERE company_id=? AND gate_pass_id=? AND deleted_at IS NULL ORDER BY position",
        s.c,
        id,
      )
      .map((l) => `${l.description} ${quantity(l.quantity_milli)} ${l.unit}`)
      .concat(card.vendor ?? [])
      .join(" · ");
  const [table, key, column] = lineSql[entity] ?? [];
  if (!table) return card.note ?? card.vendor ?? null;
  const rows = s.all(
      `SELECT l.${column} AS milli,l.unit,i.name FROM ${table} l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.${key}=? AND l.deleted_at IS NULL ORDER BY l.position`,
      s.c,
      id,
    ),
    [first] = rows;
  if (!first) return card.note ?? null;
  const shown =
    docType === adjustType
      ? signed(first.milli)
      : (measuredUnits.includes(first.unit.toLowerCase()) &&
        entity === "inv_grns"
          ? "measured "
          : "") + quantity(first.milli);
  return (
    `${first.name} ${shown} ${first.unit}` +
    (rows.length > 1 ? " + " + (rows.length - 1) : "")
  );
}
// The photos of a paper. Those of a count stand at its lines.
const photosOf = (s, docType, id) =>
  s.one(
    `SELECT count(*) AS n FROM core_record_files WHERE company_id=? AND kind='PHOTO' AND deleted_at IS NULL AND ((entity_type=? AND entity_id=?)
     OR (entity_type='inv_count_lines' AND entity_id IN (SELECT count_line_id FROM inv_adjustment_lines WHERE company_id=? AND adjustment_id=? AND deleted_at IS NULL)))`,
    s.c,
    papers[docType].entity,
    id,
    s.c,
    id,
  ).n;
// Everything of Stores that waits for this person: what to check, what to
// approve, and what to confirm as received.
export function listApprovals(deps, actor, { projectId = "all" } = {}) {
  check(enabled(deps, actor), 404, "Page unavailable");
  const { projects } = chooseProject(deps, actor, projectId, storesHome),
    s = store(deps, actor),
    flow = workflow(deps);
  check(
    projectId === "all" || projects.some((p) => p.code === projectId),
    403,
    "Stores access denied",
  );
  const decide = flow
    .homeItems(actor, "waiting", projectId === "all" ? undefined : projectId)
    .filter((d) => papers[d.docType])
    .map((d) => {
      const p = flow.describe(actor, d.id),
        step = p.steps.find((x) => x.state === "WAITING"),
        place = d.project;
      return {
        id: d.id,
        taskId: d.taskId,
        docType: d.docType,
        docId: d.docId,
        title: papers[d.docType].title,
        reference: d.docNo,
        project: place,
        toProject:
          d.docType === transferType
            ? s.find("inv_transfers", d.docId).to_project_id
            : null,
        kind: step.kind,
        step: step.label,
        by: p.generatedBy.name,
        fact: factOf(s, d.docType, d.docId, d.card ?? {}),
        gateWords: d.card?.gateWords ?? null,
        photos: photosOf(s, d.docType, d.docId),
        valuePaise:
          d.amount &&
          (can(actor, ledgerView, { projectId: place }) ||
            // The other site of a transfer decides about its value too.
            step.kind !== "CHECK")
            ? d.amount
            : null,
        blocked: p.blocked,
        since: d.since,
        due: d.due,
        link: d.card?.link ?? null,
        // A code of the person is asked on the paper itself.
        onPaper: !!p.review.stepUp,
      };
    });
  const codes = projects
    .map((p) => p.code)
    .filter((code) => projectId === "all" || code === projectId);
  return {
    projects,
    check: decide.filter((r) => r.kind === "CHECK"),
    approve: decide.filter((r) => r.kind !== "CHECK"),
    acknowledge: codes.flatMap((code) => toConfirm(deps, actor, s, code)),
  };
}
// Material that this person got: a slip of the store, or a transfer that the
// Site Engineer looks at.
function toConfirm(deps, actor, s, projectId) {
  const rows = [];
  if (enabled(deps, actor, issueFlag))
    for (const d of s.all(
      "SELECT * FROM inv_issue_slips WHERE company_id=? AND project_id=? AND issued_to=? AND state='POSTED' AND acknowledged_at IS NULL AND deleted_at IS NULL ORDER BY posted_at",
      s.c,
      projectId,
      actor.userId,
    ))
      rows.push({
        id: d.id,
        docType: "INV_ISSUE",
        title: papers.INV_ISSUE.title,
        reference: d.reference,
        fact: factOf(s, "INV_ISSUE", d.id, {}),
        since: d.posted_at,
        path: issuesPath,
        by: s.person(d.created_by)?.name ?? null,
      });
  if (enabled(deps, actor, transferFlag) && holds(actor, "SE", projectId))
    for (const t of s.all(
      "SELECT * FROM inv_transfers WHERE company_id=? AND to_project_id=? AND project_id<>to_project_id AND state='RECEIVED' AND checked_at IS NULL AND deleted_at IS NULL ORDER BY received_at",
      s.c,
      projectId,
    ))
      rows.push({
        id: t.id,
        docType: transferType,
        title: papers[transferType].title,
        reference: t.reference,
        fact: factOf(s, transferType, t.id, {}),
        since: t.received_at,
        path: transfersPath,
        by: s.person(t.received_by)?.name ?? null,
      });
  return rows.map(({ path, ...r }) => ({
    ...r,
    project: projectId,
    link: path + "?" + new URLSearchParams({ project: projectId, id: r.id }),
  }));
}
// ---------- who approves what ----------
// The steps that depend on the paper, not on an amount alone.
const conditions = {
  money: (paise) => "from " + cash(paise),
  INV_REQ: {
    PM: (paise) =>
      "when it is not in the plan, over the budget, or from " + cash(paise),
  },
  INV_GRN: {
    SE: () => "when it is received by measurement or the weighbridge differs",
    QCE: () => "when an item is on quality hold",
  },
  INV_GRN_CLOSE: {
    FIN: () => "always",
    PD: () => "always",
  },
  INV_GRN_EXCEPTION: {
    FIN: (paise) => "for a cash purchase from " + cash(paise),
    PD: () => "when it stays without a PO",
  },
  INV_ISSUE: {
    PM: (paise) => "for a free issue to a subcontractor from " + cash(paise),
  },
  INV_RETURN: { PM: (paise) => "for damaged material from " + cash(paise) },
  INV_TRANSFER: {
    PMTO: () => "between projects",
    FIN: () => "between projects",
    PD: (paise) => "between projects, from " + cash(paise),
  },
  INV_GATEPASS: {
    PM: (paise) => "when it does not come back, or from " + cash(paise),
    FIN: () => "when it is sold",
  },
  INV_ADJUST: {
    SACC: () => "where the project has one",
    QCE: () => "for stock past its shelf life",
  },
  INV_RECON: {
    SE: () => "when the Storekeeper made it",
    SK: () => "when the Site Engineer made it",
    SACC: () => "where the project has one",
    FIN: () => "when something is recovered",
  },
};
// Steps that people outside the chain do.
const outside = {
  INV_ISSUE: ["Receiver check", "within 24 hours"],
  INV_TRANSFER: ["Site Engineer check, receiving", "between projects"],
  INV_GATEPASS: ["Security check, out and back", null],
  INV_COUNT: [
    "Second counter check",
    "where the project has a Site Accountant",
  ],
};
export function approvalRules(deps, actor, { projectId = "all" } = {}) {
  check(enabled(deps, actor), 404, "Page unavailable");
  const { projects, project } = chooseProject(
      deps,
      actor,
      projectId,
      storesHome,
    ),
    s = store(deps, actor);
  check(
    projects.some((p) => p.code === project),
    403,
    "Stores access denied",
  );
  return {
    projects,
    project,
    rules: Object.entries(papers).map(([docType, paper]) => {
      const chain =
          docType === countType
            ? null
            : (deps.workflowResolvers[docType]?.chain ?? docType),
        limits = limitsOf(s, project, docType),
        steps = (chain ? stepsOfChain(s, chain) : []).map((x) => {
          const from = limits[x.code] ?? x.when?.min,
            words = conditions[docType]?.[x.code];
          return {
            label: x.label,
            kind: stepKind(x),
            when: words
              ? words(from)
              : from && approvalLimits[docType]?.[x.code]
                ? conditions.money(from)
                : null,
          };
        }),
        [label, when] = outside[docType] ?? [];
      if (label) steps.push({ label, kind: "CHECK", when });
      return {
        docType,
        prefix: paper.prefix || null,
        title: paper.title,
        maker: paper.maker,
        steps,
        stops: paper.stops,
        goesOn: docType === countType ? papers[adjustType].title : null,
      };
    }),
  };
}
// ---------- what waits too long ----------
// After two days the next person up is told: the Project Director for the
// Project Manager, the CFO for Finance.
export function lateApprovals(deps, actor, projectId) {
  if (!enabled(deps, actor)) return [];
  const s = store(deps, actor),
    time = (deps.clock ?? Date.now)(),
    cut = new Date(time - aboveHours * 3600000).toISOString(),
    flow = workflow(deps);
  return s
    .all(
      `SELECT w.id,w.doc_type,w.doc_id,w.doc_no,w.submitted_by,t.role,t.created_at AS since,coalesce(t.place,w.project_id) AS place FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id
       WHERE w.company_id=? AND coalesce(t.place,w.project_id)=? AND w.doc_type LIKE 'INV_%' AND w.status='SUBMITTED' AND w.deleted_at IS NULL
       AND t.action IS NULL AND t.seq>0 AND t.deleted_at IS NULL AND t.created_at<=? ORDER BY t.created_at`,
      s.c,
      projectId,
      cut,
    )
    .flatMap((d) => {
      if (d.submitted_by === actor.userId) return [];
      const waiting = s.all(
          "SELECT DISTINCT user_id FROM iam_assignments WHERE company_id=? AND role_code=? AND (project_id IS NULL OR project_id=?) AND deleted_at IS NULL",
          s.c,
          d.role,
          d.place,
        ),
        bosses = waiting.map((u) => s.manager(u.user_id, d.place));
      if (
        !bosses.includes(actor.userId) ||
        waiting.some((u) => u.user_id === actor.userId)
      )
        return [];
      const names = flow.waitingNames(actor, d.doc_type, d.doc_id),
        days = Math.floor((time - Date.parse(d.since)) / 86400000);
      return [
        {
          id: "inv-late:" + d.id,
          project: projectId,
          module: "inv",
          kind: "task",
          title: `${d.doc_no} · Waiting ${days} days`,
          detail:
            papers[d.doc_type].title +
            " · With " +
            (names.join(", ") || d.role),
          due: null,
          since: d.since,
          updatedAt: d.since,
          // The CFO is told, and opens it only with a right to it.
          link: deps.workflowResolvers?.[d.doc_type]?.canView(
            actor,
            d.doc_id,
            projectId,
          )
            ? "/work/approvals?" +
              new URLSearchParams({
                project: projectId,
                id: d.doc_id,
                q: d.doc_type,
              })
            : null,
        },
      ];
    });
}
