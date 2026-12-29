// No-dues of a work order: every department confirms nil or names the amount,
// then the Project Manager and Finance approve.
import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { debitFlag, debitMake } from "../../../shared/debitNotes.js";
import {
  closureFlag as flag,
  closureMake as make,
  closureView as view,
  departments,
  noDuesPath,
  paperStates,
} from "../../../shared/closure.js";
import { noDuesType as type } from "../../../shared/subcontracts.js";
import {
  dead,
  departmentFacts,
  orderScope,
  paperOf,
  papers,
  switchedOn,
} from "./closureFacts.js";
import { draft as draftNote, entry, noteScope } from "./debitNotes.js";
import { chooseProject, ctrScope, nextNumber } from "./service.js";
export const onlyOn = (g) =>
  check(
    switchedOn(g),
    409,
    "The closing checklist and no-dues are switched off",
  );
// A paper of the closing: its row, its order and the rights of the reader.
export function paperScope(d, a, kind, id, right = view) {
  check(a?.userId, 401, "Sign in required");
  const row = store(d, a).one(
    "SELECT * FROM ctr_closures WHERE company_id=? AND kind=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    a.companyId,
    kind,
    String(id || ""),
    String(id || ""),
  );
  check(row, 404, "Record unavailable");
  return {
    ...orderScope(d, a, row.work_order_id, right),
    paper: row,
    data: JSON.parse(row.data),
  };
}
export const freeReference = (g, prefix, key) => {
  for (let n = 0; ; n++) {
    const reference = nextNumber(g, prefix, key + "-" + n);
    if (
      !g.s.one(
        "SELECT 1 FROM ctr_closures WHERE company_id=? AND reference=?",
        g.s.c,
        reference,
      )
    )
      return reference;
  }
};
export const instanceOf = (g, docType, id) =>
  g.s.one(
    "SELECT id,status,cycle FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    g.s.c,
    docType,
    id,
  );
// The maker sends a paper, or sends it again after it came back.
export function sendPaper(g, docType, amount, data, key) {
  const { paper: p, actor: a, deps: d } = g;
  check(p.created_by === a.userId, 403, "Only the maker can do this");
  check(p.state === "DRAFT", 409, "Draft changed or already submitted");
  g.s.save(papers, { state: "SUBMITTED", data: JSON.stringify(data) }, p);
  const old = instanceOf(g, docType, p.id),
    flow = workflow(d);
  if (old) flow.transition(a, old.id, "resubmit", {}, key);
  else
    flow.submit(
      a,
      {
        docId: p.id,
        docType,
        docNo: p.reference,
        projectId: g.projectId,
        amount,
      },
      key,
    );
}
// The parts that the three papers of the closing share in their approval.
export function paperResolver(d, kind, chain, path, { context, act, done }) {
  const read = (a, id) => paperScope(d, a, kind, id);
  const own = (a, projectId, id) => {
    const g = read(a, id);
    check(
      g.projectId === projectId &&
        g.paper.created_by === a.userId &&
        g.paper.state === "SUBMITTED",
      403,
      "Submit your draft",
    );
    return context?.(g) ?? {};
  };
  return {
    chain,
    lateHours: 24,
    submitContext: own,
    resubmitContext: (a, x) => own(a, x.project_id, x.doc_id),
    canView(a, id, projectId) {
      const row = store(d, a).find(papers, id);
      return (
        row?.project_id === projectId &&
        row.kind === kind &&
        isEnabled(d.db, flag, d.config.mode, a.companyId) &&
        can(a, view, { projectId })
      );
    },
    card(x) {
      const row = d.db
        .prepare("SELECT work_order_id FROM ctr_closures WHERE id=?")
        .get(x.doc_id);
      return {
        link:
          path +
          "?id=" +
          (kind === "CLOSE" ? row.work_order_id : x.doc_id) +
          "&project=" +
          x.project_id,
      };
    },
    enrich(a, x, result) {
      result.canAct = result.canAct.filter((v) => v !== "reject");
    },
    beforeAction(a, x, task, action, body) {
      const g = read(a, x.doc_id);
      check(
        g.paper.state === "SUBMITTED" && ["approve", "return"].includes(action),
        409,
        "Choose a submitted document",
      );
      if (action === "return") {
        check(valid(body.comment), 422, "Give a reason");
        g.s.save(
          papers,
          {
            data: JSON.stringify({ ...g.data, sentBack: body.comment.trim() }),
          },
          g.paper,
        );
        return;
      }
      act(g, x, task, body);
    },
    onDecision(a, x) {
      const g = read(a, x.doc_id);
      if (x.status === "APPROVED" && g.paper.state !== "APPROVED") {
        g.s.save(papers, { state: "APPROVED", approved_on: g.day }, g.paper);
        done(read(a, x.doc_id));
      } else if (["RETURNED", "WITHDRAWN"].includes(x.status))
        g.s.save(
          papers,
          { state: x.status === "RETURNED" ? "DRAFT" : "WITHDRAWN" },
          g.paper,
        );
    },
  };
}
const kind = "NO_DUES";
export const answersOf = (g, steps) =>
  Object.entries(departments).map(([code, x]) => {
    const own = g.data.answers?.[code],
      step = steps.find((s) => s.code === code),
      note = own?.noteId && g.s.find("ctr_debit_notes", own.noteId);
    return {
      code,
      ...x,
      names: step?.names ?? [],
      now: step?.state === "WAITING",
      word: own
        ? own.amountPaise
          ? "Amount"
          : "Nil"
        : step?.state === "WAITING"
          ? "Waiting"
          : "Pending",
      by: own?.by ?? "",
      at: own?.at ?? null,
      words: own?.words ?? "",
      amountPaise: own?.amountPaise ?? null,
      note: note && {
        id: note.id,
        reference: note.reference,
        state: note.state,
      },
    };
  });
