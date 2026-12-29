import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  ageingFlag as flag,
  ageingView,
  bands,
  reductionsPath,
  reductionStates,
  reductionType,
  storesReport,
} from "../../../shared/stores.js";
import { cash } from "../../../shared/rupees.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { cardScope } from "../proc/cards.js";
import { atomic, offset, store, today } from "../updates/store.js";
import { agedStock, monthly } from "./ageing.js";
import { protocolOf } from "./issueRead.js";
import { share, stockOf } from "./posting.js";
import { bookedOn, reducedOf } from "./reductionBook.js";
import { chooseProject, invScope, nextNumber } from "./service.js";
import { holds } from "./transferRead.js";
// The monthly value reduction: one paper for each project, made by the ERP on
// the last day of the month. It changes no figure until Finance's last approval,
// and it never touches the stock, which stays at cost.
const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM inv_value_reduction_lines WHERE company_id=? AND reduction_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
const worth = (lines) => lines.reduce((n, l) => n + l.amount_paise, 0);
const maker = (companyId, projectId) => ({
  companyId,
  userId: "scheduler",
  name: "CLS Infra ERP",
  designation: "Month-end run",
  // Only for the right to put a paper of Stores on its way.
  roles: [{ code: "SK", projectId }],
});
const proposal = (g) =>
  agedStock(g)
    .filter((r) => r.proposedPaise > 0)
    .map((r, position) => ({
      position,
      store_id: r.storeId,
      item_id: r.itemId,
      unit: r.unit,
      quantity_milli: r.quantityMilli,
      band: r.band,
      days: r.days,
      cost_paise: r.costPaise,
      before_paise: r.reducedPaise,
      amount_paise: r.proposedPaise,
      rate: Math.round(r.rate * 100),
      floor: Math.round(r.floor * 100),
    }));
const saveLines = (g, id, lines) => {
  for (const l of lines)
    g.s.save("inv_value_reduction_lines", {
      project_id: g.projectId,
      reduction_id: id,
      ...l,
    });
};
// The paper of one project and month, or null when nothing is slow.
export function makeReduction(deps, companyId, projectId) {
  const actor = maker(companyId, projectId),
    s = store(deps, actor),
    g = { deps, actor, s, projectId },
    day = today(deps),
    month = day.slice(0, 7);
  return atomic(deps.db, () => {
    // One for a month, also when it was rejected.
    if (
      s.one(
        "SELECT 1 FROM inv_value_reductions WHERE company_id=? AND project_id=? AND month=? AND deleted_at IS NULL",
        s.c,
        projectId,
        month,
      )
    )
      return null;
    const lines = proposal(g);
    if (!lines.length) return null;
    const amount = worth(lines),
      key = ["VRD", projectId, month].join("-"),
      reference = nextNumber(g, "VRD", key),
      id = s.save("inv_value_reductions", {
        project_id: projectId,
        reference,
        month,
        made_on: day,
        amount_paise: amount,
      });
    saveLines(g, id, lines);
    workflow(deps).submit(
      actor,
      {
        docType: reductionType,
        docId: id,
        docNo: reference,
        projectId,
        amount,
      },
      key + ":submit",
    );
    return id;
  });
}
export function monthEnd(deps, companyId) {
  if (!isEnabled(deps.db, flag, deps.config.mode, companyId)) return;
  if (!offset(today(deps), 1).endsWith("-01")) return;
  for (const { code } of store(deps, { companyId }).all(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    companyId,
  ))
    makeReduction(deps, companyId, code);
}
function reductionScope(deps, actor, id) {
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor),
    d = valid(id) && s.find("inv_value_reductions", id);
  check(d, 404, "Value reduction unavailable");
  return { g: invScope(deps, actor, d.project_id, ageingView, flag), d };
}
// A paper that came back is counted again from the stock of today, by the store.
export function reviseReduction(deps, actor, id, key) {
  const { g, d } = reductionScope(deps, actor, id);
  check(
    holds(actor, "SK", g.projectId),
    403,
    "The Storekeeper checks the stock and sends it again",
  );
  check(
    d.state === "RETURNED",
    409,
    "Only a paper that came back is sent again",
  );
  return atomic(deps.db, () => {
    const by = maker(actor.companyId, g.projectId),
      own = { ...g, actor: by, s: store(deps, by) },
      lines = proposal(own);
    for (const l of linesOf(g.s, d.id))
      g.s.save(
        "inv_value_reduction_lines",
        { deleted_at: new Date((deps.clock ?? Date.now)()).toISOString() },
        l,
      );
    saveLines(g, d.id, lines);
    g.s.save(
      "inv_value_reductions",
      {
        amount_paise: worth(lines),
        ...(lines.length && { state: "SUBMITTED" }),
      },
      d,
    );
    workflow(deps).transition(
      by,
      instanceOf(g.s, d.id),
      lines.length ? "resubmit" : "withdraw",
      {},
      key,
    );
    return oneReduction(deps, actor, d.id);
  });
}
const instanceOf = (s, id) =>
  s.one(
    "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    s.c,
    reductionType,
    id,
  )?.id;
