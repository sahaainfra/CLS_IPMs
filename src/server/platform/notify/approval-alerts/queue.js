import { alertCatalogue } from "../../../../../seeds/base/approval-alert-catalogue-23.js";
import { alertsFlag, departmentCodes } from "../../../../shared/approvalAlerts.js";
import { todayIST } from "../../../../shared/today.js";
import { isEnabled } from "../../../modules/core/flags.js";
import { check } from "../../../modules/eng/validators.js";
import {
  departmentGroup,
  membersOf,
  muteOf,
  personalGroup,
  personOf,
  projectGroup,
} from "../../../modules/msg/conversations.js";
import { atomic, instant, store, today } from "../../../modules/updates/store.js";
import { onFinalAct } from "../../events/index.js";
import { applies } from "../../workflow/chains.js";
import { workflow } from "../../workflow/service.js";
import { isMuted } from "./cards.js";
// From a final act to the groups: the act writes one row for each group in its own
// transaction, and a job of the server posts the rows that are due, every minute.
const posts = "ntf_approval_posts";
const system = (deps, companyId) => store(deps, { companyId, userId: "system" });
export const settingsOf = (s) =>
  s.one("SELECT * FROM ntf_approval_settings WHERE company_id=? AND deleted_at IS NULL", s.c);
const on = (deps, companyId) =>
  isEnabled(deps.db, alertsFlag, deps.config.mode, companyId);
/** The groups of a company and the papers that are told to them. A second call writes
 * only what is new in the list. Approvals of the time before are never posted. */
export function openAlerts(deps, companyId) {
  return atomic(deps.db, () => {
    const s = system(deps, companyId),
      projects = s.all("SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code", s.c);
    for (const p of projects) projectGroup(s, p.code);
    for (const code of departmentCodes) departmentGroup(s, code);
    const known = new Set(
      // A paper that the company took out of the list stays out.
      s.all("SELECT doc_type FROM ntf_approval_events WHERE company_id=?", s.c).map((e) => e.doc_type),
    );
    for (const e of alertCatalogue) {
      if (known.has(e.docType)) continue;
      s.save("ntf_approval_events", {
        doc_type: e.docType,
        module: e.docType.split("_")[0].toLowerCase(),
        step: e.step ?? null,
        title: e.title,
        department: e.department,
        final_act: e.finalAct,
        sensitivity: e.sensitivity,
      });
      for (const g of e.groups)
        s.save("ntf_approval_routes", {
          doc_type: e.docType,
          group_kind: g.group === "P" ? "PROJECT" : "DEPARTMENT",
          department: g.group === "P" ? null : g.group,
          show_amount: Number(g.showAmount),
          mode: e.mode,
          active_from: today(deps),
        });
    }
    if (!settingsOf(s)) s.save("ntf_approval_settings", { opened_at: instant(deps) });
  });
}
// ---------- the time of a collected message
const india = 19800000;
/** When a card of this mode is posted: now, at the next full hour, or this evening. */
export function dueAt(mode, now, eveningAt = "18:00") {
  const at = Date.parse(now);
  if (mode === "HOURLY")
    return new Date((Math.floor((at + india) / 3600000) + 1) * 3600000 - india).toISOString();
  if (mode === "EVENING") {
    const evening = Date.parse(todayIST(at) + "T" + eveningAt + ":00+05:30");
    return new Date(at < evening ? evening : evening + 86400000).toISOString();
  }
  return new Date(at).toISOString();
}
// A paper that stands for several projects is told in the group of each.
const projectsOf = (s, d) =>
  d.doc_type === "FIN_PAYMENT"
    ? JSON.parse(s.find("fin_pay_runs", d.doc_id)?.projects ?? "[]")
    : [d.project_id];
