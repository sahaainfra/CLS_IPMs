// Who of the client was there: the notice of a sample or a test, the signature in the
// portal or the scanned page of the register, and the share of each rule of the contract.
// A sample is a cube set, the sampling of a lot, or a sample that was taken for an
// outside laboratory only; a test is one that the site laboratory did itself.
import { consultantWitness, contractFlag, testEnter, portalFlag } from "../../../shared/qa.js";
import { lotApprove } from "../../../shared/qaTests.js";
import { askedOf, clientLevels, externalView, witnessWhat } from "../../../shared/qaContract.js";
import { check, valid } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { may, nameOf } from "../site/service.js";
import { isEnabled } from "../core/flags.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { atPart, ruledProjects, rulesOf } from "./contractRules.js";
import { optionOf } from "./options.js";
import { indiaDay, midnight, momentOf, oneOf, onlineOnly, qaProjects, qaRecord, qaScope } from "./service.js";
import { fileOf, linkFile } from "./testFiles.js";
export const notices = "qa_witness_notices",
  witnesses = "qa_witnesses";
const hour = 3600000;
// ---------- what happened ----------
// Every sample, site test and receipt of the days, with the record that carries its
// witnesses. notice: the record that carried the notice, where it is another one.
const eventSql = {
  SAMPLE: [
    `SELECT 'cube_sample' kind,s.id,s.reference||' · '||s.location title,date(s.cast_at,'+330 minutes') day,s.wbs_code wbs,s.pour_card_id card FROM qa_cube_samples s WHERE s.company_id=?1 AND s.project_id=?2 AND s.deleted_at IS NULL`,
    `SELECT 'lot',l.id,l.reference||' · '||i.name,min(t.sampled_on),NULL,NULL FROM qa_tests t JOIN qa_material_lots l ON l.id=t.lot_id JOIN mdm_items i ON i.id=l.item_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.sampled_on IS NOT NULL AND t.deleted_at IS NULL GROUP BY l.id`,
    `SELECT 'test',t.id,t.reference||' · '||t.title,t.sampled_on,p.wbs_code,NULL FROM qa_tests t LEFT JOIN qa_planned_points p ON p.id=t.point_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.lot_id IS NULL AND t.sampled_on IS NOT NULL AND t.deleted_at IS NULL`,
    `SELECT 'external',x.id,x.reference||' · '||x.title,x.sampled_on,n.wbs_code,NULL FROM qa_external_samples x LEFT JOIN qa_ncrs n ON n.id=x.ncr_id WHERE x.company_id=?1 AND x.project_id=?2 AND x.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM qa_external_tests e WHERE e.external_id=x.id AND e.deleted_at IS NULL)`,
  ],
  FIELD_TEST: [
    `SELECT 'cube_test' kind,t.id,s.reference||'/'||t.age_days||' · '||s.location title,t.tested_on day,s.wbs_code wbs,NULL card FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.tested_on IS NOT NULL AND t.laboratory_id IS NULL AND t.deleted_at IS NULL`,
    `SELECT 'test',t.id,t.reference||' · '||t.title,t.tested_on,p.wbs_code,NULL FROM qa_tests t LEFT JOIN qa_planned_points p ON p.id=t.point_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.tested_on IS NOT NULL AND t.laboratory_id IS NULL AND t.deleted_at IS NULL`,
  ],
  RECEIPT: [
    `SELECT 'grn' kind,d.id,d.reference||' · '||coalesce(d.supplier_name,(SELECT name FROM mdm_catalog m WHERE m.id=d.vendor_id),'') title,d.received_on day,NULL wbs,NULL card FROM inv_grns d WHERE d.company_id=?1 AND d.project_id=?2 AND d.state='POSTED' AND d.deleted_at IS NULL`,
  ],
};
// The driver binds by position only.
const bound = (sql, values) => {
  const list = [];
  return [sql.replace(/\?(\d+)/g, (_, n) => (list.push(values[n - 1]), "?")), ...list];
};
const happened = (g, what, from, to) =>
  g.s.all(
    ...bound(
      `SELECT * FROM (${eventSql[what].join(" UNION ALL ")}) WHERE day BETWEEN ?3 AND ?4 ORDER BY day,title`,
      [g.s.c, g.projectId, from, to],
    ),
  );
