import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { revisions } from "../../platform/revisions/index.js";
import { register, snapshot } from "../../platform/revisions/repository.js";
import { workOrderView, moneyView } from "../../../shared/subcontracts.js";
import { isEnabled } from "../core/flags.js";
import { instant, today, store } from "../updates/store.js";
import { check } from "../eng/validators.js";
import { note } from "../proc/workRfqs.js";
import { chainContext } from "./service.js";
import { hindrancesOf } from "./hindranceDays.js";
import { ctrOption } from "./values.js";
import { orders, orderScope } from "./workOrders.js";
import { ready, applyChange, closing, amendStop } from "./applyChange.js";
import {
  changeType,
  changeTable,
  changeFlag,
  amendRight,
  closeRight,
  baseOrder,
  options,
  prepare,
  differences,
  checkMeasurement,
} from "./changeLines.js";
import { submitOrder } from "./workApproval.js";
import { reviseLine } from "./workRevision.js";

const enabled = (d, a) =>
  isEnabled(d.db, changeFlag, d.config.mode, a.companyId);
const may = (g, k) => can(g.actor, k, { projectId: g.projectId });
const right = (kind) => (kind === "AMEND" ? amendRight : closeRight);
export function scope(d, a, id, permission = workOrderView) {
  const g = orderScope(d, a, id, permission);
  check(enabled(d, a), 404, "Work order amendments disabled");
  check(
    may(g, moneyView) && may(g, workOrderView),
    403,
    "Commercial access required",
  );
  return g;
}
const rows = (g) =>
  g.s.all(
    "SELECT * FROM ctr_wo_revisions WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY rev_no DESC",
    g.s.c,
    g.o.id,
  );
const pending = (rs) =>
  rs.find((r) => ["DRAFT", "RETURNED", "SUBMITTED"].includes(r.state));
const found = (deps, a, id) => {
  const s = store(deps, a),
    r = s.find(changeTable, id),
    o = s.find(orders, r?.work_order_id || id);
  return { s, r, o };
};
function capture(o, data) {
  return {
    projectId: o.project_id,
    amount: data.amountPaise,
    summary: {
      docNo: o.reference,
      terms: data.terms,
      endsOn: data.endsOn,
      pv: data.pv,
    },
    lines: data.items.map((l) => ({
      lineKey: l.id,
      description: l.description,
      quantityMilli: l.quantityMilli,
      ratePaise: l.ratePaise,
      amount: l.amountPaise,
      variationId: l.variationId ?? null,
    })),
  };
}
export function owner(deps) {
  const view = (a, id) => {
    const { o } = found(deps, a, id);
    return (
      !!o &&
      enabled(deps, a) &&
      [workOrderView, moneyView].every((k) =>
        can(a, k, { projectId: o.project_id }),
      )
    );
  };
  return {
    reasons: [
      "QTY_CHANGE",
      "RATE_CHANGE",
      "NEW_ITEM",
      "TERMS_CHANGE",
      "DATE_CHANGE",
      "OTHER",
    ],
    canViewType: (a) => enabled(deps, a) && can(a, workOrderView),
    canView: view,
    canRevise: (a, id) => {
      const { o, r } = found(deps, a, id);
      return (
        !!r && view(a, id) && can(a, right(r.kind), { projectId: o.project_id })
      );
    },
    snapshot(a, id) {
      const { r, o } = found(deps, a, id);
      return capture(
        o,
        r ? JSON.parse(r.data).after : baseOrder(scope(deps, a, id)),
      );
    },
  };
}
const record = (g, r) =>
  g.s.one(
    "SELECT * FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=? AND deleted_at IS NULL",
    g.s.c,
    changeType,
    r.id,
  );
