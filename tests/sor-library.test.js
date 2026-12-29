import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import {
  openDatabase,
  migrateDown,
  migrateUp,
} from "../src/server/platform/db/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { withBd } from "../src/server/modules/bd/index.js";
import {
  editions,
  saveBook,
  submitBook,
} from "../src/server/modules/mdm/books.js";
import {
  releaseSlip,
  saveSlip,
} from "../src/server/modules/mdm/corrections.js";
import {
  releaseCostIndex,
  saveCostIndex,
} from "../src/server/modules/mdm/costIndexes.js";
import { withMdm } from "../src/server/modules/mdm/index.js";
import {
  bookItems,
  bookRecord,
  library,
  pick,
} from "../src/server/modules/mdm/sorLibrary.js";
import { itemRate } from "../src/server/modules/mdm/sorRate.js";
import { store } from "../src/server/modules/updates/store.js";
import { sameUnit } from "../src/shared/rateSchedules.js";
const deps = withBd(withMdm({ db, config: { mode: "test", demo: true } })),
  on = (day) => ({ ...deps, clock: () => Date.parse(day + "T10:00:00+05:30") }),
  maker = actor("lakshmi.k"),
  type = "SOR_EDITION";
const one = (sql, ...args) => db.prepare(sql).get(...args);
const fails = (status, run) =>
  assert.throws(run, (e) => e.status === status || assert.fail(e.stack));
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const decide = (who, id, body = { action: "approve" }) => {
  const flow = workflow(deps),
    { taskId } = flow.protocol(actor(who), { docType: type, docId: id });
  return flow.transition(actor(who), taskId, "act", body, crypto.randomUUID());
};
const release = (id) => {
  decide("prasad.v", id);
  return decide("anil.m", id);
};
const aside = (run) => {
  db.exec("SAVEPOINT aside");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO aside;RELEASE aside");
  }
};
const edition = (code, year) =>
  one(
    "SELECT * FROM ra_sor_books WHERE company_wide=1 AND code=? AND year_label=?",
    code,
    year,
  );
const dsr = edition("CPWD-DSR-CIV", "2023"),
  old = edition("CPWD-DSR-CIV", "2021");
const itemIn = (book, code) =>
  one("SELECT * FROM ra_sor_items WHERE book_id=? AND code=?", book.id, code);
const rcc = itemIn(dsr, "5.1.3"),
  steel = itemIn(dsr, "5.22.6");
const slip = (more = {}) => ({
  bookId: dsr.id,
  number: "4",
  slipDate: "2026-12-01",
  effectiveFrom: "2026-12-10",
  note: "Test",
  lines: [{ action: "CHANGE", code: "5.1.3", rate: 920000 }],
  ...more,
});
const made = (more, d = deps) => saveSlip(d, maker, slip(more));
const sent = (more, d = deps) => {
  const id = made(more, d);
  releaseSlip(d, maker, id, crypto.randomUUID());
  return id;
};
const rate = (id, q = {}) =>
  itemRate(deps, maker, id, { date: "2026-12-20", ...q });

test("the library is a tree of authority, discipline, book and years, with the one in force", async () => {
  const get = await as("lakshmi.k"),
    data = await get("mdm/sor/library"),
    book = (authority, code) =>
      data.authorities
        .find((x) => x.code === authority)
        .disciplines.flatMap((d) =>
          d.books.map((b) => ({ ...b, work: d.code })),
        )
        .find((b) => b.code === code);
  assert.deepEqual(
    data.disciplines.map((d) => d.code),
    ["CIVIL", "ELECTRICAL", "HORTICULTURE", "ROADS"],
  );
  const civil = book("CPWD", "CPWD-DSR-CIV");
  assert.deepEqual(
    [
      civil.work,
      civil.editions.map((e) => [e.year, e.state, e.items, e.slips]),
    ],
    [
      "CIVIL",
      [
        ["2023", "APPROVED", 64, 1],
        ["2021", "SUPERSEDED", 64, 0],
      ],
    ],
  );
  assert.equal(civil.inForce, dsr.id);
  assert.deepEqual(civil.indexes, [
    { place: "Bhopal", milli: 112000, from: "2026-10-01" },
  ]);
  const roads = book("STATE-RB-AP", "APRB-SSR-RB");
  assert.deepEqual(
    roads.editions.map((e) => [e.year, e.state]),
    [
      ["2025-26", "DRAFT"],
      ["2024-25", "APPROVED"],
    ],
  );
  assert.equal(roads.inForce, roads.editions[1].id);
  assert.equal(book("MORTH", "MORTH-SDB").kind, "Data book");
  assert.equal(book("STATE-PWD-MP", "MPPWD-SOR-BLD").editions[0].year, "2025");
  // The older list still holds the books of the projects only.
  assert.ok(
    (await get("mdm/sor/books?projectId=LVR-A")).rows.every(
      (b) => !b.company_wide,
    ),
  );
});

