import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { TOTP, Secret } from "otpauth";
import { client, clock, advance, config as served } from "./helpers/auth.js";
import { login, db, actor } from "./helpers/catchup.js";
import { demoFiles } from "./helpers/seeded.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { seedProcRows } from "../seeds/demo/proc.js";
import {
  removeLeavers,
  signatures,
} from "../src/server/modules/core/signatures.js";
import { store } from "../src/server/modules/updates/store.js";
import { consentWords, signatureOption } from "../src/shared/signatures.js";
// This file takes two signatures of the demo off the disk: it has its own store.
const files = mkdtempDisposableSync(join(tmpdir(), "cls-signatures-"));
after(() => files.remove());
demoFiles(files.path);
served.fileRoot = files.path;
const config = { mode: "test", demo: true, origin: "https://cls.example", fileRoot: files.path },
  deps = withProc(withBudget({ db, config, clock })),
  flow = workflow(deps),
  mine = "core/signature/mine";
const url = (file) =>
  "data:image/png;base64," + readFileSync(file).toString("base64");
const picture = url("seeds/demo/signature-rajesh.png");
// A person with an authenticator, set up the way the person does it.
async function withCodes(user) {
  const jar = new Map(),
    auth = client(jar);
  const { messages, password } = await import("./helpers/auth.js");
  const grant = await auth("login", { user, password });
  if (grant.challenge)
    await auth("otp/verify", {
      challenge: grant.challenge,
      code: messages.at(-1).code,
    });
  const { secret } = await auth("totp/setup"),
    maker = new TOTP({ secret: Secret.fromBase32(secret) }),
    code = () => {
      advance(31000);
      return maker.generate({ timestamp: clock() });
    };
  await auth("totp/confirm", { code: code() });
  return { code, call: await login(user, jar) };
}
const body = (code, more) => ({
  kind: "UPLOADED",
  image: picture,
  consent: true,
  code,
  ...more,
});
const row = (sql, ...v) => db.prepare(sql).get(...v);
const signed = (docId, state = "PLACED") =>
  db
    .prepare(
      "SELECT * FROM sig_signatures WHERE doc_id=? AND state=? ORDER BY seq",
    )
    .all(docId, state);
const id = (reference) =>
  row("SELECT id FROM proc_comparisons WHERE reference=?", reference).id;
const task = (who, doc) =>
  flow.protocol(actor(who), { docType: "PROC_COMPARISON", ...doc });
const texts = (paper) =>
  paper.pages
    .flatMap((p) => p.ops.filter((o) => o.t === "text").map((o) => o.s))
    .join(" ");
const pictures = (paper) =>
  paper.pages.flatMap((p) =>
    p.ops.filter((o) => o.t === "image" && Object.hasOwn(paper.images, o.name)),
  );