export function detail(g) {
  const { paper: p, o, firm, s } = g,
    protocol = instanceOf(g, type, p.id)
      ? workflow(g.deps).protocol(g.actor, { docType: type, docId: p.id })
      : null,
    step = protocol?.steps.find((x) => x.state === "WAITING"),
    acting = !!protocol?.canAct?.includes("approve");
  const release = s.one(
    "SELECT reference,amount_paise,due_on FROM ctr_retention_releases WHERE company_id=? AND work_order_id=? AND state NOT IN ('CANCELLED','REJECTED','WITHDRAWN') AND deleted_at IS NULL ORDER BY due_on,reference LIMIT 1",
    s.c,
    o.id,
  );
  return {
    id: p.id,
    version: p.version,
    reference: p.reference,
    state: p.state,
    word: paperStates[p.state],
    projectId: g.projectId,
    order: o.reference,
    workOrderId: o.id,
    orderState: o.state,
    closedOn: o.closed_on,
    firm: firm.name,
    firmId: firm.id,
    maker: s.person(p.created_by)?.name ?? "",
    madeAt: p.created_at,
    approvedOn: p.approved_on,
    sentBack: p.state === "DRAFT" ? (g.data.sentBack ?? "") : "",
    rows: answersOf(g, protocol?.steps ?? []),
    release: release && {
      reference: release.reference,
      amountPaise: release.amount_paise,
      dueOn: release.due_on,
    },
    // The department that answers now, and what the server found for it.
    acting: acting
      ? {
          code: step.code,
          department: Object.hasOwn(departments, step.code),
          open: departmentFacts(g, step.code),
        }
      : null,
    canSubmit:
      p.state === "DRAFT" &&
      p.created_by === g.actor.userId &&
      can(g.actor, make, { projectId: g.projectId }),
    protocol,
  };
}
export const getNoDues = (d, r) =>
  detail(paperScope(d, r.actor, kind, r.params.id));