export function amend(deps, a, id, b, key, kind = "AMEND", rev = null) {
  const g = scope(deps, a, id, right(kind)),
    { o, projectId, s } = g;
  check(
    ["APPROVED", "ISSUED"].includes(o.state),
    409,
    "Choose a live work order",
  );
  const all = rows(g),
    open = pending(all);
  if (rev != null) {
    check(
      open?.rev_no === +rev && open.kind === kind && open.created_by === s.me,
      403,
      "Only the maker can edit this revision",
    );
    check(
      ["DRAFT", "RETURNED"].includes(open.state) && open.version === b.version,
      409,
      "Refresh the revision",
    );
  } else check(!open, 409, "Another revision is open");
  if (kind !== "AMEND") closing(g, kind);
  else {
    const stop = amendStop(g);
    check(!stop, 422, stop);
  }
  const reason = note(b.reason);
  check(reason.length >= 10, 422, "Give a reason of at least ten characters");
  const old = rev != null ? JSON.parse(open.data) : null;
  const data = {
    ...prepare(g, kind === "AMEND" ? b : { reason }, old, kind),
    parent: o.revision,
  };
  const delta = differences(g, data, true);
  if (kind === "AMEND") {
    const stop = amendStop(g, { ...delta, after: data.after.amountPaise });
    check(!stop, 422, stop);
  }
  if (kind === "AMEND") data.gates = delta.lines.map((l) => l.gate);
  const reasonType =
    open?.reason_type ||
    (kind !== "AMEND"
      ? "OTHER"
      : delta.lines.some((l) => l.extra)
        ? "NEW_ITEM"
        : delta.terms.length
          ? "TERMS_CHANGE"
          : delta.lines.some((l) => l.before?.ratePaise !== l.ratePaise)
            ? "RATE_CHANGE"
            : delta.lines.some((l) => l.changeMilli)
              ? "QTY_CHANGE"
              : "DATE_CHANGE");
  check(
    !old || open.state !== "RETURNED" || delta.route === open.route,
    409,
    "Withdraw the returned revision to change its approval chain",
  );
  const fields = {
    kind,
    route: delta.route,
    reason_type: reasonType,
    reason,
    data: JSON.stringify(data),
    change_paise: delta.changePaise,
  };
  const svc = revisions(deps);
  let n;
  if (old) {
    n = open.rev_no;
    s.save(changeTable, fields, open);
    svc.edit(a, record(g, open).id, { reason, reasonType }, key + "-edit");
  } else {
    const book = register(deps.db, a, instant(deps));
    if (!book.list(changeType, id).length)
      book.capture(
        null,
        {
          entity_type: changeType,
          entity_key: id,
          record_id: id,
          project_id: projectId,
          rev_no: 0,
          reason_type: "OTHER",
          reason: "Baseline",
          status: "APPROVED_IN_FORCE",
          approved_at: o.approved_on || o.created_at,
          created_by: o.created_by,
        },
        snapshot(owner(deps), a, id, projectId),
      );
    n = (all[0]?.rev_no || 0) + 1;
    const recordId = s.save(changeTable, {
      ...fields,
      project_id: projectId,
      work_order_id: id,
      rev_no: n,
    });
    svc.openRevision(
      a,
      {
        entityType: changeType,
        entityKey: id,
        recordId,
        projectId,
        reasonType,
        reason,
      },
      key + "-open",
    );
  }
  if (kind !== "AMEND") return submitChange(deps, a, id, key);
  return compareChange(deps, a, id, n);
}
export function submitChange(deps, a, id, key) {
  const o = store(deps, a).find(orders, id);
  if (!o || !["APPROVED", "ISSUED"].includes(o.state))
    return submitOrder(deps, a, id, key);
  const g = scope(deps, a, id),
    r = pending(rows(g));
  check(r, 409, "Start an amendment first");
  check(
    r.created_by === a.userId && may(g, right(r.kind)),
    403,
    "Only the maker can submit",
  );
  ready(g, r);
  revisions(deps).submit(a, record(g, r).id, key + "-submit");
  return compareChange(deps, a, id, r.rev_no);
}
export function revisionList(deps, a, id) {
  const g = scope(deps, a, id),
    { s, o, projectId: p } = g,
    rs = rows(g);
  const free = ["APPROVED", "ISSUED"].includes(o.state) && !pending(rs);
  const last = rs.at(-1),
    amendStopped = amendStop(g);
  const revisionsList = rs.map((r) => {
    const c = record(g, r);
    const h = c?.workflow_instance_id
      ? workflow(deps).protocol(a, { docType: changeType, docId: r.id })
      : null;
    return {
      id: r.id,
      revision: r.rev_no,
      kind: r.kind,
      reason: r.reason,
      state: r.state,
      difference: r.change_paise,
      approvedBy:
        h?.history
          .filter((e) => e.action === "approve" && e.cycle === h.cycle)
          .map((e) => e.by) || [],
      waitingWith: h?.waitingWith?.names || [],
    };
  });
  const baseline = last ? JSON.parse(last.data).before : null;
  revisionsList.push({
    revision: 0,
    kind: "BASELINE",
    reason: "Original order",
    state: o.revision ? "SUPERSEDED" : "APPROVED",
    difference: 0,
    amountPaise: baseline?.amountPaise ?? o.amount_paise,
  });
  const hindrance = ctrOption(s, p, "ctr.opt.hindrance_days");
  const register = hindrance
    ? hindrancesOf(s, p, o.subcontractor_id, today(deps), o.id)
    : null;
  const evidence = register?.rows.some((h) => !h.caused)
    ? { days: register.otherMilli / 1000, day: today(deps) }
    : hindrance
      ? s.one(
          "SELECT hindrance_days days,day FROM ctr_site_records WHERE company_id=? AND project_id=? AND subcontractor_id=? AND hindrance_days IS NOT NULL AND deleted_at IS NULL ORDER BY day DESC LIMIT 1",
          s.c,
          p,
          o.subcontractor_id,
        )
      : null;
  return {
    inForce: o.revision,
    canAmend: free && may(g, amendRight) && !amendStopped,
    amendStop: free && may(g, amendRight) ? amendStopped : "",
    canClose: free && may(g, closeRight),
    rows: revisionsList,
    hindrance,
    evidence,
    hindrances: register,
    prior: ctrOption(s, p, "ctr.opt.extra_item_prior_approval"),
    pvEnabled: ctrOption(s, p, "ctr.opt.price_variation"),
    ...(may(g, amendRight) && { options: options(g) }),
  };
}
export function compareChange(deps, a, id, rev) {
  const g = scope(deps, a, id),
    all = rows(g),
    r = all.find((x) => x.rev_no === +rev);
  if (+rev === 0) {
    const before = all.length
      ? JSON.parse(all.at(-1).data).before
      : baseOrder(g);
    return {
      revision: 0,
      before,
      after: before,
      lines: before.items.map((l) => ({
        ...l,
        before: l,
        changePaise: 0,
        changeMilli: 0,
      })),
      changePaise: 0,
      terms: [],
      reason: "Original order",
      state: g.o.revision ? "SUPERSEDED" : "APPROVED",
    };
  }
  check(r, 404, "Revision not found");
  const data = JSON.parse(r.data),
    c = record(g, r);
  const protocol = c.workflow_instance_id
    ? workflow(deps).protocol(a, { docType: changeType, docId: r.id })
    : null;
  return {
    ...data,
    ...differences(g, data, false, !!r.decided_on),
    id: r.id,
    revision: r.rev_no,
    reason: r.reason,
    state: r.state,
    version: r.version,
    docType: changeType,
    protocol,
    canEdit:
      r.created_by === a.userId &&
      may(g, right(r.kind)) &&
      ["DRAFT", "RETURNED"].includes(r.state),
  };
}
export function changeBudget(deps, a, id, rev, b) {
  const g = scope(deps, a, id),
    r = pending(rows(g));
  check(r && r.rev_no === +rev && r.kind === "AMEND", 409, "Open an amendment");
  const item = differences(g, JSON.parse(r.data)).lines.find(
    (l) => l.id === b.itemId,
  );
  return reviseLine(g, item);
}
export function measureCheck(deps, a, id, b) {
  const g = orderScope(deps, a, id, "ctr.jms.view");
  check(
    enabled(deps, a) && ["ISSUED", "APPROVED"].includes(g.o.state),
    409,
    "Approve the work order before measurement",
  );
  return checkMeasurement(g, b);
}
export function changeResolver(deps) {
  const context = (a, p, id) => {
    const { r, o } = found(deps, a, id);
    check(
      r && r.project_id === p && a.userId === r.created_by,
      403,
      "Only the maker can submit",
    );
    const g = scope(deps, a, o.id, right(r.kind)),
      delta = ready(g, r, true);
    const amount = Math.abs(delta.changePaise),
      late = delta.late.length > 0;
    const ctx = chainContext(g.s, p, r.route, {
      amountPaise: amount,
      belowCost: delta.negative,
      negative: delta.negative,
      amount,
      late,
    });
    if (late) ctx.limits.PD = 0;
    return ctx;
  };
  return {
    chain: ({ docId }) =>
      deps.db
        .prepare("SELECT route FROM ctr_wo_revisions WHERE id=?")
        .get(docId)?.route,
    canView: (a, id, p) =>
      owner(deps).canView(a, id) && found(deps, a, id).r?.project_id === p,
    submitContext: context,
    resubmitContext: (a, d) => context(a, d.project_id, d.doc_id),
    resubmitAmount: (a, d) => Math.abs(found(deps, a, d.doc_id).r.change_paise),
    card(d) {
      const { r, o } = found(deps, { companyId: d.company_id }, d.doc_id);
      return {
        amountPaise: Math.abs(r.change_paise),
        changePaise: r.change_paise,
        link:
          "/ctr/work-orders/" +
          o.id +
          "/revisions/" +
          r.rev_no +
          "?project=" +
          d.project_id,
      };
    },
    onDecision(a, d) {
      const { r, o } = found(deps, a, d.doc_id);
      if (r.state === d.status) return;
      const g = scope(deps, a, o.id);
      g.s.save(
        changeTable,
        {
          state: d.status,
          ...(!["SUBMITTED", "RETURNED"].includes(d.status) && {
            decided_on: today(deps),
          }),
        },
        r,
      );
      if (d.status === "APPROVED") applyChange(g, r, JSON.parse(d.context));
    },
  };
}
