import { noteAct } from "./history.js";
import { startReview, reviewedSheet } from "./jmsReview.js";
import { randomInt } from "node:crypto";
import { hash, matches } from "../../platform/auth/crypto.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { delivery } from "../iam/delivery.js";
import { application } from "./registrationFields.js";
import { party } from "./workOrders.js";
import {
  context,
  create,
  detail,
  evidence,
  linesOf,
  setting,
} from "./measurements.js";
const pending = new Set();
export function representative(g) {
  const form = application(g.s, party(g, g.o.subcontractor_id));
  const r = [form.site, form.owner].find(
    (x) => x?.signMeasurements && x.name && /^\d{10}$/.test(x.mobile),
  );
  check(r, 422, "Register the subcontractor contact first");
  return r;
}
function current(g) {
  check(
    ["APPROVED", "ISSUED"].includes(g.o.state) &&
      g.o.revision === g.m.order_revision,
    409,
    "Work order changed",
  );
}
export async function sendCode(d, req, res) {
  const g = context(d, req.actor, req.params.id, create),
    { s, m } = g,
    key = req.get("Idempotency-Key");
  check(valid(key), 422, "Idempotency-Key required");
  check(!pending.has(m.id), 409, "Already sending");
  const old = s.one(
    "SELECT id FROM core_idempotency_keys WHERE company_id=? AND actor=? AND method='POST' AND path=? AND request_key=?",
    s.c,
    req.actor.userId,
    req.originalUrl.split("?")[0],
    key,
  );
  if (old)
    return res.json(
      replay(d, req, () => {
        throw Error("Missing receipt");
      }).body,
    );
  current(g);
  check(
    ["DRAFT", "TO_SIGN"].includes(m.state),
    409,
    "Check measurement status",
  );
  const lines = linesOf(g);
  check(lines.length, 422, "Add a measurement line");
  const minimum = Math.max(
    setting(g, "ctr.jms.min_photos"),
    Number(
      lines.some((l) => JSON.parse(l.working || "{}").kind === "milestone"),
    ),
  );
  check(
    evidence(g).filter((f) => f.photo).length >= minimum,
    422,
    "Add photos with time and GPS",
  );
  const at = instant(d),
    r = representative(g);
  check(
    !m.sent_at || Date.parse(at) - Date.parse(m.sent_at) >= 60000,
    429,
    "Wait a minute before requesting another code",
  );
  pending.add(m.id);
  try {
    const code = String(randomInt(100000, 1000000));
    // This relay must never write a development code to the console or mail folder.
    check(
      d.deliver || (d.config.relay && d.config.relayToken),
      503,
      "Configure the SMS relay",
    );
    try {
      await (d.deliver || delivery({ ...d.config, mode: "production" }))({
        kind: "measurement-code",
        channel: "sms",
        key: m.id + "-" + key,
        reference: m.reference,
        recipients: [{ name: r.name, mobile: r.mobile }],
        code,
      });
    } catch {
      check(false, 503, "Delivery failed. Check the delivery relay and retry");
    }
    const result = replay(d, req, () => {
      current(context(d, req.actor, m.id, create));
      s.save(
        "ctr_measurements",
        {
          state: "TO_SIGN",
          sent_at: at,
          sign_check: hash(code + ":" + r.mobile),
          attempts: 0,
          masked_mobile: "******" + r.mobile.slice(-4),
          representative: r.name,
        },
        m,
      );
      return {
        status: 200,
        body: { data: detail(context(d, req.actor, m.id)) },
      };
    });
    return res.json(result.body);
  } finally {
    pending.delete(m.id);
  }
}
export function sign(g, b, key) {
  const { s, m } = g,
    at = instant(g.deps);
  if (b.submitForReview === true) {
    check(
      reviewedSheet(g.deps, g.actor, m.id).canSubmitReview,
      409,
      "Check measurement status",
    );
    startReview(g, key + "-review");
    return reviewedSheet(g.deps, g.actor, m.id);
  }
  check(m.state === "TO_SIGN", 409, "Check measurement status");
  const fields = { sign_check: null, sent_at: null };
  if (b.notAgreed === true) {
    check(valid(b.remark), 422, "Give a reason");
    s.save(
      "ctr_measurements",
      { ...fields, state: "NOT_AGREED", remark: b.remark.trim() },
      m,
    );
    noteAct(g, "ctr_measurements", m.id, "not agreed", {
      by: m.representative,
      comment: b.remark.trim(),
    });
  } else {
    current(g);
    const r = representative(g);
    check(
      m.sign_check &&
        m.attempts < 3 &&
        Date.parse(at) - Date.parse(m.sent_at) < 300000 &&
        r.name === m.representative &&
        m.masked_mobile.endsWith(r.mobile.slice(-4)),
      422,
      "Request a new code",
    );
    if (
      typeof b.code !== "string" ||
      !/^\d{6}$/.test(b.code) ||
      !matches(b.code + ":" + r.mobile, m.sign_check)
    ) {
      s.save(
        "ctr_measurements",
        { attempts: m.attempts + 1, ...(m.attempts >= 2 ? fields : {}) },
        m,
      );
      return { wrongCode: true };
    }
    check(
      Number.isFinite(b.lat) &&
        Math.abs(b.lat) <= 90 &&
        Number.isFinite(b.lng) &&
        Math.abs(b.lng) <= 180,
      422,
      "Invalid GPS location",
    );
    s.save(
      "ctr_measurements",
      {
        ...fields,
        state: "TO_CHECK",
        signed_at: at,
        signed_by: r.name,
        sign_place: JSON.stringify({ lat: b.lat, lng: b.lng }),
      },
      m,
    );
    noteAct(g, "ctr_measurements", m.id, "sign", { by: r.name });
    startReview(context(g.deps, g.actor, m.id), key + "-review");
  }
  return detail(context(g.deps, g.actor, m.id));
}
