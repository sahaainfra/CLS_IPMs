import {
  centresCreate,
  centresFlag,
  centresView,
  monthDays,
  transferEvent,
  transferKinds,
  transferType,
} from "../../../../shared/finCentres.js";
import { can } from "../../../platform/authz/index.js";
import { defineEvent, emit } from "../../../platform/events/index.js";
import { workflow } from "../../../platform/workflow/service.js";
import { isEnabled } from "../../core/flags.js";
import { ensureSeries, issueNumber } from "../../core/numbering/index.js";
import { check, valid } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { checkWork } from "../../inv/grns.js";
import { budgetInForce } from "../../proc/service.js";
import { atomic, instant, store, today } from "../../updates/store.js";
import { balanceOf } from "../journals.js";
import { centreScope } from "./access.js";
import { centreAccounts } from "./places.js";
// A cost that belongs to another project: a machine that was moved, or people
// who worked for the other project in a month. The paper takes the cost off one
// project and puts it on the other one, through the clearing between projects.
defineEvent(transferEvent, {
  module: "fin",
  money: true,
  fields: ["projectId", "docType", "docId", "docNo", "amountPaise", "postingDate"],
});
const table = "fin_centre_transfers";
const text = (v, word, min, max) => {
  const t = typeof v === "string" ? v.trim() : "";
  check(t.length >= min && t.length <= max, 422, word);
  return t;
};
const codes = (s) =>
  s.all(
    "SELECT c.code,c.name FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id LEFT JOIN fin_cost_heads p ON p.id=h.parent_id WHERE c.company_id=? AND c.state='ACTIVE' AND coalesce(h.cost_class,p.cost_class,'')<>'HEAD_OFFICE' AND c.deleted_at IS NULL ORDER BY c.code",
    s.c,
  );
function read(g, b) {
  const { s, projects } = g,
    mine = (code) => {
      check(
        projects.some((p) => p.code === code),
        valid(code) ? 403 : 422,
        valid(code) ? "Project access denied" : "Choose both projects",
      );
      return code;
    },
    from = mine(b?.projectId),
    to = mine(b.toProjectId);
  check(from !== to, 422, "Choose two different projects");
  check(Object.hasOwn(transferKinds, b.kind ?? ""), 422, "Choose what was moved");
  check(
    typeof b.month === "string" &&
      date(b.month + "-01") &&
      b.month <= today(g.deps).slice(0, 7),
    422,
    "Choose the month",
  );
  check(
    Number.isSafeInteger(b.amountPaise) && b.amountPaise > 0,
    422,
    "Enter the amount",
  );
  check(
    codes(s).some((c) => c.code === b.costCode),
    422,
    "Choose the cost code",
  );
  const machine =
    b.kind === "MACHINE" ? s.find("plant_machines", String(b.machineId ?? "")) : null;
  check(
    b.kind !== "MACHINE" ||
      (machine && [from, to].includes(machine.project_id)),
    422,
    "Choose a machine of one of the two projects",
  );
  const work = (projectId, code) => {
    const found = checkWork({ ...g, projectId }, code);
    check(found, 422, "Choose the work on both projects");
    return found;
  };
  return {
    kind: b.kind,
    project_id: from,
    to_project_id: to,
    month: b.month,
    machine_id: machine?.id ?? null,
    person:
      b.kind === "STAFF" ? text(b.person, "Say who worked there", 3, 120) : null,
    wbs_code: work(from, b.wbsCode),
    to_wbs_code: work(to, b.toWbsCode),
    cost_code: b.costCode,
    amount_paise: b.amountPaise,
    reason: text(b.reason, "Give the reason in 10 letters or more", 10, 500),
  };
}
const send = (g, t, key) =>
  workflow(g.deps).submit(
    g.actor,
    {
      projectId: t.project_id,
      docType: transferType,
      docNo: t.number,
      docId: t.id,
      amount: t.amount_paise,
    },
    key,
  );
export function createTransfer(deps, a, b, key) {
  const g = centreScope(deps, a, centresCreate),
    { s } = g;
  return atomic(deps.db, () => {
    const fields = read(g, b);
    ensureSeries(deps.db, {
      companyId: s.c,
      series: "IPT",
      format: "{PREFIX}/{YY}/{SEQ:4}",
      reset: "YEARLY",
      createPermission: centresCreate,
    });
    const number = issueNumber(deps.db, {
        companyId: s.c,
        series: "IPT",
        projectId: fields.project_id,
        actor: a,
        requestKey: key,
        at: new Date(instant(deps)),
      }),
      id = s.save(table, { ...fields, number });
    send(g, s.find(table, id), key + ":send");
    return row(s, s.find(table, id));
  });
}
export function changeTransfer(deps, a, id, b, key) {
  const g = centreScope(deps, a, centresCreate),
    { s } = g,
    t = s.find(table, String(id));
  check(t, 404, "Transfer not found");
  check(t.created_by === a.userId, 403, "Only the maker can change it");
  check(t.state === "RETURNED", 409, "The transfer is with the approvers");
  check(b?.version === t.version, 409, "Record changed");
  return atomic(deps.db, () => {
    s.save(table, read(g, { ...b, projectId: t.project_id }), t);
    const instance = s.one(
      "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      transferType,
      t.id,
    );
    workflow(deps).transition(a, instance.id, "resubmit", {}, key + ":send");
    return row(s, s.find(table, t.id));
  });
}
const row = (s, t) => ({
  id: t.id,
  version: t.version,
  number: t.number,
  kind: t.kind,
  state: t.state,
  from: t.project_id,
  to: t.to_project_id,
  month: t.month,
  machineId: t.machine_id,
  what:
    t.kind === "MACHINE"
      ? ((m) => m && m.name + " " + m.site_tag)(
          s.find("plant_machines", t.machine_id),
        )
      : t.person,
  wbsCode: t.wbs_code,
  toWbsCode: t.to_wbs_code,
  costCode: t.cost_code,
  amountPaise: t.amount_paise,
  reason: t.reason,
  maker: s.find("iam_users", t.created_by)?.name ?? null,
  mine: t.created_by === s.me,
  journal:
    s.one(
      "SELECT j.number FROM fin_journals j WHERE j.company_id=? AND j.source_type=? AND j.source_id=? AND j.kind<>'REVERSAL' ORDER BY j.number DESC LIMIT 1",
      s.c,
      transferType,
      t.id,
    )?.number ?? null,
});
/** The clearing between the projects at the end of a month. It is zero for the
 * company, or something reached only one of two projects. The close of a month
 * asks here (ERP-185). */
