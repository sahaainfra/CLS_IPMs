// One answer before a payment: every reason that holds it, and the waivers
// that the Project Manager and Finance gave for a month.
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today } from "../updates/store.js";
import {
  complianceItems,
  compliancePath,
  labourFlag,
  labourOption,
  labourView as view,
  waiverType as type,
} from "../../../shared/labour.js";
import { subcontractorStates } from "../../../shared/subcontracts.js";
import {
  complianceRow,
  gaps,
  isMonth,
  itemsOf,
  monthBefore,
  monthOf,
  wagesOf,
} from "./compliance.js";
import {
  actsAs,
  dueOn,
  firmHere,
  firmsHere,
  labourScope,
  month,
  switchedOn,
} from "./labour.js";
import { role } from "./financeLedger.js";
import { holdList } from "./registrationLife.js";
import { ctrOption } from "./values.js";
const table = "ctr_pay_waivers";
const monthWord = (p) =>
  new Date(p + "-01T00:00:00Z").toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const waiversOf = (g, firmId) =>
  g.s
    .all(
      "SELECT * FROM ctr_pay_waivers WHERE company_id=? AND project_id=? AND subcontractor_id=? AND deleted_at IS NULL ORDER BY created_at DESC",
      g.s.c,
      g.projectId,
      firmId,
    )
    .map((w) => ({ ...w, items: JSON.parse(w.items) }));
const inForce = (g, w) => w.state === "APPROVED" && w.ends_on >= g.day;
// A month asks for proofs when labour was written down or promised in it. A
// promise that was typed later does not reach back.
function monthsDue(g, firmId) {
  const { s, projectId } = g,
    list = [];
  let p = monthBefore(month(g.day));
  for (let i = 0; i < 12; i++, p = monthBefore(p)) {
    if (dueOn(g, p) >= g.day) continue;
    const args = [s.c, projectId, firmId],
      from = p + "-01",
      to = p + "-31";
    if (
      s.one(
        "SELECT 1 FROM ctr_compliance WHERE company_id=? AND project_id=? AND subcontractor_id=? AND period=? AND deleted_at IS NULL",
        ...args,
        p,
      ) ||
      s.one(
        "SELECT 1 FROM ctr_labour_days WHERE company_id=? AND project_id=? AND subcontractor_id=? AND day BETWEEN ? AND ? AND workers>0 AND deleted_at IS NULL",
        ...args,
        from,
        to,
      ) ||
      s.one(
        "SELECT 1 FROM ctr_labour_commitments WHERE company_id=? AND project_id=? AND subcontractor_id=? AND from_on<=? AND to_on>=? AND substr(created_at,1,7)<=? AND deleted_at IS NULL",
        ...args,
        to,
        from,
        p,
      )
    )
      list.push(p);
  }
  return list;
}
export function reasonsOf(g, firm) {
  const { s, projectId, day } = g,
    list = [],
    on =
      isEnabled(g.deps.db, labourFlag, g.deps.config.mode, s.c) &&
      ctrOption(s, projectId, labourOption),
    register = holdList(s, firm, day);
  if (!on) return register.map((x) => ({ ...x, waived: null }));
  const meta = JSON.parse(firm.categories || "{}");
  if (firm.state !== "APPROVED" && firm.approved_on)
    list.push({
      code: "REGISTRATION",
      words: "Registration: " + subcontractorStates[firm.state],
    });
  else if (meta.validTo && meta.validTo < day)
    list.push({ code: "REGISTRATION", words: "Registration expired" });
  list.push(...register);
  for (const p of monthsDue(g, firm.id)) {
    const row = complianceRow(g, firm.id, p),
      found = gaps(itemsOf(firm, p, row), wagesOf(g, p, row)).filter(
        (x) => !register.some((h) => h.code === x.item),
      );
    for (const x of found)
      list.push({
        code: x.item,
        month: p,
        words: x.words + ", " + monthWord(p),
      });
    if (!found.length && row?.state !== "VERIFIED")
      list.push({
        code: "VERIFY",
        month: p,
        words: "Monthly proofs not verified, " + monthWord(p),
      });
  }
  const waivers = waiversOf(g, firm.id).filter((w) => inForce(g, w));
  return list.map((x) => {
    const w = waivers.find(
      (v) => v.items.includes(x.code) && (!x.month || v.period === x.month),
    );
    return {
      ...x,
      waived: w ? { until: w.ends_on, reason: w.reason } : null,
    };
  });
}
// The words on a bill and on the home page. Nothing means: pay.
export const holdWords = (g, firm) =>
  firm
    ? reasonsOf({ ...g, day: g.day ?? today(g.deps) }, firm)
        .filter((x) => !x.waived)
        .map((x) => x.words)
        .join(" · ")
    : "";
