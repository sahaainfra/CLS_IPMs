// The curing log (qa.opt.curing_log). From the day of the pour an element is kept wet for
// the days of its cement. Each day has its entry with a method and a photo; a day without
// one is missed and stays missed, and the Construction Manager is told.
import { additionFlag, cardCreate, cardView } from "../../../shared/qa.js";
import { cementKinds, curingMethods, curingPath, curingRecord, curingStates } from "../../../shared/qaAdditions.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { registerAgenticSource } from "../ui/agentic.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { may, nameOf, offlineFacts, photosOf, sameVersion } from "../site/service.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { addition, needed, projectsWith } from "./additions.js";
import { indiaDay, linkPhotos, oneOf, qaRecord } from "./service.js";
import { photosShown } from "./testFiles.js";
const option = "qa.opt.curing_log",
  cards = "qa_pour_cards";
export const curingDays = "qa_curing_days";
// Until somebody says which cement it is, the longer time counts.
const daysOf = (limits, cement) =>
  cement ? limits[cement.toLowerCase()] : Math.max(limits.opc, limits.ppc);
// What the end of a pour keeps on its card.
export function curingFields(g, cement) {
  const limits = addition(g, option);
  if (!limits) return {};
  const kind = cement ? oneOf(cement, cementKinds, "Choose the cement") : null;
  return { curing_cement: kind, curing_days: daysOf(limits, kind) };
}
const entriesOf = (g, id) =>
  g.s.all(`SELECT * FROM ${curingDays} WHERE company_id=? AND pour_card_id=? AND deleted_at IS NULL ORDER BY day`, g.s.c, id);
/** The days of one element, or null while nothing is cured. */
export function curingOf(g, card, entries = entriesOf(g, card.id)) {
  if (!card.curing_days || !card.poured_to) return null;
  const first = indiaDay(card.poured_to),
    last = offset(first, card.curing_days - 1),
    byDay = new Map(entries.map((x) => [x.day, x])),
    days = Array.from({ length: card.curing_days }, (_, i) => {
      const day = offset(first, i),
        x = byDay.get(day),
        // A day that is over and has no entry is missed, also before the night's look.
        state = x?.state ?? (day < g.day ? "MISSED" : day === g.day ? "TODAY" : "COMING");
      return {
        no: i + 1,
        day,
        state,
        word: curingStates[state],
        method: x?.method ?? null,
        methodWord: x?.method ? curingMethods[x.method] : null,
        note: x?.note ?? null,
        photoIds: x ? JSON.parse(x.photo_ids_json) : [],
        by: nameOf(g.s, x?.recorded_by),
        at: x?.recorded_at ?? null,
        offline: !!x?.entered_offline,
        madeAt: x?.made_at ?? null,
        toldTo: nameOf(g.s, x?.told_to),
        toldAt: x?.told_at ?? null,
      };
    }),
    missed = days.filter((d) => d.state === "MISSED"),
    over = g.day > last || days.every((d) => ["RECORDED", "MISSED"].includes(d.state));
  return {
    id: card.id,
    version: card.version,
    projectId: card.project_id,
    reference: card.reference,
    title: card.title,
    location: card.location,
    grade: card.grade,
    cement: card.curing_cement,
    cementWord: card.curing_cement ? cementKinds[card.curing_cement] : null,
    first,
    last,
    // The last day is kept wet to its end.
    until: offset(last, 1),
    of: card.curing_days,
    // Before its first day and after its last one it stays at the end that it has.
    now: Math.min(card.curing_days, Math.max(1, days.filter((d) => d.day <= g.day).length)),
    recorded: days.filter((d) => d.state === "RECORDED").length,
    missed: missed.length,
    days,
    lastMethod: days.findLast((d) => d.methodWord)?.methodWord ?? null,
    over,
    state: missed.length ? "MISSED" : over ? "DONE" : "RUNNING",
    today: days.find((d) => d.day === g.day)?.state ?? null,
  };
}
const scopeOf = (deps, actor, projectId) => ({ deps, actor, s: store(deps, actor), projectId, day: today(deps) });
const cured = (s, projects, more = "1") =>
  s.all(
    `SELECT c.* FROM ${cards} c WHERE c.company_id=? AND c.project_id IN (SELECT value FROM json_each(?)) AND c.state='POURED' AND c.curing_days IS NOT NULL AND c.deleted_at IS NULL AND ${more} ORDER BY c.poured_to DESC,c.reference LIMIT 200`,
    s.c,
    JSON.stringify(projects),
  );
