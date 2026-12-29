import {
  acceptanceWords,
  ackDays,
  ackDaysCode,
  numberClauses,
  vendorPage,
} from "../../../shared/orderTerms.js";
import { orderCreate, orderFlag } from "../../../shared/procurement.js";
import { digest, token } from "../../platform/auth/crypto.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { delivery } from "../iam/delivery.js";
import { instant, offset, store, today } from "../updates/store.js";
import { orderLines } from "./gate.js";
import { nameOf, orderScope, taxOf } from "./orders.js";
import { termsHash, termsInForce } from "./orderTerms.js";
import { termsOn } from "./terms.js";
// The page that only the vendor opens. Its address goes to the telephone of the
// vendor master and to nobody here, and a person signed in to the ERP cannot
// accept on it: the acceptance is the vendor's own act.
const table = "proc_vendor_links",
  pending = new Set();
const linksOf = (g, orderId) =>
  g.s.all(
    `SELECT * FROM ${table} WHERE company_id=? AND order_id=? AND deleted_at IS NULL ORDER BY sent_at DESC,rowid DESC`,
    g.s.c,
    orderId,
  );
// The days a project gives its vendors; the company's first value without one.
export function ackDaysOf(g) {
  const kept = g.s.one(
    "SELECT setting_value v FROM core_parameters WHERE company_id=? AND project_id=? AND code=? AND state='Live' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    ackDaysCode,
  )?.v;
  return /^\d{1,2}$/.test(kept ?? "") ? Number(kept) : ackDays;
}
// Whether the vendor accepted the terms that are in force. Other words need
// another acceptance.
export function acceptanceOf(g, order, rows) {
  if (!["ISSUED", "CLOSED"].includes(order.state) || !rows.length) return null;
  const links = linksOf(g, order.id),
    hash = termsHash(rows),
    done = links.find((l) => l.accepted_at && l.terms_sha256 === hash),
    changed = !done && links.some((l) => l.accepted_at),
    from = changed ? changedOn(g, order) : order.issued_on,
    due = offset(from, ackDaysOf(g)),
    state = done
      ? "ACCEPTED"
      : due < today(g.deps)
        ? "NOT_ACCEPTED"
        : "WAITING",
    sent = links.find((l) => !l.ended_at && l.terms_sha256 === hash);
  return {
    state,
    word: acceptanceWords[state],
    due: done ? null : due,
    at: done?.accepted_at ?? null,
    name: done?.accepted_name ?? null,
    ip: done?.accepted_ip ?? null,
    acknowledgedAt: done?.acknowledged_at ?? null,
    sentAt: sent?.sent_at ?? null,
    sentTo: sent?.sent_to ?? null,
    openedAt: sent?.opened_at ?? null,
    again: changed,
  };
}
const changedOn = (g, order) =>
  g.s.one(
    "SELECT max(decided_on) d FROM proc_order_revisions WHERE company_id=? AND order_id=? AND kind='AMEND' AND state='APPROVED' AND deleted_at IS NULL",
    g.s.c,
    order.id,
  )?.d ?? order.issued_on;
