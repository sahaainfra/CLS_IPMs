import { isEnabled } from "../core/flags.js";
import { can } from "../../platform/authz/index.js";
import { store } from "../updates/store.js";
import { check } from "../eng/validators.js";
import { authorize } from "./index.js";
import { requireApproved, waitingApproval } from "../hr/joining.js";

export function linkedPeople(deps, a) {
  const s = store(deps, a);
  return s
    .all(
      `SELECT h.code,h.name,h.project_id FROM iam_users u JOIN hr_people h ON h.company_id=u.company_id
 WHERE u.company_id=? AND u.id=? AND u.deleted_at IS NULL AND h.deleted_at IS NULL
 AND (u.staff_id=h.id OR (u.staff_id IS NULL AND EXISTS(
 SELECT 1 FROM hr_punch_profiles f WHERE f.company_id=h.company_id AND f.project_id=h.project_id AND f.person_code=h.code AND f.user_id=u.id AND f.deleted_at IS NULL)))`,
      s.c,
      s.me,
    )
    .filter((h) => can(a, "ui.home.view", { projectId: h.project_id }));
}
export function myPayslips(deps, a, project, id) {
  authorize(deps, a, "ui.home.view");
  const s = store(deps, a),
    people = linkedPeople(deps, a).filter(
      (p) => !project || project === "all" || project === p.project_id,
    );
  check(people.length, 403, "No linked employee in this project");
  if (id)
    for (const p of people) requireApproved(s, p.project_id, p.code);
  const rows = people
    .filter((p) => !waitingApproval(s, p.project_id, p.code))
    .flatMap((p) =>
      s
        .all(
          `SELECT r.*,EXISTS(SELECT 1 FROM pay_documents t JOIN core_posting_queue q ON q.company_id=t.company_id AND q.doc_id=t.id
 WHERE t.company_id=r.company_id AND t.kind='posting' AND t.source_id=r.id AND t.state='APPROVED' AND t.deleted_at IS NULL AND q.deleted_at IS NULL AND q.state='PICKED' AND q.journal_id IS NOT NULL) AS paid
 FROM pay_documents r WHERE r.company_id=? AND r.project_id=? AND r.state='APPROVED' AND r.kind IN ('runs','wage-runs') AND r.deleted_at IS NULL AND (? IS NULL OR r.id=?)`,
          s.c,
          p.project_id,
          id || null,
          id || null,
        )
        .flatMap((r) => {
          const d = JSON.parse(r.details);
          if ((d.employee || d.worker) !== p.code) return [];
          return [
            {
              id: r.id,
              number: r.doc_no,
              month: r.effective_on.slice(0, 7),
              project: p.project_id,
              name: p.name,
              code: p.code,
              netPaise: r.amount_paise,
              deductionsPaise: d.deductionsPaise,
              grossPaise: r.amount_paise + d.deductionsPaise,
              paid: !!r.paid,
            },
          ];
        }),
    )
    .sort((x, y) => y.month.localeCompare(x.month));
  if (id) {
    check(rows.length === 1, 403, "Payslip unavailable");
    return rows[0];
  }
  const months = new Map();
  for (const row of rows) {
    const group = months.get(row.month) || {
      month: row.month,
      netPaise: 0,
      paid: true,
      ids: [],
    };
    group.netPaise += row.netPaise;
    group.paid = group.paid && row.paid;
    group.ids.push(row.id);
    months.set(row.month, group);
  }
  return {
    months: [...months.values()],
    rows,
    languages: isEnabled(
      deps.db,
      "ff.pay.pack59",
      deps.config.mode,
      a.companyId,
    )
      ? ["en", "hi", "te"]
      : ["en", "hi"],
  };
}
