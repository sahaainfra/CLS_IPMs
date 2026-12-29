import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock, server } from "./helpers/auth.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { checkDrawingRefs } from "../src/server/modules/engg/drawingRefs.js";
import { recordStage } from "../src/server/modules/engg/submittals.js";
import { recordResponse } from "../src/server/modules/engg/transmittals.js";
import { bandOf } from "../src/server/modules/engg/register.js";
import { files } from "../src/server/modules/core/files/service.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { banded } from "../src/server/platform/files/band.js";
import { store } from "../src/server/modules/updates/store.js";
const deps = withEngg({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  rev = (number, revision) =>
    one(
      "SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?",
      number,
      revision,
    ),
  act = (who, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: "ENGG_DRAWING_IFC", docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  };
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const list = async (who, query = "") => (await as(who))("engg/drawings?" + query),
  site = async (who, query = "") => (await as(who))("engg/site-drawings?" + query),
  numbers = (d) => d.rows.map((r) => r.number),
  refused = async (who, path, status, method = "GET", body = undefined) =>
    void (await (await as(who))(path, method, body, status));
// A drawing file of one page, uploaded by its maker.
const paper = (who, projectId) =>
  files(deps).generatedPdf(
    actor(who),
    { projectId, name: "sheet.pdf", purpose: "OTHER" },
    Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] >>\nendobj\ntrailer\n<< /Size 4 /Root 1 0 R >>\n%%EOF\n",
    ),
    key(),
  ).id;
const height = async (bytes) => (await PDFDocument.load(bytes)).getPage(0).getHeight();
test.before(() => advance(Date.parse("2026-12-18T06:30:00Z") - clock()));

