import { noteAct } from "./history.js";
import { randomInt } from "node:crypto";
import { hash, matches } from "../../platform/auth/crypto.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { delivery } from "../iam/delivery.js";
import { instant } from "../updates/store.js";
import {
  debitAnswerDays,
  debitMake as make,
} from "../../../shared/debitNotes.js";
import { application } from "./registrationFields.js";
import { detail, entry, noteScope, toManager } from "./debitNotes.js";
import { canMake, notes } from "./debitWorking.js";
import { settingOf } from "./values.js";
const pending = new Set(),
  tries = 5,
  day = 86400000;
// The person of the subcontractor who answers debit notes.
export function answerer(g) {
  const form = application(g.s, g.firm),
    r = [form.site, form.owner].find(
      (x) => x?.acknowledgeDebit && x.name && /^\d{10}$/.test(x.mobile),
    );
  check(r, 422, "Register who acknowledges debit notes for the subcontractor");
  return r;
}
function ready(g) {
  const { note: n, o } = g;
  check(canMake(g, n.kind), 403, "Subcontracts access denied");
  check(
    n.state === "DRAFT" || (n.state === "SENT" && !n.answer),
    409,
    "The debit note is already answered or decided",
  );
  check(
    ["APPROVED", "ISSUED"].includes(o.state),
    409,
    "The work order is closed",
  );
  check(n.cost_code, 422, "Choose the cost code it gives back to");
}
export async function sendNote(d, req, res) {
  const g = noteScope(d, req.actor, req.params.id, make),
    { s, note: n } = g,
    key = req.get("Idempotency-Key");
  check(valid(key), 422, "Idempotency-Key required");
  check(!pending.has(n.id), 409, "Already sending");
  if (
    s.one(
      "SELECT id FROM core_idempotency_keys WHERE company_id=? AND actor=? AND method='POST' AND path=? AND request_key=?",
      s.c,
      req.actor.userId,
      req.originalUrl.split("?")[0],
      key,
    )
  )
    return res.json(
      replay(d, req, () => {
        throw Error("Missing receipt");
      }).body,
    );
  ready(g);
  const at = instant(d),
    r = answerer(g);
  check(
    !n.code_at || Date.parse(at) - Date.parse(n.code_at) >= 60000,
    429,
    "Wait a minute before requesting another code",
  );
  pending.add(n.id);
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
        kind: "debit-note-code",
        channel: "sms",
        key: n.id + "-" + key,
        reference: n.reference,
        amountPaise: n.amount_paise,
        recipients: [{ name: r.name, mobile: r.mobile }],
        code,
      });
    } catch {
      check(false, 503, "Delivery failed. Check the delivery relay and retry");
    }
    const result = replay(d, req, () => {
      const now = noteScope(d, req.actor, n.id, make);
      ready(now);
      const first = now.note.state === "DRAFT";
      s.save(
        notes,
        {
          code_check: hash(code + ":" + r.mobile),
          code_at: at,
          attempts: 0,
          masked_mobile: "******" + r.mobile.slice(-4),
          representative: r.name,
          // A new code does not give more days to answer.
          ...(first && {
            state: "SENT",
            sent_by: req.actor.userId,
            sent_at: at,
            answer_due_at: new Date(
              Date.parse(at) + settingOf(s, now.projectId, debitAnswerDays) * day,
            ).toISOString(),
          }),
          history: entry(now, first ? "Sent" : "New code sent", r.name),
        },
        now.note,
      );
      return {
        status: 200,
        body: { data: detail(noteScope(d, req.actor, n.id)) },
      };
    });
    return res.json(result.body);
  } finally {
    pending.delete(n.id);
  }
}
const words = (b) => {
  check(
    b.remark === undefined ||
      (typeof b.remark === "string" && b.remark.length <= 1000),
    422,
    "Check remarks",
  );
  return (b.remark ?? "").trim();
};
function open(d, r) {
  const g = noteScope(d, r.actor, r.params.id, make);
  check(
    g.note.state === "SENT" && !g.note.answer,
    409,
    "The debit note is already answered or decided",
  );
  return g;
}
function answered(g, answer, remark, key) {
  const { s, note: n } = g;
  s.save(
    notes,
    {
      answer,
      answer_words: remark || null,
      answered_by: n.representative,
      answered_at: instant(g.deps),
      code_check: null,
      history: entry(
        { ...g, actor: { name: n.representative } },
        answer === "DISPUTED" ? "Disputed" : "Acknowledged",
        remark,
        { with: g.actor.name },
      ),
    },
    n,
  );
  noteAct(g, notes, n.id, answer === "DISPUTED" ? "dispute" : "acknowledge", {
    by: n.representative,
    comment: remark || null,
  });
  toManager(noteScope(g.deps, g.actor, n.id), key + "-submit");
  return detail(noteScope(g.deps, g.actor, n.id));
}
export function acknowledge(d, r, key) {
  const g = open(d, r),
    { s, note: n } = g,
    b = r.body || {},
    remark = words(b),
    who = answerer(g);
  check(
    n.code_check &&
      n.attempts < tries &&
      who.name === n.representative &&
      n.masked_mobile.endsWith(who.mobile.slice(-4)),
    422,
    "Request a new code",
  );
  if (
    typeof b.code !== "string" ||
    !/^\d{6}$/.test(b.code) ||
    !matches(b.code + ":" + who.mobile, n.code_check)
  ) {
    s.save(notes, { attempts: n.attempts + 1 }, n);
    return { wrongCode: true };
  }
  return answered(g, "ACKNOWLEDGED", remark, key);
}
// A dispute needs their words. It takes nothing from the subcontractor, so it
// needs no code.
export function dispute(d, r, key) {
  const g = open(d, r),
    remark = words(r.body || {});
  check(remark, 422, "Write what the subcontractor says");
  return answered(g, "DISPUTED", remark, key);
}
