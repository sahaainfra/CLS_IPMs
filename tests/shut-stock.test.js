import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base } from "./helpers/catchup.js";
import { advance, client, clock, messages, password, server } from "./helpers/auth.js";
import { seedShutRows } from "../seeds/demo/shut.js";
import { withShut } from "../src/server/modules/shut/index.js";
import { heldDays, layersOf } from "../src/server/modules/shut/stock.js";
import { setsOf } from "../src/server/modules/shut/sets.js";
import { optionOf } from "../src/server/modules/shut/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import { openPapers } from "../src/server/modules/shut/close.js";
import { store } from "../src/server/modules/updates/store.js";
import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
import { readFileSync } from "node:fs";
const deps = withShut({ ...base, clock }),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  nos = (n) => n * 1000,
  lake = "LVR-A",
  bridge = "NH44-B",
  picture = readFileSync(new URL("../seeds/demo/challan.png", import.meta.url));
const item = (code) => one("SELECT * FROM shut_items WHERE code=?", code).id,
  place = (code) => one("SELECT * FROM shut_places WHERE code=?", code).id,
  component = (code) => one("SELECT * FROM shut_components WHERE code=?", code).id,
  partner = (code) =>
    one("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?", code).id,
  photo = (who, projectId, purpose = "SHUT_PIECES") => ({
    purpose,
    fileId: files(deps).generatedSitePhoto(
      actor(who),
      { projectId, name: "p.png", purpose },
      picture,
      crypto.randomUUID(),
    ).id,
  });
