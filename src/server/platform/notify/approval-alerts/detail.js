import {
  alertsFlag,
  approvalView,
  departments,
} from "../../../../shared/approvalAlerts.js";
import {
  chains,
  documentOf,
  documents,
  namesOf,
} from "../../../modules/fin/documents.js";
import { numberOf, readPapers, walk } from "../../../modules/fin/trace.js";
import { isEnabled } from "../../../modules/core/flags.js";
import { check } from "../../../modules/eng/validators.js";
import { mayOpen } from "../../../modules/msg/conversations.js";
import { can } from "../../authz/index.js";
import { alertReader, mayPrice, terms } from "./cards.js";
import { aboutPaper, linksOf } from "./links.js";
// The page of one approval: the paper, who approved it at each level in every cycle,
// the records before and after it, and the groups that were told.
export function alertScope(deps, a, right = approvalView) {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, alertsFlag, deps.config.mode, a.companyId),
    404,
    "Page unavailable",
  );
  check(can(a, right), 403, "You may not open this page");
  return alertReader(deps, a);
}
const noPaper = "You may not open this paper";
const words = {
  APPROVED: "DONE",
  SUBMITTED: "WAITING",
  RETURNED: "DRAFT",
  REJECTED: "STOPPED",
  WITHDRAWN: "STOPPED",
};
/** The approval of a paper, by the kind of the approval or by any name that the
 * chain of the money has for the paper. */
function approvalOf(s, docType, docId) {
  const spec = documentOf(docType),
    row = spec && s.find(spec.table, docId),
    names = new Set([
      docType,
      ...(spec ? namesOf(spec) : []),
      ...((row && spec.papers?.(row)) ?? []),
    ]);
  return (
    s.one(
      `SELECT * FROM wf_instances WHERE company_id=? AND doc_id=? AND deleted_at IS NULL AND doc_type IN (SELECT value FROM json_each(?))
       ORDER BY doc_type=? DESC,created_at DESC LIMIT 1`,
      s.c,
      docId,
      JSON.stringify([...names]),
      docType,
    ) ?? null
  );
}
/** The paper in the chain of the money, also where its approval has another name. */
function paperOf(s, docType, docId) {
  const named = documentOf(docType);
  for (const spec of named ? [named] : [...documents.values()].filter((d) => d.papers)) {
    const row = s.find(spec.table, docId);
    if (row && (spec === named || spec.papers(row).includes(docType)))
      return { spec, row };
  }
  return null;
}
function history(s, d, log, steps) {
  const titles = new Map(
      s.all("SELECT id,designation FROM iam_roles").map((r) => [r.id, r.designation]),
    ),
    titleOf = (role) =>
      role?.split(",").map((x) => titles.get(x) ?? x).join(" / ") || null;
  return [...Map.groupBy(log, (h) => h.cycle)]
    .sort(([x], [y]) => y - x)
    .map(([cycle, rows]) => ({
      cycle,
      rows: [
        ...rows.map((h) => ({
          seq: h.seq,
          action: h.action,
          name: h.by,
          designation: titleOf(h.role),
          at: h.at,
          remark: h.remark ?? null,
        })),
        // A step that the rules left out says why. Only the running cycle knows it.
        ...(cycle === d.cycle
          ? steps
              .filter((x) => x.state === "SKIPPED")
              .map((x) => ({
                seq: x.seq,
                action: "skipped",
                name: null,
                designation: x.label,
                at: null,
                remark: x.reason ?? null,
              }))
          : []),
      ].sort((x, y) => x.seq - y.seq || (x.at ?? "").localeCompare(y.at ?? "")),
    }));
}
// The last time that somebody approved these papers.
const approvers = (s, list) =>
  new Map(
    s
      .all(
        `SELECT h.instance_id id,h.actor_name name,h.created_at at FROM wf_history h JOIN wf_instances w ON w.id=h.instance_id AND w.cycle=h.cycle
         WHERE h.company_id=? AND h.action='approve' AND w.status='APPROVED' AND h.instance_id IN (SELECT value FROM json_each(?)) ORDER BY h.ordinal,h.created_at`,
        s.c,
        JSON.stringify(list),
      )
      .map((h) => [h.id, { name: h.name, at: h.at }]),
  );
const placeOf = (spec) =>
  Math.max(
    0,
    ...Object.entries(spec.steps ?? {}).map(([chain, step]) =>
      chains[chain].indexOf(step),
    ),
  );
