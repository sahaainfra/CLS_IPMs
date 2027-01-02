import { fullDate } from "../../../shared/longDate.js";
import { vouchersCreate, vouchersView } from "../../../shared/finBooks.js";
import { centresView } from "../../../shared/finCentres.js";
import { guaranteesCreate, guaranteesView } from "../../../shared/finGuarantees.js";
import { settingsRight } from "../../../shared/finOptions.js";
import {
  protocolFlag as flag,
  protocolLimitKind,
  protocolView,
} from "../../../shared/finProtocol.js";
import { bankEdit } from "../../../shared/partners.js";
import { apCreate, apView } from "../../../shared/payables.js";
import { gstView } from "../../../shared/gstLedgers.js";
import { cashView, limitKind, payCreate, payRelease, payView } from "../../../shared/payments.js";
import baseline from "../../../../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
import { can } from "../../platform/authz/index.js";
import { definitionOf } from "../../platform/workflow/paperFacts.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { coolingDays } from "../mdm/partnerMaster.js";
import { registerCoverStart } from "../updates/cover.js";
import { instant, store, today } from "../updates/store.js";
import { finScope } from "./access.js";
import { waitingItems } from "./changes.js";
import { limitHistory, limitOn } from "./payLimits.js";
import { protocolLimitHistory, protocolLimitOn } from "./protocolLimits.js";
// The approval protocol of Accounts on one page: who makes, checks, approves and
// releases each money paper, and from which amount. Nothing is kept twice: the
// makers come from the rights, the steps from the approval engine, the limits
// from their dated masters. A paper whose page comes with a later prompt says so.
const own = (code) => ({
    kind: protocolLimitKind,
    key: code,
    on: protocolLimitOn,
    history: protocolLimitHistory,
  }),
  band = (key) => ({ kind: limitKind, key, on: limitOn, history: limitHistory });
/** `chain` is the chain and the kind of paper. `checks` are the steps that check,
 * the others approve. `makers` and `releasers` stand here only while the page
 * with its right is not built. */
export const documents = [
  { chain: "FIN_VOUCHER", label: "Manual journal", make: vouchersCreate, checks: ["ACCMGR"], limits: { CFO: own("FIN_VOUCHER:CFO") } },
  { chain: "FIN_AP_DIRECT", label: "Direct expense bill", make: apCreate, checks: ["HEAD", "HOHEAD"], limits: { CFO: own("FIN_AP_DIRECT:CFO") } },
  { chain: "FIN_PAYMENT", label: "Payment proposal", make: payCreate, checks: ["ACCMGR"], release: payRelease, limits: { CFO: band("BAND_CFO"), DIR: band("BAND_DIR") } },
  { chain: "FIN_IMPREST", label: "Imprest replenishment", makers: ["SACC"], checks: ["PM"], releasers: ["ACC"] },
  { chain: "FIN_CLIENT_CREDIT", label: "Credit note to a client", makers: ["BILLMGR"], checks: ["ACCMGR"], limits: { CFO: own("FIN_CLIENT_CREDIT:CFO") } },
  { chain: "FIN_WRITE_OFF", label: "Write-off", makers: ["ACCMGR"], checks: ["CFO"] },
  { chain: "FIN_REVENUE", label: "Revenue and cost value reconciliation", makers: ["PCMGR"], checks: ["ACCMGR"] },
  { chain: "FIN_PERIOD_CLOSE", label: "Closing of a period", makers: ["ACCMGR"], checks: [] },
  { chain: "FIN_PERIOD_REOPEN", label: "Opening a closed period again", makers: ["ACCMGR"], checks: ["CFO"] },
  { chain: "MDM_PARTNER_CHANGE", label: "Change of a bank account", make: bankEdit, checks: ["FIN"], cooling: true },
  { chain: "FIN_BANK_LETTER", label: "Drawing power statement and bank letters", make: guaranteesCreate, checks: [] },
  { chain: "FIN_GUARANTEE_MONEY", label: "Margin money, commission and EMD", make: guaranteesCreate, checks: ["ACCMGR"] },
];
/** Every kind of paper of Accounts that a stand-in may take, with the right that
 * opens it. */
