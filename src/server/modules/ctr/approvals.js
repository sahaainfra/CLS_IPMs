import {
  approvalLimits,
  certificateType,
  debitNoteType,
  measurementType,
  moneyView,
  noDuesType,
  releaseType,
  subRegType,
  workOrderType,
} from "../../../shared/subcontracts.js";
import { departments } from "../../../shared/closure.js";
import { cash } from "../../../shared/rupees.js";
import {
  changeType,
  firmChangeType,
  subAboveHours as aboveHours,
  subApprovalFlag as flag,
  subApprovalView as view,
  subPapers as papers,
  subStepKind as stepKind,
} from "../../../shared/subApprovals.js";
import { can } from "../../platform/authz/index.js";
import { lateSteps, stepsOfChain } from "../../platform/workflow/paperFacts.js";
import { repository } from "../../platform/workflow/repository.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { factsOf, heldBill } from "./approvalFacts.js";
import { role } from "./financeLedger.js";
import { limitsOf } from "./protocol.js";
import { chooseProject } from "./service.js";
export const enabled = (deps, actor) =>
  isEnabled(deps.db, flag, deps.config.mode, actor?.companyId);
// A step that asks for more than a yes is taken on the paper: a measurement is
// measured again, a department answers, an invoice difference is accepted, a
// disputed note can be reduced.
const onPaper = (docType, step, facts) =>
  docType === measurementType ||
  docType === debitNoteType ||
  (docType === noDuesType && !!departments[step.code]) ||
  (docType === certificateType && step.role === "PM") ||
  (step.role === "ACCMGR" && !!facts.open);