const lists = {
  all: () => true,
  running: (x) => !x.over,
  missed: (x) => x.missed > 0,
  done: (x) => x.over && !x.missed,
};
export function listCuring(deps, { actor, query: q = {} }) {
  const projects = projectsWith(deps, actor, q.projectId, cardView, option),
    s = store(deps, actor),
    list = oneOf(q.list || "all", { all: 1, running: 1, missed: 1, done: 1 }, "Choose a list"),
    rows = cured(s, projects.map((p) => p.code)).map((c) => {
      const g = scopeOf(deps, actor, c.project_id);
      return { ...curingOf(g, c), can: cans(g, c) };
    }),
    // A pour that goes on comes next.
    next = s.all(
      `SELECT reference,title,project_id projectId FROM ${cards} WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state='POURING' AND deleted_at IS NULL ORDER BY poured_from`,
      s.c,
      JSON.stringify(projects.map((p) => p.code)),
    );
  return {
    day: today(deps),
    rows: rows
      .filter(lists[list])
      .map(({ days, ...x }) => ({ ...x, days: days.map(({ no, day, state, word }) => ({ no, day, state, word })), missedDays: days.filter((d) => d.state === "MISSED").map((d) => d.day) }))
      // What needs a photo today stands first.
      .sort((a, b) => Number(b.today === "TODAY") - Number(a.today === "TODAY") || Number(a.over) - Number(b.over) || (a.first < b.first ? 1 : -1)),
    counts: Object.fromEntries(Object.entries(lists).map(([k, f]) => [k, rows.filter(f).length])),
    next,
  };
}
const cans = (g, c) => {
  const x = curingOf(g, c);
  return {
    record: may(g, curingRecord) && x?.today === "TODAY",
    cement: may(g, cardCreate) && !x?.over,
  };
};
const page = (g, c) => {
  const x = curingOf(g, c),
    seen = new Map(photosShown(g, [...new Set(x.days.flatMap((d) => d.photoIds))]).map((p) => [p.id, p]));
  return { ...x, days: x.days.map((d) => ({ ...d, photos: d.photoIds.map((id) => seen.get(id)).filter(Boolean) })), can: cans(g, c) };
};
function open(deps, r, right) {
  const { row, ...g } = qaRecord(deps, r.actor, cards, r.params?.pourCardId, right, additionFlag);
  needed(g, option);
  check(row.curing_days && row.state === "POURED", 409, "The curing days begin when the pour is over");
  return { g, row };
}
export function getCuring(deps, r) {
  const { g, row } = open(deps, r, cardView);
  return page(g, row);
}
// The entry of a day. It is made on that day; the phone may bring it later, with the time
// when it was made.
export function recordDay(deps, r) {
  const { g, row } = open(deps, r, curingRecord),
    b = r.body ?? {},
    facts = offlineFacts(g, b.offline),
    made = facts.entered_offline ? indiaDay(facts.made_at) : g.day,
    day = dayOf(b.day, "Check the date") ?? made,
    x = curingOf(g, row);
  check(day === made, 409, "A curing day is entered on its day");
  check(day >= x.first && day <= x.last, 422, "This day is not a curing day of this element");
  const old = entriesOf(g, row.id).find((d) => d.day === day);
  check(old?.state !== "RECORDED", 409, "This day is entered already");
  const method = oneOf(b.method, curingMethods, "Choose how it is cured"),
    photos = photosOf(g, b.photoIds);
  check(photos.length, 422, "Add a photo of the curing");
  return atomic(deps.db, () => {
    const id = g.s.save(
      curingDays,
      {
        project_id: g.projectId,
        pour_card_id: row.id,
        day,
        state: "RECORDED",
        method,
        note: textOf(b.note, "The text is too long", { most: 500 }),
        photo_ids_json: JSON.stringify(photos),
        recorded_by: r.actor.userId,
        recorded_at: instant(deps),
        ...facts,
      },
      old,
    );
    linkPhotos(g, curingDays, id, photos);
    if (old) g.s.finish(taskOf(row.id, day));
    return page(g, row);
  });
}
// Which cement it is. The days follow it while the curing goes on.
export function setCement(deps, r) {
  const { g, row } = open(deps, r, cardCreate),
    limits = needed(g, option),
    kind = oneOf(r.body?.cement, cementKinds, "Choose the cement");
  sameVersion(row, r.body, () => page(g, row));
  check(!curingOf(g, row).over, 409, "The curing of this element is over");
  const days = daysOf(limits, kind),
    entries = entriesOf(g, row.id);
  check(
    !entries.some((d) => d.day > offset(indiaDay(row.poured_to), days - 1)),
    409,
    "Days after this time are entered already",
  );
  return atomic(deps.db, () => {
    g.s.save(cards, { curing_cement: kind, curing_days: days }, row);
    return page(g, g.s.find(cards, row.id));
  });
}
// ---------- a missed day ----------
const taskOf = (cardId, day) => "qa-curing:" + cardId + ":" + day;
// After midnight: each day that is over without an entry, once.
export function markMissed(deps) {
  let marked = 0;
  for (const c of deps.db
    .prepare(
      `SELECT c.* FROM ${cards} c WHERE c.state='POURED' AND c.curing_days IS NOT NULL AND c.deleted_at IS NULL
        AND c.curing_days>(SELECT count(*) FROM ${curingDays} d WHERE d.pour_card_id=c.id AND d.deleted_at IS NULL)`,
    )
    .all()) {
    const actor = { companyId: c.company_id, userId: "scheduler" },
      g = scopeOf(deps, actor, c.project_id);
    if (!addition(g, option)) continue;
    const kept = new Set(entriesOf(g, c.id).map((d) => d.day));
    atomic(deps.db, () => {
      for (const d of curingOf(g, c).days.filter((x) => x.state === "MISSED" && !kept.has(x.day))) {
        const cm = g.s.role("CM", g.projectId);
        g.s.save(curingDays, {
          project_id: g.projectId,
          pour_card_id: c.id,
          day: d.day,
          state: "MISSED",
          told_to: cm?.id ?? null,
          told_at: cm ? instant(deps) : null,
        });
        if (cm)
          g.s.assign(
            taskOf(c.id, d.day),
            cm.id,
            g.projectId,
            "qa",
            "A curing day was missed",
            [c.reference, c.title, d.day].join(" · "),
            g.day,
            `${curingPath}?id=${c.id}&project=${g.projectId}`,
            cardView,
          );
        marked++;
      }
    });
  }
  return marked;
}
const looked = new WeakMap();
export function scheduledCuring(deps) {
  const day = today(deps);
  if (looked.get(deps.db) === day) return;
  markMissed(deps);
  looked.set(deps.db, day);
}
// ---------- My day and My work ----------
const dueToday = (deps, actor, projectId) => {
  const g = scopeOf(deps, actor, projectId);
  return addition(g, option)
    ? cured(g.s, [projectId])
        .map((c) => curingOf(g, c))
        .filter((x) => x.today === "TODAY")
    : [];
};
const words = (actor, x) =>
  [`${say(actor.language, "Day")} ${x.now} / ${x.of}`, x.lastMethod && say(actor.language, x.lastMethod), x.missed && `${say(actor.language, "Missed")} ${x.missed}`]
    .filter(Boolean)
    .join(" · ");
