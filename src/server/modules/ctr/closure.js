// Closing a work order: one checklist, the final measurement, the no-dues and
// the final bill. Then the order is closed and its open value goes free.
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check } from "../eng/validators.js";
import { instant, offset } from "../updates/store.js";
import {
  closureFlag,
  closureMake as make,
  closureView,
  closurePath,
  paperStates,
} from "../../../shared/closure.js";
import {
  closeType as type,
  moneyView,
  noDuesType,
} from "../../../shared/subcontracts.js";
import { releaseOrder } from "./applyChange.js";
import {
  checkFinal,
  finalItems,
  finalSheet,
  openNotes,
  openThings,
  orderScope,
  paperOf,
  papers,
  switchedOn,
  unbilled,
} from "./closureFacts.js";
import { accounts, endOfPeriod, portions, terms } from "./financeLedger.js";
import {
  answersOf,
  instanceOf,
  paperResolver,
  paperScope,
  sendPaper,
} from "./noDues.js";
import { finalRating } from "./ratings.js";
import { chooseProject, ctrScope } from "./service.js";
import { sources } from "./workBudget.js";
import { evaluated } from "./workOrders.js";
import { standards } from "./workTerms.js";
const kind = "CLOSE";
const live = (o) => ["APPROVED", "ISSUED"].includes(o.state);
const finalBill = (g) =>
  g.s.one(
    "SELECT * FROM ctr_bills WHERE company_id=? AND work_order_id=? AND final=1 AND deleted_at IS NULL AND state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') ORDER BY running_no DESC LIMIT 1",
    g.s.c,
    g.o.id,
  );
export const defectMonths = (g) =>
  terms(g.o).defectsMonths ??
  standards(g, sources(g).contract).defectsMonths ??
  0;
// The day on which the retention of this order is due, if it closes on `day`.
export function releaseDay(g, day) {
  return endOfPeriod(day, defectMonths(g));
}
const approvedSheet = (m) => !!m && ["APPROVED", "BILLED"].includes(m.state);
const finalDone = (g, data) =>
  approvedSheet(finalSheet(g)) || !!data?.certified;
// Every reason why the order cannot be closed now, in words.
export function blockers(g, rows = null) {
  const bill = finalBill(g),
    list = [];
  if (switchedOn(g)) {
    const own = paperOf(g, kind),
      dues = paperOf(g, "NO_DUES");
    for (const r of rows ?? openThings(g))
      if (r.open)
        list.push(
          r.label +
            ": " +
            r.lines.map((l) => l.reference + " · " + l.words).join(", "),
        );
    if (!finalDone(g, own && JSON.parse(own.data)))
      list.push("Final measurement not approved");
    if (dues?.state !== "APPROVED") list.push("No-dues not approved");
  }
  if (bill?.state !== "APPROVED") list.push("Final bill not approved");
  return list;
}
// Before a final bill goes for approval. The advance and the approved notes
// are taken on this very bill, so they do not stop it.
export function finalBillGate(g, bill, lineIds) {
  const own = { ...g, day: g.day ?? null };
  check(
    !openNotes(own).length,
    409,
    "A debit note is open. Decide it before the final bill",
  );
  if (!switchedOn(own)) return;
  check(
    paperOf(own, "NO_DUES")?.state === "APPROVED",
    409,
    "The final bill needs an approved no-dues",
  );
  const paper = paperOf(own, kind);
  check(
    finalDone(own, paper && JSON.parse(paper.data)),
    409,
    "The final bill needs an approved final measurement",
  );
  check(
    unbilled(own, bill.id).every((l) => l.lineId && lineIds.includes(l.lineId)),
    409,
    "Take every measured line on the final bill",
  );
}
const waiting = (g, docType, id) =>
  instanceOf(g, docType, id)
    ? (workflow(g.deps)
        .protocol(g.actor, { docType, docId: id })
        .waitingWith?.names?.join(", ") ?? "")
    : "";
