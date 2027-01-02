// The additions of Quality up to 18 Dec 2026 (ERP-111): the labels of the cubes of slab
// 13, its curing with the day that was missed, the weather of two pours, and the audits of
// November. All of it is invented, and all of it goes through the services.
import { addFinding, endFinding, finishAudit, markPart, startAudit } from "../../src/server/modules/qa/audits.js";
import { printLabels } from "../../src/server/modules/qa/cubeLabels.js";
import { markMissed, recordDay, setCement } from "../../src/server/modules/qa/curing.js";
import { enterWeather, tickMeasures } from "../../src/server/modules/qa/weather.js";
import { auditLines } from "../../src/shared/qaAdditions.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { qaDesk } from "./qa.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  india = (time) => new Date(Date.parse(time.replace(" ", "T") + ":00+05:30")).toISOString(),
  // The marks of the ten lines of a site, and of the five lines of the work of a firm.
  site = {
    [lake]: [8, 9, 8, 7, 8, 10, 8, 8, 9, 7],
    [bridge]: [8, 9, 9, 8, 8, 10, 8, 9, 9, 7],
  },
  work = { [lake]: [7, 8, 8, 9, 7], [bridge]: [8, 8, 8, 9, 7] };
export function seedQaAdditionRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = qaDesk(db, config),
    { s, at, call } = d,
    changes = () => s.one("SELECT total_changes() n").n,
    card = (reference) => s.one("SELECT * FROM qa_pour_cards WHERE company_id=? AND reference=?", s.c, reference);
  // It continues the story of Quality.
  if (!card("PC-0051") || s.one("SELECT 1 FROM qa_audits WHERE company_id=?", s.c)) return 0;
  const before = changes();
  return atomic(db, () => {
    const photo = (login, project, name, time) => [d.photo(login, project, project + "-" + name, time)];
    // ---------- the audits of November ----------
    for (const [projectId, day] of [
      [lake, "2026-11-25"],
      [bridge, "2026-11-26"],
    ]) {
      at(day + " 10:00");
      const firm = s.one(
        "SELECT subcontractor_id id FROM ctr_work_orders WHERE company_id=? AND project_id=? AND reference=?",
        s.c,
        projectId,
        projectId === lake ? "WOP-0001" : "WOP-0002",
      ).id;
      let audit = call(startAudit, "murali.d", { projectId, auditedOn: day, subcontractorIds: [firm] }, undefined, "demo-audit-" + projectId);
      for (const [n, marks] of [site[projectId], work[projectId]].entries()) {
        const part = audit.parts[n],
          lines = auditLines.filter((l) => !n || l.work);
        audit = call(
          markPart,
          "murali.d",
          {
            version: part.version,
            marks: Object.fromEntries(lines.map((l, i) => [l.key, { marks: marks[i] }])),
            photoIds: photo("murali.d", projectId, `audit-${n}`, day + " 10:20"),
          },
          { id: part.id },
        );
      }
      if (projectId === lake) {
        at(day + " 11:00");
        audit = call(
          addFinding,
          "murali.d",
          {
            lineKey: "STEEL",
            kind: "ACTION",
            words: "Bars of 12 mm and 16 mm lie mixed beside the yard, two bundles on the ground",
            ownerId: "CLS:kiran.j",
            dueOn: "2026-11-30",
            photoIds: photo("murali.d", projectId, "audit-steel", day + " 10:40"),
          },
          { id: audit.parts[1].id },
          "demo-audit-finding",
        );
      }
      at(day + " 12:00");
      call(finishAudit, "murali.d", { version: audit.version }, { id: audit.id });
    }
    at("2026-11-28 16:30");
    const found = s.one("SELECT id,version FROM qa_audit_findings WHERE company_id=?", s.c);
    call(
      endFinding,
      "kiran.j",
      {
        version: found.version,
        evidence: "Sorted by size and put on sleepers",
        photoIds: photo("kiran.j", lake, "audit-steel-done", "2026-11-28 16:20"),
      },
      { id: found.id },
    );
    // ---------- slab 13: labels and curing ----------
    const slab = card("PC-0051");
    at("2026-12-14 15:30");
    call(printLabels, "prakash.t", { pourCardId: slab.id });
    call(setCement, "kiran.j", { version: slab.version, cement: "PPC" }, { pourCardId: slab.id });
    for (const day of ["2026-12-14", "2026-12-15", "2026-12-16"]) {
      at(day + " 17:30");
      call(
        recordDay,
        "raju.b",
        { method: "PONDING", photoIds: photo("raju.b", lake, "curing-" + day, day + " 17:20") },
        { pourCardId: slab.id },
      );
    }
    // Nobody brought a photo on 17 Dec. After midnight the Construction Manager is told.
    at("2026-12-18 00:05");
    markMissed(d.deps);
    // ---------- the weather of two pours ----------
    at("2026-12-18 05:20");
    call(
      enterWeather,
      "gopal.k",
      { from: india("2026-12-18 05:30"), to: india("2026-12-18 15:30"), rainPercent: 5, leastMilli: 19000, mostMilli: 31000 },
      { id: card("PC-0047").id },
    );
    at("2026-12-18 10:30");
    const next = card("PC-0052"),
      w = call(
        enterWeather,
        "kiran.j",
        {
          from: india("2026-12-22 06:00"),
          to: india("2026-12-22 15:00"),
          rainPercent: 70,
          rainFrom: india("2026-12-22 05:00"),
          rainTo: india("2026-12-22 09:00"),
          leastMilli: 18000,
          mostMilli: 29000,
        },
        { id: next.id },
      );
    call(tickMeasures, "kiran.j", { version: w.version, measures: ["COVER", "JOINT"], joint: "Planned joint at grid D" }, { id: next.id });
    return changes() - before;
  });
}
