import { approveAdvances } from "./advances.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { store, today } from "../updates/store.js";
import { check, valid } from "../eng/validators.js";
import { rows, enabled } from "./provision.js";
import {
  projectData,
  saveSetup,
  setupCheck,
  requireRight,
  validate,
  CHECKLISTS,
} from "./setup.js";
import {
  difference,
  lifecycle,
  plus,
} from "../../../client/modules/proj/contractTerms.js";
import { todayIST } from "../../../shared/today.js";
const docTypes = {
  ACTIVATE: "PROJ_ACTIVATION",
  CONTRACT: "PROJ_CONTRACT_CHANGE",
  EOT: "PROJ_EOT",
  MOVE: "PROJ_STAGE",
};
export function requestChange(g, kind, b, key) {
  const { s, actor, projectId: id } = g;
  const p = projectData(g);
  requireRight(
    g,
    kind === "MOVE"
      ? "project.transition"
      : kind === "ACTIVATE"
        ? "project.create"
        : "project.amend",
  );
  check(p, 422, "Set up the contract first");
  check(!b.version || b.version === p.version, 409, "Reload the project");
  const changes = rows(s, "proj_amendments", id);
  check(
    !changes.some((d) => ["SUBMITTED", "RETURNED"].includes(d.status)),
    409,
    "Another approval is pending",
  );
  let before = {},
    after = {},
    reason = b.reason;
  if (kind === "ACTIVATE") {
    check(p.approval === "DRAFT", 409, "Project is locked");
    const { blocking } = setupCheck(p);
    check(!blocking.length, 422, blocking.join(", "));
    before.lifecycle = p.lifecycle;
    after.lifecycle = "Mobilisation";
    reason = "Activate project";
  } else {
    check(p.approval === "APPROVED", 409, "An approved contract is required");
    if (kind === "MOVE") {
      const next =
        p.lifecycle === "Suspended"
          ? "Execution"
          : lifecycle[lifecycle.indexOf(p.lifecycle) + 1];
      check(
        next &&
          (b.to === next ||
            (p.lifecycle === "Execution" && b.to === "Suspended")),
        422,
        "Choose the next stage",
      );
      before.lifecycle = p.lifecycle;
      after.lifecycle = b.to;
      reason = b.reason || "Move to " + b.to;
    } else {
      const c = p.contract;
      check(
        valid(reason) && reason.trim().length >= 5,
        422,
        "Enter a reason of at least five characters",
      );
      if (kind === "EOT" || reason.startsWith("EOT:")) {
        check(!b.cause || valid(b.cause), 422, "Check the cause");
        check(
          b.askedDays == null ||
            (Number.isSafeInteger(b.askedDays) && b.askedDays > 0),
          422,
          "Check days requested",
        );
        kind = "EOT";
        reason = "EOT: " + reason.replace(/^EOT:\s*/, "").trim();
        check(
          reason.length >= 10,
          422,
          "Enter a reason of at least five characters",
        );
        before.revisedCompletion = c.revisedCompletion || c.completion;
        after.revisedCompletion =
          b.newCompletion ||
          b.revisedCompletion ||
          b.changes?.revisedCompletion ||
          plus(before.revisedCompletion, 0, b.askedDays);
        check(
          difference(before.revisedCompletion, after.revisedCompletion) > 0 &&
            (b.askedDays == null ||
              b.askedDays ===
                difference(before.revisedCompletion, after.revisedCompletion)),
          422,
          "Extension must add days",
        );
      } else {
        const patch = b.changes || b.contract || b;
        for (const k of [
          "valuePaise",
          "contractType",
          "contractNo",
          "start",
          "completion",
          "revisedCompletion",
          "dlpMonths",
          "retentionPct",
          "mobAdvancePct",
          "client",
          "consultant",
          "funding",
          "loaNo",
          "loaDate",
          "startRule",
          "startDays",
          "startNote",
          "agreementDate",
          "guaranteePct",
          "guaranteeValidTo",
          "guaranteeForm",
          "advanceInterest",
          "recoveryBand",
          "retentionLimitPct",
          "retentionRelease",
          "billCycle",
          "paymentDays",
          "paymentTerm",
          "priceBasis",
          "gstPct",
          "ldSummary",
          "deviationPct",
          "supportPct",
          "annuityYears",
          "maintenance",
          "feePct",
        ]) {
          if (patch[k] !== undefined && patch[k] !== c[k]) {
            before[k] = c[k] ?? null;
            after[k] = patch[k];
          }
        }
        check(Object.keys(after).length, 422, "Choose a change");
      }
      const revised = changedData(p, after);
      validate(g, revised);
    }
  }
  if (CHECKLISTS[kind])
    check(
      Array.isArray(b.ticked) &&
        CHECKLISTS[kind].every(
          (x, i) => b.ticked.includes(x) || b.ticked[i] === true,
        ),
      422,
      "Complete the checklist",
    );
  const number =
    kind + "-" + (changes.filter((d) => d.kind === kind).length + 1);
  const amendmentId = s.save("proj_amendments", {
    project_id: id,
    ordinal: changes.length + 1,
    number,
    kind,
    reason,
    before_data: JSON.stringify(before),
    after_data: JSON.stringify(after),
    status: "DRAFT",
    checklist: JSON.stringify(b.ticked || []),
  });
  if (kind === "EOT") {
    const files = b.files || [];
    check(
      Array.isArray(files) &&
        files.every((f) =>
          s.one(
            "SELECT id FROM core_record_files WHERE company_id=? AND entity_type='proj_projects' AND entity_id=? AND file_id=? AND deleted_at IS NULL",
            s.c,
            id,
            f,
          ),
        ),
      422,
      "Check extension files",
    );
    s.save("proj_eot", {
      project_id: id,
      number,
      amendment_id: amendmentId,
      asked_days: difference(before.revisedCompletion, after.revisedCompletion),
      reason,
      cause: b.cause || null,
      asked_on: today(g.deps),
      new_completion: after.revisedCompletion,
      status: "DRAFT",
      files: JSON.stringify(files),
    });
  }
  const protocol = workflow(g.deps).submit(
    actor,
    {
      projectId: id,
      docType: docTypes[kind],
      docId: amendmentId,
      docNo: id + " " + number,
      amount:
        kind === "ACTIVATE" ? p.contract.valuePaise : after.valuePaise || 0,
    },
    key,
  );
  return {
    id: amendmentId,
    number,
    status: protocol.status,
    taskId: protocol.taskId,
  };
}
function changedData(p, after) {
  const c = { ...p.contract, ...after },
    terms = structuredClone(p.terms);
  if (after.valuePaise && Array.isArray(terms["Billing basis"])) {
    const parts = terms["Billing basis"];
    let balance = c.valuePaise;
    for (const [i, r] of parts.entries()) {
      const amount =
        i === parts.length - 1
          ? balance
          : Math.round(
              (Number(r.Value) * 100 * c.valuePaise) / p.contract.valuePaise,
            );
      r.Value = (amount / 100).toFixed(2);
      balance -= amount;
    }
  }
  return { ...p, contract: c, terms };
}
export function history(g) {
  return rows(g.s, "proj_amendments", g.projectId)
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((d) => {
      const protocol = workflow(g.deps).protocol(g.actor, {
        docId: d.id,
        docType: docTypes[d.kind],
      });
      return {
        id: d.id,
        number: d.number,
        kind: d.kind,
        reason: d.reason,
        date: todayIST(d.created_at),
        before: JSON.parse(d.before_data),
        after: JSON.parse(d.after_data),
        askedBy: g.s.person(d.created_by)?.name,
        approvedBy: g.s.person(d.approved_by)?.name,
        status: d.status,
        step: protocol.waitingWith?.step,
        workflowId: protocol.instanceId,
        taskId: protocol.taskId,
        actions: protocol.canAct,
        canResubmit: protocol.canResubmit,
        canWithdraw: protocol.canWithdraw,
        remarks: protocol.history
          .filter((entry) => entry.remark)
          .map((entry) => ({ by: entry.by, note: entry.remark })),
      };
    });
}
export function contractResolvers(deps) {
  return Object.fromEntries(
    Object.entries(docTypes).map(([kind, docType]) => [
      docType,
      {
        chain: ["EOT", "MOVE"].includes(kind)
          ? "STANDARD_PROJECT_NO_MONEY"
          : "STANDARD_PROJECT",
        canView(actor, id, projectId) {
          const r = store(deps, actor).find("proj_amendments", id);
          return (
            r?.project_id === projectId &&
            r.kind === kind &&
            enabled(deps, actor.companyId) &&
            isEnabled(
              deps.db,
              "ff.proj.p1001",
              deps.config.mode,
              actor.companyId,
            ) &&
            (can(actor, "proj.project.view", { projectId }) ||
              actor.roles.some(
                (r) =>
                  r.code === "ACCMGR" &&
                  (!r.projectId || r.projectId === projectId),
              ))
          );
        },
        details(d) {
          const s = store(deps, { companyId: d.company_id }),
            a = s.find("proj_amendments", d.doc_id);
          return {
            contract: [
              a.number,
              a.reason,
              a.before_data,
              a.after_data,
              a.checklist,
              ...(kind === "ACTIVATE"
                ? [
                    JSON.stringify(rows(s, "proj_contracts", d.project_id)[0]),
                    ...rows(s, "bill_advances", d.project_id).map((r) =>
                      JSON.stringify([
                        r.reference,
                        r.received_on,
                        r.amount_paise,
                        r.balance_on,
                        r.recovered_paise,
                      ]),
                    ),
                  ]
                : []),
            ],
          };
        },
        onDecision(actor, d) {
          const s = store(deps, actor),
            a = s.find("proj_amendments", d.doc_id),
            projectId = a.project_id;
          if (a.status === d.status) return;
          const ok = d.status === "APPROVED",
            status = d.status,
            after = JSON.parse(a.after_data);
          s.save(
            "proj_amendments",
            {
              status,
              ...(ok ? { approved_by: s.me, approved_on: today(deps) } : {}),
            },
            a,
          );
          const old = rows(s, "proj_contracts", projectId)[0];
          if (kind === "EOT") {
            const e = rows(s, "proj_eot", projectId).find(
              (x) => x.amendment_id === a.id,
            );
            s.save(
              "proj_eot",
              {
                status,
                ...(ok
                  ? { granted_days: e.asked_days, granted_on: today(deps) }
                  : {}),
              },
              e,
            );
          }
          if (kind === "ACTIVATE") {
            if (ok) approveAdvances(deps, actor, s, old, a);
            s.save(
              "proj_contracts",
              {
                approval: ["REJECTED", "WITHDRAWN"].includes(status)
                  ? "DRAFT"
                  : status,
                ...(ok ? after : {}),
              },
              old,
            );
            for (const r of rows(s, "proj_records", projectId)) {
              if (r.reference === "BL-SETUP")
                s.save(
                  "proj_records",
                  {
                    state: ok
                      ? "ACTIVE"
                      : status === "SUBMITTED"
                        ? "SETUP"
                        : "DRAFT",
                  },
                  r,
                );
              if (ok && r.state === "SETUP" && r.kind === "MILESTONE")
                s.save("proj_records", { state: "ACTIVE" }, r);
            }
          } else if (ok && kind === "MOVE")
            s.save("proj_contracts", after, old);
          else if (ok) {
            const g = {
              deps,
              s,
              actor,
              projectId,
              projects: [
                s.one(
                  "SELECT * FROM proj_projects WHERE company_id=? AND code=?",
                  s.c,
                  projectId,
                ),
              ],
            };
            saveSetup(
              g,
              changedData(projectData(g), after),
              old,
              old.lifecycle,
              old.approval,
            );
          }
        },
      },
    ]),
  );
}