test("the rate as on a date: the edition, the slip in force and the cost index, step by step", async () => {
  const get = await as("lakshmi.k"),
    path = "mdm/sor/items/" + rcc.id + "/rate";
  const bhopal = await get(path + "?place=Bhopal&date=2026-12-20");
  assert.deepEqual(
    bhopal.steps.map((x) => [x.kind, x.paise]),
    [
      ["EDITION", 912000],
      ["INDEX", 1021440],
    ],
  );
  assert.deepEqual(
    [bhopal.paise, bhopal.item.unit, bhopal.book.year, bhopal.escalated],
    [1021440, "cum", "2023", false],
  );
  assert.deepEqual(
    [bhopal.steps[1].index.milli, bhopal.steps[1].index.from],
    [112000, "2026-10-01"],
  );
  // Before the index starts there is none, and the answer says so.
  const early = rate(rcc.id, { place: "bhopal", date: "2026-09-30" });
  assert.deepEqual([early.paise, early.noIndex], [912000, true]);
  assert.equal(rate(rcc.id).noIndex, false);
  // Slip 3 counts from its day; both versions stay.
  assert.deepEqual(
    [
      rate(steel.id, { date: "2026-06-14" }),
      rate(steel.id, { date: "2026-06-15", place: "Bhopal" }),
      rate(steel.id, { place: "Bhopal" }),
    ].map((r) => r.steps.map((x) => [x.kind, x.paise])),
    [
      [["EDITION", 9485]],
      [
        ["EDITION", 9485],
        ["SLIP", 9640],
      ],
      [
        ["EDITION", 9485],
        ["SLIP", 9640],
        ["INDEX", 10797],
      ],
    ],
  );
  for (const q of ["date=2026-13-01", "date=2020-01-01", "region=North"])
    await get(path + "?" + q, "GET", undefined, 422);
  await get(
    "mdm/sor/items/" + itemIn(dsr, "5.1").id + "/rate",
    "GET",
    undefined,
    422,
  );
  await get(
    "mdm/sor/items/" + itemIn(dsr, "5.22.1").id + "/rate",
    "GET",
    undefined,
    422,
  );
  // A draft has no rate to work with, and a project's book is not in the library.
  await get(
    "mdm/sor/items/" +
      itemIn(edition("APRB-SSR-RB", "2025-26"), "3.01").id +
      "/rate",
    "GET",
    undefined,
    422,
  );
  await get(
    "mdm/sor/items/" +
      one(
        "SELECT i.id FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE b.company_wide=0",
      ).id +
      "/rate",
    "GET",
    undefined,
    404,
  );
});

test("a region rate is picked by its region", () => {
  const item = itemIn(edition("APRB-SSR-RB", "2024-25"), "3.01"),
    second = rate(item.id, { region: "Region 2" });
  assert.deepEqual(Object.keys(second.item.regions), ["Region 1", "Region 2"]);
  assert.deepEqual(
    [second.steps[0].kind, second.paise],
    ["REGION", Math.round(item.rate_paise * 1.06)],
  );
  assert.equal(rate(item.id, { region: "Region 1" }).paise, item.rate_paise);
  fails(422, () => rate(item.id, { region: "Region 9" }));
});