const papers = {
  FIN_VOUCHER: vouchersView,
  FIN_AP_BILL: apView,
  FIN_AP_DIRECT: apView,
  FIN_PAYMENT: payView,
  FIN_CASH_EXCEPTION: cashView,
  FIN_CENTRE_TRANSFER: centresView,
  FIN_GUARANTEE_MONEY: guaranteesView,
  FIN_BANK_LETTER: guaranteesView,
  FIN_GST_ITC: gstView,
};
// The report families of Accounts with their own sign-off block.
const reportFamilies = {
  finance: "Reports of Accounts",
  finmaster: "Reports of the finance set-up",
  hobudget: "Budget of the head office",
};
// The last day in India of a stand-in, whose end is the first moment after it.
const lastDay = (endsAt) =>
  new Date(Date.parse(endsAt) - 1 + 330 * 60000).toISOString().slice(0, 10);
/** Who holds each role today, with the project of the assignment. */
export const holdersOf = (s) =>
  Map.groupBy(
    s.all(
      `SELECT a.role_code role,a.project_id project,u.id,u.name,u.designation FROM iam_assignments a JOIN iam_users u ON u.id=a.user_id AND u.company_id=a.company_id
       WHERE a.company_id=? AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND (a.expires_on IS NULL OR a.expires_on>=?) ORDER BY u.name,a.project_id`,
      s.c,
      today(s.deps),
    ),
    (r) => r.role,
  );
export const designations = (s) =>
  Object.fromEntries(
    s
      .all("SELECT id,designation FROM iam_roles WHERE deleted_at IS NULL")
      .map((r) => [r.id, r.designation]),
  );
