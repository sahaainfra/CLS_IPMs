import "./events.js";
import { emit, on } from "../../platform/events/index.js";
import {
  registerPath,
  registerRight,
  registrationFlag,
} from "../../../shared/registration.js";
import {
  subcontractorView,
  subcontractorStates,
} from "../../../shared/subcontracts.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { onHold } from "../proc/vendors.js";
import {
  bankAccounts,
  statutoryOf,
  takeRegistration,
} from "../mdm/partnerMaster.js";
import { atomic, store, today, offset } from "../updates/store.js";
import {
  application,
  documents,
  firms,
  requests,
  persist,
  openRequest,
  statusOn,
  writeForm,
} from "./registrationFields.js";
import { settingOf } from "./values.js";
import { ctrScope } from "./service.js";
export function validUntil(day, months) {
  const d = new Date(day);
  d.setUTCMonth(d.getUTCMonth() + months, 1);
  const next = new Date(d);
  next.setUTCMonth(next.getUTCMonth() + 1, 0);
  d.setUTCDate(Math.min(new Date(day).getUTCDate(), next.getUTCDate()));
  return d.toISOString().slice(0, 10);
}
// What the register alone holds a payment for, each with its code.
export function holdList(s, r, day) {
  const vendor = s.find("mdm_catalog", r.partner_id),
    bank = onHold(s, vendor);
  const reasons = [];
  if (r.source === "NEW" && !r.approved_on) return reasons;
  if (bank)
    reasons.push({
      code: "BANK_CHANGE",
      words:
        "Bank change not checked (Step 6, needs a second check" +
        (bank.includes(" by ") ? ", " + bank.split(" by ")[1] : "") +
        ")",
    });
  if (r.labour_licence_to && r.labour_licence_to < day)
    reasons.push({ code: "LICENCE", words: "Labour licence expired" });
  if (r.compensation_policy_to && r.compensation_policy_to < day)
    reasons.push({ code: "INSURANCE", words: "Insurance expired" });
  return reasons;
}
export const holdReasons = (s, r, day) =>
  holdList(s, r, day)
    .map((x) => x.words)
    .join(" · ");