/** Was this the last step that the paper had? */
function atLastStep(s, d) {
  const steps = JSON.parse(s.one("SELECT steps FROM wf_definitions WHERE id=?", d.definition_id).steps),
    context = JSON.parse(d.context),
    last = steps.findLastIndex((x) => applies(x, context)) + 1;
  return (
    s.one(
      "SELECT max(seq) seq FROM wf_history WHERE instance_id=? AND cycle=? AND action='reject'",
      d.id,
      d.cycle,
    ).seq === last
  );
}
/** An alert never stops an approval: a fault is written to the log of the server, and
 * the approval stands. */
function tellGroups(deps, actor, act) {
  try {
    atomicStep(deps, () => queueAlert(deps, actor, act));
  } catch (error) {
    console.error("Approval alert was not queued", act.paper.doc_type, act.paper.id, error.message);
  }
}
/** Writes the rows of one final act. */
export function queueAlert(deps, actor, { paper: d, act, alertId }) {
  if (!on(deps, d.company_id)) return;
  const s = system(deps, d.company_id),
    settings = settingsOf(s);
  if (!settings) return;
  const event = s.one(
    "SELECT * FROM ntf_approval_events WHERE company_id=? AND doc_type=? AND deleted_at IS NULL",
    s.c,
    d.doc_type,
  );
  if (!event) return;
  if (act === "REJECTED" && (!event.post_rejected || !atLastStep(s, d))) return;
  const at = act === "REJECTED" ? instant(deps) : d.updated_at,
    day = todayIST(at),
    real = new Set(
      s.all("SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL", s.c).map((p) => p.code),
    ),
    projects = projectsOf(s, d).filter((p) => real.has(p)),
    groups = new Map(),
    row = {
      alert_id: alertId,
      instance_id: d.id,
      doc_type: d.doc_type,
      doc_id: d.doc_id,
      project_id: d.project_id,
      cycle: d.cycle,
      act: act === "REJECTED" ? act : event.final_act,
      acted_at: at,
      acted_by: actor.userId,
      amount_paise: d.amount,
    };
  // A route of one project stands over the route of every project.
  for (const r of s.all(
    "SELECT * FROM ntf_approval_routes WHERE company_id=? AND doc_type=? AND active_from<=? AND deleted_at IS NULL ORDER BY project_id IS NOT NULL,created_at",
    s.c,
    d.doc_type,
    day,
  )) {
    if (r.project_id && !projects.includes(r.project_id)) continue;
    const to =
      r.group_kind === "PROJECT"
        ? (r.project_id ? [r.project_id] : projects).map((p) => projectGroup(s, p).id)
        : [r.group_kind === "DEPARTMENT" ? departmentGroup(s, r.department).id : r.conversation_id];
    for (const id of to) groups.set(id, { show_amount: r.show_amount, mode: r.mode });
  }
  for (const f of s.all(
    "SELECT user_id FROM ntf_approval_follows WHERE company_id=? AND doc_type=? AND deleted_at IS NULL",
    s.c,
    d.doc_type,
  )) {
    const who = personOf(s, f.user_id);
    if (who && mayRead(deps, who, d))
      groups.set(personalGroup(s, f.user_id).id, { show_amount: 1, mode: "INSTANT" });
  }
  for (const [conversation, { show_amount, mode }] of groups)
    if (
      !s.one(
        `SELECT 1 FROM ${posts} WHERE company_id=? AND instance_id=? AND cycle=? AND act=? AND conversation_id=?`,
        s.c,
        d.id,
        d.cycle,
        row.act,
        conversation,
      )
    )
      s.save(posts, {
        ...row,
        conversation_id: conversation,
        show_amount,
        mode,
        due_at: dueAt(mode, instant(deps), settings.evening_at),
      });
}
function mayRead(deps, who, d) {
  try {
    return workflow(deps).canRead(who, d) === true;
  } catch (e) {
    if ([403, 404, 409].includes(e.status)) return false;
    throw e;
  }
}
onFinalAct(tellGroups);
// ---------- posting
export const mostTries = 6;
/** Posts what is due. One message for an alert, and one for everything that a group
 * collected until the same time. A failure waits longer each time; after the last
 * try a person starts it again on the settings page. */