// Everything of Subcontracts that waits for this person: what to check, what
// to approve, and the disputed debit notes to decide.
export function listSubApprovals(deps, { actor, query }) {
  check(actor?.userId, 401, "Sign in required");
  check(enabled(deps, actor), 404, "Page unavailable");
  const { projectId = "all" } = query,
    { projects } = chooseProject(deps, actor, projectId, view),
    s = store(deps, actor),
    flow = workflow(deps);
  check(
    projectId === "all" || projects.some((p) => p.code === projectId),
    403,
    "Subcontracts access denied",
  );
  const rows = flow
    .homeItems(actor, "waiting", projectId === "all" ? undefined : projectId)
    .filter((d) => papers[d.docType])
    .map((d) => {
      const p = flow.describe(actor, d.id),
        step = p.steps.find((x) => x.state === "WAITING"),
        sums = can(actor, moneyView, { projectId: d.project }),
        { open, ...facts } = factsOf(
          { deps, actor, s },
          d.docType,
          d.docId,
          step,
          sums,
        );
      return {
        id: d.id,
        taskId: d.taskId,
        docType: d.docType,
        docId: d.docId,
        title: papers[d.docType].title,
        reference: d.docNo,
        project: d.project,
        kind: step.kind,
        step: step.label,
        by: p.generatedBy.name,
        ...facts,
        blocked: p.blocked,
        cycle: p.cycle,
        since: d.since,
        due: d.due,
        link: d.card?.link ?? null,
        // A code of the person is asked on the paper itself.
        onPaper: !!p.review.stepUp || onPaper(d.docType, step, { open }),
      };
    });
  // What Finance approved and cannot pay yet, with the reason.
  const held = projects
    .filter((p) => projectId === "all" || p.code === projectId)
    .flatMap((p) =>
      role({ actor, projectId: p.code }, "ACCMGR", "ACC", "CFO") &&
      can(actor, moneyView, { projectId: p.code })
        ? s
            .all(
              "SELECT * FROM ctr_bills WHERE company_id=? AND project_id=? AND state='APPROVED' AND paid_paise<net_paise AND deleted_at IS NULL ORDER BY due_on,reference",
              s.c,
              p.code,
            )
            .map((b) => ({
              id: b.id,
              reference: b.reference,
              project: p.code,
              paise: b.net_paise - b.paid_paise,
              due: b.due_on,
              ...heldBill({ deps, actor, s }, b),
              link:
                "/ctr/sub-bills?" +
                new URLSearchParams({ id: b.id, project: p.code }),
            }))
            .filter((b) => b.hold)
        : [],
    );
  const decides = (r) => r.docType === debitNoteType;
  return {
    projects,
    check: rows.filter((r) => !decides(r) && r.kind === "CHECK"),
    approve: rows.filter((r) => !decides(r) && r.kind !== "CHECK"),
    decide: rows.filter(decides),
    held,
  };
}
// ---------- who approves what ----------
const from = (paise) => "from " + cash(paise);
// The steps that depend on the paper, not on an amount alone.
const conditions = {
  [subRegType]: { DIR: () => "for class A" },
  [workOrderType]: {
    DIR: (paise) => from(paise) + ", or below cost",
  },
  [releaseType]: { DIR: () => "when a line is below cost" },
  CTR_WORK_CS: {
    DIR: (paise) => from(paise) + ", or below cost",
  },
  [changeType]: {
    PD: (paise) => "for a change " + from(paise),
    DIR: (paise) => "for a change " + from(paise) + ", or below cost",
  },
  [measurementType]: { PM: () => "for the lines picked for a test-check" },
  CTR_SUB_BILL: {
    SACC: () => "where the project has one",
    PD: (paise) => from(paise) + ", and for a final bill",
  },
  CTR_MAT_RECON: { FIN: () => "when something is recovered" },
};
// A change of an order goes the way of the order.
const chainOf = (docType) => (docType === changeType ? workOrderType : docType);
// What the subcontractor does outside the chain, by a code on their phone.
const outside = {
  [measurementType]: ["Signature of the subcontractor", "first"],
  [debitNoteType]: ["Answer of the subcontractor", "first"],
  [workOrderType]: ["Acceptance of the subcontractor", "last"],
  [releaseType]: ["Acceptance of the subcontractor", "last"],
};
export function subApprovalRules(deps, { actor, query }) {
  check(actor?.userId, 401, "Sign in required");
  check(enabled(deps, actor), 404, "Page unavailable");
  const { projects, project } = chooseProject(
      deps,
      actor,
      query.projectId,
      view,
    ),
    s = store(deps, actor);
  check(
    projects.some((p) => p.code === project),
    403,
    "Subcontracts access denied",
  );
  const rule = (docType, paper, more = {}) => {
    const chain = chainOf(docType),
      limits = limitsOf(s, project, chain),
      steps = stepsOfChain(s, chain).map((x) => {
        const least = limits[x.code] ?? x.when?.min,
          words = conditions[docType]?.[x.code];
        return {
          label: x.label,
          role: x.role,
          kind: stepKind(x),
          when: words
            ? words(least)
            : least && approvalLimits[chain]?.[x.code]
              ? from(least)
              : x.when?.except
                ? "when someone else made it"
                : null,
        };
      }),
      [label, place] = outside[docType] ?? [];
    if (label)
      steps[place === "first" ? "unshift" : "push"]({
        label,
        role: null,
        kind: "OUTSIDE",
        when: "by a code on their phone",
      });
    return {
      docType,
      prefix: paper.prefix || null,
      title: paper.title,
      maker: paper.maker,
      steps,
      stops: paper.stops,
      ...more,
    };
  };
  return {
    projects,
    project,
    rules: Object.entries(papers).flatMap(([docType, paper]) => [
      rule(docType, paper),
      ...(docType === subRegType
        ? [
            rule(firmChangeType, {
              ...paper,
              title: "Change of an approved registration",
              stops: "The change does not count",
            }),
          ]
        : []),
    ]),
  };
}
// ---------- what waits too long ----------
// After two days the next person up is told: the Project Director for the
// Project Manager, the CFO for Finance. The inbox already tells the person.
export function lateSubApprovals(deps, actor, projectId) {
  if (!enabled(deps, actor)) return [];
  const s = store(deps, actor),
    repo = repository(deps.db),
    flow = workflow(deps),
    time = (deps.clock ?? Date.now)(),
    cut = new Date(time - aboveHours * 3600000).toISOString();
  return lateSteps(s, projectId, "CTR_", cut).flatMap((x) => {
    const d = repo.instance(x.id),
      users = repo.candidates(
        d,
        repo.current(d.id),
        new Date(time).toISOString(),
      );
    if (
      d.submitted_by === actor.userId ||
      users.some((u) => u.id === actor.userId) ||
      !users.some((u) => s.manager(u.id, projectId) === actor.userId)
    )
      return [];
    const resolver = deps.workflowResolvers[d.doc_type];
    return [
      {
        id: "ctr-approval-" + d.id,
        project: projectId,
        module: "ctr",
        kind: "task",
        title: d.doc_no + " · Waiting over 48 hours",
        detail: users.map((u) => u.name).join(", "),
        since: x.since,
        updatedAt: x.since,
        due: x.due_by?.slice(0, 10) ?? null,
        // A person is told, and opens it only with a right to it.
        link:
          resolver?.canView(actor, d.doc_id, projectId) === true &&
          flow.canRead(actor, d)
            ? (resolver.card?.(d).link ?? null)
            : null,
      },
    ];
  });
}
