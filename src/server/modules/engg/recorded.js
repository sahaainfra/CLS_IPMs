// The steps of a drawing paper that no person decides in the engine: the check of
// the document, which must be right before it can be sent, and the answer of the
// client, which came by letter. The chain names them with `recorded`, their facts
// go into the paper when it is sent, and the protocol shows them in their place.
import { leastRemark, passes, responses } from "../../../shared/engg.js";
import { check } from "../eng/validators.js";
import { paperResolver } from "./papers.js";
// What the document control check looks at.
export function documentCheck(drawing, revision) {
  return [
    ["NUMBER", "Drawing number", drawing.drawing_no?.trim()],
    ["TITLE", "Title", drawing.title?.trim()],
    ["REVISION", "Revision", revision.revision?.trim()],
    ["FILE", "File of the drawing", revision.file_id],
  ].map(([code, label, there]) => ({ code, label, ok: !!there }));
}
export const checkFact = (list) =>
  list.every(({ drawing, revision }) =>
    documentCheck(drawing, revision).every((x) => x.ok),
  )
    ? "PASSED"
    : "FAILED";
// Who gave the answer that stands on a revision: the other party of the letter.
export const answeredBy = (g, revision) =>
  g.s.one(
    `SELECT t.party_name,t.reference FROM engg_transmittal_items i JOIN engg_transmittals t ON t.id=i.transmittal_id
     WHERE i.company_id=? AND i.revision_id=? AND i.response_code=? AND i.response_on=? AND i.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.reference DESC LIMIT 1`,
    g.s.c,
    revision.id,
    revision.client_response,
    revision.client_response_at,
  ) ?? null;
const shown = {
  "engg.docCheck": (c, sent) =>
    c.docCheck === "PASSED" && {
      word: "Checked",
      by: sent?.by,
      at: sent?.at,
      reason: "Number, title, revision and file are there",
    },
  "engg.clientAnswer": (c) =>
    c.client && {
      word: responses[c.client.code],
      by: c.client.by,
      on: c.client.on,
      reason: "Answer " + c.client.code,
    },
};
/** The steps of the protocol as a reader sees them. `definition` holds the steps
 * of the chain that this paper went by, in the same order. */
function tellRecorded(g, x, result) {
  const steps = JSON.parse(
      g.s.one("SELECT steps FROM wf_definitions WHERE id=?", x.definition_id).steps,
    ),
    context = JSON.parse(x.context),
    sent = result.history.find(
      (h) => h.cycle === result.cycle && ["submit", "resubmit"].includes(h.action),
    );
  result.steps = result.steps.map((step, i) => {
    const facts = shown[steps[i].recorded]?.(context, sent);
    return facts
      ? { ...step, state: "ACKNOWLEDGED", recorded: true, ...facts }
      : step;
  });
}
// A paper of Drawings in the approval engine: what paperResolver does, the
// recorded steps, and a remark that says something when it goes back.
// `facts` gives what the recorded steps need from the record.
export function drawingPaper(deps, { facts = () => ({}), ...paper }) {
  const base = paperResolver(deps, {
      ...paper,
      least: leastRemark,
      enrich(_actor, x, result, g) {
        tellRecorded(g, x, result);
        result.leastRemark = leastRemark;
      },
    }),
    context = (actor, projectId, id) => {
      base.submitContext(actor, projectId, id);
      return base.factsOf(actor, id, facts);
    };
  return {
    ...base,
    submitContext: context,
    // Every cycle is checked again.
    resubmitContext: (actor, d) => context(actor, d.project_id, d.doc_id),
  };
}
export function clientFact(g, revision, asked) {
  const { client_response: code, client_response_at: on } = revision;
  return {
    clientAnswer: passes(code) ? "GIVEN" : asked ? "MISSING" : "NOT_ASKED",
    client: code
      ? { code, on, by: answeredBy(g, revision)?.party_name ?? null }
      : null,
  };
}
// A letter about a drawing without its file does not go out.
export function checkLetter(list, named) {
  for (const { drawing, revision } of list)
    check(
      documentCheck(drawing, revision).every((x) => x.ok),
      422,
      `Add the file of ${named(drawing, revision)} first`,
    );
}
