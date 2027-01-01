import { noteAct } from "./history.js";
import { isEnabled } from "../core/flags.js";
import { amendRight, changeFlag, changeType } from "./changeLines.js";
import { randomInt, randomUUID } from "node:crypto";
import { hash, matches } from "../../platform/auth/crypto.js";
import { can } from "../../platform/authz/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { moneyView } from "../../../shared/subcontracts.js";
import {
  createOrderRight,
  termText,
  termLabels,
} from "../../../shared/workOrders.js";
import { check } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { files } from "../core/files/service.js";
import { delivery } from "../iam/delivery.js";
import { paper, longDay } from "../proc/print.js";
import { application } from "./registrationFields.js";
import { orders, orderScope, own, readOrder, party } from "./workOrders.js";

export const orderFiles = (deps) => (a, id) => {
  const g = orderScope(deps, a, id),
    { o, projectId } = g;
  const quote =
    ["APPROVED", "ISSUED"].includes(o.state) &&
    can(a, amendRight, { projectId }) &&
    isEnabled(deps.db, changeFlag, deps.config.mode, a.companyId);
  const sign = own(g, o) && o.state === "ISSUED" && !o.accepted_at;
  return {
    projectId,
    canView: can(a, moneyView, { projectId }),
    canAttach:
      quote ||
      (own(g, o) &&
        ["DRAFT", "RETURNED", "ISSUED"].includes(o.state) &&
        !o.accepted_at),
    attachmentKinds:
      quote || sign
        ? [...(sign ? ["SIGNED"] : []), ...(quote ? ["QUOTE"] : [])]
        : ["SCOPE", "DRAWING", "QUOTE"],
    canRemove: false,
  };
};
export function orderPaper(deps, a, id, q = {}, compare = null) {
  const g = orderScope(deps, a, id),
    x = readOrder(deps, a, id);
  check(x.money, 403, "Commercial access required");
  if (compare) Object.assign(x, compare.after);
  const f = party(g, x.subcontractorId),
    reg = application(g.s, f),
    t = x.terms;
  const rev = compare
    ? compare.revision
      ? g.s.find("ctr_wo_revisions", compare.id)
      : null
    : g.s.one(
        "SELECT * FROM ctr_wo_revisions WHERE company_id=? AND work_order_id=? AND rev_no=? AND state='APPROVED' AND deleted_at IS NULL",
        g.s.c,
        id,
        g.o.revision,
      );
  const changes = compare
    ? [
        "Compare · Rev " +
          compare.revision +
          " · " +
          compare.state +
          " · " +
          compare.reason,
      ]
    : [];
  if (rev) {
    const { before, after } = JSON.parse(rev.data);
    changes.push("Rev " + rev.rev_no + " · " + rev.reason);
    const fmt = (q) => (q / 1000).toFixed(3),
      cash = (p) =>
        (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });
    changes.push(
      "Value ₹" +
        cash(before.amountPaise) +
        " to ₹" +
        cash(after.amountPaise) +
        " · Change ₹" +
        cash(after.amountPaise - before.amountPaise),
    );
    for (const l of after.items) {
      const old = before.items.find((i) => i.id === l.id);
      if (
        l.quantityMilli !== old?.quantityMilli ||
        l.ratePaise !== old?.ratePaise
      )
        changes.push(
          l.description +
            " · " +
            fmt(old?.quantityMilli || 0) +
            " to " +
            fmt(l.quantityMilli) +
            " " +
            l.unit +
            " · ₹" +
            cash(old?.ratePaise || 0) +
            " to ₹" +
            cash(l.ratePaise),
        );
    }
    if (before.endsOn !== after.endsOn)
      changes.push("End date · " + longDay(after.endsOn));
    for (const key of Object.keys(after.terms))
      if (before.terms[key] !== after.terms[key])
        changes.push(termLabels[key] + " · " + termText(key, after.terms[key]));
  }
  const clauses = [
    ...changes,
    t.clauses,
    t.retentionRule,
    t.penalties,
    t.ppeIssue && termLabels.ppeIssue + " · " + termText("ppeIssue", t.ppeIssue),
    ...(x.machines || []).map(
      (m) =>
        m.name +
        " · ₹" +
        (m.ratePaise / 100).toLocaleString("en-IN", {
          minimumFractionDigits: 2,
        }) +
        " per " +
        m.unit,
    ),
    ...x.chargeable.map(
      (r) =>
        r.name + " · issue rate plus " + termText("handlingBp", r.handlingBp),
    ),
    ...(x.termsReason ? [x.termsReason] : []),
  ].filter(Boolean);
  const terms = (keys) =>
    keys
      .filter((k) => t[k] != null && t[k] !== "")
      .map((k) => [termLabels[k], termText(k, t[k])]);
  return paper(g, {
    q,
    formatNo: "CLS/SUB/F-01",
    reportKey: "ctr-work-order",
    filters: { id },
    docType:
      compare && !compare.protocol ? undefined : rev ? changeType : x.docType,
    docId:
      compare && !compare.protocol
        ? undefined
        : (rev?.id ?? (x.docType ? id : undefined)),
    accepts: f.name,
    data: {
      number:
        x.reference +
        (rev || compare ? " Rev " + (compare?.revision ?? rev.rev_no) : ""),
      date: longDay(x.orderedOn),
      interState: x.gstSplit === "IGST",
      vendor: { name: f.name, address: reg.address || f.city, gstin: f.gstin },
      details: [
        ["Number", x.reference],
        ["Date", longDay(x.orderedOn)],
        ["Project", g.projectId],
        ["Reference", x.comparison || g.o.paper_no || "Negotiated"],
        ["Supply", x.supply],
      ],
      billTo: {
        name: g.s.one("SELECT name FROM core_companies WHERE id=?", g.s.c).name,
      },
      shipTo: { name: x.project.name, address: x.project.place },
      scope: x.title,
      lines: x.items.map((l) => ({
        name: l.description,
        detail: l.milestones
          .map((m) => longDay(m.dueOn) + " · " + termText("shareBp", m.shareBp))
          .join(", "),
        refs: [
          l.client ? "BOQ " + l.client.itemCode : "Not in client BOQ",
          l.wbsCode,
          l.drawing,
        ]
          .filter(Boolean)
          .join(" · "),
        qty: l.quantityMilli,
        unit: l.unit,
        rate: l.ratePaise,
        amount: l.amountPaise,
        gstBp: x.gstMode === "FORWARD" ? x.gstBp : 0,
      })),
      paymentTerms: terms([
        "paymentDays",
        "advanceBp",
        "guarantee",
        "advanceRecoveryBp",
        "securityBp",
      ]),
      deliveryTerms: [
        [
          "Time",
          [x.startsOn, x.endsOn].filter(Boolean).map(longDay).join(" to "),
        ],
        ...terms([
          "retentionBp",
          "defectsMonths",
          "ldBp",
          "ldCapBp",
          "toleranceBp",
        ]),
        ["GST", x.gstMode === "REVERSE" ? "Reverse charge" : x.gstSplit || "—"],
        [
          "TDS",
          x.tdsSection
            ? x.tdsSection + " · " + termText("tdsBp", x.tdsBp)
            : "—",
        ],
      ],
      free: x.freeIssue.map((m) => ({
        name: m.name,
        qty: null,
        unit: m.unit,
        allow: termText("allowanceBp", m.allowanceBp),
        basis:
          m.basis === "FIXED"
            ? "₹" + (m.fixedRatePaise / 100).toFixed(2)
            : "Issue rate" +
              (m.markupBp ? " plus " + termText("markupBp", m.markupBp) : ""),
      })),
      terms: clauses.length ? [{ title: "Terms of work", clauses }] : [],
      signNote: "Subcontractor acceptance · Name, signature and date",
    },
  });
}
const proof = (o) => JSON.parse(o.acceptance || '{"history":[]}');
function entry(g, action, extra = {}) {
  return { action, at: instant(g.deps), by: g.s.me, ...extra };
}
// Generate the PDF before dispatch. The delivery key remains stable on retries.
// Serialise requests for one order while the relay answers outside SQLite.
const sending = new Set();
export async function dispatchOrder(deps, req, res, codeOnly = false) {
  const a = req.actor,
    id = req.params.id,
    key = req.get("Idempotency-Key");
  const g = orderScope(deps, a, id, createOrderRight),
    { s, o } = g;
  check(own(g, o), 403, "Only the maker can issue this order");
  const sent =
    key &&
    s.one(
      "SELECT id FROM core_idempotency_keys WHERE company_id=? AND actor=? AND method=? AND path=? AND request_key=?",
      s.c,
      a.userId,
      req.method,
      req.originalUrl.split("?")[0],
      key,
    );
  if (sent) {
    const old = replay(deps, req, () => {
      throw Error("Missing receipt");
    });
    return res.status(old.status).json(old.body);
  }
  check(key && key.length <= 200, 422, "Idempotency-Key required");
  check(
    !sending.has(id) &&
      !o.accepted_at &&
      o.state === (codeOnly ? "ISSUED" : "APPROVED") &&
      o.source !== "OPENING",
    409,
    "Check the issue status",
  );
  const reg = application(s, party(g, o.subcontractor_id));
  const recipients = (
    codeOnly ? [reg.owner] : [reg.owner, reg.site, reg.accounts]
  )
    .filter((r) => r?.mobile || r?.email)
    .map(({ mobile, email, name }) => ({ mobile, email, name }));
  check(recipients.length, 422, "Register the subcontractor contact first");
  const prev = proof(o),
    at = instant(deps);
  check(
    !codeOnly ||
      !prev.sentAt ||
      Date.parse(at) - Date.parse(prev.sentAt) >= 60000,
    429,
    "Wait a minute before requesting another code",
  );
  sending.add(id);
  try {
    const code = codeOnly ? String(randomInt(100000, 1000000)) : null;
    const pdf = codeOnly ? null : await orderPaper(deps, a, id);
    check(!pdf?.faults?.length, 409, "Check the print before issue");
    try {
      await (deps.deliver || delivery(deps.config))({
        kind: codeOnly ? "work-order-code" : "work-order",
        key: id + "-" + key,
        reference: o.reference,
        recipients,
        ...(codeOnly
          ? { code }
          : {
              fileName: pdf.fileName,
              pdf: Buffer.from(pdf.bytes).toString("base64"),
            }),
      });
    } catch {
      check(false, 503, "Delivery failed. Check the delivery relay and retry");
    }
    const result = replay(deps, req, () => {
      const evidence = {
        history: [...prev.history, entry(g, codeOnly ? "Code sent" : "Issued")],
        ...(codeOnly && { sentAt: at, hash: hash(code), attempts: 0 }),
      };
      s.save(
        orders,
        {
          state: "ISSUED",
          issued_at: o.issued_at || at,
          acceptance: JSON.stringify(evidence),
        },
        o,
      );
      return { status: 200, body: { data: readOrder(deps, a, id) } };
    });
    return res.status(result.status).json(result.body);
  } finally {
    sending.delete(id);
  }
}
export function acceptOrder(deps, a, id, b, key) {
  const g = orderScope(deps, a, id, createOrderRight),
    { s, o } = g;
  check(own(g, o), 403, "Only the maker can record acceptance");
  check(
    o.state === "ISSUED" && !o.accepted_at && !sending.has(id),
    409,
    "Issue the work order first",
  );
  const v = proof(o),
    remark = b.remark?.trim();
  const change = b.action === "change";
  if (change)
    check(remark && remark.length <= 1000, 422, "Enter the requested change");
  else if (b.fileId) {
    const file = s.find("core_files", b.fileId);
    check(
      file?.project_id === o.project_id &&
        file.mime.startsWith("image/") &&
        file.created_by === a.userId &&
        file.created_at >= o.issued_at &&
        !s.one(
          "SELECT 1 FROM core_record_files WHERE company_id=? AND file_id=?",
          s.c,
          b.fileId,
        ),
      422,
      "Upload a new photo of the signed order",
    );
    files(deps).attach(
      a,
      { fileId: file.id, entityType: orders, entityId: id, kind: "SIGNED" },
      key || randomUUID(),
    );
  } else {
    check(
      v.hash &&
        v.attempts < 5 &&
        Date.parse(instant(deps)) - Date.parse(v.sentAt) < 600000,
      409,
      "Request a new code",
    );
    if (!/^\d{6}$/.test(b.code) || !matches(b.code, v.hash)) {
      s.save(
        orders,
        { acceptance: JSON.stringify({ ...v, attempts: v.attempts + 1 }) },
        o,
      );
      return { wrongCode: true };
    }
  }
  const evidence = {
    history: [
      ...v.history,
      entry(
        g,
        change ? "Change requested" : "Accepted",
        change
          ? { remark }
          : {
              method: b.fileId ? "Signed photo" : "One-time code",
              fileId: b.fileId,
            },
      ),
    ],
  };
  s.save(
    orders,
    {
      accepted_at: change ? null : instant(deps),
      acceptance: JSON.stringify(evidence),
    },
    o,
  );
  noteAct({ deps, s, actor: a }, orders, id, change ? "change asked" : "accept", {
    comment: change ? remark : evidence.history.at(-1).method,
  });
  if (!change)
    for (const r of s.all(
      "SELECT c.* FROM plan_constraints c JOIN ctr_work_order_items i ON i.activity_id=c.activity_id WHERE c.company_id=? AND c.project_id=? AND i.work_order_id=? AND i.deleted_at IS NULL AND c.deleted_at IS NULL AND c.state<>'CLOSED' AND c.title='Subcontractor not mobilised' AND (c.gate_detail IS NULL OR json_extract(c.gate_detail,'$.workOrderId')=?)",
      s.c,
      o.project_id,
      id,
      id,
    ))
      s.save("plan_constraints", { state: "CLOSED" }, r);
  return readOrder(deps, a, id);
}
