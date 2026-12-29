import { randomInt } from "node:crypto";
import { workflow } from "../../platform/workflow/service.js";
import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import {
  context,
  daily,
  detail,
  linesOf,
  setting,
  view,
} from "./measurements.js";
import { price } from "./quantity.js";
import { ncrs } from "./jmsPool.js";
export const reviewFlag = "ff.ctr.p1709",
  checkRight = "ctr.jms.check",
  type = "CTR_JMS";
const enabled = (d, a) =>
  isEnabled(d.db, reviewFlag, d.config.mode, a.companyId);
const doc = (m) => ({ docType: type, docId: m.id });
const read = (m) => JSON.parse(m.review_json || "{}");
// Progress is recorded once. Work that the daily measurement has is there already,
// so a joint measurement that is made from it asks Planning for nothing.
export const bringsProgress = (g) =>
  setting(g, "ctr.jms.progress_source") === "JMS" &&
  linesOf(g).some((l) => !daily(g, l).rows.length);
export function startReview(g, key) {
  const { deps: d, actor: a, m, s, projectId } = g;
  if (!enabled(d, a)) return;
  const flow = workflow(d),
    old = s.one(
      "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      type,
      m.id,
    );
  if (old) flow.transition(a, old.id, "resubmit", {}, key);
  else
    flow.submit(
      a,
      { ...doc(m), docNo: m.reference, amount: 0, projectId },
      key,
    );
}
function reviewContext(g) {
  check(
    g.m.state === "TO_CHECK" &&
      g.m.created_by === g.actor.userId &&
      g.m.signed_at &&
      enabled(g.deps, g.actor),
    403,
    "Signed measurement required",
  );
  return {
    testCheck: !!g.m.pm_required || !!setting(g, "ctr.opt.pm_test_check"),
  };
}
export function sample(rows, pct, threshold) {
  const pool = [...rows],
    ids = new Set();
  for (
    let n = Math.max(1, Math.ceil((pool.length * pct) / 10000));
    n > 0 && pool.length;
    n--
  )
    ids.add(pool.splice(randomInt(pool.length), 1)[0].id);
  for (const l of rows) if (l.amount_paise >= threshold) ids.add(l.id);
  return [...ids];
}
function active(g) {
  const p = workflow(g.deps).protocol(g.actor, doc(g.m));
  check(
    p.canAct.includes("approve") && enabled(g.deps, g.actor),
    403,
    "Not eligible to act",
  );
  check(g.o.revision === g.m.order_revision, 409, "Work order changed");
  return p;
}
export function reviewedSheet(d, a, id) {
  const g = context(d, a, id),
    { m } = g,
    r = read(m);
  const sheet = detail(g);
  delete sheet.review_json;
  if (!enabled(d, a)) return sheet;
  const pending = ["TO_CHECK", "CHECKED"].includes(m.state);
  // A signature captured before this flag was enabled has no workflow yet.
  if (
    pending &&
    !g.s.one(
      "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      g.s.c,
      type,
      m.id,
    )
  ) {
    return {
      ...sheet,
      canSubmitReview: !!(sheet.mine && m.signed_at && m.state === "TO_CHECK"),
    };
  }
  const p = pending ? workflow(d).protocol(a, doc(m)) : null;
  const step = p?.canAct.includes("approve") ? p.waitingWith.role : null;
  const blind = step === "PM" && r.selected?.length && !r.tests;
  if (blind) {
    return {
      id: m.id,
      reference: m.reference,
      state: m.state,
      project_id: m.project_id,
      location: m.location,
      drawingText: sheet.drawingText,
      drawingsOpen: true,
      step,
      blind: true,
      taskId: p.taskId,
      lines: sheet.lines
        .filter((l) => r.selected.includes(l.id))
        .map((l) => ({
          id: l.id,
          description: l.description,
          unit: l.unit,
          location: l.location,
          drawingRefs: l.drawingRefs,
        })),
    };
  }
  return {
    ...sheet,
    step,
    taskId: p?.taskId,
    review: m.review_json ? r : null,
    lines: sheet.lines.map((l) => ({
      ...l,
      holds: ncrs(g, l.id).filter((n) => n.held),
    })),
  };
}
export function checkSheet(d, req, key) {
  const { actor: a, body: b } = req,
    g = context(d, a, req.params.id, checkRight),
    { s, m } = g,
    p = active(g);
  check(
    p.waitingWith.role === "QS" && m.state === "TO_CHECK",
    403,
    "Quantity Surveyor required",
  );
  const lines = linesOf(g),
    back = b.action === "return",
    rows = [];
  check(
    Array.isArray(b.lines) && b.lines.length === lines.length,
    422,
    "Check every line",
  );
  for (const l of lines) {
    const input = b.lines.find((x) => x?.id === l.id),
      qty = input?.quantityMilli;
    check(
      Number.isSafeInteger(qty) &&
        qty >= 0 &&
        qty <= l.quantity_milli &&
        (!l.balance_of || qty === l.quantity_milli),
      422,
      "Check every line",
    );
    const diff = qty - l.quantity_milli,
      match = daily(g, l);
    if (diff || match.status === "Differs" || input.returned)
      check(valid(input.reason), 422, "Give a reason");
    rows.push({
      id: l.id,
      description: l.description,
      unit: l.unit,
      site: l.quantity_milli,
      qty,
      diff,
      reason: input.reason || "",
      returned: !!input.returned,
      daily: match.status,
    });
  }
  const returns = rows.filter((x) => x.returned);
  check(back === !!returns.length, 422, "Choose lines to re-measure");
  const selected =
    !back && setting(g, "ctr.opt.pm_test_check")
      ? sample(
          lines,
          setting(g, "ctr.jms.testcheck_pct"),
          setting(g, "ctr.jms.testcheck_from"),
        )
      : [];
  const review = {
    qs: a.name,
    by: a.userId,
    rows,
    selected,
    action: back ? "return" : "approve",
    task: p.taskId,
    day: today(d),
  };
  s.save("ctr_measurements", { review_json: JSON.stringify(review) }, m);
  const reasons = returns
    .map((x) => x.description + " · " + x.reason)
    .join(", ");
  workflow(d).transition(
    a,
    p.taskId,
    "act",
    {
      action: review.action,
      comment: reasons || "Checked drawing, schedule and arithmetic",
    },
    key + "-qs",
    req.sessionId,
  );
  const reduced = rows.filter((x) => x.diff);
  if (!back && reduced.length)
    emit(d, a, "ctr.jms.reduced", {
      projectId: g.projectId,
      docNo: m.reference,
      representative: m.signed_by,
      lines: reduced,
    });
  return reviewedSheet(d, a, m.id);
}
export function testSheet(d, req, key) {
  const g = context(d, req.actor, req.params.id),
    { m, s, actor: a } = g,
    p = active(g),
    r = read(m),
    b = req.body;
  check(
    p.waitingWith.role === "PM" &&
      m.state === "CHECKED" &&
      !r.tests &&
      r.selected.length,
    409,
    "Test-check unavailable",
  );
  const tolerance = setting(g, "ctr.jms.testcheck_tol_pct");
  r.tests = r.selected.map((id, n) => {
    const row = r.rows.find((x) => x.id === id),
      input = b.lines?.find((x) => x.id === id);
    check(
      Number.isSafeInteger(input?.quantityMilli) && input.quantityMilli >= 0,
      422,
      "Enter the test quantity",
    );
    const f = s.find("core_files", input.fileId || ""),
      meta = s.one(
        "SELECT * FROM core_file_meta WHERE file_id=? AND deleted_at IS NULL",
        f?.id ?? null,
      );
    check(
      f?.created_by === a.userId &&
        f.project_id === m.project_id &&
        f.mime.startsWith("image/") &&
        meta?.taken_at &&
        meta.lat != null &&
        meta.lng != null,
      422,
      "Add photos with time and GPS",
    );
    files(d).attach(
      a,
      {
        fileId: f.id,
        entityType: "ctr_measurements",
        entityId: m.id,
        kind: "PHOTO",
      },
      key + "-test-" + n,
    );
    const diff = Math.abs(input.quantityMilli - row.qty);
    return {
      id,
      unit: linesOf(g).find((l) => l.id === id).unit,
      measured: row.qty,
      test: input.quantityMilli,
      fileId: f.id,
      description: row.description,
      diffBp: row.qty ? Math.round((diff * 10000) / row.qty) : diff ? null : 0,
      outside: diff * 10000 > row.qty * tolerance,
    };
  });
  r.pm = a.name;
  r.tester = a.userId;
  r.testDay = today(d);
  const bad = r.tests.filter((x) => x.outside);
  s.save("ctr_measurements", { review_json: JSON.stringify(r) }, m);
  if (bad.length)
    workflow(d).transition(
      a,
      p.taskId,
      "act",
      {
        action: "return",
        returnTo: 1,
        comment:
          "Outside tolerance · " + bad.map((x) => x.description).join(", "),
      },
      key + "-back",
      req.sessionId,
    );
  return reviewedSheet(d, a, m.id);
}
export function reviewResolver(d) {
  const submitted = (a, p, id) => {
    const g = context(d, a, id);
    check(g.projectId === p, 403, "Wrong project");
    return reviewContext(g);
  };
  return {
    chain: type,
    lateHours: 24,
    submitContext: submitted,
    resubmitContext: (a, x) => submitted(a, x.project_id, x.doc_id),
    canView: (a, id, p) =>
      enabled(d, a) &&
      can(a, view, { projectId: p }) &&
      store(d, a).find("ctr_measurements", id)?.project_id === p,
    card: (x) => ({
      link: "/ctr/measurements?id=" + x.doc_id + "&project=" + x.project_id,
    }),
    beforeAction(a, x, task, action, body) {
      const g = context(d, a, x.doc_id),
        { m } = g,
        r = read(m);
      check(
        enabled(d, a) && m.order_revision === g.o.revision,
        409,
        "Work order changed",
      );
      if (task.role === "QS")
        check(
          can(a, checkRight, { projectId: g.projectId }) &&
            r.by === a.userId &&
            r.task === task.id &&
            r.action === action,
          403,
          "Check every line",
        );
      else
        check(
          task.role === "PM" &&
            ((action === "return" && body.returnTo === 1) ||
              (action === "approve" &&
                (!r.selected.length ||
                  (r.tester === a.userId &&
                    r.tests?.length === r.selected.length &&
                    r.tests.every((t) => !t.outside))))),
          422,
          "Complete the test-check",
        );
    },
    onDecision(a, x) {
      const g = context(d, a, x.doc_id),
        { s, m } = g,
        r = read(m);
      if (x.status === "RETURNED") {
        s.save(
          "ctr_measurements",
          {
            state: "NOT_AGREED",
            signed_at: null,
            signed_by: null,
            sign_place: null,
            remark: r.rows
              .filter((x) => x.returned)
              .map((x) => x.description + " · " + x.reason)
              .join(", "),
          },
          m,
        );
        return;
      }
      if (x.status === "SUBMITTED") {
        const t = s.one(
          "SELECT role FROM wf_tasks WHERE instance_id=? AND action IS NULL AND deleted_at IS NULL ORDER BY cycle DESC,seq DESC LIMIT 1",
          x.id,
        );
        if (t?.role === "PM")
          s.save("ctr_measurements", { state: "CHECKED" }, m);
        else if (m.state === "CHECKED")
          s.save("ctr_measurements", { state: "TO_CHECK" }, m);
        return;
      }
      if (x.status !== "APPROVED") return;
      let total = 0;
      const items = linesOf(g).map((l) => {
        const row = r.rows.find((x) => x.id === l.id);
        check(
          row && (daily(g, l).status !== "Differs" || valid(row.reason)),
          422,
          "Give a reason",
        );
        const amount = l.balance_of
          ? l.amount_paise
          : price(
              { ...l, quantity_milli: l.limit_milli },
              row.qty,
              0,
              l.part_bp,
              10000,
              g.o.tolerance_bp || 0,
            ).amount;
        total += amount;
        s.save(
          "ctr_measurement_lines",
          {
            site_milli: l.quantity_milli,
            quantity_milli: row.qty,
            amount_paise: amount,
          },
          l,
        );
        return {
          itemId: l.work_order_item_id,
          quantityMilli: ncrs(g, l.id).some((n) => n.held)
            ? 0
            : (l.correction_of ? -1 : 1) * row.qty,
        };
      });
      r.recordProgress = bringsProgress(g);
      r.approvedBy = a.name;
      r.approvedOn = today(d);
      s.save(
        "ctr_measurements",
        {
          state: "APPROVED",
          amount_paise: total,
          checked_on: today(d),
          review_json: JSON.stringify(r),
        },
        m,
      );
      emit(d, a, "ctr.jms.checked", {
        projectId: m.project_id,
        docNo: m.reference,
        items,
        recordProgress: r.recordProgress,
      });
    },
  };
}

// Use the register contact and the committed review. Retried HTTP requests use the
// same delivery key. The outbox retains the reduction notice for reconciliation.
export async function notifyReduction(d, req, result) {
  const r = result?.review,
    lines = r?.rows.filter((x) => x.diff);
  if (r?.action !== "approve" || !lines?.length) return;
  const { representative } = await import("./jmsSignature.js");
  const { delivery } = await import("../iam/delivery.js");
  const contact = representative(context(d, req.actor, result.id));
  try {
    await (d.deliver || delivery({ ...d.config, mode: "production" }))({
      kind: "measurement-reduction",
      channel: "sms",
      key: r.task,
      recipients: [{ name: contact.name, mobile: contact.mobile }],
      reference: result.reference,
      lines,
    });
  } catch {
    check(false, 503, "Delivery failed. Check the delivery relay and retry");
  }
}
