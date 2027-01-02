import {
  alertOption,
  bcaFlag,
  bcaPath,
  bcaView,
  levelOption,
  releaseCreate,
  releaseType,
} from "../../../shared/budgetActual.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { sendPaper as sendToApproval } from "../site/papers.js";
import { current, documents } from "../bud/service.js";
import { availability, onCost, registerRelease } from "../bud/ledger.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { onAccrual } from "./accruals.js";
import { bcaScope } from "./budgetActual.js";
import { optionValue } from "./options.js";
// The alert of a budget line. The moment an order, a receipt, a bill or an
// accrual stands on a line, its cost code, work and item are compared with the
// budget in force. The Project Manager hears of each level once, and of the full
// budget the Director too. Above the budget the gate of Step 12
// stops the next commitment until a revision is in force, or until the Project
// Director has approved the reason of the Project Manager for that line.
const alerts = "fin_budget_alerts",
  releases = "fin_budget_releases";
const on = (deps, a) => isEnabled(deps.db, bcaFlag, deps.config.mode, a.companyId);
/** The levels of the alert, the highest first. */
export const levelsOf = (s, projectId) => {
  const v = optionValue(s, levelOption, { projectId });
  return [v.overBp, v.warnBp, v.watchBp];
};
const link = (x, more = {}) =>
  bcaPath +
  "?" +
  new URLSearchParams({ project: x.project_id, q: "alerts", ...more });
// The person of a role who may open the page, or nobody.
function hearer(g, role) {
  const who = g.s.role(role, g.projectId);
  return who && can(g.s.person(who.id), bcaView, { projectId: g.projectId })
    ? who
    : null;
}
function tell(g, alert, role, title) {
  const who = hearer(g, role);
  if (!who) return;
  g.s.assign(
    "budget-alert-" + role + "-" + alert.id,
    who.id,
    g.projectId,
    "fin",
    title,
    alert.cause_no,
    today(g.deps),
    link(alert, { id: alert.id }),
    bcaView,
  );
}
/** A budget line as it stands: the cost ledger of Step 12, and the accruals of the
 * run that are in the books and on no order. An accrual names no item. */