test("an older year goes to the newer one by the ratio of the indexes, and says so", () => {
  const was = itemIn(old, "5.1.3"),
    up = rate(was.id, { place: "Bhopal", escalateTo: dsr.id });
  assert.equal(was.rate_paise, 821400);
  // 8,214.00 × 123.2 ÷ 112 = 9,035.40, and not the 9,120.00 of the 2023 book.
  assert.deepEqual(
    [up.paise, up.escalated, up.book.year, up.level.year],
    [903540, true, "2021", "2023"],
  );
  assert.equal(up.steps.at(-1).kind, "ESCALATION");
  fails(422, () => rate(was.id, { escalateTo: dsr.id }));
  fails(422, () => rate(was.id, { escalateTo: dsr.id, place: "Indore" }));
  fails(422, () => rate(rcc.id, { escalateTo: old.id, place: "Bhopal" }));
  aside(() => {
    const st = store(deps, maker);
    for (const key of ["bd.rates.escalate_old_year", "bd.rates.cost_index"])
      st.save("bd_options", {
        key,
        value: "false",
        reason: "Test",
        change_id: st.save("bd_changes", {
          filed_under: "LVR-A",
          reference: "BDO-" + key,
          kind: "OPTION",
          record_key: key,
          old_value: "true",
          new_value: "false",
          reason: "Test",
        }),
      });
    fails(422, () => rate(was.id, { place: "Bhopal", escalateTo: dsr.id }));
    assert.equal(rate(rcc.id, { place: "Bhopal" }).paise, 912000);
  });
});

test("the picker gives the books that fit and the edition of the date", async () => {
  const get = await as("lakshmi.k"),
    codes = (r) => r.rows.map((b) => b.code).sort(),
    now = await get("mdm/sor/pick?discipline=CIVIL&state=MP&date=2026-12-20");
  assert.deepEqual(codes(now), ["CPWD-DSR-CIV", "MES-SSR", "MPPWD-SOR-BLD"]);
  const at = (day) =>
    pick(deps, maker, { authority: "CPWD", discipline: "CIVIL", date: day })
      .rows[0].inForce?.year;
  assert.deepEqual(
    [at("2026-12-20"), at("2023-09-30"), at("2021-07-31")],
    ["2023", "2021", undefined],
  );
  // A draft is offered to nobody.
  const roads = pick(deps, maker, {
    state: "AP",
    discipline: "ROADS",
  }).rows.find((b) => b.code === "APRB-SSR-RB");
  assert.deepEqual(
    roads.editions.map((e) => e.year),
    ["2024-25"],
  );
  assert.ok(
    !codes(pick(deps, maker, { state: "TS" })).includes("MPPWD-SOR-BLD"),
  );
  await get("mdm/sor/pick?state=ZZ", "GET", undefined, 422);
});

test("the search finds a sub-item by the words of its heading and says where it stands", async () => {
  const get = await as("lakshmi.k"),
    found = await get(
      "mdm/sor/search?q=" +
        encodeURIComponent("providing reinforced M25 plinth") +
        "&year=2023",
    );
  const hit = found.rows.find((r) => r.code === "5.1.3");
  assert.equal(
    hit.words,
    "Providing and laying in position reinforced cement concrete, without shuttering and steel, All works up to plinth level, M25 grade",
  );
  assert.equal(hit.text, "All works up to plinth level, M25 grade");
  assert.deepEqual(
    [hit.book.code, hit.book.year, hit.chapterTitle, hit.rate],
    ["CPWD-DSR-CIV", "2023", "Reinforced cement concrete", 912000],
  );
  assert.ok(found.rows.every((r) => r.kind === "RATE"));
  // The rate of a slip shows in the search too, and a wildcard is a plain letter.
  assert.equal(
    (await get("mdm/sor/search?q=5.22.6&year=2023")).rows[0].rate,
    9640,
  );
  assert.equal((await get("mdm/sor/search?q=%25")).total, 0);
  await get("mdm/sor/search?q=", "GET", undefined, 422);
  assert.ok(
    (await get("mdm/sor/search?q=concrete&discipline=ROADS")).rows.every((r) =>
      ["APRB-SSR-RB", "MORTH-SDB"].includes(r.book.code),
    ),
  );
});

