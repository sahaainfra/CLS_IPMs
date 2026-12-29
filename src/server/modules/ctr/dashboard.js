import { isEnabled } from "../core/flags.js";
import {issueRows} from "./materialIssues.js";
import { nextMilestone } from "./ratingEvidence.js";
import { ctrOption,settingOf } from "./values.js";
import { monthEnd } from "./monthEnd.js";
import { runRight, remarkRight } from "./ratings.js";
import { siteRecords } from "./siteRecords.js";
import { activity, pipeline } from "./dashboardActivity.js";
import { application, documents } from "./registrationFields.js";
import { can } from "../../platform/authz/index.js";
import {
  moneyView,
  subcontractorView,
  subHomeView,
} from "../../../shared/subcontracts.js";
import { check } from "../eng/validators.js";
import { today, offset } from "../updates/store.js";
import { chooseProject, ctrScope } from "./service.js";
import { projectData } from "./home.js";
import { budgetComparison, asked } from "./budgetComparison.js";
import { listSubcontractors } from "./subcontractors.js";

import {
  dashboardFlag,
  history,
  pendingInputs,
  recentRatings,
} from "./ratings.js";
export function pace(certified, elapsed) {
  if (certified == null || elapsed == null) return "Unknown";
  return certified < elapsed - 10
    ? "Behind"
    : certified > elapsed + 10
      ? "Ahead"
      : "On track";
}
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
function progress(o, day, money) {
  const start = Date.parse(o.starts_on || o.ordered_on),
    duration = Date.parse(o.ends_on) - start;
  const elapsed =
    duration > 0
      ? Math.round(
          Math.max(0, Math.min(1, (Date.parse(day) - start) / duration)) *
            10000,
        ) / 100
      : null;
  const certified = o.value
    ? Math.round((o.billed * 10000) / o.value) / 100
    : null;
  return {
    reference: o.reference,
    revision: o.revision,
    elapsed,
    certified,
    pace: pace(certified, elapsed),
    ...(money && { value: o.value }),
  };
}
function balances(data, own, orders) {
  const items = data.items.filter((i) =>
    orders.some((o) => o.id === i.orderId),
  );
  const bills = data.bills.filter((b) => own(b) && b.state === "APPROVED");
  const papers = (kind, state = "APPROVED") =>
    data.all.filter((d) => own(d) && d.kind === kind && d.state === state);
  const measured = sum(items, "measuredPaise"),
    billed = sum(items, "billedPaise");
  const given =
    sum(orders, "advance_paid_paise") + sum(papers("ADVANCE"), "amount_paise");
  const left = sum(orders, "advance");
  const materials = papers("ACCOUNT");
  return {
    value: sum(orders, "value"),
    measured,
    billed,
    unbilled: measured - billed,
    paid: null,
    retention: sum(orders, "retention"),
    security: sum(orders, "security"),
    given,
    recovered: given - left,
    left,
    approvedNotes: sum(papers("NOTE"), "amount_paise"),
    disputedNotes: sum(
      data.all.filter(
        (d) =>
          own(d) &&
          d.kind === "NOTE" &&
          (d.state === "DISPUTED" ||
            (d.answer === "DISPUTED" &&
              ["SENT", "SUBMITTED"].includes(d.state))),
      ),
      "amount_paise",
    ),
    materialPending: sum(
      materials.filter((d) => !bills.some((b) => b.id === d.bill_id)),
      "recovery_paise",
    ),
    materialRecovered: sum(
      materials.filter((d) => bills.some((b) => b.id === d.bill_id)),
      "recovery_paise",
    ),
    payable: sum(bills, "net_paise"),
    held: sum(
      bills.filter((b) => b.hold),
      "net_paise",
    ),
  };
}
function snapshot(deps, actor, id, projectId, required) {
  const { s } = ctrScope(
    deps,
    actor,
    projectId,
    subcontractorView,
    dashboardFlag,
  );
  const record = listSubcontractors(deps, actor, { projectId }).rows.find(
    (r) => r.id === id,
  );
  if (!record) {
    check(!required, 404, "Subcontractor unavailable");
    return [];
  }
  const {
    name,
    reference,
    trades,
    tds,
    msme,
    validTo,
    hold,
    due,
    expired,
    missing,
    state,
  } = record;
  const firm = {
    id,
    name,
    reference,
    trades,
    tds,
    msme,
    validTo,
    hold,
    due,
    expired,
    missing,
    state,
    class: record.class,
  };
  const data = projectData(deps, actor, s, projectId),
    day = today(deps);
  const own = (d) => d.firm === id;
  const orders = data.running.filter(own);
  const money = can(actor, moneyView, { projectId });
  const papers = data.all.filter(own);
  const canRate =
    ctrOption(s, projectId, "ctr.opt.sub_rating") &&
    can(actor, runRight, { projectId });
  const monthly = recentRatings(history(s, projectId, id), day);
  const form = application(s, s.find("ctr_subcontractors", id));
  const expiring = documents(s, projectId, form, day)
    .filter((d) => d.status === "Due")
    .map(({ key, label, validTo }) => ({ key, label, validTo }));
  const waiting = papers.filter(
    (d) => asked.includes(d.state) || d.state === "TO_SIGN",
  );
  const queue = pipeline(data, waiting, day);
  const live = orders.map((o) => ({
    ...progress(o, day, money),
    nextMilestone: nextMilestone(s, projectId, o.id, day),
  }));
  const guarantees = orders
    .filter((o) => o.guarantee_to >= day && o.guarantee_to <= offset(day, settingOf(s,projectId,"ctr.bg_warn_days")))
    .map((o) => ({ reference: o.reference, expires: o.guarantee_to }));
  const alerts = {
    behind: live.filter((o) => o.pace === "Behind").length,
    overdue: queue.filter((d) => d.due && d.due.slice(0, 10) < day).length,
    ending: guarantees.length,
  };
  return [
    {
      projectId,
      day,
      alerts,
      firm,
      ratings: monthly,
      canRate,
      ...(canRate && { assessments: pendingInputs(s, projectId, id) }),
      canRemark: can(actor, remarkRight, { projectId }),
      site: siteRecords(s, projectId, id, day),
      rates: money
        ? (form.rates ?? []).map(
            ({ item, ratePaise, unit, validTo, trade }) => ({
              item,
              ratePaise,
              unit,
              validTo,
              trade,
            }),
          )
        : null,
      orders: live,
      pendingReturns:can(actor,"ctr.matrecon.view",{projectId}) && isEnabled(deps.db,"ff.ctr.p1712",deps.config.mode,s.c) ? orders.flatMap(o=>issueRows({s,projectId,deps,actor,day,o,firm:s.find("ctr_subcontractors",id)}).filter(l=>l.pending).map(l=>({order:o.reference,id:o.id,reference:l.reference,quantity:l.pending,unit:l.unit,due:l.due,word:l.pendingWord,late:l.late}))) : [],
      previous: money ? monthEnd(data, id, day) : null,
      balances: money ? balances(data, own, orders) : null,
      budget: can(actor, subHomeView, { projectId })
        ? budgetComparison(deps, actor, {
            projectId,
            by: "workorder",
            subcontractorId: id,
          })
        : null,
      pipeline: queue,
      expiring,
      safetyPenalties: papers.filter(
        (d) =>
          d.kind === "NOTE" &&
          ["SAFETY", "SAFETY_PENALTY"].includes(d.kindCode) &&
          d.state === "APPROVED" &&
          d.day?.slice(0, 7) === day.slice(0, 7),
      ).length,
      guarantees,
      activity: activity(s, papers, day),
    },
  ];
}
export function dashboard(deps, actor, id, { projectId = "all" }) {
  const { projects } = chooseProject(deps, actor, projectId, subcontractorView);
  const rows =
    projectId === "all"
      ? projects.flatMap((p) => snapshot(deps, actor, id, p.code, false))
      : snapshot(deps, actor, id, projectId, true);
  check(rows.length, 404, "Subcontractor unavailable");
  return { rows };
}
export function compare(deps, actor, { ids, projectId }) {
  ctrScope(deps, actor, projectId, subcontractorView, dashboardFlag);
  const list = typeof ids === "string" ? ids.split(",") : [];
  check(
    list.length >= 2 &&
      list.length <= 4 &&
      new Set(list).size === list.length &&
      list.every(Boolean),
    422,
    "Choose two to four different subcontractors",
  );
  const rows = list.map((id) => snapshot(deps, actor, id, projectId, true)[0]);
  check(
    rows[0].firm.trades.some((t) =>
      rows.every((r) => r.firm.trades.includes(t)),
    ),
    422,
    "Choose a common trade",
  );
  return { rows };
}