export function listNoDues(d, r) {
  const { project, projects } = chooseProject(
      d,
      r.actor,
      r.query.projectId,
      view,
    ),
    g = ctrScope(d, r.actor, project, view, flag);
  const rows = g.s.all(
    `SELECT n.*,o.reference "order",c.name firm FROM ctr_closures n JOIN ctr_work_orders o ON o.id=n.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
     WHERE n.company_id=? AND n.project_id=? AND n.kind='${kind}' AND n.deleted_at IS NULL AND n.state NOT IN (${dead}) ORDER BY n.reference DESC LIMIT 100`,
    g.s.c,
    project,
  );
  return {
    project,
    projects,
    enabled: switchedOn(g),
    canCreate: switchedOn(g) && can(r.actor, make, { projectId: project }),
    orders: g.s.all(
      `SELECT o.id,o.reference,c.name firm FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED','CLOSED') AND o.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM ctr_closures n WHERE n.work_order_id=o.id AND n.kind='${kind}' AND n.deleted_at IS NULL AND n.state NOT IN (${dead})) ORDER BY o.reference`,
      g.s.c,
      project,
    ),
    rows: rows.map((n) => {
      const x = { ...g, paper: n, data: JSON.parse(n.data) },
        protocol = instanceOf(g, type, n.id)
          ? workflow(d).protocol(r.actor, { docType: type, docId: n.id })
          : null,
        answers = Object.values(x.data.answers ?? {});
      return {
        id: n.id,
        reference: n.reference,
        order: n.order,
        workOrderId: n.work_order_id,
        firm: n.firm,
        madeAt: n.created_at,
        state: n.state,
        word: paperStates[n.state],
        answered: answers.length,
        of: Object.keys(departments).length,
        amountPaise: answers.reduce((t, v) => t + (v.amountPaise || 0), 0),
        waitingWith: protocol?.waitingWith?.names?.join(", ") ?? "",
        mine: !!protocol?.canAct?.includes("approve"),
      };
    }),
  };
}
export function startNoDues(g, key, reference = null) {
  onlyOn(g);
  check(
    ["APPROVED", "ISSUED", "CLOSED"].includes(g.o.state),
    409,
    "Choose an approved work order",
  );
  check(!paperOf(g, kind), 409, "This work order already has its no-dues");
  return g.s.save(papers, {
    project_id: g.projectId,
    work_order_id: g.o.id,
    reference: reference ?? freeReference(g, "NDC", key),
    kind,
    data: "{}",
  });
}
export function createNoDues(d, r, key) {
  const g = orderScope(d, r.actor, r.body?.workOrderId, make);
  return detail(paperScope(d, r.actor, kind, startNoDues(g, key)));
}
export function submitNoDues(d, r, key) {
  const g = paperScope(d, r.actor, kind, r.params.id, make);
  onlyOn(g);
  // Sent again, every department looks again. The earlier answers stay in it.
  sendPaper(
    g,
    type,
    0,
    {
      answers: {},
      earlier: [
        ...(g.data.earlier ?? []),
        ...(Object.keys(g.data.answers ?? {}).length ? [g.data.answers] : []),
      ],
    },
    key,
  );
  return detail(paperScope(d, r.actor, kind, g.paper.id));
}
// The Quantity Surveyor sends the note. The department names its amount.
function noteOf(g, code, amountPaise, words, key) {
  check(
    ["APPROVED", "ISSUED"].includes(g.o.state),
    409,
    "The work order is closed. Take the amount from the retention",
  );
  check(
    isEnabled(g.deps.db, debitFlag, g.deps.config.mode, g.s.c),
    409,
    "Debit notes are switched off",
  );
  const maker = g.s.person(g.paper.created_by);
  check(
    maker && can(maker, debitMake, { projectId: g.projectId }),
    409,
    "The Quantity Surveyor cannot make the debit note",
  );
  const own = { ...g, actor: maker, s: store(g.deps, maker) },
    id = draftNote(
      own,
      {
        kind: "OTHER",
        words: words,
        costCode: departments[code].costCode || null,
        working: { reason: words, amountPaise },
      },
      key,
    ),
    note = noteScope(g.deps, maker, id);
  note.s.save(
    "ctr_debit_notes",
    {
      history: entry(
        note,
        "Named in the no-dues",
        g.paper.reference + " · " + departments[code].label,
        { with: g.actor.name },
      ),
    },
    note.note,
  );
  return id;
}
// A department that answers again takes its unsent note back first.
function dropDraft(g, code) {
  for (const answers of g.data.earlier ?? []) {
    const id = answers[code]?.noteId,
      note = id && g.s.find("ctr_debit_notes", id);
    if (note?.state === "DRAFT")
      g.s.save(
        "ctr_debit_notes",
        {
          state: "CANCELLED",
          decision: "CANCELLED",
          decision_words: "Answered again in " + g.paper.reference,
          decided_by: g.actor.userId,
          decided_at: instant(g.deps),
          history: entry(
            { ...g, note },
            "Cancelled",
            "Answered again in " + g.paper.reference,
          ),
        },
        note,
      );
  }
}
function answer(g, x, task, b) {
  const steps = JSON.parse(
      g.s.one(
        "SELECT d.steps FROM wf_instances i JOIN wf_definitions d ON d.id=i.definition_id WHERE i.id=?",
        x.id,
      ).steps,
    ),
    { code } = steps[task.seq - 1];
  if (!Object.hasOwn(departments, code)) return;
  const named = b.amountPaise != null,
    words = typeof b.comment === "string" ? b.comment.trim() : "";
  if (named) {
    check(
      Number.isSafeInteger(b.amountPaise) && b.amountPaise > 0,
      422,
      "Enter the amount",
    );
    check(valid(words) && words.length <= 500, 422, "Say what it is for");
  } else {
    const open = departmentFacts(g, code);
    check(
      !open.length,
      409,
      "Something is still open for this department. Clear it or name the amount",
    );
  }
  dropDraft(g, code);
  const noteId = named
    ? noteOf(
        g,
        code,
        b.amountPaise,
        words,
        "no-dues-" + g.paper.id + "-" + code + "-" + x.cycle,
      )
    : null;
  g.s.save(
    papers,
    {
      data: JSON.stringify({
        ...g.data,
        answers: {
          ...g.data.answers,
          [code]: {
            amountPaise: named ? b.amountPaise : null,
            words,
            by: g.actor.name,
            at: instant(g.deps),
            noteId,
          },
        },
      }),
    },
    g.paper,
  );
}
export const noDuesResolver = (d) =>
  paperResolver(d, kind, type, noDuesPath, {
    act: answer,
    done: (g) =>
      emit(d, g.actor, "ctr.nodues.approved", {
        projectId: g.projectId,
        docNo: g.paper.reference,
        docId: g.paper.id,
        workOrderId: g.o.id,
      }),
  });
