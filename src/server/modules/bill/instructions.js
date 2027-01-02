// What the client asks for (ERP-137): who gave it, in which paper, what it touches and what
// it leads to. Extra work that is done on a spoken word is not paid, so there is no record
// without its document. A phone may keep the record until it has signal. Who sees the
// measurement book sees the instructions, the site engineer too.
import { billPrepare, measureView } from "../../../shared/bill.js";
import {
  channels,
  deviationFlag as flag,
  extrasPath,
  instructionRecord,
  instructionsPath,
  inWriting,
  itemKinds,
  outcomes,
} from "../../../shared/billDeviation.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { photosShown } from "../qa/testFiles.js";
import { registerCommentRecord } from "../ui/comments.js";
import { atomic } from "../updates/store.js";
import {
  billProjects,
  billScope,
  clientPaper,
  contractOf,
  dayOf,
  linkPaper,
  listOf,
  may,
  nextNumber,
  recordScope,
  textOf,
} from "./service.js";
const table = "bill_client_instructions",
  size = 30;
// The items of the approved BOQ and the WBS codes that it names, with their words.
function touches(g, b) {
  return [
    ...listOf(b.boqLineIds ?? [], "Choose the items", 40).map((id) => {
      const line = own(g, "proj_boq_lines", id),
        wbs = g.s.find("proj_wbs", line.wbs_id);
      check(g.s.find("proj_records", line.record_id)?.state === "APPROVED", 422, "Choose an item of the approved BOQ");
      return { boqLineId: line.id, code: line.item_code ?? wbs?.code ?? "", name: line.item_title ?? wbs?.name ?? "" };
    }),
    ...listOf(b.wbsCodes ?? [], "Check the WBS code", 40).map((code) => {
      const wbs = g.s.one(
        "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        String(code ?? ""),
      );
      check(wbs, 422, "Check the WBS code");
      return { code: wbs.code, name: wbs.name };
    }),
  ];
}
// The revision that brings the change, as the picker of drawings names it.
function drawingOf(g, b) {
  const [ref] = listOf(b.drawingRefs ?? [], "Choose a drawing of this project", 1);
  if (!ref) return null;
  const revision = g.s.find("engg_drawing_revisions", String(ref.revisionId ?? "")),
    drawing = revision && g.s.find("engg_drawings", revision.drawing_id);
  check(drawing?.project_id === g.projectId, 422, "Choose a drawing of this project");
  return { id: drawing.id, name: drawing.drawing_no + " Rev " + revision.revision };
}
export function recordInstruction(deps, r, key, past = {}) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, instructionRecord, flag);
  check(Object.hasOwn(channels, b.channel ?? ""), 422, inWriting);
  check(!b.leadsTo || Object.hasOwn(outcomes, b.leadsTo), 422, "Choose what it leads to");
  // From the phone the document comes as a photo of its page.
  const file = clientPaper(g, b.fileId ?? b.photoIds?.[0], inWriting),
    contract = contractOf(g),
    drawing = drawingOf(g, b);
  check(b.channel !== "DRAWING" || drawing || b.documentRef, 422, "Name the drawing and its revision");
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_CLI", key),
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        given_on: dayOf(b.givenOn, "Check the day", { needed: true, latest: g.day }),
        given_by: textOf(b.givenBy, "Name who gave it", { needed: true }),
        given_level: textOf(b.level, "Check the level", { most: 80 }),
        firm: textOf(b.firm, "Check the firm"),
        channel: b.channel,
        document_ref: textOf(b.documentRef, "Check the number", { most: 80 }) ?? drawing?.name ?? null,
        document_file_id: file,
        drawing_id: drawing?.id ?? null,
        description: textOf(b.description, "Say what the client asks", { needed: true, most: 1000 }),
        touches_json: JSON.stringify(touches(g, b)),
        leads_to: b.leadsTo || null,
        // The paper of the client is the record. Nothing of ours is approved here.
        state: "APPROVED",
        ...past,
      });
    linkPaper(g, table, id, file, reference, key);
    return { id, reference };
  });
}
// The surveyor says what it leads to, when the site did not know. Once an item or a
// statement came of it, it stays.
export function decideInstruction(deps, r) {
  const { actor, params, body: b = {} } = r,
    { row, ...g } = recordScope(deps, actor, table, params.id, billPrepare, flag);
  check(b.version === row.version, 409, "Record changed");
  check(Object.hasOwn(outcomes, b.leadsTo ?? ""), 422, "Choose what it leads to");
  check(!itemOf(g, row.id), 409, "An item was made of this instruction already");
  return atomic(deps.db, () => {
    g.s.save(table, { leads_to: b.leadsTo }, row);
    return view(g, g.s.find(table, row.id));
  });
}
const itemOf = (g, id) =>
  g.s.one(
    "SELECT id,reference,state FROM bill_extra_items WHERE company_id=? AND instruction_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    g.s.c,
    id,
  );