const eventOf = (g, what, kind, id) =>
  g.s.one(
    ...bound(`SELECT * FROM (${eventSql[what].join(" UNION ALL ")}) WHERE kind=?3 AND id=?4`, [
      g.s.c,
      g.projectId,
      kind,
      id,
    ]),
  );
// ---------- what comes ----------
// The pours with cubes, the samples of lots that nobody took yet, and the tests of the
// site laboratory, from today on.
const comingSql = {
  SAMPLE: [
    `SELECT 'pour_card' kind,c.id,c.reference||' · '||c.title title,date(c.planned_at,'+330 minutes') day,c.wbs_code wbs,c.location place FROM qa_pour_cards c WHERE c.company_id=?1 AND c.project_id=?2 AND c.state IN ('DRAFT','SUBMITTED','RELEASED') AND c.deleted_at IS NULL`,
    `SELECT 'lot',l.id,l.reference||' · '||i.name,min(t.due_on),NULL,l.reference FROM qa_tests t JOIN qa_material_lots l ON l.id=t.lot_id JOIN mdm_items i ON i.id=l.item_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.state='PLANNED' AND t.deleted_at IS NULL GROUP BY l.id`,
    `SELECT 'test',t.id,t.reference||' · '||t.title,t.due_on,p.wbs_code,coalesce(p.location,t.title) FROM qa_tests t LEFT JOIN qa_planned_points p ON p.id=t.point_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.lot_id IS NULL AND t.kind='PERIODIC' AND t.state='PLANNED' AND t.deleted_at IS NULL`,
  ],
  FIELD_TEST: [
    `SELECT 'cube_test' kind,t.id,s.reference||'/'||t.age_days||' · '||s.location title,t.due_on day,s.wbs_code wbs,s.location place FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.state='PLANNED' AND t.sent_on IS NULL AND t.deleted_at IS NULL`,
    `SELECT 'test',t.id,t.reference||' · '||t.title,t.due_on,p.wbs_code,coalesce(p.location,t.title) FROM qa_tests t LEFT JOIN qa_planned_points p ON p.id=t.point_id WHERE t.company_id=?1 AND t.project_id=?2 AND t.place='SITE' AND t.state IN ('PLANNED','SAMPLED') AND t.kind<>'NOT_CAST' AND t.deleted_at IS NULL`,
  ],
  RECEIPT: [],
};
const coming = (g, what, { kind = null, id = null, to = offset(g.day, 60), most = 50 } = {}) =>
  comingSql[what].length
    ? g.s.all(
        ...bound(
          `SELECT * FROM (${comingSql[what].join(" UNION ALL ")}) WHERE (?3 IS NULL AND day BETWEEN ?5 AND ?6) OR (kind=?3 AND id=?4) ORDER BY day,title LIMIT ?7`,
          [g.s.c, g.projectId, kind, id, g.day, to, most],
        ),
      )
    : [];
// ---------- notices and witnesses ----------
const keyOf = (kind, id) => kind + ":" + id;
const noticesOf = (g, what) =>
  new Map(
    g.s
      .all(
        "SELECT * FROM qa_witness_notices WHERE company_id=? AND project_id=? AND what=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        what,
      )
      .map((n) => [keyOf(n.subject_kind, n.subject_id), n]),
  );
// A cube set was asked for with its pour.
const noticeFor = (map, e) =>
  map.get(keyOf(e.kind, e.id)) ?? (e.card && map.get(keyOf("pour_card", e.card))) ?? null;
const witnessed = (g, what) =>
  Map.groupBy(
    g.s.all(
      "SELECT * FROM qa_witnesses WHERE company_id=? AND project_id=? AND what=? AND state<>'REFUSED' AND deleted_at IS NULL ORDER BY witnessed_at",
      g.s.c,
      g.projectId,
      what,
    ),
    (w) => keyOf(w.subject_kind, w.subject_id),
  );