// ---------- posting ----------
function postReduction(deps, actor, d) {
  const s = store(deps, actor),
    g = { deps, actor, s, projectId: d.project_id },
    day = today(deps),
    booked = [];
  for (const l of linesOf(s, d.id)) {
    const cell = stockOf(s, l.store_id, l.item_id),
      have = Math.min(cell?.quantity_milli ?? 0, l.quantity_milli),
      // Stock that left since then takes its part of the reduction with it.
      part = have ? share(l.amount_paise, have, l.quantity_milli) : 0,
      cost = cell?.value_paise ?? 0,
      paise = Math.min(
        part,
        monthly(cost, reducedOf(s, l.store_id, l.item_id), 100, l.floor / 100),
      );
    s.save("inv_value_reduction_lines", { posted_paise: paise }, l);
    if (paise) booked.push(bookedOn(g, l.item_id, l.id, paise));
  }
  const amountPaise = booked.reduce((n, l) => n + l.amountPaise, 0);
  s.save("inv_value_reductions", { state: "APPROVED", posted_on: day }, d);
  if (!amountPaise) return;
  queuePosting(deps, actor, {
    eventId: emit(deps, actor, "inv.value_reduction.posted", {
      projectId: d.project_id,
      docNo: d.reference,
      docId: d.id,
      month: d.month,
      amountPaise,
      lines: booked,
    }),
    module: "inv",
    eventName: "inv.value_reduction.posted",
    docType: reductionType,
    docId: d.id,
    docNo: d.reference,
    projectId: d.project_id,
    amountPaise,
    postingDate: day,
  });
}
const linkTo = (d) =>
  reductionsPath +
  "?" +
  new URLSearchParams({ project: d.project_id, id: d.id });
export const reductionResolver = (deps) => ({
  chain: reductionType,
  resubmitAmount: (actor, d) =>
    store(deps, actor).find("inv_value_reductions", d.doc_id).amount_paise ||
    undefined,
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_value_reductions", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    // The CFO decides from one lakh, without the Stores pages.
    (a.userId === "scheduler" ||
      can(a, ageingView, { projectId }) ||
      holds(a, "CFO", projectId)),
  card(d) {
    const { s } = cardScope(deps, d),
      r = s.find("inv_value_reductions", d.doc_id),
      n = linesOf(s, r.id).length;
    return {
      vendor: `${n} item${n === 1 ? "" : "s"}, ${r.month}`,
      amountPaise: r.amount_paise,
      note: "Value reduction of slow and non-moving stock",
      link: linkTo(r),
    };
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id });
    return {
      reduction: linesOf(s, d.doc_id).map((l) => [
        s.find("mdm_items", l.item_id).name,
        cash(l.amount_paise),
      ]),
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      r = s.find("inv_value_reductions", d.doc_id);
    if (r.state === d.status) return;
    if (d.status === "APPROVED") postReduction(deps, actor, r);
    else s.save("inv_value_reductions", { state: d.status }, r);
  },
});
// ---------- reading ----------
export function oneReduction(deps, actor, id) {
  const { g, d } = reductionScope(deps, actor, id),
    { s } = g,
    values = can(actor, storesReport, { projectId: g.projectId }),
    seen = (v) => (values ? v : null),
    lines = linesOf(s, d.id);
  return {
    ...head(g, d),
    canSendAgain: d.state === "RETURNED" && holds(actor, "SK", g.projectId),
    finance:
      d.state !== "APPROVED"
        ? null
        : s.one(
              "SELECT 1 FROM fin_journals WHERE company_id=? AND source_type=? AND source_id=?",
              s.c,
              reductionType,
              d.id,
            )
          ? "In the books"
          : "Waiting for Finance posting rules (Step 23)",
    // "1.00 % a month on cost, not below 10 %", once for each rule in use.
    rules: [
      ...new Map(
        lines.map((l) => [
          [l.band, l.rate, l.floor].join(),
          { band: bands[l.band], rate: l.rate / 100, floor: l.floor / 100 },
        ]),
      ).values(),
    ],
    lines: lines.map((l) => ({
      id: l.id,
      item: s.find("mdm_items", l.item_id).name,
      store: s.find("inv_stores", l.store_id).name,
      unit: l.unit,
      quantityMilli: l.quantity_milli,
      band: l.band,
      bandLabel: bands[l.band],
      days: l.days,
      rate: l.rate / 100,
      costPaise: seen(l.cost_paise),
      beforePaise: seen(l.before_paise),
      amountPaise: seen(l.posted_paise ?? l.amount_paise),
      afterPaise: seen(
        l.cost_paise - l.before_paise - (l.posted_paise ?? l.amount_paise),
      ),
    })),
  };
}
const head = (g, d) => ({
  id: d.id,
  reference: d.reference,
  project: d.project_id,
  month: d.month,
  madeOn: d.made_on,
  state: d.state,
  label: reductionStates[d.state],
  postedOn: d.posted_on,
  amountPaise: can(g.actor, storesReport, { projectId: d.project_id })
    ? d.posted_on
      ? linesOf(g.s, d.id).reduce((n, l) => n + (l.posted_paise ?? 0), 0)
      : d.amount_paise
    : null,
  waitingWith: protocolOf(g, reductionType, d.id)?.waitingWith?.names ?? [],
});
export function listReductions(deps, actor, { projectId = "all", month } = {}) {
  const { projects } = chooseProject(deps, actor, projectId, ageingView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Stores access denied");
  check(!month || /^\d{4}-\d{2}$/.test(month), 422, "Choose a month");
  return {
    projects,
    rows: chosen.flatMap(({ code }) => {
      const g = invScope(deps, actor, code, ageingView, flag);
      return g.s
        .all(
          "SELECT * FROM inv_value_reductions WHERE company_id=? AND project_id=? AND (? IS NULL OR month=?) AND deleted_at IS NULL ORDER BY month DESC,reference DESC LIMIT 120",
          g.s.c,
          code,
          month ?? null,
          month ?? null,
        )
        .map((d) => ({ ...head(g, d), items: linesOf(g.s, d.id).length }));
    }),
  };
}
