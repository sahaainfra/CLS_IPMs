// The monthly quality audit (qa.opt.monthly_audit). The Quality Manager walks the site
// with the lines of the audit and gives 0 to 10 marks for each, once for the site and once
// for the work of each subcontractor. What is found becomes an NCR, or an action with its
// person and day. The score of a subcontractor is the quality part of the rating of that
// month (core/qualityAudit.js).
import { createHash } from "node:crypto";
import { additionFlag, ncrCreate, ncrStates, ncrView, reportView, severities } from "../../../shared/qa.js";
import {
  auditCreate,
  auditDueDay,
  auditLines,
  auditReport,
  auditsPath,
  auditStates,
  auditWord,
  findingKinds,
  mostMarks,
} from "../../../shared/qaAdditions.js";
import { fullDate, longDateTime } from "../../../shared/longDate.js";
import { can } from "../../platform/authz/index.js";
import { registerQualityScore } from "../core/qualityAudit.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { check } from "../eng/validators.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { may, nameOf, personOf, photosOf, sameVersion } from "../site/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { addition, needed, projectsWith } from "./additions.js";
import { raiseNcr } from "./ncrWork.js";
import { linkPhotos, nextNumber, oneOf, onlineOnly, qaRecord, qaScope } from "./service.js";
import { photosShown } from "./testFiles.js";
const option = "qa.opt.monthly_audit";
export const audits = "qa_audits",
  auditParts = "qa_audit_parts",
  findings = "qa_audit_findings";
const month = /^[2-9]\d{3}-(0[1-9]|1[0-2])$/;
const firmName = (s, id) =>
  id &&
  s.one("SELECT c.name FROM ctr_subcontractors f JOIN mdm_catalog c ON c.id=f.partner_id WHERE f.company_id=? AND f.id=?", s.c, id)?.name;
const partsOf = (s, id) =>
  s.all(`SELECT * FROM ${auditParts} WHERE company_id=? AND audit_id=? AND deleted_at IS NULL ORDER BY subcontractor_id IS NOT NULL,created_at,rowid`, s.c, id);
const findingsOf = (s, partIds) =>
  s.all(
    `SELECT f.*,n.reference ncr_no,n.status ncr_status FROM ${findings} f LEFT JOIN qa_ncrs n ON n.id=f.ncr_id WHERE f.company_id=? AND f.part_id IN (SELECT value FROM json_each(?)) AND f.deleted_at IS NULL ORDER BY f.created_at,f.rowid`,
    s.c,
    JSON.stringify(partIds),
  );
// An NCR ends in its own register.
const openFinding = (f) => (f.kind === "NCR" ? f.ncr_status !== "CLOSED" && f.ncr_status !== "CONCESSION_APPROVED" : f.state === "OPEN");
const linesFor = (row, part) => JSON.parse(row.lines_json).filter((l) => !part.subcontractor_id || l.work);
/** In hundredths of a per cent, or null while a line has no marks. */
export function scoreOf(lines, marks) {
  if (!lines.length || lines.some((l) => !Number.isInteger(marks[l.key]?.marks))) return null;
  return Math.round((lines.reduce((n, l) => n + marks[l.key].marks, 0) * 10000) / (lines.length * mostMarks));
}
// ---------- the list ----------
const dueOf = (period) => `${period}-${String(auditDueDay).padStart(2, "0")}`;
function monthsFrom(first, last) {
  const out = [];
  for (let p = last; p >= first && out.length < 24; ) {
    out.push(p);
    const [y, m] = p.split("-").map(Number);
    p = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  }
  return out;
}
const summary = (s, row) => {
  const parts = partsOf(s, row.id),
    found = findingsOf(s, parts.map((p) => p.id));
  return {
    id: row.id,
    reference: row.reference,
    projectId: row.project_id,
    period: row.period,
    state: row.state,
    stateWord: auditStates[row.state],
    auditedOn: row.audited_on,
    by: nameOf(s, row.created_by),
    parts: parts.map((p) => ({
      id: p.id,
      subcontractorId: p.subcontractor_id,
      name: p.subcontractor_id ? firmName(s, p.subcontractor_id) : null,
      scoreBp: p.score_bp,
      word: p.score_bp === null ? null : auditWord(p.score_bp),
    })),
    findings: found.length,
    open: found.filter(openFinding).length,
  };
};
export function listAudits(deps, { actor, query: q = {} }) {
  const projects = projectsWith(deps, actor, q.projectId, reportView, option),
    s = store(deps, actor),
    day = today(deps),
    now = day.slice(0, 7),
    rows = s
      .all(
        `SELECT * FROM ${audits} WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY period DESC,project_id LIMIT 200`,
        s.c,
        JSON.stringify(projects.map((p) => p.code)),
      )
      .map((r) => summary(s, r));
  return {
    today: day,
    dueOn: dueOf(now),
    rows,
    // The months without an audit, from the first one that a project made.
    missing: projects.flatMap(({ code }) => {
      const own = rows.filter((r) => r.projectId === code).map((r) => r.period);
      return monthsFrom(own.at(-1) ?? now, now)
        .filter((p) => !own.includes(p))
        .map((period) => ({ projectId: code, period, dueOn: dueOf(period), late: day > dueOf(period), past: period < now }));
    }),
    makeIn: projects.filter((p) => can(actor, auditCreate, { projectId: p.code })).map((p) => p.code),
  };
}
// The subcontractors whose work can be audited: those with an order of the project.
const firmsOf = (g) =>
  g.s.all(
    `SELECT DISTINCT f.id,c.name FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id AND f.deleted_at IS NULL JOIN mdm_catalog c ON c.id=f.partner_id
      WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY c.name`,
    g.s.c,
    g.projectId,
  );