export function eligibility(s, r, p, day, kind, amount = 0) {
  const meta = JSON.parse(r.categories);
  if (r.state !== "APPROVED")
    return "Registration: " + subcontractorStates[r.state];
  if (meta.validTo && meta.validTo < day) return "Registration expired";
  if (!JSON.parse(r.projects).includes(p)) return "Project not approved";
  if (kind === "payment") return holdReasons(s, r, day);
  const limit = settingOf(s, p, "ctr.sub.class_limits")[meta.class];
  if (limit && amount > limit) return "Above class " + meta.class + " limit";
  return "";
}
// Why a live order may not be amended. A blacklisted firm gets no amendment. Any
// other firm that could not get an order now keeps its dates, terms and
// reductions, and gets nothing more: no item, quantity, rate or value.
export function amendmentStop(s, r, p, day, change = null) {
  if (r.state === "BLACKLISTED")
    return "Registration: " + subcontractorStates[r.state];
  if (!change) return "";
  const raises =
    change.changePaise > 0 ||
    change.lines.some(
      (l) =>
        !l.before ||
        l.quantityMilli > l.before.quantityMilli ||
        l.ratePaise > l.before.ratePaise,
    );
  return raises ? eligibility(s, r, p, day, "amendment", change.after) : "";
}
export function selection(deps, a, id, q) {
  const { s, projectId: p } = ctrScope(
      deps,
      a,
      q.projectId,
      subcontractorView,
      registrationFlag,
    ),
    r = s.find(firms, id);
  check(
    r && JSON.parse(r.projects).includes(p),
    403,
    "Project access required",
  );
  const amount = Number(q.amountPaise ?? 0);
  check(
    ["comparison", "order", "amendment", "payment"].includes(q.kind) &&
      Number.isSafeInteger(amount) &&
      amount >= 0,
  );
  const reason = eligibility(s, r, p, today(deps), q.kind, amount);
  check(!reason, 422, reason);
  const f = application(s, r);
  check(
    !q.trade || f.approvedTrades?.includes(q.trade),
    422,
    "Trade not approved",
  );
  return {
    id,
    reference: r.reference,
    word: "Ready to send",
    rates: q.kind === "comparison" ? f.rates : undefined,
  };
}
on("ctr.subcontractor.hold_changed", (event, actor, deps) => {
  const s = store(deps, actor);
  for (const role of ["QS", "ACCMGR"]) {
    const user = s.role(role, event.projectId);
    if (!user) continue;
    const key = "ctr:hold:" + event.id + ":" + event.projectId + ":" + role;
    for (const item of s.all(
      "SELECT id FROM ui_work_items WHERE company_id=? AND id LIKE ? AND completed_at IS NULL",
      s.c,
      key + ":%",
    ))
      s.finish(item.id);
    if (event.hold)
      s.assign(
        key + ":" + event.version,
        user.id,
        event.projectId,
        "ctr",
        event.docNo + " · Payment on hold",
        event.hold,
        today(deps),
        registerPath + "/" + event.id,
        subcontractorView,
      );
  }
});
export function reviewFirm(g, r) {
  const { s, deps } = g,
    day = today(deps),
    meta = JSON.parse(r.categories);
  if (!["APPROVED", "EXPIRED", "BLACKLISTED", "ON_HOLD"].includes(r.state))
    return;
  const f = application(s, r),
    hold = holdReasons(s, r, day),
    p = r.project_id;
  const expiry = Object.fromEntries(
    documents(s, p, f, day)
      .filter((d) => d.validTo)
      .map((d) => [d.key, d.status]),
  );
  const expired =
    statusOn(day, meta.validTo) === "Expired" && r.state === "APPROVED";
  if (
    (meta.hold || "") !== hold ||
    JSON.stringify(meta.expiry) !== JSON.stringify(expiry) ||
    expired
  ) {
    persist(
      g,
      firms,
      {
        categories: JSON.stringify({ ...meta, hold, expiry }),
        ...(expired && { state: "EXPIRED" }),
      },
      r,
    );
    if ((meta.hold || "") !== hold)
      for (const projectId of f.projects)
        emit(deps, g.actor, "ctr.subcontractor.hold_changed", {
          projectId,
          id: r.id,
          docNo: r.reference,
          hold,
          version: r.version + 1,
        });
  }
  if (
    ["APPROVED", "EXPIRED"].includes(r.state) &&
    meta.validTo &&
    meta.validTo <= offset(day, 30) &&
    !openRequest(s, r.id)
  ) {
    const maker = s.role("PROCIC", p);
    if (!maker) return;
    const key = persist(
      { ...g, actor: s.person(maker.id), s: store(deps, s.person(maker.id)) },
      requests,
      {
        subcontractor_id: r.id,
        project_id: p,
        kind: "RENEWAL",
        proposal: writeForm(s, f),
        prior_id: meta.requestId,
      },
    );
    s.assign(
      key,
      maker.id,
      p,
      "ctr",
      "Renew " + r.reference,
      f.name,
      meta.validTo,
      registerPath + "/" + r.id + "/edit",
      registerRight,
    );
  }
}
// A firm that was registered before the partner master kept these numbers.
function catchUp(g, row) {
  const { s } = g,
    partner = s.find("mdm_catalog", row.partner_id);
  if (
    row.state !== "DRAFT" &&
    partner?.state === "APPROVED" &&
    !statutoryOf(partner).pan &&
    !bankAccounts(s, partner.code).length
  )
    try {
      takeRegistration(g.deps, g.actor, {
        partnerId: partner.id,
        reference: row.reference,
        day: row.approved_on ?? today(g.deps),
        form: application(s, row),
      });
    } catch (e) {
      // Another partner has the same number. A person has to look at the two.
      if (e.status !== 422) throw e;
      console.warn(row.reference + ": " + e.message);
    }
  reviewFirm(g, row);
}
const reviewed = new WeakMap();
export function scheduledRegistrations(deps) {
  const { db } = deps,
    day = today(deps);
  if (reviewed.get(db) === day) return;
  atomic(db, () => {
    for (const { company_id: companyId } of db
      .prepare(
        "SELECT DISTINCT company_id FROM ctr_subcontractors WHERE deleted_at IS NULL",
      )
      .all()) {
      if (!isEnabled(db, registrationFlag, deps.config.mode, companyId))
        continue;
      const actor = { companyId, userId: "system:registration" },
        s = store(deps, actor);
      for (const row of s.all(
        "SELECT * FROM ctr_subcontractors WHERE company_id=? AND deleted_at IS NULL",
        companyId,
      ))
        catchUp({ s, actor, deps }, row);
    }
  });
  reviewed.set(db, day);
}