test("one edition: its chapters, its items page by page, and the change from the older year", async () => {
  const get = await as("lakshmi.k"),
    path = "mdm/sor/books/" + dsr.id,
    record = await get(path),
    chapters = (await get(path + "/chapters")).rows;
  assert.deepEqual(
    [record.previous, record.editions.length, record.slips[0].number],
    [old.id, 2, "3"],
  );
  assert.deepEqual(record.places, ["Bhopal"]);
  assert.deepEqual(
    chapters.map((c) => c.code),
    ["2", "4", "5", "6", "11", "13"],
  );
  assert.equal(
    chapters.find((c) => c.code === "5").title,
    "Reinforced cement concrete",
  );
  assert.match(chapters.find((c) => c.code === "5").notes, /^Demo note/);
  const five = await get(path + "/items?chapter=5"),
    row = (code) => five.rows.find((r) => r.code === code);
  assert.equal(five.against.year, "2021");
  // 5.3 stands before 5.22.
  assert.ok(
    five.rows.findIndex((r) => r.code === "5.3") <
      five.rows.findIndex((r) => r.code === "5.22"),
  );
  assert.deepEqual(row("5.1.3").change, { paise: 90600, percent: 11.03 });
  assert.deepEqual(
    ["5.2.2", "5.3", "5.22.6"].map((c) => row(c).change.percent),
    [10.88, 11.05, 9.42],
  );
  assert.equal(row("5.22.6").slip.number, "3");
  assert.deepEqual([row("5.22.7").isNew, row("5.1.3").isNew], [true, false]);
  assert.deepEqual([row("5.22.1").deleted, row("5.22.1").isNew], [true, false]);
  assert.equal(row("5.1").kind, "NOT_PRICED");
  assert.equal(row("5.1.3").labour + row("5.1.3").material, row("5.1.3").rate);
  const all = await get(path + "/items"),
    next = await get(path + "/items?page=2");
  assert.deepEqual(
    [all.rows.length, all.total, next.rows.length],
    [50, 68, 18],
  );
  await get(path + "/items?page=0", "GET", undefined, 422);
  await get(path + "/items?against=" + rcc.id, "GET", undefined, 422);
  await get("mdm/sor/books/none", "GET", undefined, 404);
  const own = one("SELECT id FROM ra_sor_books WHERE company_wide=0").id;
  await get("mdm/sor/books/" + own, "GET", undefined, 404);
  assert.ok((await get("mdm/sor/books/" + own + "/items")).rows.length);
});