const duesNow = (g, dues) => {
  const p = instanceOf(g, noDuesType, dues.id)
    ? workflow(g.deps).protocol(g.actor, {
        docType: noDuesType,
        docId: dues.id,
      })
    : null;
  return {
    waitingWith: p?.waitingWith?.names?.join(", ") ?? "",
    rows: answersOf({ ...g, data: JSON.parse(dues.data) }, p?.steps ?? []),
  };
};
function whyNow(g, items) {
  if (items.length && items.every((i) => i.finalMilli >= i.orderedMilli))
    return "The work is complete";
  return g.o.ends_on && g.o.ends_on <= offset(g.day, 30)
    ? "The work order is ending"
    : "";
}
export function detail(g) {
  const { o, s, firm, actor } = g,
    on = switchedOn(g),
    may = can(actor, make, { projectId: g.projectId }),
    money = can(actor, moneyView, { projectId: g.projectId }),
    own = paperOf(g, kind),
    data = own ? JSON.parse(own.data) : {},
    rows = on && live(o) ? openThings(g) : [],
    items = finalItems(g),
    sheet = finalSheet(g),
    dues = paperOf(g, "NO_DUES"),
    cert = paperOf(g, "CERTIFICATE"),
    bill = finalBill(g),
    stops = live(o) ? blockers(g, rows) : [],
    held = accounts(g).held,
    parts = portions(g),
    protocol =
      own && instanceOf(g, type, own.id)
        ? workflow(g.deps).protocol(actor, { docType: type, docId: own.id })
        : null;
  const sheets = s.all(
    "SELECT id FROM ctr_measurements WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL AND state IN ('APPROVED','BILLED') LIMIT 1",
    s.c,
    o.id,
  );
  return {
    order: {
      id: o.id,
      reference: o.reference,
      state: o.state,
      firm: firm.name,
      firmId: firm.id,
      endsOn: o.ends_on,
      closedOn: o.closed_on,
      ...(money && { amountPaise: o.amount_paise }),
    },
    projectId: g.projectId,
    enabled: on,
    id: own?.id ?? null,
    reference: own?.reference ?? null,
    state: own?.state ?? null,
    started: data.started ?? null,
    why: whyNow(g, items),
    sentBack: own?.state === "DRAFT" ? (data.sentBack ?? "") : "",
    rows,
    openCount: rows.filter((r) => r.open).length,
    final: {
      sheet: sheet && {
        id: sheet.id,
        reference: sheet.reference,
        approved: approvedSheet(sheet),
      },
      certified: data.certified ?? null,
      words: data.finalWords ?? "",
      done: finalDone(g, data),
      items: items.map(({ differencePaise, ...i }) => ({
        ...i,
        ...(money && { differencePaise }),
      })),
    },
    noDues: dues && {
      id: dues.id,
      reference: dues.reference,
      state: dues.state,
      word: paperStates[dues.state],
      ...duesNow(g, dues),
    },
    bill: bill && {
      id: bill.id,
      reference: bill.reference,
      state: bill.state,
      word: paperStates[bill.state] ?? bill.state,
      netPaise: bill.net_paise,
      carryPaise: bill.carried_paise,
      waitingWith: waiting(g, "CTR_SUB_BILL", bill.id),
    },
    retention: {
      heldPaise: held,
      leftPaise: parts.reduce((n, x) => n + x.balance, 0),
      dueOn:
        parts
          .map((x) => x.due)
          .filter(Boolean)
          .sort()[0] ?? (live(o) ? releaseDay(g, g.day) : null),
      fixed: !live(o),
    },
    certificate: cert && {
      id: cert.id,
      reference: cert.reference,
      state: cert.state,
      word: paperStates[cert.state],
    },
    released: data.released ?? null,
    rating: data.rating ?? "",
    blockers: stops,
    can: {
      start: may && live(o) && on && !own,
      final:
        may &&
        live(o) &&
        on &&
        !approvedSheet(sheet) &&
        !data.certified &&
        !rows.find((r) => r.code === "MEASUREMENTS")?.open &&
        (sheets.length > 0 || items.some((i) => i.finalMilli > 0)),
      noDues: may && on && !dues && (live(o) || o.state === "CLOSED"),
      close: may && live(o) && !stops.length && (!own || own.state === "DRAFT"),
      certificate:
        may && on && o.state === "CLOSED" && !cert && accounts(g).certified > 0,
    },
    protocol,
  };
}
const listWord = (o, paper) =>
  o.state === "CLOSED"
    ? "Closed"
    : paper?.state === "SUBMITTED"
      ? "Waiting for approval"
      : paper
        ? "Closing started"
        : "Live";
