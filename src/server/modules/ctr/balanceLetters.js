import { createHash, randomInt } from "node:crypto";
import { cash } from "../../../shared/rupees.js";
import {
  confirmEvery,
  confirmOption,
  confirmSend,
  letterReportKey,
  linkDays,
  statementFlag as flag,
  statementView as view,
} from "../../../shared/subStatements.js";
import { can } from "../../platform/authz/index.js";
import { digest, hash, matches, token } from "../../platform/auth/crypto.js";
import { emit } from "../../platform/events/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { isEnabled } from "../core/flags.js";
import { reportPaper } from "../core/reportPaper.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { delivery } from "../iam/delivery.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { find, role } from "./financeLedger.js";
import { noteAct } from "./history.js";
import { application } from "./registrationFields.js";
import { chooseProject, ctrScope, nextNumber } from "./service.js";
import { dayWords } from "./statementRows.js";
import { printable, statement } from "./statements.js";
import { ctrOption, settingOf } from "./values.js";
// The letter that asks a subcontractor to confirm the balance of a day. Its
// figures stay as they were when it was made.
export const letters = "ctr_balance_confirmations";
const pending = new Set(),
  tries = 5,
  mostCodes = 5,
  dayLong = 86400000;
const finance = (g) => role(g, "ACCMGR", "CFO");
const maySend = (g) =>
  finance(g) && can(g.actor, confirmSend, { projectId: g.projectId });
const mayMake = (g) => can(g.actor, confirmSend, { projectId: g.projectId });
const firmOf = (s, id) => {
  const firm = s.find("ctr_subcontractors", id);
  return firm && { ...firm, name: s.find("mdm_catalog", firm.partner_id).name };
};
const hint = (to) =>
  to.includes("@")
    ? to.slice(0, 1) + "•••" + to.slice(to.indexOf("@"))
    : "•••• " + to.slice(-4);
