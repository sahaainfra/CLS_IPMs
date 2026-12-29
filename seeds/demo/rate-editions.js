import { readAuthority, saveAuthority } from "../../src/server/modules/mdm/masters.js";
import { saveEdition } from "../../src/server/modules/mdm/schedules.js";
// Illustrative published schedules for the two training projects.
export function seedEditions(g, p) {
  const lake = p === "LVR-A";
  if (
    !g.s.one(
      "SELECT 1 FROM ra_sor_authorities WHERE company_id=? AND code=?",
      g.s.c,
      "CLIENT-LDL",
    )
  )
    saveAuthority(
      g.s,
      readAuthority(g.s, {
        code: "LDL",
        name: "Lakeview Developers",
        kind: "CLIENT",
        bookKinds: ["CLIENT_SOR"],
      }),
    );
  for (const [index, kind] of ["SOR", "SOR", "CLIENT_SOR"].entries()) {
    const code = ["DSR", lake ? "TS-SOR" : "AP-SOR", "CLIENT"][index];
    if (
      g.s.one(
        "SELECT id FROM ra_sor_books WHERE company_id=? AND project_id=? AND code=?",
        g.s.c,
        p,
        code,
      )
    )
      continue;
    saveEdition(
      g,
      {
        projectId: p,
        authority_id: [
          "CPWD",
          lake ? "STATE-PWD-TS" : "STATE-PWD-AP",
          // The highway client works to the books of the Ministry.
          lake ? g.s.c + ":CLIENT-LDL" : "MORTH",
        ][index],
        book_kind: kind,
        code,
        discipline: lake ? "CIVIL" : "ROADS",
        state_code: lake ? "TS" : "AP",
        region_label: lake ? "Hyderabad" : "Andhra Pradesh",
        year_label: "2026–27",
        effective_from: "2026-04-01",
        effective_to: "2027-03-31",
        items: [
          {
            code: "2.01",
            chapter_id: "2",
            level: 1,
            full_description: lake
              ? "Excavation for foundations in ordinary soil"
              : "Excavation for abutments in ordinary soil",
            unit: "m³",
            rate_paise: 18600 + index * 1200,
          },
          {
            code: "5.03",
            chapter_id: "5",
            level: 1,
            full_description: lake
              ? "Reinforced concrete M30 in slabs and beams"
              : "M35 concrete for bored piles",
            unit: "m³",
            rate_paise: (lake ? 710000 : 795000) + index * 4500,
          },
        ],
      },
      "APPROVED",
    );
  }
}