export const rolesWith = (right) => baseline[right] ?? [];
// The makers of a chain, for the page and for the matrix of duties.
export const makersOf = (d) => d.makers ?? rolesWith(d.make);
// Two heads may check a direct bill, by the place that it is for.
const placeWords = { HEAD: "For a bill of a project", HOHEAD: "For a bill of the head office" };
function versionsOf(s, d, on) {
  const starts = new Map();
  for (const limit of Object.values(d.limits ?? {}))
    for (const h of limit.history(s, limit.key)) starts.set(h.from, true);
  const all = [...starts.keys()].sort(),
    past = all.filter((x) => x <= on);
  return {
    version: past.length ? { no: past.length, from: past.at(-1) } : null,
    next: all.find((x) => x > on) ?? null,
  };
}
export function definitions(deps, a, q = {}) {
  const s = finScope(deps, a, protocolView, flag),
    on = q.on || today(deps);
  check(date(on), 422, "Check the date");
  const holders = holdersOf(s),
    names = designations(s),
    role = (code) => ({
      role: code,
      label: names[code] ?? code,
      names: [...new Set((holders.get(code) ?? []).map((h) => h.name))],
    }),
    waiting = new Map(
      [protocolLimitKind, limitKind].flatMap((kind) =>
        waitingItems(s, kind).map((w) => [
          kind + " " + w.key,
          { reference: w.reference, changeId: w.changeId, amountPaise: w.after.amountPaise, from: w.after.effectiveFrom },
        ]),
      ),
    ),
    propose = can(a, "fin.change.create") && can(a, settingsRight),
    signoffs = s.all(
      "SELECT * FROM core_signoff_chains WHERE (company_id IS NULL OR company_id=?) AND deleted_at IS NULL ORDER BY company_id IS NOT NULL,id",
      s.c,
    );
  return {
    on,
    canPropose: propose,
    standIns: standIns(s),
    documents: documents.map((d) => {
      const chain = definitionOf(s, d.chain),
        steps = (chain?.steps ?? []).map((x) => {
          const limit = d.limits?.[x.code],
            history = limit?.history(s, limit.key) ?? [];
          return {
            code: x.code,
            ...role(x.role),
            kind: d.checks.includes(x.code) ? "CHECK" : "APPROVE",
            when: placeWords[x.code] ?? null,
            limit: limit
              ? {
                  kind: limit.kind,
                  key: limit.key,
                  abovePaise: limit.on(s, limit.key, on),
                  history,
                  waiting: waiting.get(limit.kind + " " + limit.key) ?? null,
                }
              : null,
          };
        });
      return {
        code: d.chain,
        label: d.label,
        inUse: !!deps.workflowResolvers?.[d.chain],
        codeAsked: !!deps.workflowResolvers?.[d.chain]?.stepUp,
        steps,
        stepsVersion: chain?.revision ?? null,
        ...versionsOf(s, d, on),
        makers: makersOf(d).map(role),
        releasers: (d.releasers ?? (d.release ? rolesWith(d.release) : [])).map(role),
        coolingDays: d.cooling ? coolingDays(s) : null,
      };
    }),
    reports: Object.entries(reportFamilies).flatMap(([key, label]) => {
      const r = signoffs.findLast((x) => x.report_key === key);
      return r
        ? [
            {
              key,
              label,
              generatedBy: [r.generated_by_role, r.alternate_role].filter(Boolean).map(role),
              approvedBy: role(r.approved_by_role),
              authorisedBy: role(r.authorised_by_role),
            },
          ]
        : [];
    }),
  };
}
// ---------- stand-ins ----------
const current = `g.company_id=? AND g.doc_type IN (SELECT value FROM json_each(?)) AND g.starts_at<=? AND g.ends_at>? AND g.deleted_at IS NULL`;
/** Who stands in for whom on the papers of Accounts now. */
function standIns(s) {
  const now = instant(s.deps),
    rows = s.all(
      `SELECT DISTINCT u.name holder,v.name cover,g.role,g.place,g.ends_at FROM wf_delegations g JOIN iam_users u ON u.id=g.user_id JOIN iam_users v ON v.id=g.delegate_id
       WHERE ${current} ORDER BY g.ends_at,u.name,g.place`,
      s.c,
      JSON.stringify(Object.keys(papers)),
      now,
      now,
    );
  return rows.map((r) => ({
    holder: r.holder,
    cover: r.cover,
    role: r.role,
    project: r.place,
    until: lastDay(r.ends_at),
  }));
}
// Leave with a cover (Step 4): the cover also takes the papers of Accounts that
// come during the leave, in the project of the leave, for the days of the leave,
// where the person may open that kind of paper.
registerCoverStart((deps, a, row, { startsAt, endsAt }) => {
  if (!isEnabled(deps.db, flag, deps.config.mode, a.companyId)) return;
  const s = store(deps, a),
    p = row.project_id,
    place = { projectId: p },
    away = s.person(row.person),
    cover = s.person(row.substitute),
    holds = (u, role) =>
      u.roles.some((r) => r.code === role && (r.projectId === null || r.projectId === p));
  if (!cover || !away || !can(cover, "workflow.protocol.act", place)) return;
  for (const [type, view] of Object.entries(papers)) {
    if (!can(cover, view, place)) continue;
    const roles = new Set(
      (definitionOf(s, type)?.steps ?? []).flatMap((x) => x.role.split(",")),
    );
    for (const role of roles)
      if (holds(away, role) && !holds(cover, role))
        s.save("wf_delegations", {
          cover_id: row.id,
          role,
          user_id: away.userId,
          delegate_id: cover.userId,
          place: p,
          doc_type: type,
          starts_at: startsAt,
          ends_at: endsAt,
        });
  }
});
/** Adds to each step who stands in for whom, and until which day. */
const tellStandIns = (deps) => (a, d, result) => {
  const s = store(deps, a),
    rows = s.all(
      `SELECT g.*,u.name holder,v.name cover FROM wf_delegations g JOIN iam_users u ON u.id=g.user_id JOIN iam_users v ON v.id=g.delegate_id
       WHERE g.company_id=? AND (g.doc_type IS NULL OR g.doc_type=?) AND (g.instance_id IS NULL OR g.instance_id=?) AND (g.place IS NULL OR g.place=?)`,
      s.c,
      d.doc_type,
      d.id,
      d.project_id,
    );
  if (!rows.length) return;
  const now = instant(deps),
    at = (g, role, when) =>
      role.split(",").includes(g.role) && g.starts_at <= when && g.ends_at > when,
    ownRole = (id, role) =>
      !!s.person(id)?.roles.some(
        (r) => role.split(",").includes(r.code) && (r.projectId === null || r.projectId === d.project_id),
      );
  for (const step of result.steps) {
    if (["WAITING", "PENDING"].includes(step.state)) {
      const g = rows.find((x) => !x.deleted_at && at(x, step.role, now) && step.names?.includes(x.cover));
      if (g)
        step.words =
          g.cover + " stands in for " + g.holder + " until " + fullDate(lastDay(g.ends_at));
    } else if (step.state === "APPROVED") {
      const { userId } =
          result.history.find((h) => h.seq === step.seq && h.at === step.at && h.by === step.by) ?? {},
        g = rows.find((x) => x.delegate_id === userId && at(x, step.role, step.at));
      if (g && !ownRole(userId, step.role)) step.words = "In place of " + g.holder;
    }
  }
};
/** Gives the papers of Accounts the stand-ins on their steps. */
export const withStandIns = (deps, resolvers) =>
  Object.fromEntries(
    Object.entries(resolvers).map(([type, resolver]) => [
      type,
      Object.hasOwn(papers, type)
        ? {
            ...resolver,
            enrich(a, d, result) {
              resolver.enrich?.(a, d, result);
              tellStandIns(deps)(a, d, result);
            },
          }
        : resolver,
    ]),
  );
