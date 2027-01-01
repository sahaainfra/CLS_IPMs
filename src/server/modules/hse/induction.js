// The safety induction of a site: what a new worker is told, in three languages,
// with its questions and an own short video; the times when it is held; and the
// answers of each worker with a signature. A pass makes the induction that the gate
// and every permit ask for.
import { workerEdit, workerFlag, workerView } from "../../../shared/hse.js";
import { inductionBlocks } from "../../../shared/hseWorkers.js";
import { listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { photosShown } from "../qa/testFiles.js";
import { may, nameOf, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import {
  firmName,
  hseRecord,
  hseScope,
  linkPaper,
  momentOf,
  oneOf,
  onlineOnly,
  paperFileOf,
  personHere,
} from "./service.js";
import { workers } from "./workers.js";
export const contents = "hse_induction_contents",
  bookings = "hse_induction_bookings";
const sessions = "hse_induction_sessions",
  languages = { en: "English", te: "Telugu", hi: "Hindi" };
// ---------- what is told ----------
const inForce = (g) =>
  g.s.one(
    "SELECT * FROM hse_induction_contents WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
const three = (x, message, most) =>
  Object.fromEntries(
    Object.keys(languages).map((l) => [l, textOf(x?.[l], message, { needed: true, most })]),
  );
const questionOf = (q) => {
  const options = listOf(q?.options, "Write two to four answers", 4).map((o) => three(o, "Write two to four answers", 200));
  check(options.length >= 2, 422, "Write two to four answers");
  check(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < options.length, 422, "Choose the right answer");
  return { text: three(q.text, "Write the question in the three languages", 300), options, answer: q.answer };
};
// A change is a new revision. Who was inducted before keeps the induction.
export function saveContent(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, workerEdit, workerFlag);
  onlineOnly(b);
  const texts = Object.fromEntries(
      Object.keys(languages).map((l) => [
        l,
        Object.fromEntries(
          Object.keys(inductionBlocks).map((k) => [
            k,
            textOf(b.texts?.[l]?.[k], "Write every part in the three languages", { needed: true, most: 1500 }),
          ]),
        ),
      ]),
    ),
    questions = listOf(b.questions, "Write at least one question", 20).map(questionOf),
    old = inForce(g),
    pass = wholeOf(b.passPercent, "Write the pass mark", { needed: true, most: 100 }),
    days = wholeOf(b.validDays, "Write for how many days an induction counts", { needed: true, most: 1826 });
  check(questions.length, 422, "Write at least one question");
  check(pass > 0, 422, "Write the pass mark");
  check(days > 0, 422, "Write for how many days an induction counts");
  check((old?.version ?? null) === (b.version ?? null), 409, "This record changed. Compare both versions.");
  return atomic(deps.db, () => {
    if (old) g.s.save(contents, { state: "REPLACED" }, old);
    g.s.save(contents, {
      project_id: g.projectId,
      revision: (old?.revision ?? -1) + 1,
      texts_json: JSON.stringify(texts),
      questions_json: JSON.stringify(questions),
      pass_percent: pass,
      valid_days: days,
    });
    return contentView(g);
  });
}
// The newest video of the site: it stays when the words change.
const videoOf = (g) =>
  g.s.one(
    `SELECT l.file_id FROM core_record_files l JOIN hse_induction_contents c ON c.id=l.entity_id WHERE l.company_id=? AND l.entity_type='hse_induction_contents'
       AND l.kind='VIDEO' AND l.deleted_at IS NULL AND c.project_id=? ORDER BY l.created_at DESC,l.rowid DESC LIMIT 1`,
    g.s.c,
    g.projectId,
  )?.file_id;
function contentView(g) {
  const row = inForce(g),
    edit = may(g, workerEdit),
    video = videoOf(g);
  return (
    row && {
      id: row.id,
      version: row.version,
      revision: row.revision,
      texts: JSON.parse(row.texts_json),
      // The right answers are for the person who holds the induction.
      questions: JSON.parse(row.questions_json).map(({ answer, ...q }) => (edit ? { ...q, answer } : q)),
      passPercent: row.pass_percent,
      validDays: row.valid_days,
      changedOn: row.created_at,
      changedBy: nameOf(g.s, row.created_by),
      video: video ? (photosShown(g, [video])[0] ?? null) : null,
    }
  );
}
// ---------- when it is held ----------
export const nextSession = (g, at) =>
  g.s.one(
    "SELECT * FROM hse_induction_sessions WHERE company_id=? AND project_id=? AND state='PLANNED' AND held_at>=? AND deleted_at IS NULL ORDER BY held_at,rowid LIMIT 1",
    g.s.c,
    g.projectId,
    at,
  );
// A worker stands once in a session.
export function book(g, session, w) {
  const row = g.s.one(
    "SELECT * FROM hse_induction_bookings WHERE company_id=? AND session_id=? AND worker_id=? AND deleted_at IS NULL",
    g.s.c,
    session.id,
    w.id,
  );
  return (
    row ??
    g.s.find(bookings, g.s.save(bookings, { project_id: g.projectId, session_id: session.id, worker_id: w.id }))
  );
}
export function planSession(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, workerEdit, workerFlag),
    at = momentOf(b.at, "Check the time"),
    trainer = personHere(g, b.trainerId, workerEdit);
  onlineOnly(b);
  // An induction that starts at once may be written a few minutes later.
  check(Date.parse(at) >= Date.parse(instant(deps)) - 3600000, 422, "Check the time");
  return atomic(deps.db, () => {
    const id = g.s.save(sessions, {
      project_id: g.projectId,
      held_at: at,
      place: textOf(b.place, "Write the place", { needed: true }),
      trainer_id: trainer?.userId ?? actor.userId,
    });
    return sessionPage(g, g.s.find(sessions, id));
  });
}
const sessionOf = (deps, r, right = workerEdit) => {
  const { row, ...g } = hseRecord(deps, r.actor, sessions, r.params?.id, right, workerFlag);
  return { g, row };
};
export function cancelSession(deps, r) {
  const { g, row } = sessionOf(deps, r),
    b = r.body ?? {};
  onlineOnly(b);
  sameVersion(row, b, () => sessionPage(g, row));
  check(row.state === "PLANNED", 409, "This induction was cancelled");
  check(
    !g.s.one("SELECT 1 FROM hse_induction_bookings WHERE session_id=? AND state<>'BOOKED' AND deleted_at IS NULL", row.id),
    409,
    "Workers were inducted here already",
  );
  return atomic(deps.db, () => {
    g.s.save(
      sessions,
      { state: "CANCELLED", cancel_reason: textOf(b.reason, "Give a reason", { needed: true, most: 300 }) },
      row,
    );
    return sessionPage(g, g.s.find(sessions, row.id));
  });
}
const workerHere = (g, b) => {
  const w =
    (valid(b.workerId) && g.s.find(workers, b.workerId)) ||
    (typeof b.code === "string" &&
      g.s.one(
        "SELECT * FROM hse_workers WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        b.code.trim().toUpperCase(),
      ));
  check(w && w.project_id === g.projectId, 422, "This card is not known at this site");
  // A worker on the removal list takes the induction again before coming back.
  check(w.state !== "LEFT", 422, "This worker does not work here now");
  return w;
};
export function bookWorker(deps, r) {
  const { g, row } = sessionOf(deps, r);
  onlineOnly(r.body);
  check(row.state === "PLANNED", 409, "This induction was cancelled");
  return atomic(deps.db, () => {
    book(g, row, workerHere(g, r.body ?? {}));
    return sessionPage(g, row);
  });
}
// The answers of one worker, with the signature or the thumb mark. A pass makes the
// induction from today for the days of the site; who does not pass answers again.
export function takeResult(deps, r) {
  const { g, row } = sessionOf(deps, r),
    b = r.body ?? {};
  onlineOnly(b);
  check(row.state === "PLANNED", 409, "This induction was cancelled");
  check(row.held_at <= instant(deps), 409, "This induction has not started yet");
  const content = inForce(g),
    w = workerHere(g, b);
  check(content, 422, "Write the induction of this site first");
  const questions = JSON.parse(content.questions_json),
    answers = listOf(b.answers, "Answer every question", 20),
    language = oneOf(b.language, languages, "Choose the language"),
    signature = paperFileOf(g, b.signatureFileId, "The worker signs first");
  check(
    answers.length === questions.length &&
      answers.every((a, i) => Number.isInteger(a) && a >= 0 && a < questions[i].options.length),
    422,
    "Answer every question",
  );
  const score = Math.floor((answers.filter((a, i) => a === questions[i].answer).length * 100) / questions.length),
    passed = score >= content.pass_percent;
  return atomic(deps.db, () => {
    const booking = book(g, row, w);
    check(booking.state !== "PASSED", 409, "This worker has passed already");
    const induction = passed
      ? g.s.save("hse_inductions", {
          project_id: g.projectId,
          worker_id: w.id,
          held_on: g.day,
          valid_to: offset(g.day, content.valid_days),
          file_id: signature,
          session_id: row.id,
          content_id: content.id,
          score_percent: score,
        })
      : null;
    g.s.save(
      bookings,
      {
        state: passed ? "PASSED" : "FAILED",
        content_id: content.id,
        language,
        answers_json: JSON.stringify(answers),
        score_percent: score,
        signature_file_id: signature,
        induction_id: induction,
      },
      booking,
    );
    linkPaper(g, bookings, booking.id, signature, "SIGNATURE");
    return { ...sessionPage(g, row), result: { code: w.code, passed, score, passPercent: content.pass_percent } };
  });
}
// ---------- reading ----------
const people = (g, session) =>
  g.s
    .all(
      `SELECT b.*,w.code,w.name,w.trade,w.subcontractor_id,i.valid_to FROM hse_induction_bookings b JOIN hse_workers w ON w.id=b.worker_id
       LEFT JOIN hse_inductions i ON i.id=b.induction_id WHERE b.company_id=? AND b.session_id=? AND b.deleted_at IS NULL ORDER BY w.code LIMIT 300`,
      g.s.c,
      session.id,
    )
    .map((b) => ({
      workerId: b.worker_id,
      code: b.code,
      name: b.name,
      trade: b.trade,
      party: firmName(g, b.subcontractor_id),
      state: b.state,
      score: b.score_percent,
      validTo: b.valid_to,
    }));
const sessionView = (g, x) => ({
  id: x.id,
  version: x.version,
  projectId: x.project_id,
  at: x.held_at,
  place: x.place,
  trainer: nameOf(g.s, x.trainer_id),
  state: x.state,
  started: x.held_at <= instant(g.deps),
});
const sessionPage = (g, x) => ({ ...sessionView(g, x), workers: people(g, x) });
export const getSession = (deps, r) => {
  const { g, row } = sessionOf(deps, r, workerView);
  return sessionPage(g, row);
};
export function inductionPage(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag),
    { size, skip } = pageOf(q),
    start = new Date(g.day + "T00:00:00+05:30").toISOString(),
    // The coming ones first, then the earlier ones back in time.
    rows = g.s.all(
      `SELECT x.*,count(*) OVER() total,
         (SELECT count(*) FROM hse_induction_bookings b WHERE b.session_id=x.id AND b.deleted_at IS NULL) booked,
         (SELECT count(*) FROM hse_induction_bookings b WHERE b.session_id=x.id AND b.state='PASSED' AND b.deleted_at IS NULL) passed
       FROM hse_induction_sessions x WHERE x.company_id=? AND x.project_id=? AND x.state='PLANNED' AND x.deleted_at IS NULL
       ORDER BY x.held_at<?,CASE WHEN x.held_at>=? THEN x.held_at END,x.held_at DESC LIMIT ? OFFSET ?`,
      g.s.c,
      g.projectId,
      start,
      start,
      size,
      skip,
    );
  return {
    day: g.day,
    content: contentView(g),
    sessions: rows.map((x) => ({ ...sessionView(g, x), booked: x.booked, passed: x.passed })),
    total: rows[0]?.total ?? 0,
    size,
    can: { edit: may(g, workerEdit) },
  };
}
export const routes = [
  ["get", "/hse/induction", workerView, inductionPage],
  ["put", "/hse/induction", workerEdit, saveContent],
  ["post", "/hse/induction-sessions", workerEdit, planSession, 201],
  ["get", "/hse/induction-sessions/:id", workerView, getSession],
  ["post", "/hse/induction-sessions/:id/workers", workerEdit, bookWorker, 201],
  ["post", "/hse/induction-sessions/:id/result", workerEdit, takeResult, 201],
  ["post", "/hse/induction-sessions/:id/cancel", workerEdit, cancelSession],
];