// Answers the data of a call, or its error when it is refused.
async function login(user) {
  const jar = new Map(),
    auth = client(jar),
    grant = await auth("login", { user, password });
  if (grant.challenge)
    await auth("otp/verify", {
      challenge: grant.challenge,
      code: messages.at(-1).code,
    });
  return async (path, method = "GET", body, status = 200, key = crypto.randomUUID()) => {
    const res = await fetch(
        `http://127.0.0.1:${server.address().port}/api/v1/${path}`,
        {
          method,
          headers: {
            cookie: [...jar.values()].join("; "),
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify(body),
        },
      ),
      json = await res.json();
    assert.equal(res.status, status, method + " " + path + " " + JSON.stringify(json.error));
    return json.error ?? json.data;
  };
}
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
async function act(name, docType, docId, body = {}, status = 200) {
  const user = await as(name),
    p = await user("workflow/protocol?docType=" + docType + "&docId=" + docId);
  return user(
    "workflow/tasks/" + p.taskId + "/act",
    "POST",
    { action: "approve", comment: "", ...body },
    status,
  );
}
// Pieces of an item in a project, by state.
const now = (code, projectId = lake) =>
  Object.fromEntries(
    all(
      "SELECT state,sum(quantity_milli)/1000 AS n FROM shut_stock WHERE item_id=? AND project_id=? AND quantity_milli>0 GROUP BY state ORDER BY state",
      item(code),
      projectId,
    ).map((r) => [r.state, r.n]),
  );
// The count is always the sum of its entries, layer by layer.
function balanced() {
  const key = "project_id,item_id,place_id,coalesce(component_id,''),state,since_on";
  assert.deepEqual(
    all(`SELECT ${key},quantity_milli AS n FROM shut_stock WHERE quantity_milli>0 ORDER BY ${key}`).map(Object.values),
    all(`SELECT ${key},sum(in_milli-out_milli) AS n FROM shut_entries GROUP BY ${key} HAVING n<>0 ORDER BY ${key}`).map(Object.values),
  );
}
const post = async (name, body, status = 201, key = crypto.randomUUID()) =>
  (await as(name))("shut/moves", "POST", body, status, key);
const move = (kind, fromPlace, toPlace, lines, more = {}) => ({
  projectId: lake,
  kind,
  ...(fromPlace && { fromPlaceId: place(fromPlace) }),
  ...(toPlace && { toPlaceId: place(toPlace) }),
  lines: lines.map(([code, n, x]) => ({
    itemId: item(code),
    quantityMilli: nos(n),
    ...x,
  })),
  ...more,
});
test.before(() => advance(Date.parse("2026-12-18T06:30:00Z") - clock()));

test("the demo of Lakeview: own and rented side by side, the idle props in days", async () => {
  assert.equal(seedShutRows(db, deps.config), 0);
  const keeper = await as("naresh.p"),
    d = await keeper("shut/home?projectId=" + lake),
    { OWN, RENTED } = d.sides;
  assert.deepEqual([OWN.pieces, RENTED.pieces], [nos(4200), nos(1640)]);
  assert.deepEqual(
    Object.entries(OWN.states).map(([k, v]) => [k, v.pieces / 1000]),
    [
      ["IN_USE", 1890],
      ["READY", 2298],
      ["REPAIR", 8],
      ["CHECK", 0],
      ["SCRAP", 4],
      ["TRANSIT", 0],
    ],
  );
  // 2,400 plates of 0.72 m². Props have no area.
  assert.equal(OWN.squareMilli, 2400 * 720);
  assert.deepEqual([RENTED.states.IN_USE.pieces, RENTED.states.READY.pieces], [nos(1500), nos(140)]);
  assert.equal(d.idle.rows.length, 1);
  assert.deepEqual(
    [d.idle.rows[0].item, d.idle.rows[0].milli, d.idle.rows[0].days, d.idle.rows[0].vendor],
    ["Adjustable prop 3 m, hired", nos(140), 12, "Kurnool Equipment Hire"],
  );
  assert.deepEqual([d.idle.rows[0].ratePaise, d.idle.rows[0].idlePaise], [21000, 252000]);
  const list = await keeper("shut/items?projectId=" + lake);
  assert.deepEqual(
    list.rows.map((r) => [r.code, r.ownership, r.pieces / 1000]),
    [
      ["PROP 3M", "OWN", 1800],
      ["PLATE 600X1200", "OWN", 2400],
      ["PROP 3M KEH", "RENTED", 140],
      ["CUP-L 1.2M KEH", "RENTED", 900],
      ["CUP-V 3M KEH", "RENTED", 600],
    ],
  );
  balanced();
});

test("own and rented never mix", async () => {
  const keeper = await as("naresh.p"),
    pieces = [photo("naresh.p", lake)];
  for (const [ownership, codes] of [
    ["OWN", ["PLATE 600X1200", "PROP 3M"]],
    ["RENTED", ["CUP-L 1.2M KEH", "CUP-V 3M KEH", "PROP 3M KEH"]],
  ]) {
    const d = await keeper(`shut/stock?projectId=${lake}&ownership=${ownership}`);
    assert.deepEqual([...new Set(d.rows.map((r) => r.code))].sort(), codes);
    assert.deepEqual(Object.keys(d.totals), [ownership]);
  }
  const both = await keeper("shut/stock?projectId=" + lake);
  assert.deepEqual(Object.keys(both.totals), ["OWN", "RENTED"]);
  // One paper never brings both, and our own pieces never go to a hirer.
  await post(
    "naresh.p",
    move("RECEIVE", null, "LVR-SY", [["PLATE 600X1200", 1], ["PROP 3M KEH", 1]], {
      source: "HIRE",
      challanNo: "X-1",
      photos: pieces,
    }),
    422,
  );
  await post(
    "naresh.p",
    move("RECEIVE", null, "LVR-SY", [["PROP 3M KEH", 1]], { source: "OPENING" }),
    422,
  );
  const refused = await post(
    "naresh.p",
    move("RETURN", "LVR-SY", null, [["PROP 3M", 1, { state: "READY" }]], {
      challanNo: "X-1",
      photos: pieces,
    }),
    422,
  );
  assert.match(refused.message, /is our own/);
  // A rented piece stays on the project of its hire.
  const away = await post(
    "naresh.p",
    move("TRANSFER", "LVR-SY", null, [["PROP 3M KEH", 1, { state: "READY" }]], {
      toProjectId: bridge,
      reason: "Needed at the bridge",
    }),
    422,
  );
  assert.match(away.message, /hired for this project/);
  // The ownership of an item is fixed.
  const old = await keeper("shut/items/" + item("PLATE 600X1200"));
  const changed = await keeper("shut/items/" + old.id, "PUT", {
    projectId: lake,
    version: old.version,
    ownership: "RENTED",
    code: old.code,
    name: old.name,
    kind: old.kind,
    unit: old.unit,
    areaMilli: old.areaMilli,
    costPaise: 190000,
    boughtOn: old.boughtOn,
    lifeUses: 60,
  });
  assert.deepEqual([changed.ownership, changed.costPaise], ["OWN", 190000]);
  balanced();
});

test("movements keep the counts, a component is counted once and uses go up", async () => {
  const keeper = await as("naresh.p"),
    before = await keeper("shut/items/" + item("PLATE 600X1200")),
    areas = () => keeper(`shut/components?projectId=${lake}&placeId=${place("TB-L12")}`);
  assert.equal(before.usesMilli, nos(1030));
  const first = await areas();
  // The 30 plates of C01 went on to C04: in use once, set twice.
  assert.deepEqual(
    first.rows.map((r) => [r.code, r.pieces / 1000, r.times]),
    [["C01", 0, 1], ["C02", 30, 1], ["C03", 30, 1], ["C04", 30, 1]],
  );
  assert.deepEqual(
    [first.totals.pieces, first.totals.components, first.totals.inUse, first.totals.squareMilli],
    [nos(90), 4, 3, 90 * 720],
  );
  const key = crypto.randomUUID(),
    body = move("DESHUTTER", "TB-L12", "LVR-SY", [
      ["PLATE 600X1200", 28, { componentId: component("C02"), outcome: "READY" }],
      ["PLATE 600X1200", 2, { componentId: component("C02"), outcome: "REPAIR" }],
    ]),
    was = now("PLATE 600X1200"),
    paper = await post("naresh.p", body, 201, key),
    again = await post("naresh.p", body, 201, key);
  assert.equal(again.id, paper.id);
  assert.deepEqual(now("PLATE 600X1200"), {
    ...was,
    IN_USE: was.IN_USE - 30,
    READY: was.READY + 28,
    REPAIR: was.REPAIR + 2,
  });
  const after = await keeper("shut/items/" + item("PLATE 600X1200"));
  assert.equal(after.usesMilli, nos(1060));
  assert.equal(after.pieces, before.pieces);
  // The same pieces cannot be taken down twice.
  const none = await post("naresh.p", body, 422);
  assert.match(none.message, /only 0 nos there, Tower B, level 12/);
  // The same component twice on one paper is refused, two components are not.
  const line = ["PLATE 600X1200", 10, { componentId: component("C02") }];
  await post("naresh.p", move("ISSUE", "LVR-SY", "TB-L12", [line, line]), 422);
  const issue = await post(
    "naresh.p",
    move("ISSUE", "LVR-SY", "TB-L12", [
      line,
      ["PLATE 600X1200", 12, { componentId: component("C01") }],
    ]),
  );
  assert.equal(issue.components, 2);
  assert.deepEqual(
    (await areas()).rows.map((r) => [r.code, r.pieces / 1000, r.times, r.setMilli / 1000]),
    [["C01", 12, 2, 42], ["C02", 10, 2, 40], ["C03", 30, 1, 30], ["C04", 30, 1, 30]],
  );
  // Shift and repair keep the day since which the pieces are there.
  await post("naresh.p", move("REPAIR", "LVR-SY", null, [["PROP 3M KEH", 5]]));
  await post("naresh.p", move("REPAIRED", "LVR-SY", null, [["PROP 3M KEH", 5]]));
  const idle = (await keeper("shut/home?projectId=" + lake)).idle;
  assert.deepEqual([idle.rows.length, idle.rows[0].milli, idle.rows[0].days], [1, nos(140), 12]);
  balanced();
});

test("the date and the place: an earlier day, a late entry, a choice of another project", async () => {
  const keeper = await as("raju.k"),
    at = async (day, more = "") =>
      (await keeper(`shut/stock?projectId=${lake}&asOf=${day}${more}`)).rows
        .filter((r) => r.code === "PROP 3M KEH")
        .map((r) => [r.place, r.state, r.milli / 1000, r.days]);
  assert.deepEqual(await at("2026-10-15"), [["Lakeview shuttering yard", "READY", 140, 14]]);
  assert.deepEqual(await at("2026-12-05"), [["Tower B, slab 13", "IN_USE", 140, 11]]);
  assert.deepEqual(await at("2026-12-18"), [["Lakeview shuttering yard", "READY", 140, 12]]);
  assert.deepEqual(await at("2026-12-18", "&placeId=" + place("TB-S14")), []);
  await keeper(`shut/stock?projectId=${lake}&asOf=2026-12-19`, "GET", undefined, 422);
  // The place of Lakeview is not read with the bridge chosen.
  await keeper(`shut/stock?projectId=${bridge}&placeId=${place("LVR-SY")}`, "GET", undefined, 422);
  // On 1 Dec these props stood under slab 13: a late entry cannot take them.
  const late = await post(
    "raju.k",
    move("ISSUE", "LVR-SY", "TB-S14", [["PROP 3M KEH", 10]], { day: "2026-12-01" }),
    422,
  );
  assert.match(late.message, /only 0 nos there/);
  // Taken on 10 Dec, they are gone on the 11th as well.
  await post("raju.k", move("ISSUE", "LVR-SY", "TB-S14", [["PROP 3M KEH", 10]], { day: "2026-12-10" }));
  assert.deepEqual(await at("2026-12-11", "&placeId=" + place("LVR-SY")), [
    ["Lakeview shuttering yard", "READY", 130, 5],
  ]);
  await post("raju.k", move("ISSUE", "LVR-SY", "TB-S14", [["PROP 3M KEH", 131]], { day: "2026-12-09" }), 422);
  await post("raju.k", move("ISSUE", "LVR-SY", "TB-S14", [["PROP 3M KEH", 1]], { day: "2026-12-19" }), 422);
  await post("raju.k", move("DESHUTTER", "TB-S14", "LVR-SY", [["PROP 3M KEH", 10]]));
  // For the hire bill: 140 props on every day of the month so far.
  assert.deepEqual(
    heldDays(s, { projectId: lake, itemId: item("PROP 3M KEH"), from: "2026-12-01", to: "2026-12-18" }).map((r) => [r.milli / 1000, r.days]),
    [[140, 18]],
  );
  balanced();
});

test("damage and loss wait for approval, a refusal puts the pieces back", async () => {
  const engineer = await as("kiran.j"),
    body = move("DESHUTTER", "TB-S14", "LVR-SY", [
      ["CUP-V 3M KEH", 594, { componentId: component("S14"), outcome: "READY" }],
      ["CUP-V 3M KEH", 4, { componentId: component("S14"), outcome: "SCRAP" }],
      ["CUP-V 3M KEH", 2, { componentId: component("S14"), outcome: "LOST" }],
    ]);
  assert.match((await post("kiran.j", body, 422)).message, /Say who answers/);
  const named = {
    ...body,
    responsiblePartnerId: partner("BHC"),
    reason: "Fell from the edge",
  };
  assert.match((await post("kiran.j", named, 422)).message, /photo of the damage/);
  assert.deepEqual(now("CUP-V 3M KEH"), { IN_USE: 600 });
  const paper = await post("kiran.j", {
      ...named,
      photos: [photo("kiran.j", lake, "SHUT_DAMAGE")],
    }),
    loss = await engineer("shut/moves/" + paper.papers[0].id);
  assert.deepEqual(now("CUP-V 3M KEH"), { CHECK: 6, READY: 594 });
  // 4 at the damage rate and 2 at the loss rate of the hirer.
  assert.deepEqual(
    [loss.kind, loss.state, loss.amountPaise, loss.responsible, loss.photos.length],
    ["LOSS", "SUBMITTED", 4 * 45000 + 2 * 98000, "Bhavani Constructions", 1],
  );
  assert.deepEqual(loss.waitingWith, ["Ramesh P"]);
  await act("ramesh.p", "SHUT_LOSS", loss.id, { action: "reject", comment: "Count again" });
  assert.deepEqual(now("CUP-V 3M KEH"), { IN_USE: 6, READY: 594 });
  assert.equal((await engineer("shut/moves/" + loss.id)).state, "REJECTED");
  // Reported once more and agreed: the damaged ones stay as scrap to go back.
  const second = await post("kiran.j", {
    ...move("LOSS", "TB-S14", null, [
      ["CUP-V 3M KEH", 4, { componentId: component("S14"), state: "IN_USE", outcome: "SCRAP" }],
      ["CUP-V 3M KEH", 2, { componentId: component("S14"), state: "IN_USE", outcome: "LOST" }],
    ]),
    responsibleUserId: "CLS:harish.m",
    reason: "Counted again",
    photos: [photo("kiran.j", lake, "SHUT_DAMAGE")],
  });
  await act("ramesh.p", "SHUT_LOSS", second.id);
  await act("lakshmi.v", "SHUT_LOSS", second.id);
  assert.deepEqual(now("CUP-V 3M KEH"), { READY: 594, SCRAP: 4 });
  const alert = one(
    "SELECT final_act,module FROM ntf_approval_alerts WHERE doc_type='SHUT_LOSS' AND doc_id=?",
    second.id,
  );
  assert.deepEqual({ ...alert }, { final_act: "shut.loss.approved", module: "shut" });
  // A rented loss is the hirer's claim. Only own pieces go to Accounts here.
  assert.equal(one("SELECT count(*) AS n FROM core_posting_queue WHERE doc_id=?", second.id).n, 0);
  const demo = one("SELECT * FROM shut_moves WHERE kind='LOSS' ORDER BY reference LIMIT 1"),
    queued = one("SELECT * FROM core_posting_queue WHERE doc_id=?", demo.id);
  assert.deepEqual(
    [queued.event_name, queued.amount_paise, queued.party],
    ["shut.loss.valued", 740000, "Bhavani Constructions"],
  );
  // Back to the hirer: with challan and photo, the scrap as scrap.
  const back = move("RETURN", "LVR-SY", null, [["CUP-V 3M KEH", 594, { state: "READY" }]], { challanNo: "KEH-R-9" });
  assert.match((await post("kiran.j", back, 422)).message, /photo of the pieces/);
  await post("kiran.j", { ...back, photos: [photo("kiran.j", lake)] });
  assert.deepEqual(now("CUP-V 3M KEH"), { SCRAP: 4 });
  balanced();
});

test("a transfer between two projects: both managers, the road and the count at arrival", async () => {
  const keeper = await as("naresh.p"),
    bridgeKeeper = await as("yadagiri.m"),
    sent = await post(
      "naresh.p",
      move("TRANSFER", "LVR-SY", null, [["PROP 3M", 60, { state: "READY" }]], {
        toProjectId: bridge,
        reason: "Pier P7 needs props",
      }),
    ),
    was = now("PROP 3M"),
    there = now("PROP 3M", bridge);
  assert.deepEqual([sent.state, sent.amountPaise, sent.waitingWith], ["SUBMITTED", 60 * 115000, ["Ramesh P"]]);
  await keeper(`shut/moves/${sent.id}/dispatch`, "POST", {}, 409);
  await act("ramesh.p", "SHUT_TRANSFER", sent.id);
  // The receiving manager is the one of the bridge.
  assert.deepEqual((await bridgeKeeper("shut/moves/" + sent.id)).waitingWith, ["Venkat S"]);
  await act("venkat.s", "SHUT_TRANSFER", sent.id);
  await act("lakshmi.v", "SHUT_TRANSFER", sent.id);
  const ready = await keeper("shut/moves/" + sent.id);
  assert.deepEqual([ready.state, ready.canDispatch, ready.canReceive], ["APPROVED", true, false]);
  if (ready.eway.needed)
    await keeper(`shut/moves/${sent.id}/dispatch`, "POST", {}, 422);
  await bridgeKeeper(`shut/moves/${sent.id}/dispatch`, "POST", { ewayNo: "123456789012" }, 403);
  await keeper(`shut/moves/${sent.id}/dispatch`, "POST", { ewayNo: "123456789012", vehicleNo: "TS 09 AB 1234" });
  assert.equal(now("PROP 3M").READY, was.READY - 60);
  assert.equal(now("PROP 3M", bridge).TRANSIT, 60);
  assert.deepEqual(openPapers(s, bridge, "2026-12"), [sent.reference + " · On the road"]);
  const arrived = await bridgeKeeper("shut/moves/" + sent.id),
    [line] = arrived.lines,
    count = (parts, more = {}) => ({ lines: [{ lineId: line.id, ...parts }], ...more });
  assert.deepEqual([arrived.canReceive, line.openMilli], [true, nos(60)]);
  const short = await bridgeKeeper(`shut/moves/${sent.id}/receive`, "POST", count({ READY: nos(50) }), 422);
  assert.match(short.message, /60 nos are on the road/);
  await keeper(`shut/moves/${sent.id}/receive`, "POST", count({ READY: nos(60) }), 403);
  const got = await bridgeKeeper(
    `shut/moves/${sent.id}/receive`,
    "POST",
    count({ READY: nos(55), REPAIR: nos(2), LOST: nos(3) }, {
      responsibleUserId: "CLS:yadagiri.m",
      reason: "Three were not on the lorry",
      photos: [photo("yadagiri.m", bridge)],
    }),
  );
  assert.deepEqual([got.state, got.photos.length], ["RECEIVED", 1]);
  // The photos of the other site stay with that site.
  assert.equal((await keeper("shut/moves/" + sent.id)).photos.length, 0);
  assert.deepEqual(now("PROP 3M", bridge), {
    CHECK: 3,
    READY: there.READY + 55,
    REPAIR: 2,
  });
  // Found after all: the paper is on the road again with three props.
  await act("venkat.s", "SHUT_LOSS", got.papers[0].id, { action: "reject", comment: "They came later" });
  const reopened = await bridgeKeeper("shut/moves/" + sent.id);
  assert.deepEqual([reopened.state, reopened.lines[0].openMilli], ["DISPATCHED", nos(3)]);
  await bridgeKeeper(`shut/moves/${sent.id}/receive`, "POST", count({ READY: nos(3) }));
  assert.deepEqual(now("PROP 3M", bridge), { READY: there.READY + 58, REPAIR: 2 });
  assert.equal(
    one("SELECT amount_paise AS n FROM core_posting_queue WHERE doc_id=? AND event_name='shut.transfer.dispatched'", sent.id).n,
    60 * 115000,
  );
  balanced();
});

test("pieces from ordinary stock leave the store", async () => {
  const keeper = await as("naresh.p"),
    start = await keeper("shut/moves/start?projectId=" + lake),
    shop = start.stores.find((x) => x.items.some((i) => i.name === "Shuttering plywood 12 mm")),
    ply = shop.items.find((i) => i.name === "Shuttering plywood 12 mm"),
    made = await keeper(
      "shut/items",
      "POST",
      {
        projectId: lake,
        ownership: "OWN",
        code: "PLY 12",
        name: "Plywood sheet 12 mm",
        kind: "OTHER",
        unit: "NOS",
        areaMilli: 2977,
        costPaise: 210000,
      },
      201,
    ),
    body = (n) => ({
      ...move("RECEIVE", null, "LVR-SY", [["PLY 12", n, { stockItemId: ply.id }]]),
      source: "STORES",
      storeId: shop.id,
    }),
    left = () =>
      one("SELECT quantity_milli AS n FROM inv_stock WHERE store_id=? AND item_id=?", shop.id, ply.id).n;
  assert.match((await post("naresh.p", body(ply.milli / 1000 + 1), 422)).message, /is free/);
  assert.equal(left(), ply.milli);
  const paper = await post("naresh.p", body(2));
  assert.equal(left(), ply.milli - 2000);
  assert.deepEqual(now("PLY 12"), { READY: 2 });
  assert.ok(paper.amountPaise > 0);
  assert.equal(
    one("SELECT amount_paise AS n FROM core_posting_queue WHERE doc_id=? AND event_name='shut.pieces.taken'", paper.id).n,
    paper.amountPaise,
  );
  assert.equal(made.usesMilli, 0);
  balanced();
});

test("a changed drawing stops the issue, a missing one is shown", async () => {
  const engineer = await as("kiran.j"),
    id = component("C03"),
    old = one("SELECT * FROM shut_components WHERE id=?", id),
    start = await engineer("shut/places/start?projectId=" + lake),
    revisionA = one(
      "SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-208' AND r.revision='A'",
    ).id;
  assert.ok(!start.drawings.some((d) => d.revisionId === revisionA));
  const change = {
    version: old.version,
    placeId: old.place_id,
    wbsCode: old.wbs_code,
    code: old.code,
    name: old.name,
    revisionId: revisionA,
  };
  assert.match(
    (await engineer("shut/components/" + id, "PUT", change, 422)).message,
    /Rev A is superseded by Rev B/,
  );
  // The revision of a component is overtaken by a newer one.
  db.prepare("UPDATE shut_components SET revision_id=? WHERE id=?").run(revisionA, id);
  const issue = move("ISSUE", "LVR-SY", "TB-L12", [["PLATE 600X1200", 5, { componentId: id }]]),
    was = now("PLATE 600X1200");
  assert.match((await post("kiran.j", issue, 422)).message, /superseded/);
  assert.deepEqual(now("PLATE 600X1200"), was);
  assert.equal(
    one("SELECT count(*) AS n FROM engg_drawing_uses WHERE source_type='SHUT_MOVE' AND result='REFUSED'").n,
    1,
  );
  // The Storekeeper does not open drawings, and still learns that it is old.
  const keeper = await as("naresh.p"),
    row = (await keeper("shut/components?projectId=" + lake)).rows.find((r) => r.id === id);
  assert.deepEqual([row.drawing, row.drawingOk], [null, false]);
  const kept = await keeper("shut/components/" + id, "PUT", { ...change, revisionId: undefined, name: "Column C03, west" });
  assert.equal(kept.name, "Column C03, west");
  assert.equal(one("SELECT revision_id AS r FROM shut_components WHERE id=?", id).r, revisionA);
  const bare = await engineer("shut/components", "POST", {
      projectId: lake,
      placeId: old.place_id,
      wbsCode: old.wbs_code,
      code: "C05",
      name: "Column C05",
      elementKey: "ifc-2Xk",
    }, 201);
  assert.equal(bare.drawingWord, "No drawing linked");
  await engineer("shut/components", "POST", { projectId: lake, placeId: old.place_id, wbsCode: old.wbs_code, code: "C05", name: "Again" }, 409);
  await engineer("shut/components", "POST", { projectId: lake, placeId: old.place_id, wbsCode: old.wbs_code, code: "C06", name: "Same element", elementKey: "ifc-2Xk" }, 409);
  db.prepare("UPDATE shut_components SET revision_id=? WHERE id=?").run(old.revision_id, id);
});

test("formwork sets: own, hired and total, whole sets and shared items", async () => {
  const keeper = await as("naresh.p"),
    { rows } = await keeper("shut/sets?projectId=" + lake),
    [a, b] = rows;
  assert.deepEqual(
    [a.code, a.ownMilli / 1000, a.rentedMilli / 1000, a.totalMilli / 1000],
    ["SHT-SLAB-A", 1800, 1500, 3300],
  );
  assert.deepEqual([b.code, b.whole], ["SHT-SLAB-B", 1]);
  assert.deepEqual(b.lines[0].sharedWith, ["SHT-SLAB-A"]);
  // The verticals went back to the hirer: set A is no longer whole.
  assert.deepEqual([a.whole, a.short], [0, 1]);
  assert.deepEqual(setsOf(s, lake).map((x) => [x.code, x.whole]), [["SHT-SLAB-A", 0], ["SHT-SLAB-B", 1]]);
  const lines = [{ itemId: item("PROP 3M"), quantityMilli: nos(12) }],
    made = await keeper("shut/sets", "POST", { projectId: lake, code: "SHT-COL", name: "Column set", lines }, 201);
  await keeper("shut/sets", "POST", { projectId: lake, code: "sht-col", name: "Again", lines }, 409);
  await keeper("shut/sets", "POST", { projectId: lake, code: "SHT-X", name: "X", lines: [...lines, ...lines] }, 422);
  await keeper("shut/sets", "POST", { projectId: lake, code: "SHT-X", name: "X", lines: [{ itemId: item("PROP 3M"), quantityMilli: 1500 }] }, 422);
  const next = await keeper("shut/sets/" + made.id, "PUT", { version: made.version, code: "SHT-COL", name: "Column set", lines: [{ itemId: item("PLATE 600X1200"), quantityMilli: nos(16) }] });
  assert.deepEqual(next.lines.map((l) => [l.code, l.milli / 1000]), [["PLATE 600X1200", 16]]);
  await keeper("shut/sets/" + made.id, "PUT", { version: made.version, state: "CLOSED" }, 409);
});

test("rights, the other project and the switches", async () => {
  const bridgeKeeper = await as("yadagiri.m"),
    planner = await as("anitha.r"),
    keeper = await as("naresh.p"),
    paper = one("SELECT id FROM shut_moves WHERE project_id=? AND kind='ISSUE' LIMIT 1", lake).id;
  // A series is owned by a right that ends in "create": the same people.
  assert.deepEqual(baseline["shut.move.create"], baseline["shut.move"]);
  for (const path of [
    "shut/home?projectId=" + lake,
    "shut/stock?projectId=" + lake,
    "shut/items?projectId=" + lake,
    "shut/moves?projectId=" + lake,
    "shut/reports/stock?format=xlsx&projectId=" + lake,
  ])
    await bridgeKeeper(path, "GET", undefined, 403);
  await bridgeKeeper("shut/moves/" + paper, "GET", undefined, 404);
  await bridgeKeeper("shut/items/" + item("CUP-V 3M KEH"), "GET", undefined, 404);
  await bridgeKeeper("shut/sets/" + one("SELECT id FROM shut_sets LIMIT 1").id, "GET", undefined, 404);
  // The company's plates show at the bridge with the count of the bridge.
  assert.equal((await bridgeKeeper("shut/items/" + item("PLATE 600X1200"))).pieces, nos(480));
  await bridgeKeeper("shut/moves", "POST", move("ISSUE", "LVR-SY", "TB-L12", [["PLATE 600X1200", 1]]), 403);
  await bridgeKeeper("shut/moves", "POST", { ...move("ISSUE", "LVR-SY", "TB-L12", [["PLATE 600X1200", 1]]), projectId: bridge }, 422);
  // Planning reads and does not write.
  await planner("shut/home?projectId=" + lake);
  await planner("shut/moves", "POST", move("ISSUE", "LVR-SY", "TB-L12", [["PLATE 600X1200", 1]]), 403);
  await planner("shut/items", "POST", { projectId: lake }, 403);
  await keeper("shut/settings", "PUT", { key: "shut.opt.enabled", projectId: lake, value: false, reason: "Not needed" }, 403);
  const engineer = await as("kiran.j");
  await engineer("shut/items", "POST", { projectId: lake }, 403);
  // A page size that is no number, or too large, is refused.
  for (const size of ["x", "-1", "501"])
    await keeper(`shut/items?projectId=${lake}&size=${size}`, "GET", undefined, 422);
  // Someone without the right of the module sees nothing of it.
  const pay = await as("swathi.g");
  await pay("shut/home", "GET", undefined, 403);
  // The switches of the module.
  const pm = await as("ramesh.p"),
    set = (key, value, reason = "Trial for this test") =>
      pm("shut/settings", "PUT", { key, projectId: lake, value, reason });
  await pm("shut/settings", "PUT", { key: "shut.opt.enabled", value: false, reason: "Whole company" }, 403);
  await set("shut.opt.enabled", false);
  assert.match((await post("naresh.p", move("ISSUE", "LVR-SY", "TB-L12", [["PLATE 600X1200", 1]]), 409)).message, /switched off/);
  await set("shut.opt.enabled", null);
  assert.equal(optionOf(s, lake, "shut.opt.enabled"), true);
  await set("shut.opt.uses_count", false);
  const uses = (await keeper("shut/items/" + item("PLATE 600X1200"))).usesMilli;
  await post("naresh.p", move("DESHUTTER", "TB-L12", "LVR-SY", [["PLATE 600X1200", 1, { componentId: component("C04") }]]));
  assert.equal((await keeper("shut/items/" + item("PLATE 600X1200"))).usesMilli, uses);
  await set("shut.opt.uses_count", null);
  balanced();
});

test("the money shows only with the right of the Stores ledger", async () => {
  // The Construction Manager runs the site and does not read the ledger.
  const manager = await as("ramya.d"),
    d = await manager("shut/home?projectId=" + lake),
    list = await manager("shut/items?projectId=" + lake);
  assert.equal(d.idle.dayPaise, null);
  assert.ok(d.idle.rows.every((r) => !("ratePaise" in r)));
  assert.ok(list.rows.every((r) => !("ratePaise" in r) && !("costPaise" in r)));
  const paper = await manager("shut/moves/" + one("SELECT id FROM shut_moves WHERE kind='LOSS' LIMIT 1").id);
  assert.ok(!("amountPaise" in paper) && !("valuePaise" in paper.lines[0]));
});

test("every list as Excel and PDF, written in the download log once", async () => {
  await as("naresh.p");
  const { reportFile, shutReport } = await import("../src/server/modules/shut/reports.js"),
    { shutReports } = await import("../src/shared/shuttering.js"),
    who = actor("naresh.p"),
    ask = (key, format, more = {}) =>
      reportFile({ ...deps, clock }, { actor: who, params: { key }, query: { projectId: lake, format, ...more } });
  for (const { key } of shutReports) {
    const data = shutReport(deps, who, key, { projectId: lake });
    assert.ok(data.rows.length || key === "idle", key);
    const sheet = await ask(key, "xlsx"),
      pdf = await ask(key, "pdf");
    assert.ok(sheet.bytes.length > 1000 && pdf.bytes.length > 1000);
    assert.equal(pdf.faults.length, 0, key + JSON.stringify(pdf.faults));
  }
  const stock = shutReport(deps, who, "stock", { projectId: lake, ownership: "RENTED" }),
    page = await (await as("naresh.p"))(`shut/stock?projectId=${lake}&ownership=RENTED`);
  assert.equal(stock.rows.length, page.rows.length);
  await ask("moves", "xlsx", { kind: "ISSUE", from: "2026-12-01" });
  assert.ok(one("SELECT count(*) AS n FROM core_report_signoffs WHERE report_key LIKE 'inv-shut-%'").n >= 13);
});

test("the steps in the program and in the database are the same", () => {
  for (const chain of ["SHUT_TRANSFER", "SHUT_LOSS"])
    assert.deepEqual(
      JSON.parse(one("SELECT steps FROM wf_definitions WHERE chain=? AND active=1", chain).steps),
      chains[chain],
    );
  assert.equal(layersOf(s, ["NO-SUCH"]).length, 0);
});
