import { readFileSync } from "node:fs";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { measure, method } from "../../src/server/modules/ctr/quantity.js";
import { settingOf } from "../../src/server/modules/ctr/values.js";
import {
  attachToLine,
  drawingWords,
} from "../../src/server/modules/ctr/jmsDrawings.js";

export function seedBook(db, config, s, id, items, lake, waiting) {
  const m = s.find("ctr_measurements", id);
  if (m.page_end) return;
  const p = m.project_id,
    site = s.one(
      "SELECT * FROM proj_sites WHERE company_id=? AND project_id=? ORDER BY code",
      s.c,
      p,
    );
  const end = lake ? 44 : waiting ? 15 : 14,
    location =
      site.name +
      " · " +
      (lake ? "Tower B · Slabs 12 and 13" : waiting ? "Pier P8" : "Pier P7");
  const book = s.one(
    "SELECT * FROM ctr_measurement_books WHERE project_id=? AND book_no=? AND company_id=?",
    p,
    m.book_no,
    s.c,
  );
  s.save(
    "ctr_measurement_books",
    {
      project_id: p,
      book_no: m.book_no,
      pages_used: Math.max(book?.pages_used || 0, end),
      work_order_id: m.work_order_id,
    },
    book,
  );
  const at = m.measured_to + "T12:42:00Z",
    actor = s.person(m.created_by);
  const deps = withCtr({ db, config, clock: () => Date.parse(at) });
  const service = files(deps);
  const fence = s.one(
    "SELECT * FROM proj_geofences WHERE project_id=? AND site_id=?",
    p,
    site.id,
  );
  const gps = { lat: fence.lat_micro, lng: fence.lng_micro };
  // Attach through the same file resolver as a draft, before recording historical signatures.
  s.save(
    "ctr_measurements",
    {
      state: "DRAFT",
      measured_from: waiting ? "2026-12-17" : "2026-12-01",
      page_end: end,
      location,
      order_revision: 0,
    },
    m,
  );
  for (let n = 0; n < (lake ? 6 : 4); n++) {
    const key = m.reference + "-photo-" + n;
    const f = service.generatedSitePhoto(
      actor,
      {
        projectId: p,
        name: key + ".png",
        takenAt: new Date(Date.parse(at) - 60000 * (n + 1)).toISOString(),
        ...gps,
      },
      readFileSync(
        new URL(
          "./service-" + (n % 2 ? "before" : "after") + ".png",
          import.meta.url,
        ),
      ),
      key,
    );
    service.attach(
      actor,
      {
        fileId: f.id,
        entityType: "ctr_measurements",
        entityId: id,
        kind: "PHOTO",
      },
      key,
    );
  }
  const rep = lake ? "Srinivas B" : "Ramakrishna P";
  s.save(
    "ctr_measurements",
    {
      state: m.state,
      representative: rep,
      ...(!waiting && {
        signed_by: rep,
        signed_at: at,
        sign_place: JSON.stringify({ lat: gps.lat / 1e6, lng: gps.lng / 1e6 }),
      }),
    },
    s.find("ctr_measurements", id),
  );
  const named = [];
  for (const l of s.all(
    "SELECT * FROM ctr_measurement_lines WHERE measurement_id=?",
    id,
  )) {
    const i = items[l.position],
      w = i.wbs_code;
    const a = s.one(
      "SELECT a.id FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id WHERE a.project_id=? AND a.code=? AND d.state='APPROVED' AND a.deleted_at IS NULL",
      p,
      w + (lake ? "-TB-S12" : waiting ? "-PILE-P8" : "-PILE-P7"),
    );
    const boq = s.one(
      "SELECT b.id,w.name FROM proj_boq_lines b JOIN proj_wbs w ON w.id=b.wbs_id WHERE b.project_id=? AND w.code=? AND b.deleted_at IS NULL",
      p,
      w,
    );
    const rows = lake
      ? l.position === 0
        ? [12.9, 12.5].map((t, n) => ({
            mark: "S" + (12 + n),
            diameter: 20,
            bars: 500,
            length: Number(((t * 1000) / 1235).toFixed(6)),
          }))
        : [199, 199.5].map((t, n) => ({
            description: "Tower B slab " + (12 + n),
            number: 1,
            length: 20,
            breadth: t / 4,
            depth: 0.2,
          }))
      : Array.from({ length: waiting ? 4 : 8 }, (_, n) => ({
          mark: (waiting ? "P8-" : "P7-") + (n + 1),
          cutoff: 0,
          founding: waiting ? -24 : -22.75,
          bored: waiting ? 24 : 22.75,
          rock: waiting ? (n % 2 ? 8 : 7.5) : 2.75,
          theoretical: waiting ? 27 : 25.73,
          actual: waiting ? 0 : 26.75,
        }));
    if (
      measure(i, rows, settingOf(s, p, "ctr.jms.bar_weights")) !==
      l.quantity_milli
    )
      throw Error("Check demo measurement");
    // As on a new sheet: the drawings of the work come by themselves.
    const place = { wbs_code: w, activity_id: a.id, location },
      refs = attachToLine({
        deps,
        actor,
        m,
        line: { ...place, work_order_item_id: i.id },
      });
    named.push(...refs);
    s.save(
      "ctr_measurement_lines",
      {
        description: i.description,
        unit: i.unit,
        boq_line_id: boq.id,
        ...place,
        drawing_refs_json: JSON.stringify(refs),
        part_bp: 10000,
        previous_milli:
          i.certified_milli + (waiting ? [182000, 22000][l.position] : 0),
        rate_paise: i.rate_paise,
        limit_milli: i.quantity_milli,
        working: JSON.stringify({
          kind: method(i),
          rows,
          code: boq.name.split(" ")[0],
        }),
      },
      l,
    );
  }
  s.save(
    "ctr_measurements",
    { drawing: drawingWords(named) },
    s.find("ctr_measurements", id),
  );
}