export function clearing(s, day) {
  const { clearing: account } = centreAccounts(s),
    paise = balanceOf(s, account, { to: day });
  return { day, account, paise, clear: paise === 0 };
}
export function listTransfers(deps, a, q = {}) {
  const g = centreScope(deps, a),
    { s } = g,
    seen = new Set(g.projects.map((p) => p.code)),
    asked = q.projectId && q.projectId !== "all" ? q.projectId : null,
    now = today(deps),
    month = q.month ?? now.slice(0, 7);
  check(!asked || seen.has(asked), 403, "Project access denied");
  check(
    typeof month === "string" && date(month + "-01"),
    422,
    "Choose the month",
  );
  const last = monthDays(month)[1],
    maker = g.projects.filter((p) =>
      can(a, centresCreate, { projectId: p.code }),
    ),
    all = s.one(
      "SELECT count(*) n FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    ).n;
  return {
    month,
    // The company as a whole: for a person who sees every project of it.
    clearing: seen.size === all ? clearing(s, last < now ? last : now) : null,
    canCreate: maker.length > 1,
    rows: s
      .all(
        `SELECT * FROM ${table} WHERE company_id=?1 AND deleted_at IS NULL AND (project_id IN (SELECT value FROM json_each(?2)) OR to_project_id IN (SELECT value FROM json_each(?2)))
         ORDER BY month DESC,number DESC LIMIT 200`,
        s.c,
        JSON.stringify(asked ? [asked] : [...seen]),
      )
      .map((t) => row(s, t)),
  };
}
/** What the form offers, for the projects where the person may move a cost. */
export function transferChoices(deps, a) {
  const g = centreScope(deps, a, centresCreate),
    { s } = g;
  return {
    projects: g.projects.map((p) => ({
      code: p.code,
      name: p.name,
      works: [
        ...new Set(
          budgetInForce({ ...g, projectId: p.code }).lines.map((l) => l.wbs_code),
        ),
      ].sort(),
      machines: s
        .all(
          "SELECT id,name||' '||site_tag name FROM plant_machines WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY site_tag",
          s.c,
          p.code,
        )
        .map(({ id, name }) => ({ id, name })),
    })),
    costCodes: codes(s),
  };
}
export const centreResolvers = (deps) => ({
  [transferType]: {
    chain: transferType,
    // It is a paper of both projects.
    places(d) {
      const t = store(deps, { companyId: d.company_id }).find(table, d.doc_id);
      return [t.project_id, t.to_project_id];
    },
    canView(a, id) {
      const t = store(deps, a).find(table, id);
      return (
        !!t &&
        isEnabled(deps.db, centresFlag, deps.config.mode, a.companyId) &&
        [t.project_id, t.to_project_id].some((projectId) =>
          can(a, centresView, { projectId }),
        )
      );
    },
    resubmitAmount: (a, d) => store(deps, a).find(table, d.doc_id).amount_paise,
    beforeAction(a, d, _task, action) {
      const t = store(deps, a).find(table, d.doc_id);
      check(
        action !== "approve" || t.created_by !== a.userId,
        403,
        "The maker cannot approve",
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        t = row(s, s.find(table, d.doc_id));
      return {
        transfer: [t.what, t.from + " → " + t.to, t.month, t.costCode, t.reason],
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        t = s.find(table, d.doc_id);
      if (d.status === t.state) return;
      check(
        d.status !== "APPROVED" || t.amount_paise === d.amount,
        409,
        "The amount changed",
      );
      s.save(table, { state: d.status }, t);
      if (d.status !== "APPROVED") return;
      const last = monthDays(t.month)[1],
        now = today(deps);
      emit(deps, a, transferEvent, {
        projectId: t.project_id,
        docType: transferType,
        docId: t.id,
        docNo: t.number,
        amountPaise: t.amount_paise,
        postingDate: last < now ? last : now,
        wbsCode: t.wbs_code,
        costCode: t.cost_code,
        taxSplit: {},
      });
    },
  },
});