registerMyDaySection("qaCuring", (deps, actor, projectId) => {
  if (!can(actor, curingRecord, { projectId })) return null;
  const rows = dueToday(deps, actor, projectId);
  return (
    rows.length && {
      title: "Curing today",
      permission: cardView,
      rows: rows.map((x) => ({
        id: x.id,
        title: x.reference + " · " + x.title,
        project: projectId,
        detail: words(actor, x),
        link: `${curingPath}?id=${x.id}&project=${projectId}`,
      })),
    }
  );
});
registerAgenticSource("qaCuring", (deps, actor, { projectId }) => ({
  rows: can(actor, curingRecord, { projectId })
    ? dueToday(deps, actor, projectId).map((x) => ({
        id: "curing_" + x.id,
        title: say(actor.language, "Photo of the curing") + " · " + x.title,
        detail: words(actor, x),
        ownerId: actor.userId,
        owner: actor.name,
        due: today(deps),
        permission: cardView,
        stage: "Doing",
        link: `${curingPath}?id=${x.id}&project=${projectId}`,
      }))
    : [],
}));
export const routes = [
  ["get", "/qa/curing", cardView, listCuring],
  ["get", "/qa/curing/:pourCardId", cardView, getCuring],
  ["post", "/qa/curing/:pourCardId/days", curingRecord, recordDay, 201],
  ["post", "/qa/curing/:pourCardId/cement", cardCreate, setCement],
];