function lineNow(g, place) {
  const line = availability(g, place);
  if (place.item) return line;
  const accrued = g.s.one(
    `SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) n FROM fin_accruals x JOIN fin_journals j ON j.id=x.journal_id JOIN fin_journal_lines l ON l.journal_id=j.id JOIN fin_accounts a ON a.id=l.account_id
     WHERE x.company_id=? AND x.kind<>'SPREAD' AND x.commitment_id IS NULL AND x.deleted_at IS NULL AND a.kind='EXPENSE' AND l.profit_centre=? AND l.wbs_code=? AND l.cost_code=?
     AND NOT EXISTS(SELECT 1 FROM fin_journals r WHERE r.reverses_id=j.id)`,
    g.s.c,
    g.projectId,
    place.wbsCode,
    place.costCode,
  ).n;
  return {
    ...line,
    actual: line.actual + accrued,
    used: line.used + accrued,
    balance: line.balance - accrued,
  };
}
export function watch(g, { wbsCode, costCode, item, docNo }) {
  if (!on(g.deps, g.actor)) return null;
  const { s, projectId } = g;
  if (!optionValue(s, alertOption, { projectId }).on) return null;
  const line = lineNow(g, { wbsCode, costCode, item });
  // A cost without a line in the budget has its own word on the page; an alert
  // needs a budget to compare with.
  if (!line.found || !line.budget || line.used <= 0) return null;
  const usedBp = Math.floor((line.used * 10000) / line.budget),
    level = levelsOf(s, projectId).find((bp) => usedBp >= bp);
  if (!level) return null;
  const before = s.one(
    `SELECT max(level_bp) n FROM ${alerts} WHERE company_id=? AND budget_id=? AND wbs_code=? AND cost_code=? AND item=? AND deleted_at IS NULL`,
    s.c,
    line.budgetId,
    wbsCode,
    costCode,
    item ?? "",
  ).n;
  if (before != null && before >= level) return null;
  const id = s.save(alerts, {
      project_id: projectId,
      budget_id: line.budgetId,
      wbs_code: wbsCode,
      cost_code: costCode,
      item: item ?? "",
      level_bp: level,
      budget_paise: line.budget,
      committed_paise: line.committed,
      actual_paise: line.actual,
      cause_no: docNo,
      cause_on: instant(g.deps),
      told_to: hearer(g, "PM")?.id ?? null,
    }),
    alert = s.find(alerts, id),
    title =
      "Budget line " +
      wbsCode +
      (item ? " " + item : "") +
      " at " +
      percent(usedBp) +
      " %";
  // The higher level takes the place of the one before in the work list.
  for (const old of s.all(
    `SELECT id FROM ${alerts} WHERE company_id=? AND budget_id=? AND wbs_code=? AND cost_code=? AND item=? AND level_bp<? AND deleted_at IS NULL`,
    s.c,
    line.budgetId,
    wbsCode,
    costCode,
    item ?? "",
    level,
  ))
    s.finish("budget-alert-PM-" + old.id);
  tell(g, alert, "PM", title);
  // At the full budget the owner finds it in the work of the morning too.
  if (level === levelsOf(s, projectId)[0]) tell(g, alert, "DIR", title);
  return id;
}
const percent = (bp) => String(bp / 100);
onCost((g, place) => watch(g, place));
onAccrual((g, place) => watch(g, place));
const approvedFor = (s, x) =>
  s.all(
    `SELECT * FROM ${releases} WHERE company_id=? AND budget_id=? AND wbs_code=? AND cost_code=? AND item=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY updated_at`,
    s.c,
    x.budgetId,
    x.wbsCode,
    x.costCode ?? "",
    x.item ?? "",
  );
// A release counts for its own line under the budget that it was asked for. A new
// revision in force has the line again, so the releases of the older one end.
registerRelease((g, x) => {
  if (!x.budgetId || !on(g.deps, g.actor)) return { paise: 0, milli: 0, number: null };
  const rows = approvedFor(g.s, x);
  return {
    paise: rows.reduce((n, r) => n + r.amount_paise, 0),
    milli: rows.reduce((n, r) => n + r.quantity_milli, 0),
    number: rows.at(-1)?.number ?? null,
  };
});
const nameOf = (s, id) =>
  id
    ? (s.one("SELECT name FROM iam_users WHERE company_id=? AND id=?", s.c, id)
        ?.name ?? null)
    : null;