export function auditDraft(deps, { actor, query: q = {} }) {
  const g = qaScope(deps, actor, q.projectId, auditCreate, additionFlag);
  needed(g, option);
  return { today: g.day, firms: firmsOf(g), lines: auditLines };
}
export function startAudit(deps, { actor, body: b = {} }, key) {
  const g = qaScope(deps, actor, b?.projectId, auditCreate, additionFlag);
  needed(g, option);
  onlineOnly(b);
  const on = dayOf(b.auditedOn, "Check the date", { needed: true, latest: g.day }),
    period = b.period ?? on.slice(0, 7),
    firms = [...new Set(listOf(b.subcontractorIds, "Choose the subcontractors", 50))],
    known = firmsOf(g);
  check(typeof period === "string" && month.test(period) && period <= g.day.slice(0, 7), 422, "Choose the month");
  check(on.slice(0, 7) >= period, 422, "Check the date");
  check(firms.every((id) => known.some((f) => f.id === id)), 422, "Choose the subcontractors");
  check(
    !g.s.one(`SELECT 1 FROM ${audits} WHERE company_id=? AND project_id=? AND period=? AND deleted_at IS NULL`, g.s.c, g.projectId, period),
    409,
    "This month has its audit already",
  );
  return atomic(deps.db, () => {
    const id = g.s.save(audits, {
      project_id: g.projectId,
      reference: nextNumber(g, "AUD", key),
      period,
      audited_on: on,
      lines_json: JSON.stringify(auditLines),
    });
    for (const firm of [null, ...known.filter((f) => firms.includes(f.id)).map((f) => f.id)])
      g.s.save(auditParts, { project_id: g.projectId, audit_id: id, subcontractor_id: firm });
    return page(g, g.s.find(audits, id));
  });
}
// ---------- one audit ----------
const rated = (s, projectId, firm, period) =>
  s.one(
    "SELECT components FROM ctr_sub_ratings WHERE company_id=? AND project_id=? AND subcontractor_id=? AND period=? AND deleted_at IS NULL ORDER BY run_no DESC LIMIT 1",
    s.c,
    projectId,
    firm,
    period,
  );