const most = 60;
function linked(r, a, docType, docId, own) {
  const { s } = r,
    { roots = own ? [{ type: own.spec.type, id: docId }] : [], before = [], after = [], extra = [] } =
      linksOf(s, docType, docId),
    found = new Map(),
    add = (x) => found.set(x.type + "|" + x.id, x);
  for (const root of roots) {
    const spec = documentOf(root.type);
    if (!spec) continue;
    const from = { type: spec.type, id: root.id };
    add(from);
    for (const forward of [false, true])
      for (const l of walk(s, from, forward)) {
        add({ type: l.from_type, id: l.from_id });
        add({ type: l.to_type, id: l.to_id });
      }
  }
  // The journals that these papers made.
  for (const j of s.all(
    "SELECT DISTINCT to_type type,to_id id FROM fin_doc_links WHERE company_id=? AND kind='JOURNAL' AND deleted_at IS NULL AND from_id IN (SELECT value FROM json_each(?))",
    s.c,
    JSON.stringify([...found.values()].map((x) => x.id)),
  ))
    add(j);
  const papers = [...readPapers(s, a, [...found.values()], null).values()],
    near = (list, rank) =>
      list.flatMap(({ docType: type, id }) => {
        const d = id && approvalOf(s, type, id);
        return d && d.doc_type === type ? [{ d, rank }] : [];
      }),
    beside = [...near(before, -2), ...near(after, 7)],
    names = approvers(s, [
      ...papers.filter((p) => p.approval).map((p) => p.approval.id),
      ...beside.map((x) => x.d.id),
    ]);
  const nodes = [
    ...beside.map(({ d, rank }) => {
      const label = r.title(d.doc_type);
      if (!r.open(d.id)) return { rank, label, hidden: true };
      return {
        rank,
        label,
        to: { docType: d.doc_type, docId: d.doc_id },
        no: d.doc_no,
        day: d.updated_at,
        amountPaise:
          d.amount && mayPrice(a, d.doc_type, d.project_id) ? d.amount : null,
        state: words[d.status] ?? "WAITING",
        approvedBy: names.get(d.id) ?? null,
      };
    }),
    ...papers.map((p) => {
      const rank = p.type === "FIN_JOURNAL" ? 8 : placeOf(p.spec),
        label = p.spec.label;
      // The approval may be closed to a person who may open the kind of paper.
      if (!p.visible || (p.approval && !r.open(p.approval.id)))
        return { rank, label, hidden: true };
      return {
        rank,
        label,
        own: p.id === docId && (own?.spec.type ?? docType) === p.type,
        to: { docType: p.approval?.doc_type ?? p.type, docId: p.id },
        no: numberOf(p),
        day: p.spec.day?.(p.row) ?? null,
        amountPaise:
          p.amount && mayPrice(a, p.type, p.project) ? p.amount : null,
        state: p.state,
        approvedBy: names.get(p.approval?.id) ?? null,
      };
    }),
    ...extra.map((x) => {
      const rank = x.last ? 9 : -1,
        at = { projectId: r.at };
      if (!can(a, x.right, at)) return { rank, label: x.label, hidden: true };
      return {
        rank,
        label: x.label,
        to: null,
        no: x.no,
        day: x.day ?? null,
        amountPaise:
          x.amountPaise && (!x.money || can(a, x.money, at))
            ? x.amountPaise
            : null,
        state: "DONE",
        approvedBy: null,
      };
    }),
  ].sort(
    (x, y) =>
      x.rank - y.rank || String(x.day ?? "").localeCompare(String(y.day ?? "")),
  );
  // Of the records that are closed to the person, one line a kind: not even how many.
  const closed = new Set(),
    shown = nodes.filter((n) => {
      if (!n.hidden) return true;
      if (closed.has(n.label)) return false;
      return closed.add(n.label);
    });
  return {
    nodes: shown
      .slice(0, most)
      .map(({ rank: _rank, ...n }, i) => ({ key: n.label + i, ...n })),
    more: Math.max(0, shown.length - most),
  };
}
/** The groups that were told of this paper. A group that the person is not in gives
 * its name only when everybody knows that it exists. */
