// A BOQ part that stands outside the contract. Its lines have codes, quantities
// and rates like any other, so that they can be matched, measured and reported.
// Its record is of the kind OUTSIDE: the contract value, the budget, the billing
// and the progress read the records of the kind VERSION and never see it.
import { documentPage } from "../../../shared/projectPages.js";
import { check, valid } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { access, rows } from "./provision.js";
import { structure } from "./service.js";
export const outsideKind = "OUTSIDE";
const whole = (n) => Number.isSafeInteger(n) && n > 0;
// The lines of these parts, for a page that says so beside them.
export const outsideLines = (s, projectId) =>
  s.all(
    `SELECT l.id,w.code,w.name,l.unit,l.quantity_milli AS quantityMilli,l.rate_paise AS ratePaise,r.title AS part
     FROM proj_boq_lines l JOIN proj_records r ON r.id=l.record_id JOIN proj_wbs w ON w.id=l.wbs_id
     WHERE l.company_id=? AND l.project_id=? AND r.kind=? AND l.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY w.code`,
    s.c,
    projectId,
    outsideKind,
  );
// Only for sample data: a real BOQ comes through its approval.
export function provisionOutsidePart(
  deps,
  actor,
  { projectId, code, name, reference, title, due, items },
) {
  const { demo, mode } = deps.config;
  check(demo && ["development", "test"].includes(mode), 403, "Sample data only");
  const g = access(deps, actor, documentPage("WBS").key, projectId);
  check(
    [code, name, reference, title].every(valid) &&
      items?.length &&
      items.every(
        (i) =>
          [i.code, i.name, i.unit].every(valid) &&
          i.code.startsWith(code + ".") &&
          whole(i.quantityMilli) &&
          whole(i.ratePaise),
      ),
    422,
    "Check the BOQ part",
  );
  const { s } = g;
  return atomic(deps.db, () => {
    g.creationBatch = {
      nodes: rows(s, "proj_wbs", projectId),
      details: rows(s, "proj_wbs_details", projectId),
    };
    const parent = structure(g, { code, title: name }, null, true),
      amount = (i) => Math.round((i.quantityMilli * i.ratePaise) / 1000),
      record = s.save("proj_records", {
        project_id: projectId,
        kind: outsideKind,
        reference,
        title,
        description: "Sample, outside the contract",
        owner_id: actor.userId,
        state: "APPROVED",
        due_on: due,
        stage: 0,
        category: "Sample",
        progress_state: "",
        featured: 0,
        amount_paise: items.reduce((n, i) => n + amount(i), 0),
      });
    for (const i of items) {
      const node = structure(
        g,
        { code: i.code, title: i.name, parentId: parent.id },
        null,
        true,
      );
      s.save("proj_boq_lines", {
        project_id: projectId,
        record_id: record,
        wbs_id: node.id,
        wbs_code: i.code,
        item_code: i.code,
        item_title: i.name,
        quantity_milli: i.quantityMilli,
        rate_paise: i.ratePaise,
        unit: i.unit,
      });
    }
    return record;
  });
}