test("the register says the word of every drawing, and counts each chip", async () => {
  const lake = await list("arvind.s", "projectId=LVR-A"),
    bridge = await list("arvind.s", "projectId=NH44-B");
  assert.deepEqual(lake.counts, { ALL: 6, IN_USE: 5, WAITING: 1, WITH_CLIENT: 1, NOT_USABLE: 1, SUPERSEDED: 3 });
  assert.deepEqual(bridge.counts, { ALL: 6, IN_USE: 4, WAITING: 0, WITH_CLIENT: 1, NOT_USABLE: 2, SUPERSEDED: 2 });
  const words = Object.fromEntries(
    [...lake.rows, ...bridge.rows].map((r) => [
      r.number,
      [r.current.revision, r.word, r.next && r.next.revision + " " + r.next.word + " " + r.next.waitingWith],
    ]),
  );
  assert.deepEqual(words["LVR-STR-TB-112"], ["C", "In use", null]);
  assert.deepEqual(words["LVR-STR-TB-305"], ["B", "In use", "C Waiting for approval Arvind S"]);
  assert.deepEqual(words["LVR-ARC-TB-401"], ["A", "With client", null]);
  assert.deepEqual(words["NH44-STR-PS-04"], ["2", "In use", null]);
  assert.deepEqual(words["NH44-STR-GR-11"], ["0", "With client", null]);
  assert.deepEqual(words["NH44-STR-AB-01"], ["0", "Not usable", null]);
  assert.deepEqual(bridge.rows.find((r) => r.number === "NH44-STR-PS-04").copies, { acknowledged: 2, total: 3 });
  // Every chip lists what it counts.
  for (const [status, n] of Object.entries(lake.counts).filter(([k]) => k !== "ALL"))
    assert.equal((await list("arvind.s", "projectId=LVR-A&status=" + status)).rows.length, n, status);
  assert.deepEqual(numbers(await list("arvind.s", "projectId=LVR-A&status=WAITING")), ["LVR-STR-TB-305"]);
});
test("filters, pages and the rights of the list", async () => {
  assert.deepEqual(numbers(await list("arvind.s", "wbs=NH44-B.03.002")), ["NH44-STR-PC-07", "NH44-STR-PC-08", "NH44-STR-PL-03"]);
  // A code covers the codes under it, and is no part of another number.
  assert.equal((await list("arvind.s", "wbs=NH44-B.03")).rows.length, 3);
  assert.equal((await list("arvind.s", "wbs=NH44-B.0")).rows.length, 0);
  assert.deepEqual(numbers(await list("arvind.s", "discipline=MEP")), ["LVR-MEP-TB-610"]);
  assert.deepEqual(numbers(await list("arvind.s", "q=launching")), ["NH44-STR-GR-11"]);
  assert.deepEqual((await list("arvind.s", "q=" + encodeURIComponent("100%"))).rows, []);
  assert.equal((await list("arvind.s", "usable=true")).rows.length, 9);
  assert.equal((await list("arvind.s", "usable=false")).rows.length, 3);
  const second = await list("arvind.s", "size=5&page=3");
  assert.deepEqual([second.rows.length, second.page], [2, { page: 3, size: 5, total: 12 }]);
  assert.equal((await list("arvind.s", "sort=issued")).rows[0].number, "NH44-STR-PS-04");
  for (const wrong of ["status=NOW", "discipline=XYZ", "size=1000", "page=0", "sort=title", "usable=yes"])
    await refused("arvind.s", "engg/drawings?" + wrong, 422);
  // Without the right, and for a project of somebody else.
  await refused("naveen.k", "engg/drawings", 403);
  await refused("naveen.k", "engg/site-drawings", 403);
  await refused("gopal.k", "engg/drawings?projectId=LVR-A", 403);
  await refused("gopal.k", "engg/drawings/LVR-STR-TB-112", 403);
  await refused("gopal.k", "engg/revisions/" + rev("LVR-STR-TB-112", "C").id + "/file", 403);
  await refused("gopal.k", "engg/elements?projectId=LVR-A", 403);
  await refused("arvind.s", "engg/drawings/NO-SUCH-1", 404);
  assert.deepEqual(numbers(await list("gopal.k")), ["NH44-STR-PC-07", "NH44-STR-PC-08", "NH44-STR-PL-03", "NH44-STR-PS-04"]);
});
test("one drawing: Rev B is superseded, and its file opens only with the band", async () => {
  const kiran = await as("kiran.j"),
    d = await kiran("engg/drawings/LVR-STR-TB-112"),
    [c, b] = d.revisions;
  assert.deepEqual([c.revision, c.word, c.superseded], ["C", "In use", null]);
  assert.deepEqual([b.revision, b.word, b.superseded.by, b.superseded.at.slice(0, 10)], ["B", "Superseded", "C", "2026-12-02"]);
  assert.deepEqual([d.size, d.originator, d.currentId], ["A1", "Sai Structural Consultants", c.id]);
  assert.deepEqual(d.copies.map((x) => [x.name, x.role, x.word]), [["Bhavani Constructions", null, "Acknowledged"], ["Kiran J", "Site Engineer", "Acknowledged"]]);
  // The old link still opens the drawing, and says which revision it was for.
  const old = await kiran("engg/drawings/" + b.id);
  assert.deepEqual([old.id, old.asked, old.currentId], [d.id, b.id, c.id]);
  const seen = await kiran(c.fileUrl.slice(8)),
    banned = await kiran(b.fileUrl.slice(8));
  assert.equal(await height(seen), 595);
  assert.ok((await height(banned)) > 610);
  // The file service gives the same band under its own address.
  const { downloadUrl } = files(deps).get(actor("kiran.j"), rev("LVR-STR-TB-112", "B").file_id),
    raw = files(deps).download(actor("kiran.j"), rev("LVR-STR-TB-112", "B").file_id, Object.fromEntries(new URL(downloadUrl, "http://erp").searchParams));
  assert.equal(raw.band, "SUPERSEDED, DO NOT USE · replaced by Rev C on 2 Dec 2026");
  const meta = await kiran("core/record-files?entityType=engg_drawing_revisions&entityId=" + b.id);
  assert.ok((await height(await kiran(meta[0].downloadUrl.slice(8)))) > 610);
  // The same file on another record, found first, does not take the band away.
  const link = one("SELECT * FROM core_record_files WHERE entity_id=? AND deleted_at IS NULL", b.id),
    put = (row) => db.prepare(`INSERT INTO core_record_files(${Object.keys(row).join()}) VALUES(${Object.keys(row).map(() => "?").join()})`).run(...Object.values(row));
  db.prepare("DELETE FROM core_record_files WHERE id=?").run(link.id);
  put({ ...link, id: "elsewhere", entity_id: c.id, ...("request_key" in link && { request_key: "elsewhere" }) });
  put(link);
  assert.equal(files(deps).download(actor("kiran.j"), link.file_id, Object.fromEntries(new URL(downloadUrl, "http://erp").searchParams)).band, undefined);
  assert.ok((await height(await kiran(b.fileUrl.slice(8)))) > 610);
  assert.ok((await height(await kiran("engg/drawing-refs/" + b.id + "/file"))) > 610);
  db.exec("DELETE FROM core_record_files WHERE id='elsewhere'");
  const pair = await kiran("engg/drawings/compare?from=" + c.id + "&to=" + b.id);
  assert.deepEqual([pair.from.revision, pair.to.revision, pair.changed], ["B", "C", ["issuedAt", "word"]]);
  await refused("kiran.j", "engg/drawings/compare?from=" + c.id + "&to=" + c.id, 422);
  await refused("kiran.j", "engg/drawings/compare?from=" + c.id + "&to=" + rev("LVR-STR-TB-208", "B").id, 422);
});
test("a picture gets the band, and a file that cannot carry it is not given out", async () => {
  const words = "SUPERSEDED, DO NOT USE · replaced by Rev C on 2 Dec 2026",
    png = await sharp({ create: { width: 600, height: 400, channels: 3, background: "#ffffff" } }).png().toBuffer(),
    out = await banded({ bytes: png, mime: "image/png", name: "plan.png" }, words),
    { height: high } = await sharp(out.bytes).metadata();
  assert.deepEqual([out.mime, out.name, high], ["image/jpeg", "plan.jpg", 418]);
  const { data } = await sharp(out.bytes).extract({ left: 2, top: 2, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 150 && data[1] < 60);
  await assert.rejects(banded({ bytes: Buffer.from("%PDF-1.4 broken"), mime: "application/pdf", name: "x.pdf" }, words), { status: 409 });
  assert.match(bandOf({ s }, { state: "WITHDRAWN", withdrawn_at: "2026-12-05T06:30:00Z" }), /^WITHDRAWN, DO NOT USE · 5 Dec 2026$/);
});
test("the drawings of the site are only those in use", async () => {
  assert.deepEqual(
    (await site("raju.b", "projectId=LVR-A")).rows.map((r) => r.number + " " + r.revision),
    ["LVR-MEP-TB-610 B", "LVR-STR-CH-101 0", "LVR-STR-TB-112 C", "LVR-STR-TB-208 B", "LVR-STR-TB-305 B"],
  );
  const bridge = await site("mahender.g");
  assert.deepEqual(numbers(bridge), ["NH44-STR-PC-07", "NH44-STR-PC-08", "NH44-STR-PL-03", "NH44-STR-PS-04"]);
  // Pile cap P8 is released for its own work only.
  assert.deepEqual(bridge.rows.map((r) => r.releasedTo), [null, ["NH44-B.03.002"], null, null]);
  assert.deepEqual(numbers(await site("mahender.g", "wbs=NH44-B.04.001")), ["NH44-STR-PS-04"]);
  assert.deepEqual(numbers(await site("raju.b", "location=" + encodeURIComponent("Clubhouse foundations"))), ["LVR-STR-CH-101"]);
  assert.deepEqual(numbers(await site("raju.b", "activity=LVR-A.04.002-TB-S13")), ["LVR-STR-TB-112"]);
  assert.deepEqual(numbers(await site("raju.b", "q=lift core")), ["LVR-STR-TB-305"]);
  await refused("raju.b", "engg/site-drawings?projectId=NH44-B", 403);
  // The site office copy is late, and only its holder acknowledges it.
  const { copy } = bridge.rows.at(-1);
  assert.deepEqual([copy.word, copy.canAcknowledge], ["Late", true]);
  await refused("gopal.k", "engg/copies/" + copy.id + "/acknowledge", 403, "POST", {});
  const holder = await as("mahender.g"),
    first = await holder("engg/copies/" + copy.id + "/acknowledge", "POST", { device: "PHONE" }, 200, "ack-1");
  assert.deepEqual(await holder("engg/copies/" + copy.id + "/acknowledge", "POST", { device: "PHONE" }, 200, "ack-1"), first);
  await refused("mahender.g", "engg/copies/" + copy.id + "/acknowledge", 409, "POST", {});
  assert.equal((await site("mahender.g")).rows.at(-1).copy.word, "Acknowledged");
  assert.deepEqual((await list("arvind.s", "q=PS-04")).rows[0].copies, { acknowledged: 3, total: 3 });
});
test("on NH-44 the client and the design submittal come before the approval", async () => {
  const id = rev("NH44-STR-GR-11", "0").id,
    maker = await as("swathi.k"),
    path = "engg/drawings/" + id,
    stop = async () => (await maker(path)).revisions[0].stop,
    submit = (status) => maker("engg/revisions/" + id + "/submit", "POST", {}, status);
  assert.equal(await stop(), "Waiting for the client's approval: transmittal TRN-0033");
  await submit(422);
  recordResponse(deps, {
    actor: actor("swathi.k"),
    params: { id: one("SELECT id FROM engg_transmittals WHERE reference='TRN-0033'").id },
    body: { revisionId: id, code: "A", on: "2026-12-18" },
  });
  assert.equal(await stop(), "DSP-0016 is not approved yet. With client: Authority's Engineer, since 5 Dec 2026");
  await submit(422);
  recordStage(deps, {
    actor: actor("swathi.k"),
    params: { id: one("SELECT id FROM engg_design_submittals WHERE reference='DSP-0016'").id },
    body: { stage: "CLIENT_APPROVED", on: "2026-12-18", responseCode: "A" },
  });
  assert.equal(await stop(), null);
  await refused("gopal.k", "engg/revisions/" + id + "/submit", 403, "POST", {});
  await submit(200);
  assert.equal((await maker(path)).revisions[0].word, "Waiting for approval");
});
test("an approved revision is not at the site until its Project Manager releases it", async () => {
  const { id, drawing_id } = rev("NH44-STR-GR-11", "0"),
    girders = "NH44-B.05.003",
    source = { module: "engg", docType: "ENGG_DRAWING_CHECK" },
    use = () => checkDrawingRefs({ deps, actor: actor("gopal.k"), projectId: "NH44-B", refs: [{ revisionId: id }], source });
  act("arvind.s", id);
  act("venkat.s", id);
  const page = await (await as("arvind.s"))("engg/drawings/" + drawing_id);
  assert.equal(page.revisions[0].word, "Approved, waiting for release");
  // The engineer: not in the list, not by its address, not its file, not for use.
  assert.ok(!numbers(await list("gopal.k")).includes("NH44-STR-GR-11"));
  assert.ok(!numbers(await site("gopal.k")).includes("NH44-STR-GR-11"));
  await refused("gopal.k", "engg/drawings/" + drawing_id, 404);
  await refused("gopal.k", "engg/drawings/" + id, 404);
  await refused("gopal.k", "engg/revisions/" + id + "/file", 404);
  await refused("gopal.k", "core/files/" + rev("NH44-STR-GR-11", "0").file_id, 403);
  assert.throws(use, /not released to the site/);
  const release = (who, body, status) =>
    as(who).then((x) => x("engg/revisions/" + id + "/release", "POST", body, status, key()));
  for (const who of ["gopal.k", "arvind.s", "swathi.k", "mahesh.r", "ramesh.p"]) await release(who, { scope: "PROJECT" }, 403);
  await release("venkat.s", { scope: "ALL" }, 422);
  await release("venkat.s", { scope: "WBS", wbsCodes: [] }, 422);
  await release("venkat.s", { scope: "WBS", wbsCodes: ["LVR-A.04.002"] }, 422);
  await release("venkat.s", { scope: "WBS", wbsCodes: [girders], note: "Launching gang only" }, 200);
  const at = await site("gopal.k", "wbs=" + girders);
  assert.deepEqual(at.rows.map((r) => [r.number, r.releasedTo]), [["NH44-STR-GR-11", [girders]]]);
  assert.ok(!numbers(await site("gopal.k", "wbs=NH44-B.04.001")).includes("NH44-STR-GR-11"));
  assert.equal(use()[0].drawingNo, "NH44-STR-GR-11");
  const kept = (await (await as("gopal.k"))("engg/drawings/" + id)).revisions[0].releases;
  assert.deepEqual(kept.map((x) => [x.by, x.scope, x.wbsCodes, x.note, x.at.slice(0, 10)]), [["Venkat S", "WBS", [girders], "Launching gang only", "2026-12-18"]]);
  // Later for everybody, and no third time.
  await release("venkat.s", { scope: "PROJECT" }, 200);
  await release("venkat.s", { scope: "PROJECT" }, 409);
  assert.equal((await site("gopal.k", "wbs=" + girders)).rows[0].releasedTo, null);
});
test("Rev C replaces Rev B at the release, not before, and closes what waited for it", async () => {
  const c = rev("LVR-STR-TB-305", "C"),
    b = rev("LVR-STR-TB-305", "B"),
    waits = () => one("SELECT state FROM plan_constraints WHERE title='Lift shaft core wall drawing Rev C'").state,
    kiran = await as("kiran.j"),
    seen = async () => {
      const d = await kiran("engg/drawings/" + c.drawing_id);
      return [d.notice, d.revisions.map((r) => r.revision + " " + r.word)];
    };
  assert.deepEqual(await seen(), [null, ["B In use"]]);
  act("arvind.s", c.id);
  act("ramesh.p", c.id);
  assert.deepEqual(await seen(), ["A newer revision is approved and waiting for the PM's release", ["B In use"]]);
  assert.ok(!JSON.stringify(await kiran("engg/drawings/" + c.drawing_id)).includes(c.id));
  assert.deepEqual([waits(), rev("LVR-STR-TB-305", "B").superseded_at], ["OPEN", null]);
  await (await as("ramesh.p"))("engg/revisions/" + c.id + "/release", "POST", { scope: "PROJECT" });
  assert.deepEqual(await seen(), [null, ["C In use", "B Superseded"]]);
  assert.equal(waits(), "CLOSED");
  assert.equal(rev("LVR-STR-TB-305", "B").superseded_by_id, c.id);
  // The link from before the release: Rev B is history, Rev C is in use.
  const old = await kiran("engg/drawings/" + b.id);
  assert.deepEqual([old.asked, old.currentId], [b.id, c.id]);
  assert.ok((await height(await kiran("engg/revisions/" + b.id + "/file"))) > 610);
  // The reader of the picked drawings (ERP-084) puts the same band on it.
  assert.ok((await height(await kiran("engg/drawing-refs/" + b.id + "/file"))) > 610);
  const rows = (await site("kiran.j")).rows.filter((r) => r.number === "LVR-STR-TB-305");
  assert.deepEqual(rows.map((r) => r.revision), ["C"]);
  await refused("ramesh.p", "engg/revisions/" + b.id + "/release", 409, "POST", { scope: "PROJECT" });
});
test("a new drawing goes its whole way through the pages, and replaces copies and elements", async () => {
  const maker = await as("swathi.k"),
    post = (path, body, status = 201, k = key()) => maker("engg/" + path, "POST", body, status, k),
    body = { projectId: "LVR-A", number: "LVR-STR-TB-500", title: "Tower B stair flights", discipline: "STR", size: "A1", links: [{ kind: "WBS", code: "LVR-A.04.002" }] },
    drawing = await post("drawings", body, 201, "new-500");
  assert.deepEqual(await post("drawings", body, 201, "new-500"), drawing);
  await post("drawings", body, 409);
  await post("drawings", { ...body, number: "A B" }, 422);
  await post("drawings", { ...body, number: "LVR-1", links: [{ kind: "WBS", code: "LVR-A.99" }] }, 422);
  await refused("kiran.j", "engg/drawings", 403, "POST", body);
  // A person of the site does not know it yet.
  await refused("kiran.j", "engg/drawings/" + drawing.id, 404);
  assert.equal((await maker("engg/drawings/" + drawing.id)).revisions.length, 0);
  const add = (revision, more = {}) =>
      post("revisions", { drawingId: drawing.id, revision, statusCode: "IFR", receivedOn: "2026-12-18", ...more }).then((x) => x.id),
    first = await add("A");
  assert.equal((await maker("engg/drawings/" + drawing.id)).revisions[0].stop, "Add this first: File of the drawing");
  await post("revisions/" + first + "/submit", {}, 422);
  await post("revisions/" + first + "/file", { fileId: paper("swathi.k", "LVR-A") }, 200);
  await post("revisions/" + first + "/file", { fileId: paper("swathi.k", "NH44-B") }, 403);
  const elements = (id, list, status = 201) => post("revisions/" + id + "/elements", list, status),
    two = { elements: [{ code: "st-1", name: "Flight 1", wbsCode: "LVR-A.04.002" }, { code: "ST-2", name: "Flight 2" }] },
    made = await elements(first, two);
  assert.deepEqual(await elements(first, two), made);
  assert.equal(one("SELECT count(*) n FROM engg_elements WHERE revision_id=?", first).n, 2);
  await elements(first, { elements: [{ code: "ST-1" }, { code: "st-1" }] }, 422);
  await elements(first, { elements: [{ code: "ST 1" }] }, 422);
  await elements(first, { elements: [{ code: "ST-3", wbsCode: "NH44-B.04.001" }] }, 422);
  await elements(first, { elements: [] }, 422);
  await refused("kiran.j", "engg/revisions/" + first + "/elements", 403, "POST", two);
  const issue = async (id) => {
    await post("revisions/" + id + "/submit", {}, 200);
    act("arvind.s", id);
    act("ramesh.p", id);
    await (await as("ramesh.p"))("engg/revisions/" + id + "/release", "POST", { scope: "PROJECT" });
  };
  await issue(first);
  const kiran = await as("kiran.j"),
    element = async (code) => (await kiran("engg/elements?projectId=LVR-A&code=" + code)).rows.map((e) => [e.drawingNo, e.source.revision, e.current?.revision, e.usable, e.word]);
  assert.deepEqual(await element("ST-1"), [["LVR-STR-TB-500", "A", "A", true, "In use"]]);
  await post("revisions/" + first + "/file", { fileId: paper("swathi.k", "LVR-A") }, 409);
  // Rev B shows flight 1 again. Flight 2 waits until somebody confirms it.
  const second = await add("B", { fileId: paper("swathi.k", "LVR-A") });
  await elements(second, { elements: [two.elements[0]] });
  assert.deepEqual(await element("ST-1"), [["LVR-STR-TB-500", "A", "A", true, "In use"]]);
  await issue(second);
  assert.deepEqual(await element("ST-1"), [["LVR-STR-TB-500", "B", "B", true, "In use"]]);
  assert.deepEqual(await element("ST-2"), [["LVR-STR-TB-500", "A", "B", false, "Superseded"]]);
  await elements(first, two, 409);
  const again = await elements(second, { from: first });
  assert.equal(again.ids.length, 2);
  assert.deepEqual(await element("ST-2"), [["LVR-STR-TB-500", "B", "B", true, "In use"]]);
  const wrong = one("SELECT id FROM engg_elements WHERE revision_id=? AND code='ST-2'", second).id;
  await refused("kiran.j", "engg/elements/" + wrong, 403, "DELETE");
  await maker("engg/elements/" + wrong, "DELETE");
  assert.equal((await element("ST-2"))[0][3], false);
  await refused("swathi.k", "engg/elements/" + one("SELECT id FROM engg_elements WHERE revision_id=? AND code='ST-1'", first).id, 409, "DELETE");
  await refused("kiran.j", "engg/elements?projectId=LVR-A&code=NONE", 404);
});
test("the demo elements follow the revision in use", async () => {
  const { rows } = await (await as("gopal.k"))("engg/elements?projectId=NH44-B&wbs=NH44-B.04.001");
  assert.deepEqual(rows.map((e) => [e.code, e.source.revision, e.current.revision, e.usable]), [5, 6, 7, 8, 9, 10].map((n) => ["PS-P" + n, "2", "2", true]));
  assert.equal(one("SELECT count(*) n FROM engg_elements WHERE superseded_at IS NOT NULL AND project_id='NH44-B'").n, 6);
});
test("a register comes in from Excel with the WBS codes of the project", async () => {
  const maker = await as("swathi.k"),
    row = (more) => ({ number: "LVR-STR-TB-601", title: "Tower B water tank", discipline: "Structure", revision: "1", status: "IFC", issuedOn: "2026-11-02", wbs: "LVR-A.04.002, LVR-A.03.004", ...more }),
    rows = [
      row(),
      row({ number: "LVR-ARC-TB-602", discipline: "ARC", status: "Issued for approval", issuedOn: "", designer: "SSC", wbs: "" }),
      row({ number: "LVR-STR-TB-603", wbs: "LVR-A.99.999" }),
      row({ number: "LVR-STR-TB-112" }),
      row({ number: "LVR-STR-TB-604", issuedOn: "2027-01-02" }),
      row({ number: "LVR-STR-TB-601" }),
    ],
    count = () => one("SELECT count(*) n FROM engg_drawings").n,
    send = (body, status, k = key()) => maker("engg/drawings/import", "POST", { projectId: "LVR-A", rows, ...body }, status, k),
    before = count();
  const tried = await send({ dryRun: true }, 200);
  assert.deepEqual([tried.ready, tried.rows.map((x) => [x.line, x.ok, x.word])], [
    2,
    [
      [2, true, "Ready"],
      [3, true, "Ready"],
      [4, false, "Check the WBS code"],
      [5, false, "This drawing number is already in the register"],
      [6, false, "Check the date"],
      [7, false, "This drawing number is already in the register"],
    ],
  ]);
  assert.equal(count(), before);
  const done = await send({}, 201, "import-1");
  assert.deepEqual(await send({}, 201, "import-1"), done);
  assert.equal(count(), before + 2);
  const made = await maker("engg/drawings/LVR-STR-TB-601");
  assert.deepEqual([made.word, made.revisions[0].fileUrl, made.links.map((l) => l.code)], ["In use", null, ["LVR-A.03.004", "LVR-A.04.002"]]);
  assert.equal((await maker("engg/drawings/LVR-ARC-TB-602")).word, "Not usable");
  assert.ok(numbers(await site("kiran.j", "wbs=LVR-A.04.002")).includes("LVR-STR-TB-601"));
  await send({ rows: [] }, 422);
  await send({ rows: rows.slice(2, 3) }, 422);
  await send({ projectId: "XX" }, 403);
  await refused("arvind.s", "engg/drawings/import", 403, "POST", { projectId: "LVR-A", rows, dryRun: true });
});
test("the Excel of the register has the rows of the page and stays in the download log", async () => {
  const swathi = await as("swathi.k"),
    logged = () => one("SELECT count(*) n FROM core_report_signoffs WHERE report_key='engg-drawing-register'").n,
    before = logged(),
    file = await swathi("engg/drawings/export?format=xlsx&projectId=NH44-B&status=IN_USE");
  assert.equal(file.subarray(0, 2).toString(), "PK");
  assert.equal(logged(), before + 1);
  assert.equal(one("SELECT row_count FROM core_report_signoffs WHERE report_key='engg-drawing-register' ORDER BY generated_at DESC LIMIT 1").row_count, 5);
  assert.equal((await (await as("gopal.k"))("engg/drawings/export?format=pdf")).subarray(0, 5).toString(), "%PDF-");
  await refused("swathi.k", "engg/drawings/export?format=doc", 422);
  await refused("naveen.k", "engg/drawings/export?format=xlsx", 403);
  // A made-up count is refused.
  await refused("swathi.k", "core/report-signoffs", 409, "POST", {
    reportKey: "engg-drawing-register", projectId: "NH44-B", period: "18 Dec 2026", filters: { digest: "x" }, fileName: "engg-drawing-register-2026-12-18-NH44-B.pdf", rowCount: 1,
  });
});
test("with its flag off a page is not there", async () => {
  const flag = "FROM core_feature_flags WHERE flag='ff.engg.p1102' AND scope<>'default'",
    on = db.prepare("SELECT id,enabled " + flag).all(),
    set = db.prepare("UPDATE core_feature_flags SET enabled=? WHERE id=?");
  for (const { id } of on) set.run(0, id);
  await refused("raju.b", "engg/site-drawings", 404);
  for (const { id, enabled } of on) set.run(enabled, id);
  assert.equal((await site("mahender.g")).rows[0].number, "NH44-STR-GR-11");
});
test("without a sign-in nothing opens", async () => {
  for (const path of ["engg/drawings", "engg/site-drawings", "engg/revisions/" + rev("LVR-STR-TB-112", "C").id + "/file"])
    assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/v1/${path}`)).status, 401);
});