// The orders of a project that can be closed, are closing or are closed.
export function listClosures(d, r) {
  const { project, projects } = chooseProject(
      d,
      r.actor,
      r.query.projectId,
      closureView,
    ),
    g = ctrScope(d, r.actor, project, closureView, closureFlag);
  return {
    project,
    projects,
    rows: g.s
      .all(
        "SELECT o.*,c.name firm FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED','CLOSED') AND o.deleted_at IS NULL ORDER BY o.state='CLOSED',o.reference LIMIT 200",
        g.s.c,
        project,
      )
      .map((o) => {
        const own = { ...g, o },
          dues = paperOf(own, "NO_DUES");
        return {
          id: o.id,
          reference: o.reference,
          firm: o.firm,
          endsOn: o.ends_on,
          closedOn: o.closed_on,
          noDues: dues?.reference ?? "",
          noDuesWord: dues ? paperStates[dues.state] : "",
          word: listWord(o, paperOf(own, kind)),
        };
      }),
  };
}
export const getClosure = (d, r) => detail(orderScope(d, r.actor, r.params.id));
// The closing row of an order is one. It starts once and stays its record.
function ownPaper(g, started) {
  const old = paperOf(g, kind);
  if (old) return old;
  const id = g.s.save(papers, {
    project_id: g.projectId,
    work_order_id: g.o.id,
    reference:
      g.o.reference +
      "/C" +
      (g.s.one(
        "SELECT count(*) n FROM ctr_closures WHERE company_id=? AND work_order_id=? AND kind=?",
        g.s.c,
        g.o.id,
        kind,
      ).n +
        1),
    kind,
    data: JSON.stringify({ started }),
  });
  return g.s.find(papers, id);
}
export function startClosure(d, r) {
  const b = r.body || {},
    g = orderScope(d, r.actor, r.params.id, make);
  check(live(g.o), 409, "Choose an approved work order");
  check(
    switchedOn(g),
    409,
    "The closing checklist and no-dues are switched off",
  );
  check(!b.projectId || b.projectId === g.projectId, 403, "Wrong project");
  const why = whyNow(g, finalItems(g)),
    reason = typeof b.reason === "string" ? b.reason.trim() : "",
    old = paperOf(g, kind);
  // Before the end of the work the reason is written down.
  check(
    old || why || reason.length >= 10,
    422,
    "The work is not complete. Say why it closes now",
  );
  const paper = ownPaper(g, {
    by: g.actor.name,
    at: instant(d),
    why: reason || why,
  });
  if (b.final === true) {
    check(paper.state === "DRAFT", 409, "The closing is with the managers");
    markFinal(g, paper, b.words);
  }
  return detail(orderScope(d, r.actor, g.o.id));
}
// The last approved sheet speaks for the whole order. An order that was fully
// certified before the ERP has no sheet here: its certified quantity is final.
function markFinal(g, paper, words = "") {
  const { s, o } = g,
    sheets = s.all(
      "SELECT * FROM ctr_measurements WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL AND state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') ORDER BY created_at DESC,reference DESC",
      s.c,
      o.id,
    );
  check(
    sheets.every(approvedSheet),
    409,
    "Get every measurement approved first",
  );
  checkFinal(g, words);
  if (sheets[0]) {
    if (!sheets[0].final) s.save("ctr_measurements", { final: 1 }, sheets[0]);
  }
  s.save(
    papers,
    {
      data: JSON.stringify({
        ...JSON.parse(paper.data),
        finalWords: typeof words === "string" ? words.trim() : "",
        ...(!sheets[0] && {
          certified: { by: g.actor.name, at: instant(g.deps) },
        }),
      }),
    },
    paper,
  );
}
const openValue = (g) =>
  evaluated(g).reduce((n, i) => n + Math.max(0, i.openPaise), 0);
export function closeOrder(d, r, key) {
  const g = orderScope(d, r.actor, r.params.id, make);
  check(live(g.o), 409, "The work order is closed");
  const [first] = blockers(g);
  check(!first, 409, first);
  const paper = ownPaper(g, {
    by: g.actor.name,
    at: instant(d),
    why: "Final bill approved",
  });
  const own = paperScope(d, r.actor, kind, paper.id, make);
  sendPaper(own, type, openValue(g), { ...own.data, sentBack: "" }, key);
  return detail(orderScope(d, r.actor, g.o.id));
}
// The defects period runs from the day of closing, unless a handover or the
// client's taking over set it before.
function setRelease(g) {
  const { s, o, day } = g,
    used = s.one(
      "SELECT coalesce(sum(share_bp),0) n FROM ctr_defect_parts WHERE work_order_id=? AND deleted_at IS NULL",
      o.id,
    ).n,
    basis = terms(o).defectsFrom || "Completion certificate",
    months = defectMonths(g);
  const free = !s.one(
    "SELECT 1 FROM ctr_retention_releases WHERE work_order_id=? AND part_id IS NULL AND deleted_at IS NULL",
    o.id,
  );
  if (used < 10000 && free && basis === "Completion certificate")
    s.save("ctr_defect_parts", {
      project_id: g.projectId,
      work_order_id: o.id,
      part: used ? "Rest of the work order" : "Work order",
      share_bp: 10000 - used,
      months,
      basis,
      certificate: day,
      start_on: day,
      end_on: endOfPeriod(day, months),
    });
  const due = portions({ ...g, o: s.find("ctr_work_orders", o.id) })
    .map((x) => x.due)
    .filter(Boolean)
    .sort()[0];
  s.save(
    "ctr_work_orders",
    {
      retention_due_on:
        due ??
        (basis === "Completion certificate" ? endOfPeriod(day, months) : null),
    },
    s.find("ctr_work_orders", o.id),
  );
}
export const closureResolver = (d) =>
  paperResolver(d, kind, type, closurePath, {
    context: (g) => ({ full: switchedOn(g) }),
    act(g) {
      const [first] = blockers(g);
      check(live(g.o), 409, "The work order is closed");
      check(!first, 409, first);
    },
    done(g) {
      if (!live(g.o)) return;
      const released = openValue(g);
      releaseOrder(g, {
        id: g.paper.id,
        kind,
        reason: "Final bill " + finalBill(g).reference,
        rev_no: g.o.revision,
      });
      setRelease(g);
      const rating = finalRating(g);
      const row = g.s.find(papers, g.paper.id);
      g.s.save(
        papers,
        { data: JSON.stringify({ ...JSON.parse(row.data), released, rating }) },
        row,
      );
    },
  });