export function postWaiting(deps, companyId) {
  const s = system(deps, companyId),
    settings = settingsOf(s),
    done = { posted: 0, failed: 0 };
  if (!settings) return done;
  const due = s.all(
    `SELECT * FROM ${posts} WHERE company_id=? AND state IN ('QUEUED','FAILED') AND due_at<=? AND tries<? AND deleted_at IS NULL ORDER BY due_at,acted_at,id LIMIT 500`,
    s.c,
    instant(deps),
    mostTries,
  );
  const events = new Map(
    s.all("SELECT * FROM ntf_approval_events WHERE company_id=?", s.c).map((e) => [e.doc_type, e]),
  );
  for (const list of Map.groupBy(due, (p) =>
    p.mode === "INSTANT" ? p.id : [p.conversation_id, p.mode, p.due_at].join("|"),
  ).values())
    try {
      atomicStep(deps, () => postOne(s, settings, events, list));
      done.posted += list.length;
    } catch (error) {
      done.failed += list.length;
      for (const p of list) {
        const now = s.find(posts, p.id);
        s.save(
          posts,
          {
            state: "FAILED",
            tries: now.tries + 1,
            failure: error.status ? error.message : "The server could not post it",
            due_at: new Date(Date.parse(instant(deps)) + 2 ** now.tries * 60000).toISOString(),
          },
          now,
        );
      }
      if (!error.status) console.error("Approval alert failed", error.message);
    }
  return done;
}
// One group that fails never takes back what another one got.
function atomicStep(deps, fn) {
  const { db } = deps;
  if (!db.isTransaction) return atomic(db, fn);
  db.exec("SAVEPOINT approval_post");
  try {
    fn();
    db.exec("RELEASE approval_post");
  } catch (error) {
    db.exec("ROLLBACK TO approval_post; RELEASE approval_post");
    throw error;
  }
}
function postOne(s, settings, events, list) {
  const [{ conversation_id: id, mode }] = list,
    c = s.find("msg_conversations", id);
  check(c, 409, "The group is closed");
  const people = membersOf(s, c).map((u) => ({ ...u, mute: muteOf(s, c.id, u.userId) })),
    message = s.save("msg_messages", {
      conversation_id: c.id,
      kind: mode === "INSTANT" ? "CARD" : "DIGEST",
      // Only what names the paper. Nothing here can be read as its figures.
      cards_json: JSON.stringify(
        list.map((p) => ({ docType: p.doc_type, docId: p.doc_id, eventId: p.alert_id, cycle: p.cycle })),
      ),
    });
  for (const p of list) {
    const quiet = people.filter((u) =>
      isMuted(u, u.mute, p, c, events.get(p.doc_type), !!settings.heads_keep),
    );
    s.save(
      posts,
      {
        state: people.length && quiet.length === people.length ? "MUTED" : "POSTED",
        message_id: message,
        posted_at: instant(s.deps),
        tries: p.tries + 1,
        failure: null,
        muted: quiet.length,
      },
      p,
    );
    if (settings.phone_push)
      for (const u of people)
        if (!quiet.includes(u) && u.userId !== p.acted_by)
          s.save("ntf_push_queue", { post_id: p.id, user_id: u.userId });
  }
}
/** The job of the server. */
export function scheduledAlerts(deps) {
  for (const { id } of deps.db.prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL").all()) {
    if (!on(deps, id)) continue;
    if (!settingsOf(system(deps, id))) openAlerts(deps, id);
    postWaiting(deps, id);
  }
}
/** When the server starts, each company gets the papers that are new in the list. */
export function completeAlerts(deps) {
  for (const { id } of deps.db.prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL").all())
    if (on(deps, id)) openAlerts(deps, id);
}
