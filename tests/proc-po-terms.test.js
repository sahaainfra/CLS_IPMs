import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import { messages, server } from "./helpers/auth.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import {
  changeOrder,
  createOrder,
  issueOrder,
  oneOrder,
  orderPdf,
  ordersFromComparison,
  submitOrder,
} from "../src/server/modules/proc/orders.js";
import {
  amendOrder,
  compareOrder,
} from "../src/server/modules/proc/orderRevisions.js";
import {
  changeTerms,
  orderDeviations,
  orderTerms,
  printedTerms,
  termsInForce,
} from "../src/server/modules/proc/orderTerms.js";
import {
  acceptTerms,
  acknowledgeOrder,
  keepLink,
  notAccepted,
  vendorOrder,
} from "../src/server/modules/proc/vendorLinks.js";
import {
  listClauses,
  listTemplates,
  newVersion,
  oneVersion,
} from "../src/server/modules/proc/terms.js";
import { changeQuote, oneRfq } from "../src/server/modules/proc/rfqs.js";
import { oneComparison } from "../src/server/modules/proc/comparisons.js";
import { procNeeds } from "../src/server/modules/proc/home.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { applies, chains } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { token } from "../src/server/platform/auth/crypto.js";
import { numberClauses } from "../src/shared/orderTerms.js";
let now = "2026-12-18T06:00Z";
const deps = withProc(
    withBudget({
      db,
      clock: () => Date.parse(now),
      config: { mode: "test", demo: true, origin: "http://erp.test" },
    }),
  ),
  flow = workflow(deps),
  one = (who, id) => oneOrder(deps, actor(who), id),
  terms = (who, id, q) => orderTerms(deps, actor(who), id, q);
let n = 0;
const key = () => "terms-" + n++;
const refuses = (run, status, message = /./) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, status, e.message);
    assert.match(e.message, message);
    return true;
  });
const inside = (run) => {
  db.exec("SAVEPOINT trial");
  try {
    return run();
  } finally {
    now = "2026-12-18T06:00Z";
    db.exec("ROLLBACK TO trial;RELEASE trial");
  }
};
const act = (who, docType, docId, action = "approve") =>
  flow.transition(
    actor(who),
    flow.protocol(actor(who), { docType, docId }).taskId,
    "act",
    { action, comment: "Read the terms" },
    key(),
  );
const vendor = (code) =>
  db
    .prepare("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?")
    .get(code).id;
const cement = (fields = {}) => ({
  projectId: "NH44-B",
  vendorId: vendor("GCA"),
  reason: "Pier P7 is poured on Monday",
  lines: [
    {
      wbsCode: "NH44-B.01",
      itemCode: "ITM-04100",
      quantityMilli: 100000,
      ratePaise: 34000,
      schedule: [{ dueOn: "2026-12-21", quantityMilli: 100000 }],
    },
  ],
  ...fields,
});
// The general category gives the cement of the bridge its template.
const make = (who = "anand.k", body = cement()) =>
  atomic(db, () => {
    const o = createOrder(deps, actor(who), body, key());
    const t = terms(who, o.id);
    if (!t.hasTerms)
      changeTerms(deps, actor(who), o.id, {
        action: "template",
        templateId: t.templates.find((x) => x.name === "Cement and binders").id,
      });
    return one(who, o.id);
  });
const send = (who, id) =>
  atomic(db, () => submitOrder(deps, actor(who), id, key()));