let venkat;
test("a signature needs consent, the person's own code and a real picture", async () => {
  venkat = await login("venkat.s");
  const first = await venkat(mine);
  assert.equal(first.on, true);
  assert.equal(first.profile, null);
  assert.equal(first.consent, consentWords);
  await venkat(mine, "POST", body("123456"), 409);
  const { code, call } = await withCodes("venkat.s");
  venkat = call;
  await venkat(mine, "POST", body(code(), { consent: false }), 422);
  await venkat(mine, "POST", body("000000"), 422);
  await venkat(
    mine,
    "POST",
    body(code(), { image: "data:text/html;base64,AAAA" }),
    422,
  );
  const blank = await sharp({
    create: { width: 300, height: 100, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer();
  await venkat(
    mine,
    "POST",
    body(code(), {
      image: "data:image/png;base64," + blank.toString("base64"),
    }),
    422,
  );
  await venkat(mine, "POST", body(code()));
  const { profile } = await venkat(mine),
    small = await sharp(
      Buffer.from(profile.preview.split(",")[1], "base64"),
    ).metadata();
  assert.equal(profile.no, 1);
  assert.ok(small.width <= 240 && small.height <= 80);
  const kept = signatures(deps, actor("venkat.s")).profile(),
    image = await sharp(
      signatures(deps, actor("venkat.s")).disk.read(kept.image_id, "original"),
    ).metadata();
  assert.ok(image.width <= 900 && image.height <= 300 && image.hasAlpha);
  // Nobody else gets it: each answer is the caller's own.
  const other = await login("ramesh.p");
  assert.equal((await other(mine)).profile, null);
  await other("core/signature/log", "GET", undefined, 403);
  await other("core/signature/profiles/" + kept.id + "/off", "POST", {}, 403);
  // No answer holds the kept picture itself.
  const whole = signatures(deps, actor("venkat.s"))
    .disk.read(kept.image_id, "original")
    .toString("base64");
  const admin = await login("sridhar.v");
  for (const said of [await venkat(mine), await admin("core/signature/log")])
    assert.ok(!JSON.stringify(said).includes(whole));
  await venkat(
    "core/files/" + kept.image_id + "/download",
    "GET",
    undefined,
    403,
  );
});
test("only the person's own approval places the signature, in the box of the step", async () => {
  const docId = id("CS-0021"),
    at = task("venkat.s", { docId });
  assert.deepEqual(at.review.signature, { ready: true, box: "Approved by" });
  // An act without the person's session is a script. It approves and signs nothing.
  assert.throws(
    () =>
      flow.transition(
        actor("sunil.t"),
        at.taskId,
        "act",
        { action: "approve" },
        "x1",
        "s",
      ),
    { status: 403 },
  );
  assert.equal(signed(docId).length, 1);
  await venkat("workflow/tasks/" + at.taskId + "/act", "POST", {
    action: "approve",
  });
  const [, own] = signed(docId);
  assert.equal(own.person_name, "Venkat S");
  assert.equal(own.box, "Approved by");
  assert.equal(own.seq, 2);
  assert.equal(own.created_by, own.user_id);
  assert.notEqual(
    own.image_id,
    signatures(deps, actor("venkat.s")).profile().image_id,
  );
  // On the way: two signatures side by side, the last box still waits.
  const paper = await venkat("proc/comparisons/" + docId + "/pdf?view=pages");
  assert.equal(pictures(paper).length, 2);
  assert.match(texts(paper), /Rajesh B .*Venkat S/);
  assert.match(texts(paper), /Waiting for approval/);
  assert.match(paper.pages[0].marks[0].s, /DRAFT/);
  // The picture on paper is small and carries the number and the time.
  for (const [name, data] of Object.entries(paper.images)) {
    const placed = row("SELECT * FROM sig_signatures WHERE id=?", name),
      size = await sharp(Buffer.from(data, "base64")).metadata();
    assert.ok(size.width <= 420 && size.height <= 140);
    assert.notEqual(
      data,
      signatures(deps, actor("venkat.s"))
        .disk.read(placed.image_id, "original")
        .toString("base64"),
    );
  }
  const answer = await venkat(
    "workflow/protocol/signoff?docType=PROC_COMPARISON&docId=" + id("CS-0021"),
  );
  assert.ok(!JSON.stringify(answer).includes("base64"));
});
test("an approver without a signature prints the name only, and a finished paper is no draft", async () => {
  const docId = id("CS-0016"),
    ramesh = await login("ramesh.p"),
    paper = await ramesh("proc/comparisons/" + docId + "/pdf?view=pages");
  // Rajesh and Lakshmi signed. Ramesh has no signature.
  assert.equal(pictures(paper).length, 2);
  assert.match(texts(paper), /Ramesh P/);
  assert.equal(paper.pages[0].marks.length, 0);
  const said = await ramesh(
    "workflow/protocol/signoff?docType=PROC_COMPARISON&docId=" + docId,
  );
  assert.deepEqual(
    [...said.approvedBy, said.authorisedBy].map((s) => [s.by, s.signature]),
    [
      ["Rajesh B", true],
      ["Ramesh P", false],
      ["Lakshmi V", true],
    ],
  );
  const file = await ramesh("proc/comparisons/" + docId + "/pdf");
  assert.equal(file.subarray(0, 4).toString(), "%PDF");
});
test("a script or a seed without a session places nothing, a delegate signs with the own picture", async () => {
  const buyer = actor("kavitha.n"),
    submit = (docId) =>
      flow.submit(
        buyer,
        {
          docType: "TEST_DOC",
          docId,
          projectId: "NH44-B",
          docNo: docId,
          amount: 100,
        },
        docId,
      );
  const approve = (who, p, session) =>
    flow.transition(
      actor(who),
      p.taskId,
      "act",
      { action: "approve" },
      crypto.randomUUID(),
      session,
    );
  approve("venkat.s", submit("SIG-1"), undefined);
  assert.equal(signed("SIG-1").length, 0);
  db.prepare(
    `INSERT INTO wf_delegations(id,company_id,role,user_id,delegate_id,starts_at,ends_at,created_by,updated_by,created_at,updated_at) VALUES ('sig','CLS','ACCMGR','CLS:lakshmi.v','CLS:rajesh.b','2000','9999','test','test','2026','2026')`,
  ).run();
  let p = submit("SIG-2");
  p = approve("venkat.s", p, "own");
  assert.equal(signed("SIG-2")[0].for_name, null);
  p = flow.submit(
    actor("anitha.r"),
    {
      docType: "TEST_DOC",
      docId: "SIG-3",
      projectId: "LVR-A",
      docNo: "SIG-3",
      amount: 100,
    },
    "SIG-3",
  );
  p = approve("ramesh.p", p, "own");
  assert.equal(p.waitingWith.role, "ACCMGR");
  p = approve("rajesh.b", p, "own");
  const [own] = signed("SIG-3");
  assert.equal(own.person_name, "Rajesh B");
  assert.equal(own.for_name, "Lakshmi V");
  assert.equal(
    own.profile_id,
    signatures(deps, actor("rajesh.b")).profile().id,
  );
});
test("sending back removes the signatures, and the next round starts with empty boxes", async () => {
  const p = flow.submit(
    actor("kavitha.n"),
    {
      docType: "TEST_DOC",
      docId: "SIG-4",
      projectId: "NH44-B",
      docNo: "SIG-4",
      amount: 100,
    },
    "SIG-4",
  );
  const next = flow.transition(
    actor("venkat.s"),
    p.taskId,
    "act",
    { action: "approve" },
    "s4a",
    "own",
  );
  assert.equal(signed("SIG-4").length, 1);
  const back = flow.transition(
    actor("lakshmi.v"),
    next.taskId,
    "act",
    { action: "return", comment: "Correct the rate" },
    "s4b",
    "own",
  );
  assert.equal(signed("SIG-4").length, 0);
  assert.equal(signed("SIG-4", "REMOVED")[0].removed_reason, "Sent back");
  flow.transition(
    actor("kavitha.n"),
    back.instanceId,
    "resubmit",
    {},
    "s4c",
    "own",
  );
  assert.equal(signed("SIG-4").length, 0);
});
test("a change after approval takes the signatures off and tells the owner", async () => {
  const docId = id("CS-0019"),
    ramesh = await login("ramesh.p"),
    path = "proc/comparisons/" + docId + "/pdf?view=pages";
  const code = signed(docId)[0].check_code;
  const good = await (await login("ramesh.p"))("core/signature/check/" + code);
  assert.equal(good.matches, true);
  db.prepare(
    "UPDATE proc_comparison_lines SET quantity_milli=quantity_milli+1000 WHERE comparison_id=?",
  ).run(docId);
  assert.equal((await ramesh("core/signature/check/" + code)).matches, false);
  const paper = await ramesh(path);
  assert.equal(pictures(paper).length, 0);
  assert.match(texts(paper), /Changed after approval/);
  assert.match(paper.pages[0].marks[0].s, /DRAFT/);
  assert.equal(signed(docId, "REMOVED").length, 2);
  await ramesh(path);
  const tasks = db
    .prepare(
      "SELECT * FROM ui_work_items WHERE title LIKE '%Changed after approval%'",
    )
    .all();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].user_id, "CLS:sunil.t");
});
test("the check page tells an outsider four things", async () => {
  const { check_code: code } = signed(id("CS-0016"))[0],
    { server } = await import("./helpers/auth.js"),
    ask = async (value) => {
      const res = await fetch(
        "http://127.0.0.1:" +
          server.address().port +
          "/api/v1/core/signature/check/" +
          value,
      );
      return [res.status, (await res.json()).data];
    };
  assert.deepEqual(await ask(code), [
    200,
    { number: "CS-0016", revision: 0, date: "2026-11-24", matches: true },
  ]);
  assert.equal((await ask("nobody-has-this-code"))[0], 404);
  // A person who may open the paper also sees who approved it.
  const inside = await venkat(
    "core/signature/check/" + signed(id("CS-0021"))[0].check_code,
  );
  assert.deepEqual(
    inside.approvals.map((a) => a.name),
    ["Rajesh B", "Venkat S"],
  );
  assert.equal(
    (await venkat("core/signature/check/" + code)).approvals,
    undefined,
  );
});
test("with the option off, or another kind of signing, names print alone", async () => {
  const docId = id("CS-0016"),
    ramesh = await login("ramesh.p"),
    path = "proc/comparisons/" + docId + "/pdf?view=pages";
  const option = (n) =>
    db
      .prepare("UPDATE ui_options SET enabled=? WHERE code=?")
      .run(n, signatureOption);
  option(0);
  const off = await ramesh(path);
  assert.equal(pictures(off).length, 0);
  assert.match(texts(off), /Lakshmi V/);
  assert.equal((await ramesh(mine)).on, false);
  const p = flow.submit(
    actor("kavitha.n"),
    {
      docType: "TEST_DOC",
      docId: "SIG-5",
      projectId: "NH44-B",
      docNo: "SIG-5",
      amount: 100,
    },
    "SIG-5",
  );
  assert.equal(p.review.signature, undefined);
  flow.transition(
    actor("venkat.s"),
    p.taskId,
    "act",
    { action: "approve" },
    "s5",
    "own",
  );
  assert.equal(signed("SIG-5").length, 0);
  option(1);
  assert.equal(pictures(await ramesh(path)).length, 2);
  // The paper was issued with its own layout, so that copy is the one that counts.
  db.prepare(
    "UPDATE core_paper_issues SET layout_json=json_set(layout_json,'$.signature','pen') WHERE doc_id=?",
  ).run(docId);
  const pen = await ramesh(path);
  assert.equal(pictures(pen).length, 0);
  assert.match(texts(pen), /Rajesh B/);
  db.prepare(
    "UPDATE core_paper_issues SET layout_json=json_set(layout_json,'$.signature','image') WHERE doc_id=?",
  ).run(docId);
});
test("the box of the other party refuses our people", () => {
  const doc = row("SELECT * FROM wf_instances WHERE doc_id='SIG-2'"),
    client = signatures(
      {
        ...deps,
        workflowResolvers: {
          ...deps.workflowResolvers,
          TEST_DOC: { outsideStep: () => true },
        },
      },
      actor("venkat.s"),
    );
  assert.throws(
    () =>
      client.place(doc, {
        seq: 1,
        role: "PM",
        designation: "PM",
        at: "2026-12-25T00:00:00Z",
      }),
    { status: 403 },
  );
});
test("a removed or a leaver's signature stays on the papers that were signed", async () => {
  const docId = id("CS-0016"),
    ramesh = await login("ramesh.p"),
    path = "proc/comparisons/" + docId + "/pdf?view=pages";
  await venkat(mine, "DELETE", {});
  assert.equal((await venkat(mine)).profile, null);
  await venkat(mine, "DELETE", {}, 404);
  assert.equal(
    pictures(
      await venkat("proc/comparisons/" + id("CS-0021") + "/pdf?view=pages"),
    ).length,
    2,
  );
  const uses = await venkat(mine + "/uses");
  assert.ok(
    uses.rows.some((r) => r.number === "CS-0021" && r.state === "PLACED"),
  );
  assert.ok(uses.rows.every((r) => r.name === "Venkat S"));
  const admin = await login("sridhar.v"),
    log = await admin("core/signature/log");
  assert.deepEqual(
    log.people.map((p) => p.name),
    ["Lakshmi V", "Rajesh B"],
  );
  await admin(
    "core/signature/profiles/" + log.people[0].id + "/off",
    "POST",
    {},
  );
  db.prepare(
    "UPDATE iam_users SET deleted_at='2026-12-25' WHERE login='rajesh.b'",
  ).run();
  removeLeavers(deps, { companyId: "CLS", userId: "scheduler" });
  db.prepare(
    "UPDATE iam_users SET deleted_at=NULL WHERE login='rajesh.b'",
  ).run();
  assert.equal((await admin("core/signature/log")).people.length, 0);
  assert.equal(pictures(await ramesh(path)).length, 2);
});
test("the option is off for a company that did not choose it, and the demo repeats nothing", () => {
  assert.equal(
    store(deps, { companyId: "NEW", userId: "x" }).option(signatureOption),
    false,
  );
  assert.equal(seedProcRows(db, { ...config, password: "x" }), 0);
});
