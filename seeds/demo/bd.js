import { identity } from "../../src/server/platform/authz/index.js";
import { seedBasicRates } from "./rate-schedules/basicRates.js";
import { transaction } from "../../src/server/platform/db/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { provision } from "../../src/server/modules/iam/provision.js";
import {
  editions,
  saveBook,
  submitBook,
} from "../../src/server/modules/mdm/books.js";
import {
  releaseSlip,
  saveSlip,
} from "../../src/server/modules/mdm/corrections.js";
import { saveCostIndex } from "../../src/server/modules/mdm/costIndexes.js";
import { withMdm } from "../../src/server/modules/mdm/index.js";
import {
  saveProfile,
  submitProfile,
} from "../../src/server/modules/mdm/ohpProfiles.js";
import { store } from "../../src/server/modules/updates/store.js";
import { books, costIndexes, slips } from "./rate-schedules/books.js";
import { saveBookYear, saveNorm } from "../../src/server/modules/bd/ohp.js";
import { bookYear, demoNorms, profiles } from "./rate-schedules/profiles.js";
import { withBd } from "../../src/server/modules/bd/index.js";
import { withEst } from "../../src/server/modules/est/index.js";
import { seedTenders } from "./tenders/story.js";
import { applyImport, postImport } from "../../src/server/modules/mdm/sorImports.js";
import { roadsFile } from "./rate-schedules/roadsFile.js";
// An edition that came from Excel: the file goes through the import like any other.
function importBook(deps, maker, { file: _, release: __, ...b }) {
  const { name, bytes } = roadsFile(b.year_label),
    { id } = postImport(deps, maker, { ...b, fileName: name }, bytes, "demo-" + name);
  return applyImport(deps, maker, id);
}
// The people who join with tenders. Naveen R prepares tenders besides estimates.
const people = [
  ["Prasad V", "ESTMGR"],
  ["Kavitha J", "TDRMGR"],
  ["Naveen R", "TDREX"],
];
// The schedules of rates and the overhead and profit profiles of the demo, made
// and approved by the people of the story.
export function seedBdRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  if (config.baselineOnly) return 0;
  function populate() {
    const count = () => db.prepare("SELECT total_changes() AS n").get().n,
      before = count();
    people.forEach(([name, role], i) =>
      provision(db, {
        company: "CLS",
        name,
        role,
        login: name.toLowerCase().replace(" ", "."),
        mobile: String(3551 + i).padStart(10, "0"),
        projects: [null],
        password: config.password,
      }),
    );
    const as = (login) =>
        identity(
          db,
          db
            .prepare(
              "SELECT * FROM iam_users WHERE company_id='CLS' AND login=? AND deleted_at IS NULL",
            )
            .get(login),
        ),
      at = (day, time = "10:00") =>
        withBd(
          withEst(
            withMdm({
              db,
              config,
              clock: () => Date.parse(day + "T" + time + ":00+05:30"),
            }),
          ),
        );
    const approve = (day, type, id, logins) => {
      for (const [i, login] of logins.entries()) {
        const deps = at(day, 12 + i + ":00"),
          actor = as(login),
          { taskId } = workflow(deps).protocol(actor, {
            docType: type,
            docId: id,
          });
        workflow(deps).transition(
          actor,
          taskId,
          "act",
          { action: "approve" },
          "demo-" + id + "-" + i,
        );
      }
    };
    const maker = as("lakshmi.k"),
      s = store(at("2026-12-20"), maker);
    const known = new Set();
    for (const b of books) {
      const day = b.release ?? "2026-12-19",
        fresh = !known.has(b.authority_id) || !known.has(b.discipline);
      known.add(b.authority_id).add(b.discipline);
      if (editions(s, b.code).some((x) => x.year_label === b.year_label))
        continue;
      const { id } = b.file ? importBook(at(day), maker, b) : saveBook(at(day), maker, b);
      if (!b.release) continue;
      submitBook(at(day), maker, id, "demo-" + id);
      approve(day, "SOR_EDITION", id, [
        "prasad.v",
        "anil.m",
        ...(fresh ? ["ravi.s"] : []),
      ]);
    }
    for (const c of costIndexes)
      if (
        !s.one(
          "SELECT 1 FROM ra_cost_indexes WHERE company_id=? AND book_code=? AND year_label=? AND place=?",
          s.c,
          c.code,
          c.year_label,
          c.place,
        )
      )
        saveCostIndex(at("2026-10-01"), maker, c, "APPROVED");
    for (const { book, year, day, ...slip } of slips) {
      const { id: bookId } = editions(s, book).find(
        (x) => x.year_label === year,
      );
      if (
        s.one(
          "SELECT 1 FROM ra_sor_corrections WHERE company_id=? AND book_id=? AND number=?",
          s.c,
          bookId,
          slip.number,
        )
      )
        continue;
      const id = saveSlip(at(day), maker, { bookId, ...slip });
      releaseSlip(at(day), maker, id, "demo-" + id);
      approve(day, "SOR_EDITION", id, ["prasad.v", "anil.m"]);
    }
    seedBasicRates({ s, maker, at, approve });
    const commercial = as("anil.m");
    if (!s.one("SELECT 1 FROM ra_ohp_profiles WHERE company_id=? LIMIT 1", s.c))
      for (const p of profiles) {
        const { id } = saveProfile(at(p.day), commercial, p);
        submitProfile(at(p.day), commercial, id, "demo-" + id);
        approve(p.day, "OH_PROFIT_PROFILE", id, ["suresh.b", "ravi.s"]);
      }
    for (const [code, kind, pctMilli, page] of demoNorms) {
      const book = editions(s, code).find((b) => b.state === "APPROVED");
      if (
        !s.one(
          "SELECT 1 FROM bd_ohp_norms WHERE company_id=? AND book_id=? AND kind=?",
          s.c,
          book.id,
          kind,
        )
      )
        saveNorm(at("2026-12-02"), as("prasad.v"), {
          bookId: book.id,
          kind,
          pctMilli,
          page,
          note: "Demo figure, invented",
        });
    }
    if (!s.one("SELECT 1 FROM bd_ohp_book_years WHERE company_id=?", s.c))
      saveBookYear(at("2026-11-20"), as("lakshmi.v"), bookYear);
    seedTenders({ db, as, at });
    return count() - before;
  }
  return db.isTransaction ? populate() : transaction(db, populate);
}
