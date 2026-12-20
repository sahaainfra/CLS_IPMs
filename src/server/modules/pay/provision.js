import { putItem } from "../ui/items.js";
import { authorize, payView } from "./index.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { issueNumber } from "../core/numbering/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { stamp, recordChange } from "../hr/repository.js";
import { transaction } from "../../platform/db/index.js";

const steps = {
  checking: "Check",
  attendance: "Attendance",
  "needs approval": "Approve",
  paid: "Paid",
  "fix needed": "Check",
  calculate: "Calculate",
};
// Internal import of historical demo records. Payment cannot be asserted through the HTTP API.
export function provisionPeriod(deps, actor, period, reviewers) {
  const { db, config } = deps;
  check(
    config.demo && ["development", "test"].includes(config.mode),
    403,
    "Demo disabled",
  );
  const {
    projectId,
    month,
    payrollPaise,
    attendanceGaps,
    missingAccounts,
    statutoryPaise,
    statutoryDue,
    costs,
    items,
  } = period;
  authorize(deps, actor, "pay.payroll.create", projectId);
  const company = actor.companyId;
  const id = [company, projectId, month].join(":");
  const count = (n) => Number.isSafeInteger(n) && n >= 0;
  function insert() {
    check(
      date(month + "-01") &&
        date(statutoryDue) &&
        [payrollPaise, attendanceGaps, missingAccounts, statutoryPaise].every(
          count,
        ),
      422,
      "Invalid payroll period",
    );
    check(
      db
        .prepare(
          "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
        )
        .get(company, projectId),
      404,
      "Project unavailable",
    );
    if (
      db
        .prepare(
          "INSERT INTO pay_periods(id,company_id,project_id,period_month,payroll_paise,attendance_gaps,missing_accounts,statutory_paise,statutory_due,wages_paise,staff_paise,contributions_paise,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        )
        .run(
          id,
          company,
          projectId,
          month,
          payrollPaise,
          attendanceGaps,
          missingAccounts,
          statutoryPaise,
          statutoryDue,
          ...(costs ?? [null, null, null]),
          ...stamp(actor),
        ).changes
    )
      recordChange(db, actor, "pay_periods", id);
    if (costs) {
      check(
        costs.length === 3 &&
          costs.every(count) &&
          costs.reduce((sum, n) => sum + n, 0) === payrollPaise,
      );
      const old = db
        .prepare("SELECT * FROM pay_periods WHERE company_id=? AND id=?")
        .get(company, id);
      if (old.wages_paise == null) {
        db.prepare(
          "UPDATE pay_periods SET wages_paise=?,staff_paise=?,contributions_paise=?,version=version+1 WHERE company_id=? AND id=?",
        ).run(...costs, company, id);
        recordChange(db, actor, "pay_periods", id, old);
      }
    }
    // Each source task is unique to its pay item.
    for (const {
      kind,
      title,
      reference,
      owner,
      state,
      due,
      headcount = null,
      amountPaise = null,
      hoursMilli = null,
    } of items) {
      const code = [projectId, month, kind].join("-");
      const itemId = company + ":" + code;
      if (state !== "paid" && state !== "needs approval")
        putItem(db, owner, {
          id: "pay:" + itemId,
          project: projectId,
          module: "pay",
          kind: "task",
          title,
          detail: reference,
          due,
          permission: payView,
          link:
            "/pay/home?" +
            new URLSearchParams({
              project: projectId,
              id: itemId,
              tab: "record",
            }),
        });
      if (
        db
          .prepare("SELECT 1 FROM pay_items WHERE company_id=? AND code=?")
          .get(company, code)
      )
        continue;
      check(
        owner.companyId === company && can(owner, payView, { projectId }),
        403,
        "Invalid payroll owner",
      );
      check(
        valid(title) &&
          valid(reference) &&
          date(due) &&
          Object.hasOwn(steps, state) &&
          {
            wages: ["checking", "paid"],
            salary: ["attendance"],
            overtime: ["needs approval"],
            cash: ["fix needed"],
            statutory: ["calculate"],
          }[kind]?.includes(state) &&
          (kind !== "statutory" ||
            (amountPaise === statutoryPaise && due === statutoryDue)) &&
          (kind !== "cash" || headcount === missingAccounts) &&
          (kind !== "overtime" || hoursMilli > 0) &&
          [amountPaise, headcount, hoursMilli].every(
            (v) => v === null || count(v),
          ),
        422,
        "Invalid payroll item",
      );
      const number = issueNumber(db, {
        companyId: company,
        projectId,
        actor,
        series: "PAY",
        requestKey: itemId,
      });
      const initial = state === "paid" ? "checking" : state;
      db.prepare(
        `INSERT INTO pay_items(id,company_id,period_id,code,number,kind,title,reference,headcount,hours_milli,amount_paise,state,step,due_on,owner_id,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        itemId,
        company,
        id,
        code,
        number,
        kind,
        title,
        reference,
        headcount,
        hoursMilli,
        amountPaise,
        initial,
        steps[initial],
        due,
        owner.userId,
        ...stamp(actor),
      );
      recordChange(db, actor, "pay_items", itemId);
      if (state !== "paid" && state !== "needs approval") continue;
      const service = workflow(deps);
      let flow = service.submit(
        actor,
        {
          docType: kind === "overtime" ? "PAY_OVERTIME" : "HR_PAYROLL",
          docId: itemId,
          projectId,
          docNo: number + " · " + title,
          amount: amountPaise ?? 0,
        },
        itemId + "-submit",
      );
      if (state === "paid") {
        for (const reviewer of reviewers)
          flow = service.transition(
            reviewer,
            flow.taskId,
            "act",
            { action: "approve" },
            itemId + "-" + reviewer.userId,
          );
        check(flow.status === "APPROVED", 409, "Awaiting payroll approval");
        const before = db
          .prepare("SELECT * FROM pay_items WHERE id=?")
          .get(itemId);
        db.prepare(
          "UPDATE pay_items SET state='paid',step='Paid',updated_at=?,updated_by=?,version=version+1 WHERE id=?",
        ).run(new Date().toISOString(), actor.userId, itemId);
        recordChange(db, actor, "pay_items", itemId, before);
      }
    }
  }
  return db.isTransaction ? insert() : transaction(db, insert);
}