test("a slip counts from its last yes and its day, with old and new, and the edition stays", () =>
  aside(() => {
    const id = sent({
      lines: [
        { action: "CHANGE", code: "5.1.3", rate: 920000 },
        {
          action: "ADD",
          code: "5.1.5",
          chapter: "5",
          text: "All works up to plinth level, M35 grade",
          unit: "cum",
          rate: 989000,
        },
        { action: "DELETE", code: "5.6" },
        // New words of a heading reach every item under it.
        { action: "CHANGE", code: "5.22", text: "Steel for concrete" },
      ],
    });
    const lines = db
      .prepare(
        "SELECT code,action,by_heading h FROM ra_sor_correction_lines WHERE correction_id=? ORDER BY code",
      )
      .all(id)
      .map((l) => [l.code, l.action, l.h]);
    assert.deepEqual(lines, [
      ["5.1.3", "CHANGE", 0],
      ["5.1.5", "ADD", 0],
      ["5.22", "CHANGE", 0],
      ["5.22.1", "CHANGE", 1],
      ["5.22.5", "CHANGE", 1],
      ["5.22.6", "CHANGE", 1],
      ["5.22.7", "CHANGE", 1],
      ["5.6", "DELETE", 0],
    ]);
    // Nothing moves before the last yes.
    decide("prasad.v", id);
    assert.equal(rate(rcc.id).paise, 912000);
    fails(403, () => decide("lakshmi.k", id));
    decide("anil.m", id);
    assert.equal(rate(rcc.id).paise, 920000);
    assert.equal(rate(rcc.id, { date: "2026-12-09" }).paise, 912000);
    assert.equal(
      one("SELECT rate_paise p FROM ra_sor_items WHERE id=?", rcc.id).p,
      912000,
    );
    const added = itemIn(dsr, "5.1.5");
    assert.match(added.full_description, /^Providing and laying .*M35 grade$/);
    assert.deepEqual(
      rate(added.id).steps.map((x) => [x.kind, x.added, x.paise]),
      [["SLIP", true, 989000]],
    );
    fails(422, () => rate(added.id, { date: "2026-12-09" }));
    fails(422, () => rate(itemIn(dsr, "5.6").id));
    // The steel keeps the rate of slip 3 under its new heading.
    const bars = rate(steel.id);
    assert.deepEqual(
      [bars.paise, bars.item.words],
      [
        9640,
        "Steel for concrete, Thermo-mechanically treated bars, grade Fe500D",
      ],
    );
    // The view of an earlier day has neither.
    const before = bookItems(on("2026-12-05"), maker, dsr.id, { chapter: "5" });
    assert.ok(!before.rows.some((r) => r.code === "5.1.5"));
    assert.equal(before.rows.find((r) => r.code === "5.6").deleted, false);
    assert.equal(
      one("SELECT final_act FROM ntf_approval_alerts WHERE doc_id=?", id)
        .final_act,
      "mdm.sor_edition.released",
    );
    assert.equal(
      bookRecord(deps, maker, dsr.id).slips.find((x) => x.id === id).lines
        .length,
      4,
    );
    // The count of the edition is what it was published with.
    assert.equal(
      editions(store(deps, maker), dsr.code).find((e) => e.id === dsr.id)
        .itemCount,
      64,
    );
  }));

test("what a slip refuses", () =>
  aside(() => {
    const line = (l) => ({ lines: [l] });
    for (const wrong of [
      line({ action: "CHANGE", code: "5.1.3", rate: 912000 }),
      line({ action: "CHANGE", code: "9.9", rate: 100 }),
      line({ action: "ADD", code: "5.1.3", text: "x", unit: "cum", rate: 1 }),
      line({ action: "DELETE", code: "5.1" }),
      line({ action: "CHANGE", code: "5.1.3", rate: 0 }),
      line({ action: "CHANGE", code: "5.1.3", rate: 1.5 }),
      line({ action: "DELETE", code: "5.22.1" }),
      line({ action: "MOVE", code: "5.1.3" }),
      { lines: [] },
      {
        lines: [
          { action: "DELETE", code: "5.1.3" },
          { action: "CHANGE", code: "5.1.3", rate: 5 },
        ],
      },
      { number: "" },
      { effectiveFrom: "2023-01-01" },
      { slipDate: "2099-01-01" },
      { bookId: edition("APRB-SSR-RB", "2025-26").id },
    ])
      fails(422, () => made(wrong));
    fails(409, () => made({ number: "3" }));
    // An item that a later slip changed is not changed under it.
    fails(409, () =>
      made({
        effectiveFrom: "2026-06-01",
        lines: [{ action: "CHANGE", code: "5.22.6", rate: 9500 }],
      }),
    );
    // Every region of the book gets its new rate.
    const ap = edition("APRB-SSR-RB", "2024-25").id,
      region = { action: "CHANGE", code: "3.01", rate: 9000 };
    fails(422, () => made({ bookId: ap, ...line(region) }));
    assert.ok(
      made({
        bookId: ap,
        ...line({ ...region, regions: { "Region 1": 9000, "Region 2": 9500 } }),
      }),
    );
    fails(403, () => saveSlip(deps, actor("kiran.j"), slip()));
    fails(403, () => saveSlip(deps, actor("anil.m"), slip()));
    // Two slips over one item: the second to be released is stopped.
    const first = sent({ number: "5" }),
      second = sent({ number: "6", effectiveFrom: "2026-12-12" });
    release(first);
    decide("prasad.v", second);
    aside(() => fails(409, () => decide("anil.m", second)));
    assert.equal(rate(rcc.id).paise, 920000);
    // Sent back, corrected by its maker, and sent again.
    decide("anil.m", second, {
      action: "return",
      comment: "Work it out again",
    });
    const row = store(deps, maker).find("ra_sor_corrections", second);
    fails(403, () =>
      saveSlip(deps, actor("prasad.v"), { ...slip(), id: second }),
    );
    fails(409, () =>
      made({ id: second, version: row.version - 1, number: "6" }),
    );
    made({
      id: second,
      version: row.version,
      number: "6",
      effectiveFrom: "2026-12-12",
      lines: [{ action: "CHANGE", code: "5.1.3", rate: 930000 }],
    });
    releaseSlip(deps, maker, second, "again");
    release(second);
    assert.equal(rate(rcc.id).paise, 930000);
    assert.equal(rate(rcc.id, { date: "2026-12-11" }).paise, 920000);
    // A released slip never changes.
    fails(409, () => made({ id: second, version: 99, number: "6" }));
    fails(409, () => releaseSlip(deps, maker, second, "once more"));
  }));