const clauses = (t) => t.groups.flatMap((g) => g.clauses);
const clause = (t, code) => clauses(t).find((c) => c.code === code);
const change = (who, id, b) => changeTerms(deps, actor(who), id, b);
const own = {
  action: "own",
  category: "QUALITY",
  title: "Fresh stock only",
  text: "Only stock of the current week of packing is accepted on this site.",
  reason: "The pier pour needs fresh cement",
};
const approveAll = (o, people) => {
  for (const who of people) act(who, o.route, o.id);
};
// Puts a 30 day term beside the 45 days of the vendor master.
const shortTerm = () => {
  const names = db
      .prepare("SELECT name FROM pragma_table_info('mdm_payment_terms')")
      .all()
      .map((r) => r.name),
    value = {
      id: "'sup-30'",
      code: "'SUP-30'",
      name: "'Supplier 30 days from goods received'",
      days: "30",
    };
  db.exec(
    `INSERT INTO mdm_payment_terms(${names}) SELECT ${names.map((x) => value[x] ?? x)} FROM mdm_payment_terms WHERE code='SUP-45'`,
  );
  return "sup-30";
};
test("the library: 42 clauses in 12 categories, five templates and one of the project", () => {
  const all = listClauses(deps, actor("sunil.t"));
  assert.equal(all.libraryNo, 3);
  assert.equal(all.rows.length, 42);
  assert.equal(all.counts.filter((c) => c.count).length, 12);
  assert.deepEqual(
    ["Q-01", "Q-04", "Q-06"].map(
      (code) => all.rows.find((r) => r.code === code).revision,
    ),
    [3, 2, 2],
  );
  assert.deepEqual(
    listClauses(deps, actor("sunil.t"), {
      category: "DISPUTES",
      q: "hyderabad",
    }).rows.map((r) => r.code),
    ["J-01"],
  );
  assert.equal(
    listClauses(deps, actor("sunil.t"), { status: "RETIRED" }).rows.length,
    4,
  );
  const templates = listTemplates(deps, actor("rajesh.b")).rows;
  assert.deepEqual(
    Object.fromEntries(templates.map((t) => [t.name, t.clauses.length])),
    {
      "Cement and binders": 14,
      Steel: 16,
      "Aggregates and sand": 12,
      "Hire of machinery": 15,
      Services: 11,
      "Steel, NH-44 Bridge": 19,
    },
  );
  // A person of Lakeview does not see the template of the bridge.
  assert.ok(
    !listTemplates(deps, actor("sunil.t")).rows.some((t) => t.projectId),
  );
  refuses(
    () => listTemplates(deps, actor("sunil.t"), { projectId: "NH44-B" }),
    403,
  );
});
test("the demo orders: 14 standard clauses accepted, 16 and one own clause", () => {
  const done = terms("sunil.t", "PO-0412");
  assert.deepEqual(
    [done.template.name, done.counts.included, done.counts.own],
    ["Cement and binders", 14, 0],
  );
  assert.ok(clauses(done).every((c) => c.word === "Standard"));
  assert.match(clause(done, "P-01").printed, /45 days from goods received/);
  assert.match(clause(done, "L-01").printed, /0\.5 % .* up to 5 %/);
  assert.deepEqual(
    [done.acceptance.word, done.acceptance.name, done.acceptance.at],
    ["Terms accepted", "Srinivas Rao G", "2026-12-17T13:12:00.000Z"],
  );
  assert.deepEqual(orderDeviations(deps, actor("sunil.t"), "PO-0412"), {
    word: "All terms standard",
    deviations: [],
    needs: [],
  });
  const draft = terms("sunil.t", "PO-0415");
  assert.deepEqual(
    [draft.template.name, draft.counts.library, draft.counts.own],
    ["Steel", 16, 1],
  );
  const told = orderDeviations(deps, actor("sunil.t"), "PO-0415");
  assert.deepEqual(
    [told.word, told.needs, told.deviations.map((d) => [d.kind, d.standard])],
    [
      "Terms deviation",
      [{ code: "PD", label: "Project Director", names: ["Mahesh R"] }],
      [["OWN", null]],
    ],
  );
  // The history says who added it and why.
  assert.deepEqual(
    draft.history.map((h) => [h.by, h.words, h.clause]),
    [["Sunil T", "Own clause added", "Mill test certificate"]],
  );
});
test("a template is copied by order type, item group and project", () => {
  inside(() => {
    assert.equal(terms("anand.k", "HO-0021").template.name, "Hire of machinery");
    assert.equal(terms("anand.k", "SO-0009").template.name, "Services");
    // The request of the bridge carries the project's own steel terms.
    const asked = oneRfq(deps, actor("anand.k"), "RFQ-0034").orderTerms;
    assert.deepEqual(
      [asked.template, asked.count, asked.libraryNo],
      ["Steel, NH-44 Bridge", 19, 3],
    );
    assert.equal(
      oneRfq(deps, actor("sunil.t"), "RFQ-0032").orderTerms.template,
      "Steel",
    );
    // An order whose items have no group waits for the buyer's choice.
    const o = make();
    assert.equal(terms("anand.k", o.id).template.name, "Cement and binders");
    refuses(
      () =>
        change("anand.k", o.id, {
          action: "template",
          templateId: asked.templateId,
        }),
      409,
    );
  });
});
test("a mandatory clause stays, an optional one goes with a reason", () => {
  inside(() => {
    const o = make(),
      t = terms("anand.k", o.id),
      must = clause(t, "Q-01"),
      may = clause(t, "Q-05");
    const off = (c, reason) => ({
      action: "switch",
      id: c.id,
      version: c.version,
      included: false,
      reason,
    });
    refuses(
      () => change("anand.k", o.id, off(must, "Not needed for this load")),
      422,
      /mandatory/,
    );
    refuses(() => change("anand.k", o.id, off(may, "no")), 422, /reason/);
    const now = change("anand.k", o.id, off(may, "Bags of this week only"));
    assert.equal(clause(now, "Q-05").included, false);
    assert.equal(now.counts.included, 13);
    // Switching a clause off is no deviation, and the numbers close up.
    assert.equal(now.deviations.length, 0);
    assert.deepEqual(
      now.groups
        .find((g) => g.category === "QUALITY")
        .clauses.map((c) => c.no),
      ["4.1", null, "4.2"],
    );
    refuses(
      () => change("anand.k", o.id, off(may, "Bags of this week only")),
      409,
      /changed/,
    );
    // Nobody else changes it, and no reader of another project sees it.
    const add = { action: "add", code: "D-05" };
    refuses(() => change("rajesh.b", o.id, add), 403);
    refuses(() => change("venkat.s", o.id, add), 403);
    refuses(() => terms("sunil.t", o.id), 403);
    refuses(() => change("sunil.t", o.id, add), 403);
    const more = change("anand.k", o.id, add);
    assert.equal(clause(more, "D-05").word, "Added");
    assert.equal(more.deviations.length, 0);
    refuses(() => change("anand.k", o.id, add), 409, /already/);
    refuses(
      () => change("anand.k", o.id, { action: "add", code: "S-03" }),
      422,
      /kind of order/,
    );
  });
});
test("a missing value stops Submit and names the clause", () => {
  inside(() => {
    const o = make(),
      t = change("anand.k", o.id, {
        action: "values",
        version: one("anand.k", o.id).version,
        ldWeekBp: null,
        ldCapBp: 500,
        warrantyMonths: 12,
        reason: "The rate is still to be agreed",
      });
    assert.equal(clause(t, "L-01").word, "Needs a value");
    assert.deepEqual(t.missing[0].blanks, ["Late delivery, % a week"]);
    refuses(
      () => send("anand.k", o.id),
      422,
      /Late delivery needs a value: Late delivery, % a week/,
    );
    assert.equal(one("anand.k", o.id).state, "DRAFT");
  });
});
test("the head of the order and its clauses never say two different things", () => {
  inside(() => {
    const o = make(),
      id = shortTerm();
    atomic(db, () =>
      changeOrder(deps, actor("anand.k"), o.id, {
        version: one("anand.k", o.id).version,
        paymentTermId: id,
        priceBasis: o.priceBasis,
        reason: o.reason,
        lines: o.lines,
      }),
    );
    let t = terms("anand.k", o.id),
      pay = clause(t, "P-01");
    assert.match(pay.printed, /30 days from goods received/);
    // Shorter credit than the vendor master: seen, and compared with it.
    assert.deepEqual([pay.word, pay.deviation], ["Edited", "VALUE"]);
    assert.match(t.deviations[0].standard, /45 days from goods received/);
    assert.deepEqual(
      t.needs.map((x) => x.code),
      ["PD"],
    );
    // The text cannot say another number than the order.
    refuses(
      () =>
        change("anand.k", o.id, {
          action: "edit",
          id: pay.id,
          version: pay.version,
          text: "Payment is made 60 days from the date of the bill.",
          reason: "Agreed with the vendor by telephone",
        }),
      422,
      /Keep \{\{creditDays\}\}/,
    );
    t = change("anand.k", o.id, {
      action: "values",
      version: one("anand.k", o.id).version,
      ldWeekBp: 50,
      ldCapBp: 300,
      warrantyMonths: 12,
      reason: "The vendor accepts a cap of 3 % only",
    });
    assert.match(clause(t, "L-01").printed, /up to 3 %/);
    assert.equal(t.deviations.length, 2);
    assert.match(
      t.deviations.find((d) => d.code === "L-01").standard,
      /up to 5 %/,
    );
  });
});
test("an own or an edited clause adds the step of the matrix, and the standard text is kept", () => {
  inside(() => {
    let o = make();
    change("anand.k", o.id, own);
    refuses(
      () => change("anand.k", o.id, { ...own, text: "Fresh only" }),
      422,
      /20 letters/,
    );
    let t = terms("anand.k", o.id);
    const q = clause(t, "Q-06");
    t = change("anand.k", o.id, {
      action: "edit",
      id: q.id,
      version: q.version,
      text: "Rejected goods are taken back within 3 days and replaced at the cost of the vendor.",
      reason: "The bridge has no room for rejected bags",
    });
    const edited = t.deviations.find((d) => d.code === "Q-06");
    assert.match(edited.standard, /within 7 days/);
    assert.match(edited.text, /within 3 days/);
    // One change is one line of the history.
    assert.deepEqual(
      t.history.map((h) => h.words),
      ["Text changed", "Own clause added"],
    );
    o = send("anand.k", o.id);
    assert.equal(o.amountPaise, 3400000);
    // The approver reads on the card which clauses are not standard.
    assert.deepEqual(
      deps.workflowResolvers[o.route].card({
        company_id: "CLS",
        project_id: "NH44-B",
        doc_id: o.id,
        submitted_by: actor("anand.k").userId,
      }).changedTerms,
      ["Rejection and replacement", "Fresh stock only"],
    );
    // A small order goes on to the Project Director, by the matrix alone.
    approveAll(o, ["rajesh.b", "venkat.s", "lakshmi.v"]);
    assert.deepEqual(one("anand.k", o.id).waitingWith, ["Mahesh R"]);
    act("mahesh.r", o.route, o.id);
    assert.equal(one("anand.k", o.id).state, "APPROVED");
    refuses(() => change("anand.k", o.id, own), 409, /revision/);
  });
  inside(() => {
    // The designation is a row of the matrix, not a rule of the program.
    db.exec(
      `UPDATE wf_definitions SET steps=replace(steps,'"code":"PD","role":"PD","label":"Project Director"','"code":"PD","role":"PCMGR","label":"Project Controls Manager"') WHERE id='PROC_ORDER:2'`,
    );
    const o = make();
    change("anand.k", o.id, own);
    assert.equal(
      orderDeviations(deps, actor("anand.k"), o.id).needs[0].label,
      "Project Controls Manager",
    );
  });
  inside(() => {
    // A change of the payment text also goes to the Director.
    let o = make();
    const p = clause(terms("anand.k", o.id), "P-01"),
      t = change("anand.k", o.id, {
        action: "edit",
        id: p.id,
        version: p.version,
        text: "Payment is made {{creditDays}} days from goods received, without a goods receipt note.",
        reason: "Asked by the vendor for the first load",
      });
    assert.deepEqual(
      t.needs.map((x) => x.code),
      ["PD", "DIR"],
    );
    o = send("anand.k", o.id);
    approveAll(o, ["rajesh.b", "venkat.s", "lakshmi.v", "mahesh.r"]);
    assert.deepEqual(one("anand.k", o.id).waitingWith, ["Ravi S"]);
  });
});
test("standard terms change nothing in the chain, and a correction after a return is read again", () => {
  inside(() => {
    let o = send("anand.k", make().id);
    approveAll(o, ["rajesh.b", "venkat.s", "lakshmi.v"]);
    assert.equal(one("anand.k", o.id).state, "APPROVED");
  });
  inside(() => {
    let o = send("anand.k", make().id);
    act("rajesh.b", o.route, o.id, "return");
    change("anand.k", o.id, own);
    o = send("anand.k", o.id);
    approveAll(o, ["rajesh.b", "venkat.s", "lakshmi.v"]);
    assert.deepEqual(one("anand.k", o.id).waitingWith, ["Mahesh R"]);
  });
});
test("the conditions of the matrix: any of several, and a name of a list", () => {
  const step = chains.PROC_ORDER.find((s) => s.code === "PD"),
    director = chains.PROC_ORDER.find((s) => s.code === "DIR"),
    small = { amount: 100 };
  assert.equal(applies(step, small), false);
  assert.equal(applies(step, { ...small, termsDeviation: true }), true);
  assert.equal(applies(step, { amount: 250000000 }), true);
  assert.equal(applies(director, { ...small, termCategories: ["QUALITY"] }), false);
  assert.equal(
    applies(director, { ...small, termCategories: ["QUALITY", "DISPUTES"] }),
    true,
  );
});
const newText = {
  code: "Q-06",
  category: "QUALITY",
  title: "Rejection and replacement",
  appliesTo: ["PO", "RC"],
  mandatory: true,
  text: "Rejected goods are taken back within 5 days and replaced at the cost of the vendor.",
};
test("a new version of the library: approved by the matrix, and orders keep theirs", () => {
  const reason = "Rejected goods stand in the way for too long";
  refuses(
    () => newVersion(deps, actor("sunil.t"), { reason, clauses: [newText] }, key()),
    403,
  );
  refuses(
    () =>
      newVersion(
        deps,
        actor("rajesh.b"),
        { reason, clauses: [{ ...newText, text: newText.text + " {{rate}}" }] },
        key(),
      ),
    422,
    /Unknown blank/,
  );
  inside(() => {
    const before = make(),
      was = clause(terms("anand.k", before.id), "Q-06");
    const v = newVersion(
      deps,
      actor("rajesh.b"),
      { reason, clauses: [newText] },
      key(),
    );
    assert.deepEqual(
      [v.libraryNo, v.clauses[0].kind, v.clauses[0].before.revision],
      [4, "CHANGED", 2],
    );
    refuses(
      () =>
        newVersion(
          deps,
          actor("rajesh.b"),
          { reason, clauses: [newText] },
          key(),
        ),
      409,
      /waits for approval/,
    );
    // The draft is not in use, and the CFO alone approves a quality clause.
    const inUse = () =>
      listClauses(deps, actor("sunil.t")).rows.find((r) => r.code === "Q-06");
    assert.equal(inUse().revision, 2);
    refuses(() => act("rajesh.b", "PROC_TC_LIBRARY", v.id), 403);
    act("suresh.b", "PROC_TC_LIBRARY", v.id);
    assert.equal(oneVersion(deps, actor("suresh.b"), v.id).state, "APPROVED");
    assert.deepEqual(
      [inUse().revision, inUse().text],
      [3, newText.text],
    );
    const kept = clause(terms("anand.k", before.id), "Q-06");
    assert.deepEqual([kept.revision, kept.printed], [2, was.printed]);
    const after = clause(terms("anand.k", make().id), "Q-06");
    assert.deepEqual([after.revision, after.printed], [3, newText.text]);
  });
  inside(() => {
    const v = newVersion(
      deps,
      actor("rajesh.b"),
      {
        reason,
        clauses: [
          {
            category: "PAYMENT",
            title: "Interest",
            appliesTo: ["PO"],
            text: "No interest is paid on a bill that is under question.",
          },
        ],
      },
      key(),
    );
    assert.equal(v.clauses[0].after.code, "P-07");
    act("suresh.b", "PROC_TC_LIBRARY", v.id);
    // Payment also needs the Director.
    assert.equal(oneVersion(deps, actor("ravi.s"), v.id).state, "SUBMITTED");
    act("ravi.s", "PROC_TC_LIBRARY", v.id, "return");
    // The next text replaces the one that came back.
    const again = newVersion(
      deps,
      actor("rajesh.b"),
      { reason, clauses: [newText], replaces: v.id },
      key(),
    );
    assert.equal(oneVersion(deps, actor("rajesh.b"), v.id).state, "WITHDRAWN");
    assert.equal(again.libraryNo, 4);
  });
});
const words = (paper) =>
  paper.pages.map((p) =>
    p.ops.filter((o) => o.t === "text").map((o) => o.s).join(" "),
  );