const names = (by) => by.map((k) => clientLevels[k]);
// The witnesses that the contract asks for without an exception and that are not there
// yet. A result is not released before them. What is older than the rules is left alone.
export function missingWitness(g, what, kind, id) {
  const rules = rulesOf(g).witness.filter((r) => r.what === what && r.mandatory);
  if (!rules.length) return [];
  const e = eventOf(g, what, kind, id),
    { from } = rulesOf(g);
  if (!e || e.day < from) return [];
  const there = (witnessed(g, what).get(keyOf(kind, id)) ?? []).filter((w) => w.state === "CONFIRMED");
  return rules
    .filter((r) => atPart(r.wbsCode, e.wbs) && !there.some((w) => r.by.includes(w.level)))
    .map((r) => names(r.by).join(" / "));
}
// Called before the last approval of a test: table is the one of the test.
export function witnessStop(g, table, row) {
  const cube = table === "qa_cube_tests",
    asks = cube
      ? [["SAMPLE", "cube_sample", row.sample_id], ["FIELD_TEST", "cube_test", row.id]]
      : [["SAMPLE", row.lot_id ? "lot" : "test", row.lot_id ?? row.id], ["FIELD_TEST", "test", row.id]];
  for (const [what, kind, id] of asks) {
    const [missing] = missingWitness(g, what, kind, id);
    check(!missing, 422, "The contract asks for a witness first: " + missing);
  }
}
// ---------- the shares ----------
const monthOf = (g, value) => {
  const month = String(value ?? g.day.slice(0, 7));
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= g.day.slice(0, 7), 422, "Check the month");
  return month;
};
function shareOf(g, rule, month) {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10),
    rows = happened(g, rule.what, month + "-01", last).filter((e) => atPart(rule.wbsCode, e.wbs)),
    there = witnessed(g, rule.what),
    told = noticesOf(g, rule.what),
    { notice } = rulesOf(g),
    of = (e) => there.get(keyOf(e.kind, e.id)) ?? [],
    seen = rows.filter((e) => of(e).some((w) => w.state === "CONFIRMED" && rule.by.includes(w.level))),
    // Exactly the share is enough: 3 of 6 meet 50 %.
    met = seen.length * 10000 >= rows.length * rule.shareBp,
    asked = askedOf(rows.length, rule.shareBp);
  return {
    what: rule.what,
    whatWord: witnessWhat[rule.what],
    by: rule.by,
    byWords: names(rule.by),
    wbsCode: rule.wbsCode,
    shareBp: rule.shareBp,
    mandatory: rule.mandatory,
    note: rule.note,
    total: rows.length,
    seen: seen.length,
    asked,
    seenBp: rows.length ? Math.round((seen.length * 10000) / rows.length) : null,
    short: Math.max(0, asked - seen.length),
    word: !rows.length ? "Nothing yet" : met ? "Met" : "Short",
    // A test that the client was not told of, or too late.
    noNotice: notice.note || notice.hours !== null
      ? rows.filter((e) => e.kind !== "external" && e.kind !== "grn" && !noticeFor(told, e)?.in_time).length
      : 0,
    rows: rows.map((e) => ({
      kind: e.kind,
      id: e.id,
      title: e.title,
      day: e.day,
      notice: noticeFor(told, e) ? (noticeFor(told, e).in_time ? "In time" : "Late notice") : "No notice",
      witnesses: of(e).map((w) => shown(g, w)),
    })),
    next: coming(g, rule.what)
      .filter((e) => atPart(rule.wbsCode, e.wbs))
      .slice(0, 5)
      .map((e) => {
        const n = told.get(keyOf(e.kind, e.id));
        return {
          kind: e.kind,
          id: e.id,
          title: e.title,
          day: e.day,
          place: e.place,
          invited: !!n && rule.by.some((k) => JSON.parse(n.levels_json).includes(k)),
          plannedAt: n?.planned_at ?? null,
        };
      }),
  };
}
const shown = (g, w) => ({
  id: w.id,
  version: w.version,
  level: w.level,
  levelWord: clientLevels[w.level],
  person: w.person,
  at: w.witnessed_at,
  way: w.way,
  state: w.state,
  evidence: w.evidence_file_id,
  canConfirm: w.state === "TO_CONFIRM" && w.created_by !== g.actor.userId && may(g, lotApprove),
});
export function getCompliance(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, externalView, contractFlag);
  return {
    projects,
    rows: projects.flatMap((p) => {
      const g = qaScope(deps, actor, p.code, externalView, contractFlag),
        rules = rulesOf(g),
        month = monthOf(g, q.month);
      return rules.witness.map((r) => ({
        projectId: p.code,
        month,
        noticeHours: rules.notice.hours,
        ...shareOf(g, r, month),
        canInvite: may(g, testEnter),
      }));
    }),
  };
}
// ---------- the notice ----------
export function putNotice(g, { what, kind, id, title, at, place, levels }) {
  const { notice } = rulesOf(g),
    now = instant(g.deps),
    old = noticesOf(g, what).get(keyOf(kind, id)),
    all = [...new Set([...(old ? JSON.parse(old.levels_json) : []), ...levels])],
    // A second person who is asked does not make the first notice late; another time does.
    sentAt = old && old.planned_at === at ? old.sent_at : now;
  return g.s.save(
    notices,
    {
      project_id: g.projectId,
      what,
      subject_kind: kind,
      subject_id: id,
      title,
      levels_json: JSON.stringify(all),
      planned_at: at,
      place,
      sent_at: sentAt,
      notice_hours: notice.hours,
      in_time: Number(Date.parse(at) - Date.parse(sentAt) >= (notice.hours ?? 0) * hour),
    },
    old ?? null,
  );
}
export function invite(deps, { actor, body: b }) {
  const g = qaScope(deps, actor, b?.projectId, testEnter, contractFlag),
    what = oneOf(b.what, witnessWhat, "Choose what is witnessed"),
    levels = listOf(b.levels, "Choose who witnesses", 6),
    at = momentOf(b.at, "Check the date and the time"),
    subject = valid(b.id) && coming(g, what, { kind: String(b.kind), id: b.id })[0];
  check(subject, 422, "Choose a sample or a test that is still to come");
  check(levels.length && levels.every((k) => Object.hasOwn(clientLevels, k)), 422, "Choose who witnesses");
  check(at > instant(deps), 422, "Check the date and the time");
  return atomic(deps.db, () => {
    const id = putNotice(g, {
      what,
      kind: subject.kind,
      id: subject.id,
      title: subject.title,
      at,
      place: textOf(b.place, "Name the place", { needed: true }),
      levels,
    });
    return noticeView(g, g.s.find(notices, id));
  });
}
const noticeView = (g, n) => ({
  id: n.id,
  projectId: n.project_id,
  what: n.what,
  whatWord: witnessWhat[n.what],
  title: n.title,
  levels: JSON.parse(n.levels_json),
  levelWords: names(JSON.parse(n.levels_json)),
  plannedAt: n.planned_at,
  place: n.place,
  sentAt: n.sent_at,
  sentBy: nameOf(g.s, n.created_by),
  inTime: !!n.in_time,
});
// Every minute: where the contract rules hold the hours of the notice and the usual time
// of the tests, what comes within those hours and a day is told to the client.
export function scheduledNotices(deps) {
  for (const g of ruledProjects(deps)) {
    const { notice, witness } = rulesOf(g);
    if (notice.hours === null || !notice.time || !isEnabled(deps.db, contractFlag, deps.config.mode, g.s.c)) continue;
    const now = Date.parse(instant(deps)),
      until = now + (notice.hours + 24) * hour;
    for (const what of ["SAMPLE", "FIELD_TEST"]) {
      const rules = witness.filter((r) => r.what === what);
      if (!rules.length) continue;
      const told = noticesOf(g, what);
      for (const e of coming(g, what, { to: indiaDay(until), most: 200 })) {
        const at = new Date(`${e.day}T${notice.time}:00+05:30`),
          levels = rules.filter((r) => atPart(r.wbsCode, e.wbs)).flatMap((r) => r.by);
        if (!levels.length || told.has(keyOf(e.kind, e.id)) || at.getTime() <= now || at.getTime() > until) continue;
        atomic(deps.db, () =>
          putNotice(g, { what, kind: e.kind, id: e.id, title: e.title, at: at.toISOString(), place: e.place ?? e.title, levels }),
        );
      }
    }
  }
}
// ---------- who was there ----------
// The paper register: our person uploads the signed page, the Quality Manager confirms.
export function recordWitness(deps, { actor, body: b }) {
  const g = qaScope(deps, actor, b?.projectId, testEnter, contractFlag);
  onlineOnly(b);
  return atomic(deps.db, () => {
    const id = onPaper(g, {
      what: oneOf(b.what, witnessWhat, "Choose what is witnessed"),
      kind: String(b.kind ?? ""),
      id: String(b.id ?? ""),
      ...b.witness,
    });
    return shown(g, g.s.find(witnesses, id));
  });
}
export function onPaper(g, { what, kind, id, level, person, at, evidenceFileId }) {
  const e = eventOf(g, what, kind, id),
    when = momentOf(at, "Check the date and the time"),
    file = fileOf(g, evidenceFileId);
  check(e, 422, "Choose a sample or a test that was taken");
  check(when <= instant(g.deps) && indiaDay(when) === e.day, 422, "The witness was there on the day of the sample or the test");
  return addWitness(g, {
    what,
    subject_kind: kind,
    subject_id: id,
    level: oneOf(level, clientLevels, "Choose the designation"),
    person: textOf(person, "Write the name", { needed: true, most: 100 }),
    witnessed_at: when,
    way: "PAPER",
    evidence_file_id: file,
    state: "TO_CONFIRM",
  });
}
function addWitness(g, row) {
  check(
    !g.s.one(
      "SELECT 1 FROM qa_witnesses WHERE company_id=? AND what=? AND subject_kind=? AND subject_id=? AND level=? AND state<>'REFUSED' AND deleted_at IS NULL",
      g.s.c,
      row.what,
      row.subject_kind,
      row.subject_id,
      row.level,
    ),
    409,
    "This witness is recorded already",
  );
  const id = g.s.save(witnesses, { project_id: g.projectId, ...row });
  // One signed page may stand for several samples of a day. It belongs to the first one.
  if (
    row.evidence_file_id &&
    !g.s.one(
      "SELECT 1 FROM core_record_files WHERE company_id=? AND file_id=? AND entity_type=? AND deleted_at IS NULL",
      g.s.c,
      row.evidence_file_id,
      witnesses,
    )
  )
    linkFile(g, witnesses, id, row.evidence_file_id, "CERTIFICATE");
  return id;
}
export function confirmWitness(deps, { actor, params, body: b }) {
  const { row, ...g } = qaRecord(deps, actor, witnesses, params?.id, lotApprove, contractFlag);
  onlineOnly(b);
  check(typeof b?.ok === "boolean", 422, "Say whether the page is right");
  check(row.state === "TO_CONFIRM", 409, "This witness is decided already");
  check(row.created_by !== actor.userId, 403, "Another person confirms this page");
  const words = textOf(b.note, "The text is too long", { needed: !b.ok, most: 500 });
  return atomic(deps.db, () => {
    g.s.save(
      witnesses,
      {
        state: b.ok ? "CONFIRMED" : "REFUSED",
        decided_by: actor.userId,
        decided_at: instant(deps),
        note: words,
      },
      row,
    );
    return shown(g, g.s.find(witnesses, row.id));
  });
}
// ---------- the portal of the client ----------
const portalProjects = (deps, actor, asked) => {
  const s = store(deps, actor),
    projects = qaProjects(deps, actor, asked, consultantWitness, portalFlag).filter((p) =>
      optionOf(s, p.code, "qa.opt.third_party"),
    );
  check(isEnabled(deps.db, contractFlag, deps.config.mode, actor.companyId), 404, "Page unavailable");
  return projects.map((p) => ({ ...p, g: { deps, actor, s, projectId: p.code, day: today(deps) } }));
};
// The designation of this person in the contract. Nobody signs as another one.
export const levelOf = (g) => rulesOf(g).people.find((p) => p.userId === g.actor.userId)?.level ?? null;
// The cube sets of a pour stand one by one once they are cast.
function eventsOfNotice(g, n) {
  if (n.subject_kind !== "pour_card") {
    const e = eventOf(g, n.what, n.subject_kind, n.subject_id);
    return e ? [e] : [];
  }
  return g.s
    .all(
      "SELECT id FROM qa_cube_samples WHERE company_id=? AND project_id=? AND pour_card_id=? AND deleted_at IS NULL ORDER BY cast_at",
      g.s.c,
      g.projectId,
      n.subject_id,
    )
    .map((x) => eventOf(g, n.what, "cube_sample", x.id));
}
const forClient = (g, n) => {
  const there = witnessed(g, n.what),
    level = levelOf(g),
    { sentBy: _, ...view } = noticeView(g, n);
  return {
    ...view,
    level,
    rows: eventsOfNotice(g, n).map((e) => {
      const mine = (there.get(keyOf(e.kind, e.id)) ?? []).find((w) => w.level === level);
      return {
        kind: e.kind,
        id: e.id,
        title: e.title,
        day: e.day,
        signedAt: mine?.state === "CONFIRMED" ? mine.witnessed_at : null,
        canSign: !!level && !mine && JSON.parse(n.levels_json).includes(level) && e.day >= offset(g.day, -signDays),
      };
    }),
  };
};
// A person of the client signs on the day or within the week after it.
const signDays = 7;
export function listClientTests(deps, { actor, query: q = {} }) {
  const projects = portalProjects(deps, actor, q.projectId);
  return {
    projects: projects.map(({ g: _, ...p }) => p),
    rows: projects.flatMap(({ g }) =>
      g.s
        .all(
          "SELECT * FROM qa_witness_notices WHERE company_id=? AND project_id=? AND planned_at>=? AND deleted_at IS NULL ORDER BY planned_at LIMIT 100",
          g.s.c,
          g.projectId,
          midnight(offset(g.day, -30)),
        )
        .map((n) => forClient(g, n)),
    ),
  };
}
export function signClientTest(deps, { actor, params, body: b }) {
  const { row: n, ...g } = qaRecord(deps, actor, notices, params?.id, consultantWitness, portalFlag),
    [project] = portalProjects(deps, actor, g.projectId),
    level = levelOf(g);
  onlineOnly(b);
  check(project, 404, "Record not found");
  check(level, 403, "Your designation is not in the contract rules of this project");
  check(JSON.parse(n.levels_json).includes(level), 403, "This notice asks for another witness");
  const e = eventsOfNotice(g, n).find((x) => x.id === b?.id);
  check(e, 422, "Choose a sample or a test that was taken");
  check(e.day >= offset(g.day, -signDays), 409, "The time to sign for this one has passed");
  return atomic(deps.db, () => {
    addWitness(g, {
      what: n.what,
      subject_kind: e.kind,
      subject_id: e.id,
      level,
      person: actor.name,
      organisation: textOf(b.organisation, "The text is too long", { most: 150 }),
      witnessed_at: instant(deps),
      way: "PORTAL",
      state: "CONFIRMED",
      decided_by: actor.userId,
      decided_at: instant(deps),
      note: textOf(b.note, "The text is too long", { most: 500 }),
    });
    return forClient(g, n);
  });
}
export const routes = [
  ["get", "/qa/witness-compliance", externalView, getCompliance],
  ["post", "/qa/witness-notices", testEnter, invite, 201],
  ["post", "/qa/witnesses", testEnter, recordWitness, 201],
  ["post", "/qa/witnesses/:id/confirm", lotApprove, confirmWitness],
  ["get", "/portal/qa/tests", consultantWitness, listClientTests],
  ["post", "/portal/qa/tests/:id/witness", consultantWitness, signClientTest],
];