test("a released edition refuses a change; a change is a new edition or a slip", async () => {
  const get = await as("lakshmi.k"),
    path = "mdm/sor/books/" + dsr.id;
  await get(path + "/release", "POST", {}, 409);
  for (const method of ["PUT", "PATCH", "DELETE"])
    await get(path, method, method === "DELETE" ? undefined : {}, 404);
  fails(409, () => submitBook(deps, maker, dsr.id, "again"));
  fails(409, () =>
    saveBook(deps, maker, {
      ...dsr,
      items: [{ code: "1", level: 2, unit: "cum", text: "x", rate_paise: 1 }],
    }),
  );
  assert.equal(itemIn(dsr, "5.1.3").rate_paise, 912000);
});

test("the draft of a new year waits, is released by the chain and takes the place of the old one", () =>
  aside(() => {
    const draft = edition("APRB-SSR-RB", "2025-26"),
      record = () => bookRecord(deps, maker, draft.id);
    assert.equal(record().canRelease, true);
    assert.equal(
      bookItems(deps, maker, draft.id, { chapter: "4" }).rows.find(
        (r) => r.code === "4.04",
      ).change.percent,
      14.2,
    );
    submitBook(deps, maker, draft.id, "roads");
    assert.equal(record().canRelease, false);
    release(draft.id);
    const book = library(deps, maker).authorities.find(
      (x) => x.code === "STATE-RB-AP",
    ).disciplines[0].books[0];
    assert.equal(book.inForce, draft.id);
    assert.deepEqual(
      book.editions.map((e) => e.state),
      ["APPROVED", "SUPERSEDED"],
    );
  }));