// The word of its state: an item that somebody still has to make stands out.
const wordOf = (row, item) =>
  item ? "ITEM" : !row.leads_to ? "TO_DECIDE" : itemKinds.includes(row.leads_to) ? "ITEM_NEEDED" : "DONE";
function view(g, row) {
  const item = itemOf(g, row.id);
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    givenOn: row.given_on,
    givenBy: row.given_by,
    firm: row.firm,
    level: row.given_level,
    channel: row.channel,
    documentRef: row.document_ref,
    file: photosShown(g, [row.document_file_id])[0] ?? null,
    description: row.description,
    touches: JSON.parse(row.touches_json),
    leadsTo: row.leads_to,
    word: wordOf(row, item),
    item: item ? { id: item.id, reference: item.reference, state: item.state, link: extrasPath + "?" + new URLSearchParams({ project: row.project_id, id: item.id }) } : null,
    recordedBy: g.s.person(row.created_by)?.name ?? null,
  };
}
export function listInstructions(deps, { actor, query: q = {} }) {
  const projects = billProjects(deps, actor, q.projectId, measureView, flag),
    scopes = new Map(projects.map((p) => [p.code, billScope(deps, actor, p.code, measureView, flag)])),
    [{ s }] = scopes.values(),
    page = Math.max(1, Math.trunc(Number(q.page)) || 1),
    where =
      "company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state<>'WITHDRAWN' AND (? IS NULL OR leads_to=?) AND (? IS NULL OR id=?) AND deleted_at IS NULL",
    args = [s.c, JSON.stringify([...scopes.keys()]), q.leadsTo || null, q.leadsTo || null, q.id || null, q.id || null],
    { n } = s.one(`SELECT count(*) n FROM ${table} WHERE ${where}`, ...args),
    rows = s.all(`SELECT * FROM ${table} WHERE ${where} ORDER BY given_on DESC,reference DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size);
  return {
    page,
    size,
    total: n,
    today: scopes.values().next().value.day,
    names: Object.fromEntries(projects.map((p) => [p.code, p.name])),
    rows: rows.map((r) => view(scopes.get(r.project_id), r)),
    can: {
      record: [...scopes.values()].filter((g) => may(g, instructionRecord)).map((g) => g.projectId),
      decide: [...scopes.values()].filter((g) => may(g, billPrepare)).map((g) => g.projectId),
    },
  };
}
// Questions about an instruction stand on the instruction itself.
registerCommentRecord(table, (deps, actor, id) => {
  const { row } = recordScope(deps, actor, table, id, measureView, flag);
  return {
    projectId: row.project_id,
    module: "bill",
    permission: measureView,
    title: row.reference,
    link: instructionsPath + "?" + new URLSearchParams({ project: row.project_id, id: row.id }),
    closed: false,
  };
});
export const routes = [
  ["get", "/bill/instructions", measureView, listInstructions],
  ["post", "/bill/instructions", instructionRecord, recordInstruction, 201],
  ["put", "/bill/instructions/:id", billPrepare, decideInstruction],
];