function told(deps, a, s, d) {
  return s
    .all(
      `SELECT p.state,p.posted_at at,p.act,p.cycle,p.show_amount,p.mode,c.* FROM ntf_approval_posts p JOIN msg_conversations c ON c.id=p.conversation_id
       WHERE p.company_id=? AND p.instance_id=? AND p.deleted_at IS NULL AND c.kind<>'PERSONAL' ORDER BY p.acted_at DESC,p.created_at`,
      s.c,
      d.id,
    )
    .flatMap((c) => {
      const mine = mayOpen(deps, a, c);
      if (c.kind === "CUSTOM" && !mine) return [];
      return [
        {
          group: mine ? c.id : null,
          kind: c.kind,
          title: c.title ?? departments[c.department]?.label ?? null,
          project: c.project_id,
          state: c.state,
          at: c.at,
          act: c.act,
          cycle: c.cycle,
          showsAmount: !!c.show_amount,
        },
      ];
    });
}
export function readApproval(deps, a, docType, docId) {
  const r = alertScope(deps, a),
    { s, flow } = r,
    d = approvalOf(s, String(docType), String(docId)),
    type = d?.doc_type ?? String(docType),
    own = paperOf(s, type, String(docId)) ?? paperOf(s, String(docType), String(docId));
  check(d || own, 404, "Paper not found");
  if (d) check(r.open(d.id), 403, noPaper);
  const p = own
    ? readPapers(s, a, [{ type: own.spec.type, id: docId }], null)
        .values()
        .next().value
    : null;
  if (!d) check(p?.visible, 403, noPaper);
  const project = d?.project_id ?? p?.project ?? null,
    about = d ? flow.describe(a, d.id) : null,
    amount = d?.amount || p?.amount || 0,
    priced = mayPrice(a, type, project);
  r.at = project;
  const { wbs = [] } = linksOf(s, type, docId);
  return {
    paper: {
      docType: type,
      docId,
      docNo: d?.doc_no ?? numberOf(p),
      title: r.title(type),
      about: aboutPaper(s, type, docId),
      party: p?.visible ? (own.spec.party?.(s, own.row) ?? null) : null,
      project,
      projectName: r.projectOf(project),
      wbs: wbs.length ? wbs : own?.row.wbs_code ? [own.row.wbs_code] : [],
      amountPaise: amount && priced ? amount : null,
      hidesAmount: !!amount && !priced,
      day: p?.spec.day?.(p.row) ?? null,
      status: d?.status ?? null,
      cycle: d?.cycle ?? null,
      // Its own page, or the page where every approval is decided.
      page: p?.visible && own.spec.page ? own.spec.page : null,
      // The files and photos of the paper are asked from its own module.
      files: Object.hasOwn(deps.fileResolvers ?? {}, type) ? type : null,
    },
    waitingWith: about?.waitingWith?.names ?? [],
    history: d ? history(s, d, about.history, about.steps) : [],
    signOff: d ? signOff(flow.signoff(a, { docType: type, docId })) : null,
    ...(d ? terms(s, { instance_id: d.id, cycle: d.cycle }) : { conditions: [], held: [] }),
    linked: linked(r, a, type, docId, own),
    posted: d ? told(deps, a, s, d) : [],
  };
}
const person = (x) =>
  x && { name: x.by ?? x.name, designation: x.designation ?? null, at: x.at ?? null };
const signOff = (x) => ({
  generatedBy: person(x.generatedBy),
  approvedBy: x.approvedBy.map(person),
  authorisedBy: person(x.authorisedBy),
});
/** The face of the card of one paper: of the last approval, or of one cycle. In a
 * group the route of that group decides whether an amount may stand on it. */
export function readCard(deps, a, docType, docId, q = {}) {
  const r = alertScope(deps, a),
    { s } = r,
    d = approvalOf(s, String(docType), String(docId)),
    cycle = Number(q.cycle ?? d?.cycle);
  check(d, 404, "Paper not found");
  check(Number.isSafeInteger(cycle) && cycle > 0, 422, "Choose a cycle");
  const posts = s.all(
      "SELECT p.*,c.kind,c.project_id place,c.department,c.owner_id FROM ntf_approval_posts p JOIN msg_conversations c ON c.id=p.conversation_id WHERE p.company_id=? AND p.instance_id=? AND p.cycle=? AND p.deleted_at IS NULL ORDER BY p.created_at",
      s.c,
      d.id,
      cycle,
    ),
    post = q.group
      ? posts.find((p) => p.conversation_id === q.group)
      : posts[0];
  check(!q.group || post, 404, "The group was not told of this paper");
  if (post)
    return r.face(q.group ? post : { ...post, show_amount: 1 });
  const alert = s.one(
    "SELECT * FROM ntf_approval_alerts WHERE company_id=? AND instance_id=? AND cycle=? AND deleted_at IS NULL",
    s.c,
    d.id,
    cycle,
  );
  check(alert, 404, "This paper has no final approval");
  return r.face({
    id: alert.id,
    act: alert.final_act === "APPROVED" ? "APPROVED" : "RELEASED",
    instance_id: d.id,
    doc_type: d.doc_type,
    doc_id: d.doc_id,
    project_id: d.project_id,
    cycle,
    acted_at: alert.approved_at,
    acted_by: alert.approved_by,
    amount_paise: d.amount,
    show_amount: 1,
  });
}