test("a cost index: draft, release, the newest day, and one for every book of the authority", () =>
  aside(() => {
    const input = {
        code: dsr.code,
        year_label: "2023",
        place: "Bhopal",
        state_code: "MP",
        index_milli: 113500,
        effective_from: "2026-12-15",
        circular: "Test circular 1",
      },
      id = saveCostIndex(deps, maker, input),
      paise = (day) => rate(rcc.id, { place: "Bhopal", date: day }).paise;
    assert.equal(paise("2026-12-20"), 1021440);
    releaseCostIndex(deps, maker, id, "ci");
    decide("prasad.v", id);
    decide("anil.m", id);
    assert.equal(paise("2026-12-20"), 1035120);
    assert.equal(paise("2026-12-14"), 1021440);
    for (const wrong of [
      { place: "" },
      { index_milli: 112.5 },
      { effective_from: "2020-01-01" },
      { state_code: "ZZ" },
      { year_label: "1999" },
      { code: "APRB-SSR-RB", year_label: "2025-26" },
    ])
      fails(422, () => saveCostIndex(deps, maker, { ...input, ...wrong }));
    fails(409, () => saveCostIndex(deps, maker, { ...input, place: "BHOPAL" }));
    // Without a book it holds for the electrical book too. The book's own stands first.
    const all = saveCostIndex(deps, maker, {
      ...input,
      code: null,
      authority_id: "CPWD",
      index_milli: 109000,
      effective_from: "2026-12-16",
    });
    releaseCostIndex(deps, maker, all, "all");
    release(all);
    assert.equal(paise("2026-12-20"), 1035120);
    const light = itemIn(edition("CPWD-DSR-EM", "2023"), "1.01"),
      wired = rate(light.id, { place: "Bhopal" });
    assert.deepEqual(
      [wired.steps[1].index.allBooks, wired.paise],
      [true, Math.round(light.rate_paise * 1.09)],
    );
    // A rejected or withdrawn row does not block its day.
    const again = saveCostIndex(deps, maker, {
      ...input,
      place: "Indore",
    });
    db.prepare("UPDATE ra_cost_indexes SET state='WITHDRAWN' WHERE id=?").run(
      again,
    );
    assert.ok(saveCostIndex(deps, maker, { ...input, place: "Indore" }));
  }));

test("over the network: rights, one write per request, and nothing for a person without the right", async () => {
  const get = await as("lakshmi.k"),
    index = {
      code: dsr.code,
      year_label: "2023",
      place: "Indore",
      state_code: "MP",
      index_milli: 111000,
      effective_from: "2026-12-01",
      send: true,
    },
    made = await get("mdm/sor/cost-index", "POST", index, 201, "one");
  assert.deepEqual(
    await get("mdm/sor/cost-index", "POST", index, 201, "one"),
    made,
  );
  await get("mdm/sor/cost-index", "POST", { ...index, place: "x" }, 409, "one");
  const row = (await get("mdm/sor/cost-index?place=indore")).rows[0];
  assert.deepEqual(
    [row.state, row.counts, row.mine],
    ["SUBMITTED", false, false],
  );
  assert.equal(
    (await get("mdm/sor/cost-index/lookup?bookId=" + dsr.id + "&place=Indore"))
      .index,
    null,
  );
  assert.ok(one("SELECT 1 FROM core_audit WHERE entity='ra_cost_indexes'"));
  const slipMade = await get(
    "mdm/sor/corrections",
    "POST",
    slip({ number: "11", send: false }),
    201,
    "slip",
  );
  assert.equal(
    (await get("mdm/sor/books/" + dsr.id)).slips.find(
      (x) => x.id === slipMade.id,
    ).state,
    "DRAFT",
  );
  await get("mdm/sor/corrections/" + slipMade.id + "/release", "POST", {}, 201);
  // Sees and does not draft: the Commercial Manager.
  const anil = await as("anil.m");
  assert.equal((await anil("mdm/sor/library")).canDraft, false);
  await anil("mdm/sor/cost-index", "POST", index, 403);
  await anil("mdm/sor/corrections", "POST", slip({ number: "12" }), 403);
  await anil("mdm/sor/books/" + dsr.id + "/release", "POST", {}, 403);
  const paper = await anil(
    "workflow/protocol?docType=SOR_EDITION&docId=" + slipMade.id,
  );
  assert.match(paper.docNo, /CPWD-DSR-CIV 2023 Slip 11/);
  // No right: nothing at all.
  const kiran = await as("kiran.j");
  for (const path of [
    "library",
    "pick",
    "search?q=concrete",
    "books/" + dsr.id,
    "books/" + dsr.id + "/chapters",
    "books/" + dsr.id + "/items",
    "items/" + rcc.id + "/rate",
    "cost-index",
    "cost-index/lookup?bookId=" + dsr.id + "&place=Bhopal",
  ])
    await kiran("mdm/sor/" + path, "GET", undefined, 403);
});