function releaseRow(g, r) {
  return {
    id: r.id,
    number: r.number,
    state: r.state,
    amountPaise: r.amount_paise,
    quantityMilli: r.quantity_milli,
    reason: r.reason,
    askedBy: nameOf(g.s, r.created_by),
    askedOn: r.created_at,
    mine: r.created_by === g.s.me,
    version: r.version,
    waitingWith: workflow(g.deps).waitingNames(g.actor, releaseType, r.id),
  };
}
function alertRow(g, r) {
  const { s } = g,
    budget = s.find("bud_documents", r.budget_id),
    now = lineNow(g, {
      wbsCode: r.wbs_code,
      costCode: r.cost_code,
      item: r.item || null,
    }),
    asked = s.all(
      `SELECT * FROM ${releases} WHERE company_id=? AND alert_id=? AND deleted_at IS NULL ORDER BY number`,
      s.c,
      r.id,
    ),
    open = documents(g, "BUDGET").find((d) => d.state === "SUBMITTED"),
    inForce = current(g)?.id === r.budget_id;
  return {
    id: r.id,
    version: r.version,
    project: r.project_id,
    wbs: r.wbs_code,
    costCode: r.cost_code,
    item: r.item || null,
    levelBp: r.level_bp,
    budgetPaise: r.budget_paise,
    committedPaise: r.committed_paise,
    actualPaise: r.actual_paise,
    usedPaise: r.committed_paise + r.actual_paise,
    usedBp: Math.round(
      ((r.committed_paise + r.actual_paise) * 10000) / r.budget_paise,
    ),
    overPaise: Math.max(
      0,
      r.committed_paise + r.actual_paise - r.budget_paise,
    ),
    budget: { reference: budget.reference, revision: budget.revision },
    // What the line has now, by the budget in force.
    now: {
      budgetPaise: now.budget,
      usedPaise: now.used,
      balancePaise: now.balance,
      unit: null,
    },
    inForce,
    cause: r.cause_no,
    at: r.cause_on,
    toldTo: nameOf(s, r.told_to),
    seenBy: nameOf(s, r.seen_by),
    seenAt: r.seen_at,
    waiting:
      inForce && open
        ? {
            reference: open.reference,
            revision: open.revision,
            names: workflow(g.deps).waitingNames(
              g.actor,
              "BUD_BUDGET",
              open.id,
            ),
          }
        : null,
    releases: asked.map((x) => releaseRow(g, x)),
    done: asked.some((x) => x.state === "APPROVED")
      ? "RELEASED"
      : asked.some((x) => ["SUBMITTED", "RETURNED"].includes(x.state))
        ? "ASKED"
        : !inForce
          ? "REVISED"
          : r.seen_at
            ? "SEEN"
            : "OPEN",
    director: s.role("PD", r.project_id, g.s.me)?.name ?? null,
    can: {
      see: !r.seen_at && r.told_to === g.s.me,
      ask:
        inForce &&
        r.level_bp === levelsOf(s, r.project_id)[0] &&
        can(g.actor, releaseCreate, { projectId: r.project_id }) &&
        !asked.some((x) => ["SUBMITTED", "RETURNED"].includes(x.state)),
    },
  };
}
/** GET /fin/budget-alerts: every alert, who saw it and what was done. */
export function listAlerts(deps, a, q = {}) {
  const g = bcaScope(deps, a, q.project),
    rows = g.s.all(
      `SELECT * FROM ${alerts} WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY cause_on DESC,level_bp DESC,wbs_code`,
      g.s.c,
      g.projectId,
    );
  return {
    project: g.projectId,
    projects: g.projects,
    on: optionValue(g.s, alertOption, { projectId: g.projectId }).on,
    levels: levelsOf(g.s, g.projectId),
    rows: rows.map((r) => alertRow(g, r)),
  };
}
function alertOf(deps, a, id, right = bcaView) {
  const r = store(deps, a).find(alerts, String(id));
  check(r, 404, "Alert unavailable");
  return { g: bcaScope(deps, a, r.project_id, right), r };
}
export function readAlert(deps, a, id) {
  const { g, r } = alertOf(deps, a, id);
  return alertRow(g, r);
}
/** POST /fin/budget-alerts/:id/seen: by the person who was told. */
export function seeAlert(deps, a, id) {
  return atomic(deps.db, () => {
    const { g, r } = alertOf(deps, a, id);
    check(r.told_to === a.userId, 403, "The Project Manager sees this alert");
    if (!r.seen_at)
      g.s.save(alerts, { seen_by: a.userId, seen_at: instant(deps) }, r);
    g.s.finish("budget-alert-PM-" + r.id);
    return alertRow(g, g.s.find(alerts, r.id));
  });
}
function readAsk(b) {
  const reason = typeof b?.reason === "string" ? b.reason.trim() : "";
  check(
    Number.isSafeInteger(b?.amountPaise) && b.amountPaise > 0,
    422,
    "Check the amount",
  );
  check(
    b.quantityMilli === undefined ||
      (Number.isSafeInteger(b.quantityMilli) && b.quantityMilli >= 0),
    422,
    "Check the quantity",
  );
  check(
    reason.length >= 10 && reason.length <= 500,
    422,
    "Give the reason in 10 letters or more",
  );
  return {
    amount_paise: b.amountPaise,
    quantity_milli: b.quantityMilli ?? 0,
    reason,
  };
}
/** POST /fin/budget-alerts/:id/release: the reason of the Project Manager, for the
 * approval of the Project Director. */