// My day: the person of the department answers from the row itself.
registerMyDaySection("ctr.no_dues", (d, a, projectId) => {
  if (!isEnabled(d.db, flag, d.config.mode, a.companyId)) return null;
  if (!can(a, view, { projectId })) return null;
  const s = store(d, a),
    rows = s
      .all(
        "SELECT i.doc_id FROM wf_instances i JOIN wf_tasks t ON t.instance_id=i.id AND t.cycle=i.cycle AND t.action IS NULL AND t.deleted_at IS NULL WHERE i.company_id=? AND i.project_id=? AND i.doc_type=? AND i.status='SUBMITTED' AND i.deleted_at IS NULL ORDER BY i.created_at",
        s.c,
        projectId,
        type,
      )
      .flatMap(({ doc_id }) => {
        const x = detail(paperScope(d, a, kind, doc_id));
        if (!x.acting) return [];
        const own = departments[x.acting.code];
        return [
          {
            id: "no-dues-" + x.id,
            title: x.reference + " · " + x.firm,
            project: projectId,
            detail: own?.covers ?? "No dues",
            link: noDuesPath + "?id=" + x.id + "&project=" + projectId,
            noDues: {
              taskId: x.protocol.taskId,
              order: x.order,
              department: own?.label ?? null,
              open: x.acting.open.map((l) => l.reference + " · " + l.words),
            },
          },
        ];
      });
  return rows.length ? { title: "No dues", permission: view, rows } : null;
});