// Issued orders of a project whose vendor did not accept in the set days.
export function notAccepted(g) {
  if (!termsOn(g.deps, g.s.c)) return [];
  return g.s
    .all(
      `SELECT o.* FROM proc_orders o WHERE o.company_id=? AND o.project_id=? AND o.state='ISSUED' AND o.deleted_at IS NULL AND o.created_by=?
       AND EXISTS(SELECT 1 FROM proc_po_tc t WHERE t.order_id=o.id AND t.deleted_at IS NULL)`,
      g.s.c,
      g.projectId,
      g.s.me,
    )
    .map((order) => ({
      order,
      acceptance: acceptanceOf(g, order, termsInForce(g, order)),
    }))
    .filter((x) => x.acceptance?.state === "NOT_ACCEPTED");
}
function phoneOf(g, order) {
  const vendor = g.s.find("mdm_catalog", order.vendor_id),
    { phone } = JSON.parse(vendor.details),
    digits = String(phone ?? "").replace(/\D/g, "");
  check(
    /^\d{10}$/.test(digits),
    422,
    "Add the telephone of the vendor in the partner master first",
  );
  return { name: vendor.name, mobile: digits };
}
function sendable(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderCreate, orderFlag);
  check(termsOn(deps, actor.companyId), 404, "Page unavailable");
  check(order.state === "ISSUED", 409, "Issue the order first");
  const rows = termsInForce(g, order);
  check(rows.length, 409, "This order has no clauses of the library");
  check(
    acceptanceOf(g, order, rows).state !== "ACCEPTED",
    409,
    "The vendor accepted the terms already",
  );
  return { g, order, rows };
}
// Keeps a new address and ends the ones before it.
export function keepLink(g, order, rows, secret, sentTo) {
  const at = instant(g.deps);
  for (const l of linksOf(g, order.id))
    if (!l.ended_at) g.s.save(table, { ended_at: at }, l);
  return g.s.save(table, {
    project_id: g.projectId,
    order_id: order.id,
    vendor_id: order.vendor_id,
    token_check: digest(secret),
    amendment_no: order.revision,
    terms_sha256: termsHash(rows),
    sent_to: sentTo,
    sent_at: at,
  });
}
export async function sendVendorLink(deps, req, res) {
  const id = req.params.id,
    { g, order } = sendable(deps, req.actor, id),
    key = req.get("Idempotency-Key");
  check(valid(key), 422, "Idempotency-Key required");
  check(!pending.has(order.id), 409, "Already sending");
  if (
    g.s.one(
      "SELECT 1 FROM core_idempotency_keys WHERE company_id=? AND actor=? AND method='POST' AND path=? AND request_key=?",
      g.s.c,
      req.actor.userId,
      req.originalUrl.split("?")[0],
      key,
    )
  )
    return res.json(
      replay(deps, req, () => {
        throw Error("Missing receipt");
      }).body,
    );
  const to = phoneOf(g, order),
    last = linksOf(g, order.id)[0];
  check(
    !last || Date.parse(instant(deps)) - Date.parse(last.sent_at) >= 60000,
    429,
    "Wait a minute before sending it again",
  );
  // The address never reaches the console, a mail folder or our own people.
  check(
    deps.deliver || (deps.config.relay && deps.config.relayToken),
    503,
    "Configure the SMS relay",
  );
  pending.add(order.id);
  try {
    const secret = token(),
      sentTo = "******" + to.mobile.slice(-4);
    try {
      await (deps.deliver || delivery({ ...deps.config, mode: "production" }))({
        kind: "vendor-order-link",
        channel: "sms",
        key: order.id + "-" + key,
        reference: order.reference,
        recipients: [to],
        link: vendorPage(deps.config.origin, secret),
      });
    } catch {
      check(false, 503, "Delivery failed. Check the delivery relay and retry");
    }
    const { body } = replay(deps, req, () => {
      const now = sendable(deps, req.actor, id);
      keepLink(now.g, now.order, now.rows, secret, sentTo);
      return { status: 200, body: { data: { sentTo } } };
    });
    return res.json(body);
  } finally {
    pending.delete(order.id);
  }
}
// ---------- the vendor's side: no login, only the address ----------
function opened(deps, secret) {
  check(
    typeof secret === "string" && /^[0-9a-f]{64}$/.test(secret),
    404,
    "This page is not open",
  );
  const link = deps.db
    .prepare(`SELECT * FROM ${table} WHERE token_check=? AND deleted_at IS NULL`)
    .get(digest(secret));
  check(
    link && termsOn(deps, link.company_id) && !link.ended_at,
    404,
    "This page is not open",
  );
  const actor = {
      companyId: link.company_id,
      userId: "vendor:" + link.vendor_id,
      name: "Vendor",
    },
    s = store(deps, actor),
    g = { deps, actor, s, projectId: link.project_id },
    order = s.find("proc_orders", link.order_id),
    rows = order && termsInForce(g, order);
  check(
    order && ["ISSUED", "CLOSED"].includes(order.state),
    404,
    "This page is not open",
  );
  // After a change of the terms the vendor gets a new address.
  check(
    termsHash(rows) === link.terms_sha256,
    409,
    "The order was changed. Ask the buyer for the new page",
  );
  return { g, link, order, rows };
}
export function vendorOrder(deps, { actor, params }) {
  const { g, link, order, rows } = opened(deps, params.token);
  if (!link.opened_at && !actor)
    g.s.save(table, { opened_at: instant(deps) }, link);
  const lines = orderLines(g, order.id),
    template = g.s.find("proc_tc_templates", order.tc_template_id);
  return {
    company: g.s.one("SELECT name FROM core_companies WHERE id=?", g.s.c).name,
    project: g.s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      g.s.c,
      g.projectId,
    ).name,
    number: order.reference,
    revision: order.revision,
    orderedOn: order.ordered_on,
    vendor: g.s.find("mdm_catalog", order.vendor_id).name,
    amountPaise: order.amount_paise,
    totalPaise: lines.reduce((n, l) => n + taxOf(l), order.amount_paise),
    lines: lines.map((l) => ({
      id: l.id,
      item: nameOf(g, l),
      quantityMilli: l.quantity_milli,
      unit: l.unit,
      amountPaise: l.taxable_paise,
    })),
    libraryNo: order.tc_library_no,
    template: template?.name ?? null,
    groups: numberClauses(rows.filter((r) => r.included)).map((x) => ({
      title: x.title,
      no: x.no,
      clauses: x.clauses.map((c) => ({
        no: c.no,
        title: c.title,
        text: c.printed,
      })),
    })),
    accepted: link.accepted_at && {
      at: link.accepted_at,
      name: link.accepted_name,
    },
    acknowledgedAt: link.acknowledged_at,
  };
}
// Our own people never tick it, even with the address in their hands.
const vendorOnly = (req) =>
  check(!req.actor, 403, "Only the vendor accepts the terms of an order");
export function acceptTerms(deps, req) {
  vendorOnly(req);
  const { g, link } = opened(deps, req.params.token),
    b = req.body ?? {},
    name = typeof b.name === "string" ? b.name.trim() : "";
  if (!link.accepted_at) {
    check(
      b.accept === true,
      422,
      "Tick that you accept the terms and conditions of this order",
    );
    check(name.length >= 3 && name.length <= 100, 422, "Write your name");
    g.s.save(
      table,
      {
        accepted_at: instant(deps),
        accepted_name: name,
        accepted_ip: req.ip ?? null,
      },
      link,
    );
  }
  return vendorOrder(deps, req);
}
export function acknowledgeOrder(deps, req) {
  vendorOnly(req);
  const { g, link } = opened(deps, req.params.token);
  check(link.accepted_at, 422, "Accept the terms and conditions first");
  if (!link.acknowledged_at)
    g.s.save(
      table,
      { acknowledged_at: instant(deps), acknowledged_ip: req.ip ?? null },
      link,
    );
  return vendorOrder(deps, req);
}