test("another company sees no book, and a switched off library is not there", () =>
  aside(() => {
    const other = { ...maker, companyId: "OTHER" };
    // The flags of the pages hold for every company in a test.
    assert.deepEqual(library(deps, other).authorities, []);
    fails(404, () => bookRecord(deps, other, dsr.id));
    fails(404, () => itemRate(deps, other, rcc.id, {}));
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.mdm.p0650'",
    );
    fails(404, () => library(deps, maker));
  }));

test("the units of a schedule and of an estimate that mean the same", () => {
  assert.ok(
    sameUnit("cum", "m³") && sameUnit("SQM", "m²") && sameUnit("kg", "kg"),
  );
  assert.ok(!sameUnit("cum", "sqm") && !sameUnit("kg", "t"));
});

test("the comparison of a rate analysis reads the edition, the year and the index of the place", async () => {
  const get = await as("lakshmi.k"),
    q = "?projectId=LVR-A",
    row = (await get("mdm/rate-analyses" + q)).rows.find(
      (r) => r.code === "RA-0231",
    ),
    path = "mdm/rate-analyses/" + row.id,
    first = await get(path + "/builder" + q),
    slab = itemIn(dsr, "5.2.3");
  assert.equal(first.compared, null);
  const next = await get(path + "/amend", "POST", {
      projectId: "LVR-A",
      version: first.version,
    }),
    draft = "mdm/rate-analyses/" + next.id,
    open = await get(draft + "/builder" + q),
    body = {
      ...open,
      projectId: "LVR-A",
      unit: open.unitName,
      sorId: slab.id,
      sorPlace: "Bhopal",
    };
  const seen = await get(draft + "/recalculate", "POST", body);
  // m³ in the analysis, cum in the book.
  assert.deepEqual(
    [
      seen.compared.edition,
      seen.compared.year,
      seen.compared.code,
      seen.compared.place,
      seen.compared.milli,
      seen.indexed,
    ],
    [dsr.code, "2023", "5.2.3", "Bhopal", 112000, 1140434],
  );
  assert.equal(
    seen.difference,
    Math.round((seen.unit / seen.indexed - 1) * 1000) / 10,
  );
  await get(draft, "PUT", body);
  const kept = await get(draft + "/builder" + q);
  assert.deepEqual(kept.compared, seen.compared);
  assert.equal(kept.code, "RA-0231");
  await get(
    draft + "/recalculate",
    "POST",
    { ...body, sorId: itemIn(dsr, "5.3").id },
    422,
  );
  await get(draft + "/recalculate", "POST", { ...body, sorId: "nothing" }, 422);
});

test("the older cost indexes and items keep their figures through the migration and back", () => {
  const box = openDatabase(":memory:");
  migrateUp(box);
  const undo = () => {
    while (
      box
        .prepare(
          "SELECT 1 FROM core_migrations WHERE id LIKE '%_mdm_sor_library'",
        )
        .get()
    )
      migrateDown(box);
  };
  undo();
  const stamp = "'2026','t','2026','t'";
  box.exec("PRAGMA foreign_keys=OFF");
  box.exec(
    `INSERT INTO ra_cost_indexes(id,company_id,authority_id,book_code,year_label,place,index_milli,effective_from,state,created_at,created_by,updated_at,updated_by) VALUES('i','X','CPWD','B','2023','Bhopal',112000,'2026-10-01','APPROVED',${stamp})`,
  );
  box.exec(
    `INSERT INTO ra_sor_items(id,company_id,project_id,book_id,level,code,full_description,unit,rate_paise,created_at,created_by,updated_at,updated_by) VALUES('a','X','P','b',1,'1.1','Words','cum',500,${stamp})`,
  );
  const read = () => [
    Object.values(
      box
        .prepare("SELECT book_code,index_milli,state FROM ra_cost_indexes")
        .get(),
    ),
    Object.values(
      box.prepare("SELECT full_description,rate_paise FROM ra_sor_items").get(),
    ),
  ];
  const was = read();
  migrateUp(box);
  assert.deepEqual(read(), was);
  undo();
  assert.deepEqual(read(), was);
  box.close();
});