const steps = (g, w) => {
  const f = g.s.one(
    "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    g.s.c,
    type,
    w.id,
  );
  return f
    ? workflow(g.deps).protocol(g.actor, { docType: type, docId: w.id })
    : null;
};
const words = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export function answerOf(g, firm) {
  const reasons = reasonsOf(g, firm),
    open = reasons.filter((x) => !x.waived);
  return {
    subcontractorId: firm.id,
    subcontractor: firm.name,
    projectId: g.projectId,
    clear: !open.length,
    word: open.length ? "Hold" : "Clear",
    words: open.map((x) => x.words).join(" · "),
    reasons,
    waivers: waiversOf(g, firm.id)
      .slice(0, 12)
      .map((w) => ({
        id: w.id,
        month: w.period,
        items: w.items.map((k) => ({
          key: k,
          label:
            complianceItems[k]?.label ??
            (k === "MINWAGE" ? "Minimum wages" : "Verification"),
        })),
        reason: w.reason,
        until: w.ends_on,
        state: w.state,
        mine: w.created_by === g.actor.userId,
        word:
          w.state === "APPROVED"
            ? w.ends_on >= g.day
              ? "In force"
              : "Ended"
            : words[w.state],
        waitingWith:
          w.state === "SUBMITTED"
            ? (steps(g, w)?.waitingWith?.names?.join(", ") ?? "")
            : "",
      })),
  };
}
export function paymentCheckOf(d, r) {
  const g = labourScope(d, r.actor, r.query.projectId);
  return answerOf(g, firmHere(g, r.query.subcontractorId));
}
export function subCompliance(d, r) {
  const g = labourScope(d, r.actor, r.query.projectId),
    p = r.query.month ?? monthBefore(month(g.day)),
    id = r.query.subcontractorId;
  check(isMonth(p) && p <= month(g.day), 422, "Choose a month");
  const months = [];
  for (let m = monthBefore(month(g.day)), i = 0; i < 6; i++, m = monthBefore(m))
    months.push(m);
  return {
    project: g.projectId,
    projects: g.projects,
    enabled: g.enabled,
    month: p,
    months,
    canWaive: g.enabled && actsAs(g, "waive"),
    rows: g.enabled
      ? (id ? [firmHere(g, id)] : firmsHere(g)).map((f) => ({
          ...monthOf(g, f, p),
          payment: answerOf(g, f),
        }))
      : [],
  };
}
function checkWaiver(g, firm, b, own = "") {
  check(isMonth(b.month), 422, "Choose a month");
  check(valid(b.reason), 422, "Give a reason");
  check(
    date(b.endsOn) && b.endsOn >= g.day,
    422,
    "Choose an end date from today",
  );
  const open = reasonsOf(g, firm).filter(
      (x) => !x.waived && (!x.month || x.month === b.month),
    ),
    allowed = [...Object.keys(complianceItems), "MINWAGE", "VERIFY"];
  check(
    Array.isArray(b.items) &&
      b.items.length &&
      new Set(b.items).size === b.items.length &&
      b.items.every(
        (k) => allowed.includes(k) && open.some((x) => x.code === k),
      ),
    422,
    "Choose the missing items of this month",
  );
  check(
    !waiversOf(g, firm.id).some(
      (w) =>
        w.id !== own &&
        ["SUBMITTED", "RETURNED"].includes(w.state) &&
        w.period === b.month &&
        w.items.some((k) => b.items.includes(k)),
    ),
    409,
    "A waiver for this item is waiting for approval",
  );
  return {
    items: JSON.stringify(b.items),
    reason: b.reason.trim(),
    ends_on: b.endsOn,
  };
}
export function askWaiver(d, r, key) {
  const b = r.body || {},
    g = labourScope(d, r.actor, b.projectId);
  switchedOn(g);
  check(
    actsAs(g, "waive"),
    403,
    "The Project Manager or Finance asks for this",
  );
  const firm = firmHere(g, b.subcontractorId),
    id = g.s.save(table, {
      ...checkWaiver(g, firm, b),
      project_id: g.projectId,
      subcontractor_id: firm.id,
      period: b.month,
    });
  workflow(d).submit(
    r.actor,
    {
      docType: type,
      docId: id,
      docNo: firm.reference + " · " + monthWord(b.month),
      amount: 0,
      projectId: g.projectId,
    },
    key,
  );
  return answerOf(g, firm);
}
// A waiver that was sent back is changed and asked again.
export function changeWaiver(d, r, key) {
  const row = store(d, r.actor).find(table, r.params.id);
  check(row, 404, "Record unavailable");
  const g = labourScope(d, r.actor, row.project_id);
  switchedOn(g);
  check(
    row.created_by === r.actor.userId && actsAs(g, "waive"),
    403,
    "Only the maker can do this",
  );
  check(row.state === "RETURNED", 409, "The waiver is not sent back");
  const firm = firmHere(g, row.subcontractor_id);
  g.s.save(
    table,
    {
      ...checkWaiver(g, firm, { ...r.body, month: row.period }, row.id),
      state: "SUBMITTED",
    },
    row,
  );
  workflow(d).transition(
    r.actor,
    g.s.one(
      "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      g.s.c,
      type,
      row.id,
    ).id,
    "resubmit",
    {},
    key,
  );
  return answerOf(g, firm);
}
export function waiverResolver(d) {
  const read = (a, id) => {
    const row = store(d, a).find(table, id);
    check(row, 404, "Record unavailable");
    return { row, g: labourScope(d, a, row.project_id) };
  };
  const context = (a, p, id) => {
    const { row, g } = read(a, id);
    check(
      row.project_id === p && row.created_by === a.userId,
      403,
      "Subcontracts access denied",
    );
    return { makerRole: role(g, "PM") ? "PM" : "ACCMGR" };
  };
  return {
    chain: type,
    lateHours: 24,
    submitContext: context,
    resubmitContext: (a, x) => context(a, x.project_id, x.doc_id),
    canView(a, id, p) {
      try {
        return read(a, id).row.project_id === p;
      } catch {
        return false;
      }
    },
    card(x) {
      const row = d.db
        .prepare("SELECT * FROM ctr_pay_waivers WHERE id=?")
        .get(x.doc_id);
      return {
        link:
          compliancePath +
          "?id=" +
          row.subcontractor_id +
          "&project=" +
          x.project_id,
      };
    },
    onDecision(a, x) {
      const { row, g } = read(a, x.doc_id);
      g.s.save(
        table,
        {
          state: x.status,
          ...(x.status === "APPROVED" && { approved_on: g.day }),
        },
        row,
      );
    },
  };
}
