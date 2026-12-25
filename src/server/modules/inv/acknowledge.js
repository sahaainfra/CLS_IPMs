import { randomInt } from "node:crypto";
import { hash, matches } from "../../platform/auth/crypto.js";
import { can } from "../../platform/authz/index.js";
import { acknowledgeHours, issueCreate } from "../../../shared/stores.js";
import { check, valid } from "../eng/validators.js";
import { delivery } from "../iam/delivery.js";
import { atomic, instant } from "../updates/store.js";
// Who took material over: the receiver on their own phone, a code that went to
// the phone of a person without a sign-in, or the signed paper slip.
const mostTries = 5,
  hour = 3600000;
export function person(b) {
  const name = String(b?.name ?? "").trim(),
    mobile = String(b?.mobile ?? "").replace(/\s/g, "");
  check(
    valid(name) && name.length >= 3 && name.length <= 80,
    422,
    "Enter the name of the receiver",
  );
  check(
    !mobile || /^\d{10}$/.test(mobile),
    422,
    "Enter a mobile number of 10 digits",
  );
  return { name, mobile };
}
// The number itself is not kept, only its last four digits. The code leaves
// after everything is saved.
export function sendCode(g, table, id, mobile) {
  const { s, deps } = g,
    code = String(randomInt(100000, 1000000)),
    code_until = new Date(
      Date.parse(instant(deps)) + acknowledgeHours * hour,
    ).toISOString(),
    code_hash = hash(code);
  s.save(
    table,
    { code_hash, code_until, code_tries: 0, receiver_last4: mobile.slice(-4) },
    s.find(table, id),
  );
  setImmediate(() => {
    if (s.find(table, id)?.code_hash !== code_hash) return;
    Promise.resolve()
      .then(() =>
        (deps.deliver ?? delivery(deps.config))({
          to: mobile,
          channel: "sms",
          code,
          expiresAt: code_until,
        }),
      )
      .catch(() => console.error("Stores code delivery unavailable"));
  });
}
export const mayKeep = (g) =>
  can(g.actor, issueCreate, { projectId: g.projectId });
export function resendCode(g, table, row, b) {
  check(mayKeep(g), 403, "Stores access denied");
  check(row.receiver_name, 409, "The receiver confirms on their own phone");
  check(!row.acknowledged_at, 409, "It is confirmed already");
  const { mobile } = person({ name: row.receiver_name, mobile: b?.mobile });
  check(mobile, 422, "Enter a mobile number of 10 digits");
  atomic(g.deps.db, () => sendCode(g, table, row.id, mobile));
}
// Answers a wrong code instead of refusing it, so that the tries are counted.
export function confirmReceipt(g, table, row, b, attach) {
  const { s, deps } = g,
    done = (how, name) =>
      s.save(
        table,
        {
          acknowledged_by: s.me,
          acknowledged_at: instant(deps),
          acknowledged_how: how,
          acknowledged_name: name,
          code_hash: null,
        },
        s.find(table, row.id),
      );
  if (row.acknowledged_at) return {};
  if (b?.code !== undefined) {
    check(mayKeep(g), 403, "Stores access denied");
    check(
      row.code_hash && row.code_until > instant(deps),
      409,
      "The code has ended. Send a new one",
    );
    check(
      row.code_tries < mostTries,
      409,
      "Too many wrong codes. Send a new one",
    );
    if (!matches(String(b.code).trim(), row.code_hash)) {
      s.save(table, { code_tries: row.code_tries + 1 }, row);
      return { wrongCode: true, triesLeft: mostTries - row.code_tries - 1 };
    }
    done("CODE", row.receiver_name);
    return {};
  }
  if (b?.fileId) {
    check(mayKeep(g), 403, "Stores access denied");
    attach(b.fileId);
    done("PAPER", row.receiver_name ?? s.person(row.issued_to)?.name ?? null);
    return {};
  }
  check(
    row.issued_to && row.issued_to === s.me,
    403,
    "Only the receiver can confirm this",
  );
  done("APP", g.actor.name);
  return {};
}
export const acknowledgement = (s, row) => ({
  at: row.acknowledged_at,
  how: row.acknowledged_how,
  name: row.acknowledged_name,
  // Who wrote it down, where the receiver has no sign-in.
  by:
    row.acknowledged_at && row.acknowledged_how !== "APP"
      ? (s.person(row.acknowledged_by)?.name ?? null)
      : null,
  mobile:
    row.acknowledged_how === "CODE" && row.receiver_last4
      ? "••••" + row.receiver_last4
      : null,
});