function page(g, row) {
  const { s } = g,
    parts = partsOf(s, row.id),
    found = findingsOf(s, parts.map((p) => p.id)),
    seen = new Map(
      photosShown(g, [
        ...new Set([...parts.flatMap((p) => JSON.parse(p.photo_ids_json)), ...found.flatMap((f) => [...JSON.parse(f.photo_ids_json), ...JSON.parse(f.done_photo_ids_json)])]),
      ]).map((p) => [p.id, p]),
    ),
    photos = (json) => JSON.parse(json).map((id) => seen.get(id)).filter(Boolean),
    mine = may(g, auditCreate) && row.state === "DRAFT";
  return {
    ...summary(s, row),
    version: row.version,
    finishedAt: row.finished_at,
    finishedBy: nameOf(s, row.finished_by),
    parts: parts.map((p) => {
      const marks = JSON.parse(p.marks_json),
        rating = p.subcontractor_id && row.state === "FINAL" ? rated(s, row.project_id, p.subcontractor_id, row.period) : null;
      return {
        id: p.id,
        version: p.version,
        subcontractorId: p.subcontractor_id,
        name: p.subcontractor_id ? firmName(s, p.subcontractor_id) : null,
        scoreBp: p.score_bp,
        word: p.score_bp === null ? null : auditWord(p.score_bp),
        // Where the score went: into the rating, or the month was rated without it.
        rating: !p.subcontractor_id || row.state !== "FINAL" ? null : !rating ? "WAITS" : JSON.parse(rating.components).qualityAudit?.reference === row.reference ? "USED" : "BEFORE",
        photoIds: JSON.parse(p.photo_ids_json),
        photos: photos(p.photo_ids_json),
        lines: linesFor(row, p).map((l) => ({ key: l.key, text: l.text, marks: marks[l.key]?.marks ?? null, remark: marks[l.key]?.remark ?? null })),
        findings: found
          .filter((f) => f.part_id === p.id)
          .map((f) => ({
            id: f.id,
            version: f.version,
            lineKey: f.line_key,
            line: JSON.parse(row.lines_json).find((l) => l.key === f.line_key)?.text ?? null,
            kind: f.kind,
            kindWord: findingKinds[f.kind],
            words: f.words,
            photos: photos(f.photo_ids_json),
            ncrId: f.ncr_id && may(g, ncrView) ? f.ncr_id : null,
            ncrNo: f.ncr_no,
            ncrState: f.ncr_status && (ncrStates[f.ncr_status] ?? f.ncr_status),
            owner: nameOf(s, f.owner_id),
            dueOn: f.due_on,
            open: openFinding(f),
            late: f.kind === "ACTION" && f.state === "OPEN" && f.due_on < g.day,
            evidence: f.evidence,
            donePhotos: photos(f.done_photo_ids_json),
            doneBy: nameOf(s, f.done_by),
            doneAt: f.done_at,
            canEnd: f.kind === "ACTION" && f.state === "OPEN" && (f.owner_id === g.actor.userId || may(g, auditCreate)),
          })),
      };
    }),
    people: mine ? peopleOf(g) : [],
    can: { mark: mine, finish: mine && parts.every((p) => p.score_bp !== null), ncr: mine && may(g, ncrCreate) },
  };
}
// Who can be given an action: the people of this project who see its audits.
const peopleOf = (g) =>
  g.s
    .all(
      "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL WHERE u.company_id=? AND (a.project_id IS NULL OR a.project_id=?) AND u.deleted_at IS NULL ORDER BY u.name",
      g.s.c,
      g.projectId,
    )
    .filter(({ id }) => {
      const p = g.s.person(id);
      return p && can(p, "qa.pour_card.view", { projectId: g.projectId });
    });
