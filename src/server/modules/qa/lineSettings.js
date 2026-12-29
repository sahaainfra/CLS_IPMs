// The lines of a list and what an approved change does to them. A list is a
// checklist, the check before a pour or the test plan of a material. A change makes
// the next version of its list; the lines of a request, a card or a lot that is
// raised are copied and never read here again.
//   checklistFor  the lines that a request for a planned point gets
//   pourLines     the lines that a pour card gets
//   replayed      the lines of a list that nobody saved in this project yet
import { pourChecks } from "../../../shared/qa.js";
import {
  lineKinds,
  lineOn,
  pourList,
  switched,
} from "../../../shared/qaChecklists.js";
import { check } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import { oneOf } from "./service.js";
export const settings = "qa_line_settings",
  checklists = "qa_checklists";
const whole = (v) => v === undefined || v === null || Number.isSafeInteger(v);
// The limits of a value, in thousandths. One of them is needed.
export function limitsOf(x) {
  check(
    whole(x.least) &&
      whole(x.most) &&
      (x.least ?? x.most) != null &&
      (x.least == null || x.most == null || x.least <= x.most),
    422,
    "Check the limits of a check line",
  );
  return {
    unit: textOf(x.unit, "Check the unit", { needed: true, most: 20 }),
    least: x.least ?? null,
    most: x.most ?? null,
  };
}
export function checkLine(x) {
  const kind = oneOf(x?.kind ?? "OK", lineKinds, "Check the check line"),
    te = textOf(x.te, "The text is too long");
  return {
    key: x.key,
    text: textOf(x.text, "Write the check line", { needed: true }),
    ...(te && { te }),
    kind,
    ...(kind === "VALUE" && limitsOf(x)),
    // A line that is not OK stops the approval, may never be switched off, or
    // needs a photo.
    hold: x.hold === true,
    locked: x.locked === true,
    photo: x.photo === true,
  };
}
// What the Quality Engineer ticks before every pour. Each one stops the card.
export const standardChecks = Object.entries(pourChecks).map(([key, text]) => ({
  key,
  text,
  kind: "OK",
  hold: true,
  locked: ["DRAWING", "COVER"].includes(key),
  photo: false,
  source: "STANDARD",
}));
/** @param {any} l */
export const wordsOf = (l) => l.text ?? l.title;
export const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const placeOf = (change) => ({ itp: change.itp_reference, wbs: change.wbs_code });
// The lines after one change. A refusal here leaves everything as it is.
export function changed(lines, change) {
  const place = placeOf(change);
  if (change.action === "ADD") {
    const line = JSON.parse(change.line_json),
      scoped = !change.company_wide && !!(place.itp || place.wbs),
      last = Math.max(0, ...lines.map((l) => Number(/^OWN_(\d+)$/.exec(l.key)?.[1] ?? 0)));
    check(
      !lines.some((l) => same(wordsOf(l), wordsOf(line))),
      409,
      "This line is on the list already",
    );
    return [
      ...lines,
      {
        ...line,
        key: "OWN_" + (last + 1),
        source: change.company_wide ? "STANDARD" : "ADDED",
        addedBy: change.created_by,
        on: !scoped,
        ...(scoped && { at: [{ ...place, on: true }] }),
      },
    ];
  }
  const old = lines.find((l) => l.key === change.line_key);
  check(old, 409, "This line is not on the list any more");
  check(
    change.action !== "OFF" || !old.locked,
    422,
    "This line is locked by the Quality Manager",
  );
  const next = lines.map((l) =>
    l !== old
      ? l
      : ["ON", "OFF"].includes(change.action)
        ? switched(l, place, change.action === "ON")
        : { ...l, locked: change.action === "LOCK" },
  );
  check(
    change.action !== "OFF" || next.some((l) => lineOn(l, place)),
    422,
    "The last line of a list stays on",
  );
  return next;
}
// Approved changes that no saved version holds: those for the whole company, and
// those of a test plan that is still an example.
export const replayed = (g, kind, ref, lines) =>
  g.s
    .all(
      "SELECT * FROM qa_line_settings WHERE company_id=? AND list_kind=? AND list_ref=? AND state='APPROVED' AND (project_id=? OR company_wide=1) AND deleted_at IS NULL ORDER BY decided_at,rowid",
      g.s.c,
      kind,
      ref,
      g.projectId,
    )
    .reduce(
      (now, x) =>
        x.action === "ADD" && now.some((l) => same(wordsOf(l), x.line_text))
          ? now
          : changed(now, x),
      lines,
    );
// The version in force: the own one of the project, else the one of the company.
export const listInForce = (g, reference) =>
  g.s.one(
    "SELECT * FROM qa_checklists WHERE company_id=? AND (project_id=? OR project_id IS NULL) AND reference=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY project_id IS NULL LIMIT 1",
    g.s.c,
    g.projectId,
    reference,
  );
export const linesOfRow = (row, source = "PROJECT") =>
  JSON.parse(row.lines_json).map((l) => ({ source, ...l }));
// A copy for the record that is raised: the line without its history.
const frozen = ({ at, on, addedBy, ...line }) => line;
const onAt = (lines, place) => lines.filter((l) => lineOn(l, place)).map(frozen);
export function checklistFor(g, point) {
  const planned = point.checklist_id && g.s.find(checklists, point.checklist_id),
    row = planned && (listInForce(g, planned.reference) ?? planned);
  if (!row) return null;
  return {
    id: row.id,
    reference: row.reference,
    revision: row.revision,
    title: row.title,
    lines: onAt(linesOfRow(row), {
      itp: g.s.find("qa_itps", point.itp_id)?.reference,
      wbs: point.wbs_code,
    }),
  };
}
export const pourNow = (g) => {
  const row = listInForce(g, pourList);
  return row ? linesOfRow(row) : replayed(g, "POUR", pourList, standardChecks);
};
export const pourLines = (g, wbs) => onAt(pourNow(g), { wbs });