test("the paper prints the annexure with numbers, its own pages and one sign-off", async () => {
  const paper = await orderPdf(deps, actor("sunil.t"), "PO-0412", {
      view: "pages",
    }),
    pages = words(paper),
    annexure = pages.filter((p) => /Annexure page/.test(p));
  assert.equal(paper.faults, 0);
  assert.ok(annexure.length >= 1);
  assert.match(annexure[0], /Annexure A: Terms and conditions of PO-0412/);
  assert.match(
    annexure[0],
    new RegExp("Annexure page 1 of " + annexure.length),
  );
  assert.match(annexure[0], /Cement and binders, library version 3/);
  const all = pages.join(" ");
  for (const word of ["1. Payment", "1.1", "2.2", "This annexure is part of PO-0412"])
    assert.ok(all.includes(word), word);
  // The signature boxes stand once.
  assert.equal(
    paper.pages.filter((p) => /Rajesh B/.test(words({ pages: [p] })[0])).length,
    1,
  );
  // Our copy says which clause is our own; the vendor's copy does not.
  const plain = words(
      await orderPdf(deps, actor("sunil.t"), "PO-0415", { view: "pages" }),
    ).join(" "),
    office = words(
      await orderPdf(deps, actor("sunil.t"), "PO-0415", {
        view: "pages",
        copy: "office",
      }),
    ).join(" ");
  assert.match(plain, /Mill test certificate for every heat number/);
  assert.doesNotMatch(plain, /Own clause/);
  assert.match(office, /Own clause of this order/);
  assert.match(office, /OFFICE COPY/);
});
test("40 clauses print without a fault, on both places of the terms", async () => {
  const id = "PO-0415",
    had = new Set(clauses(terms("sunil.t", id)).map((c) => c.code)),
    layout = db.prepare(
      "UPDATE qa_formats SET layout_json=? WHERE format_no='CLS/PUR/F-01'",
    );
  for (const c of listClauses(deps, actor("sunil.t")).rows)
    if (c.appliesTo.includes("PO") && !had.has(c.code))
      change("sunil.t", id, { action: "add", code: c.code });
  for (let i = 1; terms("sunil.t", id).counts.included < 40; i++)
    change("sunil.t", id, {
      ...own,
      category: ["GENERAL", "SAFETY", "DOCUMENTS"][i % 3],
      title: "Own clause " + i,
    });
  try {
    for (const chosen of [
      {},
      { termsPlace: "annexure", termsColumns: 1 },
      { termsPlace: "same-page", termsColumns: 2 },
      { termsPlace: "annexure", signaturesAt: "end" },
    ]) {
      layout.run(JSON.stringify(chosen));
      const paper = await orderPdf(deps, actor("sunil.t"), id, {
        view: "pages",
        copy: "office",
      });
      assert.equal(paper.faults, 0, JSON.stringify(chosen));
    }
  } finally {
    layout.run("{}");
    for (const c of clauses(terms("sunil.t", id)))
      if (!had.has(c.code))
        change("sunil.t", id, { action: "remove", id: c.id, version: c.version });
  }
  assert.equal(terms("sunil.t", id).counts.included, 17);
});
test("an older order with its own text prints as before", async () => {
  const old = terms("sunil.t", "PO-0398");
  assert.equal(old.hasTerms, false);
  assert.match(old.oldText, /^Quality\n/);
  const pages = words(
    await orderPdf(deps, actor("sunil.t"), "PO-0398", {
      view: "pages",
      revision: "0",
    }),
  ).join(" ");
  assert.match(pages, /A test certificate comes with every lot\./);
  assert.doesNotMatch(pages, /library version/);
});
const issued = () => {
  const o = send("anand.k", make().id);
  approveAll(o, ["rajesh.b", "venkat.s", "lakshmi.v"]);
  issueOrder(deps, actor("anand.k"), o.id);
  return one("anand.k", o.id);
};
const g = (who, projectId) => ({
  deps,
  actor: actor(who),
  s: store(deps, actor(who)),
  projectId,
});
const link = (o) => {
  const secret = token(),
    at = g("anand.k", o.project),
    order = at.s.find("proc_orders", o.id);
  keepLink(at, order, termsInForce(at, order), secret, "******3601");
  return secret;
};
const byVendor = (secret, body = {}, who = undefined) => ({
  params: { token: secret },
  body,
  ip: "203.0.113.9",
  actor: who,
});
const yes = { accept: true, name: "G Srinivas" };
test("the vendor accepts the terms first, and only the vendor", () => {
  inside(() => {
    const o = issued(),
      secret = link(o);
    const page = vendorOrder(deps, byVendor(secret));
    assert.deepEqual(
      [page.number, page.accepted, page.groups[0].clauses[0].no],
      [o.reference, null, "1.1"],
    );
    refuses(() => vendorOrder(deps, byVendor("a".repeat(64))), 404);
    refuses(() => vendorOrder(deps, byVendor("short")), 404);
    refuses(
      () => acknowledgeOrder(deps, byVendor(secret)),
      422,
      /Accept the terms/,
    );
    refuses(() => acceptTerms(deps, byVendor(secret, { name: "X Y Z" })), 422);
    refuses(
      () => acceptTerms(deps, byVendor(secret, { accept: true, name: "" })),
      422,
    );
    // The buyer with the address in hand still cannot tick it.
    refuses(
      () => acceptTerms(deps, byVendor(secret, yes, actor("anand.k"))),
      403,
      /Only the vendor/,
    );
    acceptTerms(deps, byVendor(secret, yes));
    // A second press keeps the first name and time.
    now = "2026-12-18T07:00Z";
    acceptTerms(deps, byVendor(secret, { accept: true, name: "Other" }));
    acknowledgeOrder(deps, byVendor(secret));
    const { acceptance } = terms("anand.k", o.id);
    assert.deepEqual(
      [
        acceptance.word,
        acceptance.name,
        acceptance.ip,
        acceptance.at,
        !!acceptance.acknowledgedAt,
      ],
      [
        "Terms accepted",
        "G Srinivas",
        "203.0.113.9",
        "2026-12-18T06:00:00.000Z",
        true,
      ],
    );
  });
});
test("two vendors see and accept only their own order, and nothing of our side", () => {
  inside(() => {
    const [a, b] = [issued(), issued()];
    db.prepare("UPDATE proc_orders SET vendor_id=? WHERE id=?").run(
      vendor("DTT"),
      b.id,
    );
    const [first, second] = [link(a), link(one("anand.k", b.id))],
      page = vendorOrder(deps, byVendor(first)),
      other = vendorOrder(deps, byVendor(second)),
      text = JSON.stringify(page);
    assert.deepEqual(
      [page.vendor, page.number, other.vendor, other.number],
      ["Godavari Cement Agencies", a.reference, "Deccan TMT Traders", b.reference],
    );
    for (const hidden of [b.reference, "Deccan TMT", "reason", "Pier P7", "budget"])
      assert.ok(!text.includes(hidden), hidden);
    acceptTerms(deps, byVendor(first, yes));
    assert.equal(vendorOrder(deps, byVendor(second)).accepted, null);
    assert.equal(
      terms("rajesh.b", b.id).acceptance.word,
      "Waiting for the vendor",
    );
    assert.equal(terms("rajesh.b", a.id).acceptance.word, "Terms accepted");
  });
});
test("an order not accepted in the set days waits in the buyer's work", () => {
  inside(() => {
    const o = issued(),
      need = () =>
        procNeeds(deps, actor("anand.k"), "NH44-B").filter((x) =>
          x.id.startsWith("proc-terms-"),
        );
    assert.equal(terms("anand.k", o.id).acceptance.word, "Waiting for the vendor");
    assert.equal(need().length, 0);
    now = "2026-12-22T06:00Z";
    assert.equal(terms("anand.k", o.id).acceptance.word, "Terms not accepted");
    assert.equal(need()[0].title, o.reference + " · Terms not accepted");
    assert.equal(notAccepted(g("rajesh.b", "NH44-B")).length, 0);
    // The project may give more days.
    db.exec(
      "INSERT INTO core_parameters(id,company_id,project_id,code,setting_value,state,created_at,created_by,updated_at,updated_by) VALUES('ack','CLS','NH44-B','proc.po.ack_days','10','Live','now','t','now','t')",
    );
    assert.equal(need().length, 0);
  });
});
test("an amendment shows each clause before and after, is approved and accepted again", () => {
  inside(() => {
    const o = issued(),
      secret = link(o);
    acceptTerms(deps, byVendor(secret, yes));
    atomic(db, () =>
      amendOrder(
        deps,
        actor("anand.k"),
        o.id,
        { reasonType: "TERMS_CHANGE", reason: "Shorter time for rejected goods" },
        key(),
      ),
    );
    let t = terms("anand.k", o.id);
    assert.deepEqual([t.amendment.title, t.changes.length], ["Rev 1", 0]);
    refuses(() => send("anand.k", o.id), 422, /nothing differs/);
    const q = clause(t, "Q-06");
    t = change("anand.k", o.id, {
      action: "edit",
      id: q.id,
      version: q.version,
      text: newText.text,
      reason: "The bridge has no room for rejected bags",
    });
    assert.deepEqual(
      t.changes.map((c) => [c.code, c.kind, /7 days/.test(c.before), /5 days/.test(c.after)]),
      [["Q-06", "Changed", true, true]],
    );
    // The order in force still has the old words, and its acceptance.
    assert.match(
      clause(terms("anand.k", o.id, { amendment: "0" }), "Q-06").printed,
      /7 days/,
    );
    assert.equal(t.acceptance.word, "Terms accepted");
    send("anand.k", o.id);
    const { change: rev } = one("anand.k", o.id);
    for (const who of ["rajesh.b", "venkat.s", "lakshmi.v"])
      act(who, "PROC_ORDER_REV", rev.id);
    assert.deepEqual(one("anand.k", o.id).change.waitingWith, ["Mahesh R"]);
    act("mahesh.r", "PROC_ORDER_REV", rev.id);
    t = terms("anand.k", o.id);
    assert.match(clause(t, "Q-06").printed, /5 days/);
    assert.deepEqual([t.acceptance.state, t.acceptance.again], ["WAITING", true]);
    // The old page is closed: its words are not those of the order now.
    refuses(() => vendorOrder(deps, byVendor(secret)), 409, /changed/);
    const next = link(o);
    acceptTerms(deps, byVendor(next, yes));
    assert.equal(terms("anand.k", o.id).acceptance.word, "Terms accepted");
    assert.deepEqual(
      compareOrder(deps, actor("anand.k"), o.id, { from: 0, to: 1 }).clauses.map(
        (c) => c.code,
      ),
      ["Q-06"],
    );
    // The paper of the amendment prints the words in force now.
    const at = g("anand.k", o.project);
    assert.match(
      JSON.stringify(printedTerms(at, at.s.find("proc_orders", o.id))),
      /within 5 days/,
    );
  });
});
test("exceptions of a quotation stand on the statement and start the order as edited", () => {
  inside(() => {
    const rfq = oneRfq(deps, actor("sunil.t"), "RFQ-0032"),
      quote = rfq.quoteRows.find((q) => q.vendor === "Deccan TMT Traders"),
      body = (exceptions) => ({
        ...quote,
        note: undefined,
        exceptions,
      }),
      save = (list) =>
        changeQuote(deps, actor("sunil.t"), quote.id, body(list));
    refuses(() => save([]), 409, /closed/);
    db.exec("UPDATE proc_rfqs SET state='SENT' WHERE reference='RFQ-0032'");
    refuses(
      () => inside(() => save([{ code: "Q-05", words: "Older bags" }])),
      422,
      /request/,
    );
    refuses(
      () => inside(() => save([{ code: "P-01", words: "No" }])),
      422,
      /vendor says/,
    );
    const said = { code: "P-01", words: "Credit of 30 days only" };
    save([said]);
    db.exec("UPDATE proc_rfqs SET state='CLOSED' WHERE reference='RFQ-0032'");
    const cs = oneComparison(deps, actor("sunil.t"), "CS-0019");
    assert.deepEqual(
      cs.exceptions.map((v) => [v.vendor, v.exceptions.map((x) => x.words)]),
      [
        ["Deccan TMT Traders", [said.words]],
        ["Rayalaseema Steel Stockists", []],
      ],
    );
    db.exec(
      "UPDATE proc_orders SET state='CANCELLED' WHERE reference='PO-0415'",
    );
    const { orders } = atomic(db, () =>
        ordersFromComparison(deps, actor("sunil.t"), "CS-0019", key()),
      ),
      t = terms("sunil.t", orders[0].id),
      p = clause(t, "P-01");
    assert.deepEqual([t.template.name, p.word], ["Steel", "Edited"]);
    assert.match(p.printed, /45 days .*\nException of the vendor: Credit of 30/s);
    assert.match(p.reason, /quotation of Deccan TMT Traders/);
    // A change of the payment text goes to both.
    assert.deepEqual(
      t.needs.map((x) => x.code),
      ["PD", "DIR"],
    );
    // The buyer takes the standard text again, and nothing is left to approve.
    const back = change("sunil.t", orders[0].id, {
      action: "restore",
      id: p.id,
      version: p.version,
    });
    assert.equal(back.deviations.length, 0);
  });
});
test("the routes answer, refuse without the right and save once", async () => {
  const sunil = await login("sunil.t"),
    rajesh = await login("rajesh.b"),
    kiran = await login("kiran.j"),
    anand = await login("anand.k");
  assert.equal(
    (await sunil("proc/terms/clauses?category=QUALITY&q=lot")).rows.length > 1,
    true,
  );
  assert.equal(
    (await rajesh("proc/terms/templates?orderType=PO&itemGroup=STL")).rows
      .length,
    2,
  );
  for (const path of [
    "proc/terms/clauses",
    "proc/terms/templates",
    "proc/terms/versions",
    "proc/orders/PO-0412/terms",
    "proc/orders/PO-0412/terms/deviations",
  ])
    await kiran(path, "GET", undefined, 403);
  await anand("proc/orders/PO-0412/terms", "GET", undefined, 403);
  await anand("proc/orders/PO-0415/terms", "PUT", own, 403);
  await rajesh("proc/orders/PO-0415/terms", "PUT", own, 403);
  assert.equal(
    (await sunil("proc/orders/PO-0415/terms/deviations")).deviations.length,
    1,
  );
  const twice = crypto.randomUUID(),
    first = await sunil("proc/orders/PO-0415/terms", "PUT", own, 200, twice);
  assert.equal(first.counts.own, 2);
  await sunil("proc/orders/PO-0415/terms", "PUT", own, 200, twice);
  assert.equal((await sunil("proc/orders/PO-0415/terms")).counts.own, 2);
  const body = {
    reason: "Rejected goods stand in the way for too long",
    clauses: [newText],
  };
  await sunil("proc/terms/clauses/versions", "POST", body, 403);
  const made = await rajesh("proc/terms/clauses/versions", "POST", body, 202);
  assert.equal(
    (await sunil("proc/terms/versions/" + made.id)).label,
    "Waiting for approval",
  );
  await sunil("proc/terms/versions/none", "GET", undefined, 404);
});
test("the vendor's page: sent by telephone, opened without a login", async () => {
  const sunil = await login("sunil.t"),
    api = (path, method, body, jar = new Map()) =>
      fetch(
        "http://127.0.0.1:" + server.address().port + "/api/v1/proc/" + path,
        {
          method,
          headers: {
            "Content-Type": "application/json",
            cookie: [...jar.values()].join("; "),
          },
          body: body && JSON.stringify(body),
        },
      );
  // It was accepted already, so there is nothing to send.
  await sunil("proc/orders/PO-0412/vendor-link", "POST", {}, 409);
  await sunil("proc/orders/PO-0415/vendor-link", "POST", {}, 409);
  db.exec(
    "UPDATE proc_vendor_links SET deleted_at='2026-12-18' WHERE accepted_at IS NOT NULL",
  );
  const sent = await sunil("proc/orders/PO-0412/vendor-link", "POST", {});
  // Our own people learn only the last figures of the telephone.
  assert.deepEqual(Object.keys(sent), ["sentTo"]);
  const message = messages.findLast((m) => m.kind === "vendor-order-link"),
    secret = message.link.split("?")[1];
  assert.match(secret, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(sent).includes(secret));
  await sunil("proc/orders/PO-0412/vendor-link", "POST", {}, 429);
  const open = await api("vendor-link/" + secret, "GET");
  assert.equal(open.status, 200);
  assert.equal((await open.json()).data.number, "PO-0412");
  assert.equal(
    (await api("vendor-link/" + secret + "/acknowledge", "POST", {})).status,
    422,
  );
  // A signed-in person of the company is refused.
  await sunil("proc/vendor-link/" + secret + "/accept-terms", "POST", yes, 403);
  assert.equal(
    (await api("vendor-link/" + secret + "/accept-terms", "POST", yes)).status,
    200,
  );
  assert.equal(
    (await api("vendor-link/" + secret + "/acknowledge", "POST", {})).status,
    200,
  );
  assert.equal(
    (await sunil("proc/orders/PO-0412/terms")).acceptance.name,
    yes.name,
  );
  assert.equal(
    (await api("vendor-link/" + token() + "/accept-terms", "POST", yes)).status,
    404,
  );
});
test("the numbers follow the categories and leave out what is switched off", () => {
  const row = (id, category, position, included = true) => ({
    id,
    category,
    position,
    included,
  });
  assert.deepEqual(
    numberClauses([
      row("a", "GENERAL", 0),
      row("b", "PAYMENT", 3),
      row("c", "PAYMENT", 1),
      row("d", "PRICE", 2, false),
    ]).map((x) => [x.no, x.clauses.map((c) => [c.id, c.no])]),
    [
      [1, [["c", "1.1"], ["b", "1.2"]]],
      [null, [["d", null]]],
      [2, [["a", "2.1"]]],
    ],
  );
});
