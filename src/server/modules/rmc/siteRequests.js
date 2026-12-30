// Concrete that the site asks for from the work desk, element by element. The desk
// (site/coverage.js) gives only elements that their inspections clear, with quantities
// from approved sheets. A request is made for each grade as a draft: the plant, the mix
// and the time of the pour are for the person who asks, and nothing is sent by itself.
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { coverLine, registerConcreteDesk } from "../site/coverage.js";
import { documents, enabled, instance, numberFor } from "./operations.js";
const right = documents.requisitions[2];
const only = (rows) => (rows.length === 1 ? rows[0] : null);
// What is approved for the project. Of several nothing is chosen for the person.
const ready = (g, key, test = () => true) =>
  g.s
    .all(
      `SELECT * FROM ${documents[key][0]} WHERE company_id=? AND project_id=? AND deleted_at IS NULL`,
      g.s.c,
      g.projectId,
    )
    .filter((r) => test(r) && instance(g.s, r, documents[key][1])?.status === "APPROVED");
const plain = (x) => String(x ?? "").replace(/\s/g, "").toUpperCase();
const may = (g) =>
  enabled(g.deps, g.actor.companyId, "requisitions") &&
  can(g.actor, right, { projectId: g.projectId });
function ask(g, { item, lines, needBy }) {
  check(enabled(g.deps, g.actor.companyId, "requisitions"), 404, "Page unavailable");
  check(may(g), 403, "Action not allowed");
  check(lines.every((l) => l.unit === "m³" || l.unit === "m3"), 422, "Concrete is asked for in m³");
  check(lines.every((l) => l.grade), 422, "The quantity sheet names no grade for this concrete");
  const plant = only(ready(g, "plants")),
    site = only(
      g.s.all(
        "SELECT id FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
      ),
    );
  return [...Map.groupBy(lines, (l) => plain(l.grade))].map(([grade, rows]) => {
    const id = randomUUID(),
      number = numberFor({ ...g, p: g.projectId }, "CRQ", id),
      mix = only(ready(g, "mix-designs", (m) => plain(m.grade) === grade)),
      quantity = rows.reduce((n, l) => n + l.remaining, 0);
    g.s.save(
      "rmc_pours",
      {
        project_id: g.projectId,
        number,
        source_code: number,
        owner_id: g.s.me,
        source_work_item_id: item.id,
        title: [item.location ?? item.title, rows.map((l) => l.elementCode).join(", ")].join(" · ").slice(0, 200),
        grade: mix?.grade ?? rows[0].grade,
        quantity_milli: quantity,
        day: needBy ?? item.due_on,
        plant_id: plant?.id ?? null,
        mix_id: mix?.id ?? null,
        site_id: site?.id ?? null,
        production_state: "PENDING",
        trucks: plant ? Math.ceil(quantity / plant.mixer_milli) : null,
        delivered: 0,
      },
      null,
      id,
    );
    rows.forEach((l, position) =>
      g.s.save("rmc_request_elements", {
        project_id: g.projectId,
        pour_id: id,
        position,
        source_key: l.key,
        element_id: l.elementId,
        element_code: l.elementCode,
        wbs_code: l.wbsCode,
        quantity_line_id: l.lineId,
        revision_id: l.revisionId,
        quantity_milli: l.remaining,
      }),
    );
    return { id, reference: number, grade: rows[0].grade, quantityMilli: quantity, elements: rows.map((l) => l.elementCode) };
  });
}
const over = ["REJECTED", "WITHDRAWN"];
// What was asked for already and what came. A closed request gives no more than its loads.
function cover(g, { lines }) {
  const parts = g.s.all(
      `SELECT e.pour_id,e.source_key,e.quantity_milli source_milli,e.quantity_milli,r.quantity_milli line_milli,r.production_state,
        (SELECT coalesce(sum(t.accepted_milli),0) FROM rmc_tickets t WHERE t.pour_id=r.id AND t.state='RECEIVED' AND t.deleted_at IS NULL) net,
        (SELECT w.status FROM wf_instances w WHERE w.company_id=r.company_id AND w.doc_type='RMC_REQUISITION' AND w.doc_id=r.id AND w.deleted_at IS NULL) status
       FROM rmc_request_elements e JOIN rmc_pours r ON r.id=e.pour_id AND r.deleted_at IS NULL
       WHERE e.company_id=? AND e.project_id=? AND e.deleted_at IS NULL
        AND e.pour_id IN (SELECT pour_id FROM rmc_request_elements WHERE company_id=? AND project_id=? AND source_key IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL)
       ORDER BY e.pour_id,e.position`,
      g.s.c,
      g.projectId,
      g.s.c,
      g.projectId,
      JSON.stringify(lines.map((l) => l.key)),
    ),
    out = new Map();
  for (const rows of Map.groupBy(parts, (r) => r.pour_id).values()) {
    const [r] = rows;
    if (over.includes(r.status)) continue;
    const net = Math.min(r.net, r.line_milli);
    for (const c of coverLine(
      {
        state: ["CLOSED", "FULFILLED"].includes(r.production_state) ? "CLOSED" : "APPROVED",
        quantity_milli: r.line_milli,
        issued_milli: net,
        net,
      },
      rows,
    )) {
      const sum = out.get(c.key) ?? { supplied: 0, open: 0 };
      sum.supplied += c.supplied;
      sum.open += c.open;
      out.set(c.key, sum);
    }
  }
  return out;
}
export const dropConcrete = registerConcreteDesk({ ask, cover, may });