// Who answers for the accounts of the subcontractor, and how to reach them.
function contactOf(s, firm) {
  const form = application(s, firm),
    known = (r) =>
      r?.name && (r.email || /^\d{10}$/.test(r.mobile ?? "")) ? r : null,
    r = known(form.accounts) ?? known(form.owner);
  check(r, 422, "Register the accounts person of the subcontractor first");
  const mobile = /^\d{10}$/.test(r.mobile ?? "") ? r.mobile : null;
  return {
    name: r.name,
    channel: r.email ? "email" : "sms",
    to: r.email || mobile,
    // The code goes to the phone when there is one, apart from the link.
    codeChannel: mobile ? "sms" : "email",
    codeTo: mobile ?? r.email,
  };
}
const recipient = (c, channel, to) => ({
  name: c.name,
  [channel === "sms" ? "mobile" : "email"]: to,
});
async function tell(d, message) {
  // This relay must never write a link or a code to the console or a folder.
  check(
    d.deliver || (d.config.relay && d.config.relayToken),
    503,
    "Configure the SMS relay",
  );
  try {
    await (d.deliver || delivery({ ...d.config, mode: "production" }))(message);
  } catch {
    check(false, 503, "Delivery failed. Check the delivery relay and retry");
  }
}
function scope(d, actor, id, right = view) {
  const s = store(d, actor),
    letter = find(s, letters, String(id || ""));
  check(letter, 404, "Balance confirmation unavailable");
  const g = ctrScope(d, actor, letter.project_id, right, flag);
  return { ...g, letter, firm: firmOf(g.s, letter.subcontractor_id) };
}
const shown = (g, x, firm = firmOf(g.s, x.subcontractor_id)) => ({
  id: x.id,
  version: x.version,
  reference: x.reference,
  project: x.project_id,
  subcontractorId: x.subcontractor_id,
  subcontractor: firm.name,
  source: x.source,
  from: x.period_from,
  asOf: x.as_of,
  balance: x.balance_paise,
  retention: x.retention_paise,
  security: x.security_paise,
  advance: x.advance_paise,
  state: x.state,
  contact: x.contact,
  channel: x.channel,
  to: x.masked_to,
  sentAt: x.sent_at,
  sentBy: x.sent_by ? g.s.find("iam_users", x.sent_by)?.name : null,
  answeredBy: x.answered_by,
  answeredAt: x.answered_at,
  answer: x.answer_paise,
  difference: x.answer_paise == null ? null : x.answer_paise - x.balance_paise,
  words: x.answer_words,
  note: x.note_state && {
    state: x.note_state,
    words: x.note_words,
    by: x.note_by ? g.s.find("iam_users", x.note_by)?.name : null,
    at: x.note_at,
  },
  canSend: maySend(g) && ["MADE", "SENT"].includes(x.state),
  canClose: x.note_state === "OPEN" && (finance(g) || role(g, "QS")),
});
// The last day of the period that a letter is due for next.
const endOf = (day, months) => {
  const [y, m] = day.split("-").map(Number),
    last = months === 1 ? m : Math.ceil(m / 3) * 3;
  return new Date(Date.UTC(y, last, 0)).toISOString().slice(0, 10);
};
const monthsOf = (s, p) => (settingOf(s, p, confirmEvery) ? 3 : 1);
export function listLetters(d, { actor, query = {} }) {
  const { projects } = chooseProject(d, actor, "all", view),
    asked = query.projectId || "all",
    chosen = projects.filter((p) => asked === "all" || p.code === asked);
  check(chosen.length, 403, "Subcontracts access denied");
  const scopes = chosen.map((p) => ctrScope(d, actor, p.code, view, flag)),
    day = today(d);
  return {
    projects,
    project: asked,
    day,
    canMake: scopes.some(mayMake),
    runs: scopes.map((g) => ({
      project: g.projectId,
      every: !ctrOption(g.s, g.projectId, confirmOption)
        ? "Off"
        : monthsOf(g.s, g.projectId) === 3
          ? "Every quarter"
          : "Every month",
      due: ctrOption(g.s, g.projectId, confirmOption)
        ? endOf(day, monthsOf(g.s, g.projectId))
        : null,
    })),
    rows: scopes
      .flatMap((g) =>
        g.s
          .all(
            "SELECT * FROM ctr_balance_confirmations WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
            g.s.c,
            g.projectId,
          )
          .map((x) => shown(g, x)),
      )
      .sort(
        (a, b) =>
          b.asOf.localeCompare(a.asOf) ||
          b.reference.localeCompare(a.reference),
      ),
  };
}
function make(g, firm, { from, asOf, source = "HAND" }, key) {
  const { s, deps, actor, projectId } = g,
    x = statement(deps, {
      actor,
      params: { kind: "account" },
      query: { projectId, subcontractorId: firm.id, from, to: asOf },
    }),
    // Why we hold a payment stays with us, and so do the links of our pages.
    account = {
      kind: "account",
      title: x.title,
      columns: x.columns,
      totals: x.totals,
      rows: x.rows.map(({ link, hold, ...r }) =>
        r.kind === "CLOSING" ? { ...r, description: "Payable" } : r,
      ),
    };
  return s.save(letters, {
    project_id: projectId,
    reference: nextNumber(g, "SBC", key),
    subcontractor_id: firm.id,
    source,
    period_from: x.from,
    as_of: asOf,
    balance_paise: x.closing,
    retention_paise: x.held.retention,
    security_paise: x.held.security,
    advance_paise: x.held.advance,
    figures_json: JSON.stringify(account),
  });
}
export function makeLetter(d, { actor, body }, key) {
  const { subcontractorId, projectId, asOf = today(d), from } = body ?? {},
    g = ctrScope(d, actor, projectId, confirmSend, flag),
    { s } = g;
  check(can(actor, view, { projectId }), 403, "Subcontracts access denied");
  check(
    ctrOption(s, projectId, confirmOption),
    409,
    "Balance confirmations are switched off",
  );
  check(
    date(asOf) && asOf <= today(d) && (!from || (date(from) && from <= asOf)),
    422,
    "Check the dates",
  );
  const firm = valid(subcontractorId) && firmOf(s, subcontractorId);
  check(firm, 422, "Choose a subcontractor");
  check(
    !s.one(
      "SELECT 1 FROM ctr_balance_confirmations WHERE company_id=? AND project_id=? AND subcontractor_id=? AND as_of=? AND state IN ('MADE','SENT') AND deleted_at IS NULL",
      s.c,
      projectId,
      firm.id,
      asOf,
    ),
    409,
    "There is already a letter for this day",
  );
  return getLetter(d, {
    actor,
    params: { id: make(g, firm, { from, asOf }, key) },
  });
}
export function getLetter(d, { actor, params }) {
  const g = scope(d, actor, params.id);
  return {
    ...shown(g, g.letter, g.firm),
    account: JSON.parse(g.letter.figures_json),
  };
}
// The letter as a paper: the account, the money held and what we ask.
export function letterSheet(d, actor, id) {
  const { letter: x, firm } = scope(d, actor, id),
    result = {
      key: "balance-letter",
      logKey: letterReportKey,
      projectId: x.project_id,
      asOf: x.as_of,
      from: x.period_from,
      to: x.as_of,
      title: "Balance confirmation " + x.reference,
      name: firm.name,
      filters: { id: x.id },
      ...printable(JSON.parse(x.figures_json)),
      notes: [
        "By our books we owe you " +
          cash(x.balance_paise) +
          " on " +
          dayWords(x.as_of),
        "Money held: retention " +
          cash(x.retention_paise) +
          (x.security_paise
            ? ", security deposit " + cash(x.security_paise)
            : "") +
          ", advance left with you " +
          cash(x.advance_paise),
        "Open the link and answer Agreed, or Not agreed with your figure",
        "Payments: Not posted yet (Step 23)",
      ].join(" · "),
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export const printLetter = (d, r) => {
  const q = { format: "pdf", ...r.query };
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(d, r.actor, letterSheet(d, r.actor, r.params.id), {
    ...q,
    id: r.params.id,
  });
};
function ready(g) {
  check(maySend(g), 403, "Only Finance sends a balance confirmation");
  check(
    ["MADE", "SENT"].includes(g.letter.state),
    409,
    "The subcontractor has answered this letter",
  );
}
// Finance sends the link. The subcontractor needs no login: the link opens the
// letter, and a code on their phone signs the answer.
export async function sendLetter(d, req, res) {
  const g = scope(d, req.actor, req.params.id),
    { s, letter: x } = g,
    key = req.get("Idempotency-Key");
  check(valid(key), 422, "Idempotency-Key required");
  check(!pending.has(x.id), 409, "Already sending");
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
    c = contactOf(s, g.firm),
    raw = token();
  check(
    !x.sent_at || Date.parse(at) - Date.parse(x.sent_at) >= 60000,
    429,
    "Wait a minute before sending it again",
  );
  pending.add(x.id);
  try {
    await tell(d, {
      kind: "balance-confirmation",
      channel: c.channel,
      key: x.id + "-" + key,
      reference: x.reference,
      amountPaise: x.balance_paise,
      recipients: [recipient(c, c.channel, c.to)],
      link: (d.config.origin ?? "") + "/#statement?" + raw,
    });
    const { body } = replay(d, req, () => {
      const now = scope(d, req.actor, x.id);
      ready(now);
      s.save(
        letters,
        {
          state: "SENT",
          contact: c.name,
          channel: c.channel,
          masked_to: hint(c.to),
          sent_by: req.actor.userId,
          sent_at: at,
          // A new link ends the old one.
          link_check: digest(raw),
          link_until: new Date(
            Date.parse(at) + linkDays * dayLong,
          ).toISOString(),
          code_check: null,
          codes: 0,
          attempts: 0,
        },
        now.letter,
      );
      return {
        status: 200,
        body: {
          data: getLetter(d, { actor: req.actor, params: { id: x.id } }),
        },
      };
    });
    return res.json(body);
  } finally {
    pending.delete(x.id);
  }
}
// What Finance and the Quantity Surveyor found, once the figures agree.
export function closeNote(d, { actor, params, body }) {
  const g = scope(d, actor, params.id),
    { s, letter: x } = g,
    words = String(body?.words ?? "").trim();
  check(finance(g) || role(g, "QS"), 403, "Subcontracts access denied");
  check(x.note_state === "OPEN", 409, "This note is closed");
  check(words.length >= 5 && words.length <= 1000, 422, "Give a reason");
  s.save(
    letters,
    {
      note_state: "CLOSED",
      note_words: words,
      note_by: s.me,
      note_at: instant(d),
    },
    x,
  );
  return getLetter(d, { actor, params });
}
// --- The page of the subcontractor. There is no login, only the link. ---
function byLink(d, body) {
  const raw = body?.token,
    gone = "This link has ended. Ask for a new one";
  check(typeof raw === "string" && /^[a-f0-9]{64}$/.test(raw), 404, gone);
  const x = d.db
    .prepare(
      "SELECT * FROM ctr_balance_confirmations WHERE link_check=? AND deleted_at IS NULL",
    )
    .get(digest(raw));
  check(x && x.link_until > instant(d), 404, gone);
  // The letter speaks for the person who sent it, for as long as they may.
  const actor = store(d, { companyId: x.company_id, userId: null }).person(
    x.sent_by,
  );
  check(actor, 404, gone);
  const g = scope(d, actor, x.id);
  return { ...g, contact: () => contactOf(g.s, g.firm) };
}
function openLetter(d, body) {
  const { s, letter: x, firm } = byLink(d, body);
  return {
    company: s.one("SELECT name FROM core_companies WHERE id=?", s.c).name,
    project: s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      x.project_id,
    ).name,
    subcontractor: firm.name,
    reference: x.reference,
    from: x.period_from,
    asOf: x.as_of,
    balance: x.balance_paise,
    retention: x.retention_paise,
    security: x.security_paise,
    advance: x.advance_paise,
    account: JSON.parse(x.figures_json),
    state: x.state,
    answer: x.answer_paise,
    words: x.answer_words,
    answeredAt: x.answered_at,
  };
}
async function sendCode(d, body) {
  const g = byLink(d, body),
    { s, letter: x } = g,
    at = instant(d);
  check(x.state === "SENT", 409, "This letter is answered already");
  check(
    !x.code_at || Date.parse(at) - Date.parse(x.code_at) >= 60000,
    429,
    "Wait a minute before requesting another code",
  );
  check(x.codes < mostCodes, 429, "Ask us for a new link");
  check(!pending.has(x.id), 409, "Already sending");
  const c = g.contact(),
    code = String(randomInt(100000, 1000000));
  pending.add(x.id);
  try {
    await tell(d, {
      kind: "balance-confirmation-code",
      channel: c.codeChannel,
      key: x.id + "-" + x.codes + "-" + x.version,
      reference: x.reference,
      recipients: [recipient(c, c.codeChannel, c.codeTo)],
      code,
    });
    s.save(
      letters,
      {
        code_check: hash(code + ":" + c.codeTo),
        code_at: at,
        codes: x.codes + 1,
        attempts: 0,
      },
      find(s, letters, x.id),
    );
  } finally {
    pending.delete(x.id);
  }
  return { sent: true, to: hint(c.codeTo) };
}
function answer(d, body) {
  return atomic(d.db, () => {
    const g = byLink(d, body),
      { s, letter: x, actor, projectId } = g,
      { agreed, paise = null } = body,
      words = String(body.words ?? "").trim(),
      at = instant(d);
    check(x.state === "SENT", 409, "This letter is answered already");
    check(typeof agreed === "boolean", 422, "Choose Agreed or Not agreed");
    check(
      agreed || (Number.isSafeInteger(paise) && paise >= 0),
      422,
      "Enter your figure",
    );
    check(
      words.length <= 1000 && (agreed || words.length >= 5),
      422,
      "Give a reason",
    );
    const c = g.contact();
    check(
      x.code_check &&
        x.attempts < tries &&
        Date.parse(at) - Date.parse(x.code_at) < 600000,
      422,
      "Request a new code",
    );
    if (
      typeof body.code !== "string" ||
      !/^\d{6}$/.test(body.code) ||
      !matches(body.code + ":" + c.codeTo, x.code_check)
    ) {
      s.save(letters, { attempts: x.attempts + 1 }, x);
      return { wrongCode: true };
    }
    s.save(
      letters,
      {
        state: agreed ? "AGREED" : "NOT_AGREED",
        answered_by: c.name,
        answered_at: at,
        answer_paise: agreed ? x.balance_paise : paise,
        answer_words: words || null,
        code_check: null,
        ...(!agreed && { note_state: "OPEN" }),
      },
      x,
    );
    noteAct(g, letters, x.id, agreed ? "agreed" : "not agreed", {
      by: c.name,
      comment: words || null,
    });
    if (agreed)
      emit(d, actor, "ctr.balance.confirmed", {
        projectId,
        docNo: x.reference,
        docId: x.id,
        subcontractorId: x.subcontractor_id,
        asOf: x.as_of,
        amountPaise: x.balance_paise,
      });
    return openLetter(d, body);
  });
}
// The four calls of that page. Each carries the link in its body, so that no
// address and no log holds it.
export function mountAnswers(api, d) {
  const path = "/ctr/balance-answers",
    on = (part, run) =>
      api.post(path + part, async (req, res) => {
        res.set("Cache-Control", "no-store");
        const data = await run(d, req.body);
        if (data?.wrongCode)
          return res.status(422).json({
            error: { code: "INVALID_CODE", message: "Check the code" },
          });
        return res.json({ data });
      });
  on("/open", openLetter);
  on("/code", sendCode);
  on("/answer", answer);
}
// --- The run at the end of a quarter or a month. ---
const lastRun = new WeakMap();
export function scheduledLetters(d) {
  const { db } = d,
    day = today(d);
  if (lastRun.get(db) === day) return 0;
  let made = 0;
  for (const p of db
    .prepare(
      "SELECT company_id,code FROM proj_projects WHERE deleted_at IS NULL ORDER BY company_id,code",
    )
    .all()) {
    if (!isEnabled(db, flag, d.config.mode, p.company_id)) continue;
    const base = store(d, { companyId: p.company_id, userId: null });
    if (!ctrOption(base, p.code, confirmOption)) continue;
    const months = monthsOf(base, p.code),
      // The end of the period of today, or the one before it when the server
      // was off that day.
      ends = [endOf(day, months), offset(startOf(day, months), -1)],
      asOf = ends.find((e) => e <= day && e >= offset(day, -7));
    if (!asOf) continue;
    const actor = base.person(base.role("ACCMGR", p.code)?.id);
    if (!actor || !can(actor, confirmSend, { projectId: p.code })) continue;
    const g = ctrScope(d, actor, p.code, confirmSend, flag),
      { s } = g;
    for (const { id } of s.all(
      `SELECT DISTINCT r.id FROM ctr_subcontractors r JOIN ctr_work_orders o ON o.subcontractor_id=r.id
       WHERE r.company_id=? AND o.project_id=? AND r.deleted_at IS NULL AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED')
       AND NOT EXISTS(SELECT 1 FROM ctr_balance_confirmations b WHERE b.company_id=r.company_id AND b.project_id=o.project_id AND b.subcontractor_id=r.id AND b.as_of=? AND b.deleted_at IS NULL) ORDER BY r.id`,
      s.c,
      p.code,
      asOf,
    )) {
      atomic(db, () =>
        make(
          g,
          firmOf(s, id),
          { from: startOf(asOf, months), asOf, source: "RUN" },
          "run-" + asOf + "-" + id,
        ),
      );
      made++;
    }
  }
  lastRun.set(db, day);
  return made;
}
const startOf = (day, months) => {
  const [y, m] = day.split("-").map(Number),
    first = months === 1 ? m : Math.floor((m - 1) / 3) * 3 + 1;
  return y + "-" + String(first).padStart(2, "0") + "-01";
};
// The letters that wait for Finance, and the answers that do not agree.
export function letterNeeds(d, actor, projectId) {
  if (
    !isEnabled(d.db, flag, d.config.mode, actor.companyId) ||
    !can(actor, view, { projectId })
  )
    return [];
  const g = { deps: d, actor, s: store(d, actor), projectId },
    mine = finance(g),
    surveyor = role(g, "QS");
  if (!mine && !surveyor) return [];
  return g.s
    .all(
      "SELECT * FROM ctr_balance_confirmations WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND (note_state='OPEN' OR state='MADE') ORDER BY reference",
      g.s.c,
      projectId,
    )
    .filter((x) => x.note_state === "OPEN" || mine)
    .map((x) => {
      const since = x.answered_at ?? x.created_at;
      return {
        id: "ctr-" + x.id,
        project: projectId,
        module: "ctr",
        kind: "task",
        title:
          x.reference +
          " · " +
          (x.note_state === "OPEN"
            ? "The balance does not agree"
            : "Send the balance confirmation"),
        detail: firmOf(g.s, x.subcontractor_id).name,
        due: null,
        since,
        updatedAt: since,
        link:
          "/ctr/balance-confirmations?" +
          new URLSearchParams({ id: x.id, project: projectId }),
      };
    });
}