const open = (deps, r, right, table = audits) => {
  const { row, ...g } = qaRecord(deps, r.actor, table, r.params?.id, right, additionFlag);
  needed(g, option);
  return { g, row };
};
export function getAudit(deps, r) {
  const { g, row } = open(deps, r, reportView);
  return page(g, row);
}
// The marks of one part, as many lines as are looked at by now.
export function markPart(deps, r) {
  const { g, row: part } = open(deps, r, auditCreate, auditParts),
    b = r.body ?? {},
    row = g.s.find(audits, part.audit_id);
  onlineOnly(b);
  check(row.state === "DRAFT", 409, "This audit is finished");
  sameVersion(part, b, () => page(g, row));
  const lines = linesFor(row, part),
    sent = b.marks;
  check(sent && typeof sent === "object" && !Array.isArray(sent) && Object.keys(sent).every((k) => lines.some((l) => l.key === k)), 422, "Check the marks");
  const marks = Object.fromEntries(
      Object.entries(sent)
        .filter(([, m]) => m && m.marks !== null && m.marks !== undefined)
        .map(([k, m]) => {
          check(Number.isInteger(m.marks) && m.marks >= 0 && m.marks <= mostMarks, 422, "Check the marks");
          return [k, { marks: m.marks, remark: textOf(m.remark || null, "The text is too long", { most: 300 }) }];
        }),
    ),
    kept = JSON.parse(part.photo_ids_json),
    photos = photosOf(g, b.photoIds ?? kept, kept);
  return atomic(deps.db, () => {
    linkPhotos(g, auditParts, part.id, photos.filter((id) => !kept.includes(id)));
    g.s.save(auditParts, { marks_json: JSON.stringify(marks), photo_ids_json: JSON.stringify(photos), score_bp: scoreOf(lines, marks) }, part);
    return page(g, row);
  });
}
const taskOf = (id) => "qa-audit-finding:" + id;
export function addFinding(deps, r, key) {
  const { g, row: part } = open(deps, r, auditCreate, auditParts),
    b = r.body ?? {},
    row = g.s.find(audits, part.audit_id);
  onlineOnly(b);
  check(row.state === "DRAFT", 409, "This audit is finished");
  const line = linesFor(row, part).find((l) => l.key === b.lineKey);
  check(line, 422, "Choose the line of the audit");
  const kind = oneOf(b.kind, findingKinds, "Choose what is done about it"),
    words = textOf(b.words, "Write what is wrong", { needed: true, most: 1000 }),
    photos = photosOf(g, b.photoIds);
  check(photos.length, 422, "Add a photo of the finding");
  const isNcr = kind === "NCR",
    owner = isNcr ? null : personOf(g, b.ownerId, "qa.pour_card.view", "Choose a person of this project"),
    due = isNcr ? null : dayOf(b.dueOn, "Check the date", { needed: true });
  check(isNcr || owner, 422, "Choose a person of this project");
  check(isNcr || due >= g.day, 422, "Check the date");
  check(!isNcr || may(g, ncrCreate), 403, "Quality access denied");
  return atomic(deps.db, () => {
    const id = crypto.randomUUID(),
      ncr =
        isNcr &&
        raiseNcr(
          g,
          {
            origin_kind: "AUDIT",
            origin_id: id,
            kind: "WORKMANSHIP",
            severity: oneOf(b.severity, severities, "Choose the severity"),
            defect: `${line.text}: ${words}`,
            location: textOf(b.location, "Name the place", { needed: true }),
            subcontractor_id: part.subcontractor_id,
            photoIds: photos,
          },
          key + "-ncr",
        );
    g.s.save(
      findings,
      {
        project_id: g.projectId,
        part_id: part.id,
        line_key: line.key,
        kind,
        words,
        photo_ids_json: JSON.stringify(photos),
        ncr_id: ncr?.id ?? null,
        owner_id: owner?.userId ?? null,
        due_on: due,
      },
      null,
      id,
    );
    linkPhotos(g, findings, id, isNcr ? [] : photos);
    if (owner)
      g.s.assign(
        taskOf(id),
        owner.userId,
        g.projectId,
        "qa",
        "Action from the quality audit",
        [row.reference, words].join(" · ").slice(0, 300),
        due,
        "/my-day",
        "qa.pour_card.view",
      );
    return page(g, row);
  });
}
// The person of the action says what was done. They need not see the audit itself.
export function endFinding(deps, r) {
  const { g, row } = open(deps, r, "qa.pour_card.view", findings),
    b = r.body ?? {};
  check(row.kind === "ACTION", 409, "An NCR is closed in its own register");
  check(row.owner_id === g.actor.userId || may(g, auditCreate), 403, "Quality access denied");
  sameVersion(row, b, () => ({ id: row.id, version: row.version, state: row.state }));
  check(row.state === "OPEN", 409, "This action is done already");
  const evidence = textOf(b.evidence, "Write what was done", { needed: true, most: 1000 }),
    photos = photosOf(g, b.photoIds);
  return atomic(deps.db, () => {
    linkPhotos(g, findings, row.id, photos);
    g.s.save(
      findings,
      { state: "DONE", evidence, done_photo_ids_json: JSON.stringify(photos), done_by: g.actor.userId, done_at: instant(deps) },
      row,
    );
    g.s.finish(taskOf(row.id));
    return { id: row.id, version: row.version + 1, state: "DONE" };
  });
}
export function finishAudit(deps, r) {
  const { g, row } = open(deps, r, auditCreate);
  onlineOnly(r.body);
  sameVersion(row, r.body ?? {}, () => page(g, row));
  check(row.state === "DRAFT", 409, "This audit is finished");
  for (const p of partsOf(g.s, row.id)) {
    check(p.score_bp !== null, 422, "Give the marks of every line first");
    check(JSON.parse(p.photo_ids_json).length, 422, "Add a photo to each part of the audit");
  }
  return atomic(deps.db, () => {
    g.s.save(audits, { state: "FINAL", finished_at: instant(deps), finished_by: r.actor.userId }, row);
    return page(g, g.s.find(audits, row.id));
  });
}
// ---------- the rating of a subcontractor ----------
registerQualityScore((s, projectId, firm, period) => {
  if (!addition({ deps: s.deps, s, projectId }, option)) return null;
  const x = s.one(
    `SELECT a.reference,p.score_bp FROM ${auditParts} p JOIN ${audits} a ON a.id=p.audit_id AND a.deleted_at IS NULL
      WHERE p.company_id=? AND p.project_id=? AND p.subcontractor_id=? AND a.period=? AND a.state='FINAL' AND p.deleted_at IS NULL`,
    s.c,
    projectId,
    firm,
    period,
  );
  return x ? { reference: x.reference, score: x.score_bp / 100 } : null;
});
// ---------- My day ----------
registerMyDaySection("qaAudits", (deps, actor, projectId, day) => {
  if (!can(actor, auditCreate, { projectId })) return null;
  const s = store(deps, actor);
  if (!addition({ deps, s, projectId }, option)) return null;
  const period = day.slice(0, 7),
    row = s.one(`SELECT * FROM ${audits} WHERE company_id=? AND project_id=? AND period=? AND deleted_at IS NULL`, s.c, projectId, period);
  // From ten days before its day until it is finished.
  if (row?.state === "FINAL" || Number(day.slice(8)) < auditDueDay - 10) return null;
  return {
    title: "Quality audit of the month",
    permission: auditCreate,
    rows: [
      {
        id: "audit-" + projectId + period,
        title: [row?.reference, projectId, period].filter(Boolean).join(" · "),
        project: projectId,
        detail: fullDate(dueOf(period)),
        link: auditsPath + (row ? `?id=${row.id}&project=${projectId}` : `?project=${projectId}`),
      },
    ],
  };
});
// ---------- the report ----------
const text = (key, label, width) => ({ key, label, width });
export function auditSheet(deps, actor, query = {}) {
  const { g, row } = open(deps, { actor, params: { id: query.id } }, reportView),
    x = page(g, row),
    percent = (bp) => (bp === null ? "" : (bp % 100 ? (bp / 100).toFixed(2) : bp / 100) + " %"),
    result = {
      key: auditReport,
      logKey: "qa-audit",
      projectId: row.project_id,
      asOf: today(deps),
      title: "Monthly quality audit " + row.reference,
      name: row.period,
      filters: { id: row.id },
      columns: [text("who", "Site or subcontractor", 50), text("score", "Score", 16), text("word", "Word", 16), text("findings", "Findings", 16), text("open", "Open", 12)],
      rows: x.parts.map((p) => ({
        who: p.name ? `Work of ${p.name}` : "Site " + row.project_id,
        score: percent(p.scoreBp),
        word: p.word ?? "Not finished",
        findings: String(p.findings.length),
        open: String(p.findings.filter((f) => f.open).length),
      })),
      totals: {},
      notes: [
        row.state === "FINAL" ? `Finished by ${x.finishedBy}, ${longDateTime(x.finishedAt)}.` : "This audit is not finished yet.",
        `Each line has 0 to ${mostMarks} marks. The score is the marks given of the marks possible.`,
      ].join(" "),
      sections: [
        ...x.parts.map((p) => ({
          title: p.name ? `Work of ${p.name}` : "Site " + row.project_id,
          columns: [text("line", "Line", 60), text("marks", "Marks", 14), text("remark", "Remark", 50)],
          rows: p.lines.map((l) => ({ line: l.text, marks: l.marks === null ? "" : `${l.marks} / ${mostMarks}`, remark: l.remark ?? "" })),
        })),
        ...(x.parts.some((p) => p.findings.length)
          ? [
              {
                title: "Findings",
                columns: [text("line", "Line", 34), text("words", "What is wrong", 44), text("what", "What is done", 24), text("state", "State", 20)],
                rows: x.parts.flatMap((p) =>
                  p.findings.map((f) => ({
                    line: f.line ?? "",
                    words: f.words,
                    what: f.ncrNo ?? `${f.owner}, until ${fullDate(f.dueOn)}`,
                    state: f.ncrState ?? (f.open ? "Open" : `Done ${fullDate(f.doneAt)}`),
                  })),
                ),
              },
            ]
          : []),
      ],
    };
  return { ...result, digest: createHash("sha256").update(JSON.stringify(result)).digest("hex") };
}
export const routes = [
  ["get", "/qa/audits", reportView, listAudits],
  ["get", "/qa/audits/draft", auditCreate, auditDraft],
  ["get", "/qa/audits/:id", reportView, getAudit],
  ["post", "/qa/audits", auditCreate, startAudit, 201],
  ["post", "/qa/audits/:id/finish", auditCreate, finishAudit],
  ["post", "/qa/audit-parts/:id/marks", auditCreate, markPart],
  ["post", "/qa/audit-parts/:id/findings", auditCreate, addFinding, 201],
  ["post", "/qa/audit-findings/:id/done", "qa.pour_card.view", endFinding],
];
