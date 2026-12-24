import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { joiningOf } from "../hr/joining.js";
import { store } from "../updates/store.js";
import { stamp, recordChange } from "../hr/repository.js";

export const enabled = ({ db, config }, actor) =>
  isEnabled(db, "ff.pay.p2402", config.mode, actor.companyId);
export function withReports(deps) {
  const owner = (kind) => ({
    chain: "HR_PAY",

    canView(actor, id, projectId) {
      return (
        enabled(deps, actor) &&
        can(actor, "pay.run.view", { projectId }) &&
        !!deps.db
          .prepare(
            "SELECT 1 FROM pay_runs WHERE company_id=? AND project_id=? AND id=? AND kind=? AND deleted_at IS NULL",
          )
          .get(actor.companyId, projectId, id, kind)
      );
    },
  });

  return {
    ...deps,

    workflowResolvers: {
      ...deps.workflowResolvers,
      PAY_RUN: owner("PAY_RUN"),
      PAY_BANK_RELEASE: {
        ...owner("PAY_RUN"),
        canView(actor, id, projectId) {
          return (
            can(actor, "pay.report.bank", { projectId }) &&
            owner("PAY_RUN").canView(actor, id, projectId)
          );
        },
      },
      WAGE_RUN: owner("WAGE_RUN"),
    },
  };
}

export function provisionRun(
  deps,
  maker,
  { kind, projectId, period, lines, reviewers },
) {
  const { db } = deps,
    { companyId } = maker;
  check(
    db.isTransaction &&
      enabled(deps, maker) &&
      can(maker, "pay.payroll.create", { projectId }),
    403,
  );
  check(/^\d{4}-(0[1-9]|1[012])$/.test(period) && lines.length);
  const id = [companyId, kind, projectId, period].join(":");
  if (db.prepare("SELECT 1 FROM pay_runs WHERE id=?").get(id)) return;
  db.prepare(
    "INSERT INTO pay_runs(id,company_id,project_id,period,kind,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?)",
  ).run(id, companyId, projectId, period, kind, ...stamp(maker));
  recordChange(db, maker, "pay_runs", id);
  let amount = 0;
  for (const {
    personId,
    gross,
    deductions,
    pf,
    esi,
    other,
    days,
    lop,
    ot,
    department,
    components,
    allocation,
    mode,
  } of lines) {
    check(
      [
        gross,
        deductions,
        pf,
        esi,
        other,
        days,
        lop,
        ot,
        ...Object.values(components),
      ].every((n) => Number.isSafeInteger(n) && n >= 0) && gross >= deductions,
    );
    check(
      db
        .prepare(
          "SELECT 1 FROM hr_people WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL AND (kind='Staff')=?",
        )
        .get(companyId, projectId, personId, Number(kind === "PAY_RUN")),
    );
    check(
      (joiningOf(store(deps, maker), personId)?.state ?? "APPROVED") ===
        "APPROVED",
      409,
      "Waiting for approval",
    );
    check(
      !allocation.length ||
        allocation.reduce((s, a) => s + a.shareMilli, 0) === 1000,
    );
    for (const a of allocation)
      check(
        Number.isInteger(a.shareMilli) &&
          a.shareMilli > 0 &&
          can(maker, "pay.payroll.create", { projectId: a.projectId }) &&
          db
            .prepare(
              "SELECT 1 FROM proj_sites WHERE company_id=? AND project_id=? AND name=? AND deleted_at IS NULL",
            )
            .get(companyId, a.projectId, a.site),
      );
    const lineId = id + ":" + personId;
    db.prepare(
      `INSERT INTO pay_lines(id,company_id,run_id,person_id,gross,deductions,employer_pf,employer_esi,employer_other,payable_milli,lop_milli,ot_milli,department,components,allocation,payment_mode,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      lineId,
      companyId,
      id,
      personId,
      gross,
      deductions,
      pf,
      esi,
      other,
      days,
      lop,
      ot,
      department,
      JSON.stringify(components),
      JSON.stringify(allocation),
      mode,
      ...stamp(maker),
    );
    recordChange(db, maker, "pay_lines", lineId);
    amount += gross - deductions;
  }
  if (reviewers) {
    const service = workflow(withReports(deps));
    let step = service.submit(
      maker,
      { docType: kind, docId: id, docNo: id, projectId, amount },
      id,
    );
    for (const reviewer of reviewers)
      step = service.transition(
        reviewer,
        step.taskId,
        "act",
        { action: "approve" },
        id + ":" + reviewer.userId,
      );
  }
}