export function askRelease(deps, a, id, b, key) {
  return atomic(deps.db, () => {
    const { g, r } = alertOf(deps, a, id, releaseCreate),
      { s } = g,
      fields = readAsk(b),
      back = s.one(
        `SELECT * FROM ${releases} WHERE company_id=? AND alert_id=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL`,
        s.c,
        r.id,
      );
    check(
      current(g)?.id === r.budget_id,
      409,
      "A newer budget is in force for this line",
    );
    check(
      r.level_bp === levelsOf(s, r.project_id)[0],
      409,
      "The line is within its budget",
    );
    check(
      back?.state !== "SUBMITTED",
      409,
      "The Project Director has a request for this line already",
    );
    if (back) {
      check(
        back.created_by === a.userId,
        403,
        "Only the person who asked can change it",
      );
      s.save(releases, fields, back);
      sendToApproval(
        g,
        { type: releaseType, id: back.id, number: back.number, amount: fields.amount_paise },
        key,
      );
      return alertRow(g, r);
    }
    ensureSeries(deps.db, {
      companyId: s.c,
      series: "OBR",
      format: "{PREFIX}-{SEQ:4}",
      reset: "NEVER",
      createPermission: releaseCreate,
    });
    const number = issueNumber(deps.db, {
        companyId: s.c,
        series: "OBR",
        projectId: r.project_id,
        actor: a,
        requestKey: key,
        at: new Date(instant(deps)),
      }),
      made = s.save(releases, {
        project_id: r.project_id,
        number,
        alert_id: r.id,
        budget_id: r.budget_id,
        wbs_code: r.wbs_code,
        cost_code: r.cost_code,
        item: r.item,
        ...fields,
      });
    sendToApproval(
      g,
      { type: releaseType, id: made, number, amount: fields.amount_paise },
      key,
    );
    g.s.finish("budget-alert-PM-" + r.id);
    return alertRow(g, s.find(alerts, r.id));
  });
}
export const releaseResolvers = (deps) => ({
  [releaseType]: {
    chain: releaseType,
    canView(a, id, projectId) {
      const r = store(deps, a).find(releases, id);
      return (
        !!r &&
        r.project_id === projectId &&
        on(deps, a) &&
        can(a, bcaView, { projectId })
      );
    },
    beforeAction(a, d, _task, action) {
      const s = store(deps, a),
        r = s.find(releases, d.doc_id);
      if (action !== "approve") return;
      check(r.created_by !== a.userId, 403, "The maker cannot approve");
      check(
        current({ s, actor: a, deps, projectId: r.project_id })?.id ===
          r.budget_id,
        409,
        "A newer budget is in force for this line",
      );
    },
    resubmitAmount: (a, d) => store(deps, a).find(releases, d.doc_id).amount_paise,
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find(releases, d.doc_id);
      return {
        line: [
          [r.wbs_code, r.cost_code, r.item].filter(Boolean).join(" · "),
          r.reason,
        ],
      };
    },
    card(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find(releases, d.doc_id);
      return {
        vendor: [r.wbs_code, r.item].filter(Boolean).join(" · "),
        note: r.reason,
        link: link(r, { id: r.alert_id }),
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find(releases, d.doc_id);
      if (r.state === d.status) return;
      check(
        d.status !== "APPROVED" || r.amount_paise === d.amount,
        409,
        "The amount changed",
      );
      s.save(releases, { state: d.status }, r);
    },
  },
});
