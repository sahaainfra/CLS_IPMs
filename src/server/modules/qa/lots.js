// A lot for every receipt of a material with a test plan, the tests that the plan
// asks for, and the decision of the Quality Manager. What Stores may issue stands
// on the received line; only an accepted lot, or a release as "No test report" in
// Stores with its reason, opens a line that is on hold.
import {
  lotApprove,
  lotStates,
  testsInLot,
} from "../../../shared/qaTests.js";
import { testEnter, testFlag, testView } from "../../../shared/qa.js";
import { sameUnit } from "../../../shared/rateSchedules.js";
import { receiptsPath } from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import { receiptHooks, setWord, settleLine } from "../inv/holds.js";
import { leftOf, usedBy } from "../inv/uses.js";
import { may, nameOf, sameVersion } from "../site/service.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { contractAsks } from "./contractRules.js";
import { post } from "./events.js";
import { raiseNcr } from "./ncrWork.js";
import { optionOf } from "./options.js";
import {
  indiaDay,
  nextNumber,
  onlineOnly,
  qaProjects,
  qaRecord,
} from "./service.js";
import { fileOf, filesOf, linkFile } from "./testFiles.js";
import { linesOf, planFor, plans } from "./testPlans.js";
export const lots = "qa_material_lots",
  tests = "qa_tests";
// ---------- the tests of a plan ----------
// The newest test of a plan line, whichever lot it was made for.
const lastOf = (g, material, key) =>
  g.s.one(
    "SELECT * FROM qa_tests WHERE company_id=? AND project_id=? AND material=? AND line_key=? AND state<>'CANCELLED' AND deleted_at IS NULL ORDER BY due_on DESC,rowid DESC LIMIT 1",
    g.s.c,
    g.projectId,
    material,
    key,
  );
// What came of the material of a plan up to now.
const receivedOf = (g, material) =>
  g.s.one(
    "SELECT coalesce(sum(l.quantity_milli),0) n FROM qa_material_lots l JOIN qa_test_plans p ON p.id=l.plan_id WHERE l.company_id=? AND l.project_id=? AND p.material=? AND l.deleted_at IS NULL",
    g.s.c,
    g.projectId,
    material,
  ).n;
function addTest(g, plan, line, fields) {
  return g.s.save(tests, {
    project_id: g.projectId,
    plan_id: plan.id,
    material: plan.material,
    line_key: line.key,
    title: line.title,
    standard: line.standard,
    place: line.place,
    // Of the plan, or of the contract rules of the project (ERP-109).
    contract: Number(line.contract || !!contractAsks(g, plan.material, line.key)),
    later: Number(line.later),
    limits_json: JSON.stringify(line.values),
    last_on: offset(fields.due_on, plan.window_days),
    ...fields,
  });
}
// How many tests of this line a new lot brings, and the quantity they answer for.
// After a test that failed, or when there is none, the next load is always tested.
function asked(g, plan, line, lot) {
  const last = line.frequency === "LOT" ? null : lastOf(g, plan.material, line.key);
  if (line.frequency === "SOURCE") {
    const before = g.s.one(
      "SELECT l.supplier,l.brand FROM qa_material_lots l JOIN qa_test_plans p ON p.id=l.plan_id WHERE l.company_id=? AND l.project_id=? AND l.item_id=? AND p.material=? AND l.id<>? AND l.deleted_at IS NULL ORDER BY l.received_on DESC,l.rowid DESC LIMIT 1",
      g.s.c,
      g.projectId,
      lot.item_id,
      plan.material,
      lot.id,
    );
    return {
      n: Number(
        !before ||
          !last ||
          last.passed === 0 ||
          before.supplier !== lot.supplier ||
          before.brand !== lot.brand,
      ),
    };
  }
  // A quantity counts only in the unit of the plan.
  const unit = JSON.parse(plan.rules_json).unit,
    every = !unit || sameUnit(unit, lot.unit) ? line.everyMilli : null;
  if (line.frequency === "LOT")
    return { n: testsInLot({ everyMilli: every }, lot.quantity_milli) };
  const total = receivedOf(g, plan.material);
  if (!last || last.passed === 0)
    return { n: testsInLot({ everyMilli: every }, lot.quantity_milli), counted: total };
  const since = total - (last.counted_milli ?? 0),
    byQuantity = every ? Math.floor(since / every) : 0;
  if (byQuantity)
    return { n: byQuantity, counted: (last.counted_milli ?? 0) + byQuantity * every };
  return {
    n: Number(!!line.everyDays && offset(last.due_on, line.everyDays) <= g.day),
    counted: last.counted_milli ?? 0,
  };
}
// Called by Stores inside the posting of a receipt.
function lotOnReceipt({ deps, actor, projectId }, grn, line) {
  if (
    line.quality_state === "NO_TEST" ||
    !line.accepted_milli ||
    !isEnabled(deps.db, testFlag, deps.config.mode, actor.companyId)
  )
    return;
  const g = { deps, actor, s: store(deps, actor), projectId, day: today(deps) },
    item = g.s.find("mdm_items", line.item_id),
    plan = planFor(g, item);
  if (!plan) return;
  const id = g.s.save(lots, {
      project_id: projectId,
      reference: nextNumber(g, "LOT", "lot-" + line.id, { byServer: true }),
      grn_line_id: line.id,
      item_id: line.item_id,
      plan_id: plan.id,
      supplier:
        g.s.find("mdm_catalog", grn.vendor_id ?? "")?.name ?? grn.supplier_name ?? "",
      quantity_milli: line.accepted_milli,
      unit: line.unit,
      received_on: grn.received_on,
    }),
    lot = g.s.find(lots, id);
  let n = 0;
  for (const l of linesOf(plan)) {
    const { n: many, counted = null } = asked(g, plan, l, lot);
    for (let i = 1; i <= many; i++)
      addTest(g, plan, l, {
        kind: "LOT",
        reference: lot.reference + "/" + ++n,
        lot_id: id,
        item_id: line.item_id,
        title: l.title + (many > 1 ? ` · ${i}/${many}` : ""),
        counted_milli: counted,
        // From the day of the posting: a receipt may wait for its check first.
        due_on: offset(g.day, l.dueDays),
      });
  }
}
receiptHooks.add(lotOnReceipt);
// ---------- reading ----------
export const lineOf = (g, lot) =>
  g.s.one(
    "SELECT l.*,d.reference grn_no,d.created_by receiver FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id WHERE l.company_id=? AND l.id=?",
    g.s.c,
    lot.grn_line_id,
  );
export const lotWord = (lot, qualityState) =>
  lot.state === "OPEN" ? (qualityState === "NO_REPORT" ? "NO_REPORT" : "HOLD") : lot.state;
export const testsOf = (g, lotId) =>
  g.s.all(
    "SELECT * FROM qa_tests WHERE company_id=? AND lot_id=? AND deleted_at IS NULL ORDER BY rowid",
    g.s.c,
    lotId,
  );
// Without the hold a test is only asked for, unless the contract asks for it.
export const isOptional = (test, word) =>
  word === "NO_REPORT" &&
  !test.contract &&
  ["PLANNED", "SAMPLED", "SENT"].includes(test.state);
// A test by quantity, by days or by supplier answers for the loads after it as well.
// For each line of the plan that brought this lot no test: the newest test before
// the lot, or a later one that passed.
function coverOf(g, lot, plan, rows) {
  return linesOf(plan)
    .filter((l) => l.frequency !== "LOT" && !rows.some((t) => t.line_key === l.key))
    .map((l) => {
      const all = g.s.all(
        "SELECT * FROM qa_tests WHERE company_id=? AND project_id=? AND material=? AND line_key=? AND state<>'CANCELLED' AND deleted_at IS NULL ORDER BY due_on DESC,rowid DESC",
        g.s.c,
        g.projectId,
        plan.material,
        l.key,
      );
      const before = all.findIndex((t) => t.created_at <= lot.created_at);
      return (
        all.slice(0, before + 1).find((t) => t.state === "APPROVED" && t.passed === 1) ??
        all[before] ??
        null
      );
    });
}
// What stands against the acceptance, and whether the certificate has to carry it.
function verdictOf(lot, plan, rows, word, cover) {
  const live = rows.filter((t) => t.state !== "CANCELLED" && !isOptional(t, word)),
    asks = [...live, ...cover.map((t) => t ?? {})],
    done = asks.filter((t) => t.state === "APPROVED"),
    open = asks.filter((t) => t.state !== "APPROVED"),
    certificate = !!lot.certificate_file_id;
  if (live.some((t) => t.passed === 0))
    return { stop: "A test of this lot failed. Reject the lot" };
  if (cover.some((t) => t?.passed === 0))
    return { stop: "The last test of this material failed" };
  if (!open.length && done.length)
    return { stop: null, reason: false, covered: !live.length };
  const first = open.filter((t) => !t.later);
  if (!first.length && done.length)
    return certificate
      ? { stop: null, reason: true }
      : { stop: "Upload the certificate of this lot first" };
  if (plan.certificate_accepts)
    return certificate
      ? { stop: null, reason: true, onCertificate: true }
      : { stop: "Upload the certificate of this lot first" };
  return {
    stop: first.some((t) => live.includes(t))
      ? "Tests of this lot are not approved yet"
      : "The last test of this material is not approved yet",
  };
}
const listSql = `FROM qa_material_lots t JOIN mdm_items i ON i.id=t.item_id JOIN inv_grn_lines l ON l.id=t.grn_line_id JOIN inv_grns d ON d.id=l.grn_id
  WHERE t.company_id=? AND t.project_id IN (SELECT value FROM json_each(?)) AND t.deleted_at IS NULL
   AND (?='' OR CASE WHEN t.state<>'OPEN' THEN t.state WHEN l.quality_state='NO_REPORT' THEN 'NO_REPORT' ELSE 'HOLD' END=?)
   AND (?='' OR instr(lower(t.reference||' '||i.name||' '||t.supplier||' '||d.reference),?)>0)`;
export function listLots(deps, { actor, query: q }) {
  const projects = qaProjects(deps, actor, q?.projectId, testView, testFlag),
    s = store(deps, actor),
    state = q.state ? String(q.state) : "",
    text = String(q.q ?? "").trim().toLowerCase(),
    offsetRows = Number(q.offset ?? 0),
    limit = 30;
  check(!state || Object.hasOwn(lotStates, state), 422, "Choose a state");
  check(text.length <= 80, 422, "The text is too long");
  check(Number.isSafeInteger(offsetRows) && offsetRows >= 0, 422, "Check the page");
  const args = [
    s.c,
    JSON.stringify(projects.map((p) => p.code)),
    state,
    state,
    text,
    text,
  ];
  return {
    projects,
    total: s.one("SELECT count(*) n " + listSql, ...args).n,
    offset: offsetRows,
    limit,
    rows: s
      .all(
        `SELECT t.*,i.name item,d.reference grn_no,l.quality_state,
          (SELECT count(*) FROM qa_tests x WHERE x.lot_id=t.id AND x.state='APPROVED' AND x.deleted_at IS NULL) done,
          (SELECT count(*) FROM qa_tests x WHERE x.lot_id=t.id AND x.state<>'CANCELLED' AND x.deleted_at IS NULL
            AND NOT (t.state='OPEN' AND l.quality_state='NO_REPORT' AND x.contract=0 AND x.state IN ('PLANNED','SAMPLED','SENT'))) asked,
          (SELECT count(*) FROM qa_tests x WHERE x.lot_id=t.id AND x.passed=0 AND x.state<>'CANCELLED' AND x.deleted_at IS NULL) failed
          ${listSql} ORDER BY t.received_on DESC,t.reference DESC LIMIT ? OFFSET ?`,
        ...args,
        limit,
        offsetRows,
      )
      .map((t) => ({
        id: t.id,
        projectId: t.project_id,
        reference: t.reference,
        item: t.item,
        supplier: t.supplier,
        quantityMilli: t.quantity_milli,
        unit: t.unit,
        receivedOn: t.received_on,
        grnNo: t.grn_no,
        certificate: !!t.certificate_file_id,
        testsDone: t.done,
        testsAsked: t.asked,
        failed: t.failed > 0,
        state: lotWord(t, t.quality_state),
      })),
  };
}
// The lots that wait for the word of the Quality Manager: every test is approved, the
// certificate may carry it, or a test failed. Without the hold of Stores a lot needs none.
export const lotsToDecide = (g) =>
  g.s
    .all(
      "SELECT * FROM qa_material_lots WHERE company_id=? AND project_id=? AND state='OPEN' AND deleted_at IS NULL ORDER BY received_on,reference",
      g.s.c,
      g.projectId,
    )
    .flatMap((lot) => {
      const line = lineOf(g, lot),
        word = lotWord(lot, line.quality_state);
      if (word === "NO_REPORT") return [];
      const plan = g.s.find(plans, lot.plan_id),
        rows = testsOf(g, lot.id),
        verdict = verdictOf(lot, plan, rows, word, coverOf(g, lot, plan, rows)),
        failed = rows.some((t) => t.passed === 0 && t.state !== "CANCELLED");
      if (verdict.stop && !failed) return [];
      const since = rows.map((t) => t.approved_at ?? "").sort().at(-1) || lot.updated_at;
      return [{ ...lot, failed, since, receiver: line.receiver, item: g.s.find("mdm_items", lot.item_id).name }];
    });
const named = (g, id) => (id ? nameOf(g.s, id) : null);
function lotPage(g, lot, testRow) {
  const line = lineOf(g, lot),
    plan = g.s.find(plans, lot.plan_id),
    word = lotWord(lot, line.quality_state),
    rows = testsOf(g, lot.id),
    decides = may(g, lotApprove) && line.receiver !== g.actor.userId,
    cover = coverOf(g, lot, plan, rows),
    verdict = verdictOf(lot, plan, rows, word, cover);
  return {
    id: lot.id,
    version: lot.version,
    projectId: lot.project_id,
    reference: lot.reference,
    item: g.s.find("mdm_items", lot.item_id).name,
    supplier: lot.supplier,
    quantityMilli: lot.quantity_milli,
    unit: lot.unit,
    receivedOn: lot.received_on,
    grnNo: line.grn_no,
    grnPath: can(g.actor, "inv.grn.view", { projectId: g.projectId })
      ? receiptsPath + "?" + new URLSearchParams({ id: line.grn_id, project: g.projectId })
      : null,
    brand: lot.brand,
    batchNo: lot.batch_no,
    certificateName: plan.certificate,
    certificateNo: lot.certificate_no,
    ...filesOf(g, lots, lot.id, lot.certificate_file_id, "certificate"),
    plan: { title: plan.title, revision: plan.revision },
    state: word,
    leftMilli: leftOf(line),
    tests: rows.map((t) => testRow(g, t, word)),
    decidedBy: named(g, lot.decided_by),
    decidedAt: lot.decided_at,
    reason: lot.reason,
    onCertificate: !!lot.on_certificate,
    nextStep: lot.next_step,
    ncrNo: lot.ncr_id ? g.s.find("qa_ncrs", lot.ncr_id)?.reference : null,
    // Where the material was used, for the people who decide what happens to it.
    usedIn: usedBy(g.s, line.id),
    canCertificate: lot.state === "OPEN" && may(g, testEnter),
    canDecide: decides && lot.state === "OPEN",
    acceptStop: verdict.stop,
    acceptReason: verdict.reason === true,
    acceptCovered: verdict.covered === true,
    coveredBy: cover
      .filter(Boolean)
      .map((t) => ({ id: t.id, title: t.title, reference: t.reference, approved: t.state === "APPROVED" && t.passed === 1 })),
    ncrChoice: optionOf(g.s, g.projectId, "qa.opt.ncr_on_lot_reject"),
  };
}
// ---------- writing ----------
export const mine = (deps, r, right) =>
  qaRecord(deps, r.actor, lots, r.params?.id, right, testFlag);
// testRow draws a test, choices are the machines and laboratories of the forms; both
// come from the tracker, which itself reads the lots.
export function lotRoutes(testRow, choices = (_g) => ({})) {
  const page = (deps, r) => {
    const { row, ...g } = mine(deps, r, testView);
    return {
      ...lotPage(g, row, testRow),
      today: g.day,
      ...(may(g, testEnter) && choices(g)),
    };
  };
  function certificate(deps, r) {
    const { row, ...g } = mine(deps, r, testEnter),
      b = r.body ?? {};
    sameVersion(row, b, () => lotPage(g, row, testRow));
    check(row.state === "OPEN", 409, "This lot is decided already");
    const fileId = b.fileId ? fileOf(g, b.fileId) : row.certificate_file_id;
    check(fileId, 422, "Add the certificate");
    return atomic(deps.db, () => {
      g.s.save(
        lots,
        {
          certificate_file_id: fileId,
          certificate_no: textOf(b.certificateNo, "Enter the number of the certificate", { needed: true, most: 60 }),
          brand: textOf(b.brand, "The text is too long", { most: 80 }),
          batch_no: textOf(b.batchNo, "The text is too long", { most: 80 }),
        },
        row,
      );
      if (b.fileId) linkFile(g, lots, row.id, fileId, "CERTIFICATE");
      return page(deps, r);
    });
  }
  function accept(deps, r) {
    const { row, ...g } = mine(deps, r, lotApprove),
      b = r.body ?? {},
      line = lineOf(g, row),
      plan = g.s.find(plans, row.plan_id);
    onlineOnly(b);
    sameVersion(row, b, () => lotPage(g, row, testRow));
    check(row.state === "OPEN", 409, "This lot is decided already");
    check(line.receiver !== r.actor.userId, 403, "The receiver cannot release");
    const rows = testsOf(g, row.id),
      verdict = verdictOf(row, plan, rows, lotWord(row, line.quality_state), coverOf(g, row, plan, rows)),
      reason = textOf(b.reason, "The text is too long", { most: 500 });
    check(!verdict.stop, 409, verdict.stop);
    check(!verdict.reason || reason?.length >= 10, 422, "Give the reason in 10 letters or more");
    return atomic(deps.db, () => {
      g.s.save(
        lots,
        {
          state: "ACCEPTED",
          on_certificate: Number(verdict.onCertificate === true),
          decided_by: r.actor.userId,
          decided_at: instant(deps),
          reason,
        },
        row,
      );
      settleLine(g, line, "PASSED", { reason, report: row.reference });
      return page(deps, r);
    });
  }
  function reject(deps, r, key) {
    const { row, ...g } = mine(deps, r, lotApprove),
      b = r.body ?? {},
      line = lineOf(g, row),
      rule = optionOf(g.s, g.projectId, "qa.opt.ncr_on_lot_reject"),
      reason = textOf(b.reason, "Give the reason in 10 letters or more", { needed: true, most: 500 });
    onlineOnly(b);
    sameVersion(row, b, () => lotPage(g, row, testRow));
    check(row.state === "OPEN", 409, "This lot is decided already");
    check(line.receiver !== r.actor.userId, 403, "The receiver cannot release");
    check(reason.length >= 10, 422, "Give the reason in 10 letters or more");
    check(rule !== "ASK" || ["NCR", "RETURN"].includes(b.next), 422, "Choose an NCR or only a return");
    const next = rule === "ASK" ? b.next : rule === "ALWAYS" ? "NCR" : "RETURN",
      item = g.s.find("mdm_items", row.item_id).name,
      left = leftOf(line);
    return atomic(deps.db, () => {
      const ncr =
        next === "NCR"
          ? raiseNcr(
              g,
              {
                origin_kind: "TEST",
                origin_id: row.id,
                kind: "MATERIAL",
                severity: "MAJOR",
                defect: `${row.reference} · ${item}: ${reason}`,
                location: line.grn_no,
                wbs_code: line.wbs_code,
                cost_owner: "SUPPLIER",
                responsible_type: "SUPPLIER",
                responsible_id: row.supplier || row.reference,
              },
              key + "-ncr",
            )
          : null;
      g.s.save(
        lots,
        {
          state: "REJECTED",
          decided_by: r.actor.userId,
          decided_at: instant(deps),
          reason,
          next_step: next,
          ncr_id: ncr?.id ?? null,
        },
        row,
      );
      // Nothing more is tested of a rejected lot. What is being approved goes on.
      for (const t of testsOf(g, row.id))
        if (["PLANNED", "SAMPLED", "SENT"].includes(t.state) && t.paper === "NONE")
          g.s.save(tests, { state: "CANCELLED" }, t);
      settleLine(g, line, "FAILED", { reason, report: row.reference });
      const keeper = g.s.role("SK", g.projectId);
      if (left > 0 && keeper)
        g.s.assign(
          "qa-lot-return:" + row.id,
          keeper.id,
          g.projectId,
          "inv",
          "Return to the supplier · " + item,
          row.reference + " · " + line.grn_no + " · " + reason,
          today(deps),
          receiptsPath + "?" + new URLSearchParams({ project: g.projectId, id: line.grn_id }),
          "inv.grn.view",
        );
      // The memo for a debit note: the value of what is left and goes back. Material
      // whose order is awaited may have no value yet; the memo names its quantity.
      post(g, "supplier_rejection", {
        type: "QA_LOT",
        id: row.id,
        number: row.reference,
        amountPaise: Math.round((line.value_paise * left) / line.accepted_milli),
        quantityMilli: left,
        wbsCode: line.wbs_code,
        party: row.supplier,
        memo: true,
      });
      return page(deps, r);
    });
  }
  return [
    ["get", "/qa/lots", testView, listLots],
    ["get", "/qa/lots/:id", testView, page],
    ["post", "/qa/lots/:id/certificate", testEnter, certificate],
    ["post", "/qa/lots/:id/accept", lotApprove, accept],
    ["post", "/qa/lots/:id/reject", lotApprove, reject],
  ];
}
// A result that failed stops what is left of the lot at once, also where the hold
// is off or the lot was accepted on earlier tests. The Quality Manager decides.
export function stopLot(g, lotId, words) {
  const lot = g.s.find(lots, lotId),
    line = lineOf(g, lot);
  if (lot.state === "REJECTED") return;
  if (lot.state === "ACCEPTED")
    g.s.save(lots, { state: "OPEN", decided_by: null, decided_at: null, reason: null, on_certificate: 0 }, lot);
  if (line.quality_state !== "HOLD") setWord(g, line.id, "HOLD", { reason: words });
}
// ---------- tests by days ----------
// The next test of a line whose days have passed since the last one: one day before
// it is due. A material asks for it only while some of it is in the store; water
// has no receipt and starts with its plan.
export function periodicTests(g) {
  let made = 0;
  for (const plan of g.s.all(
    "SELECT * FROM qa_test_plans WHERE company_id=? AND project_id=? AND state='IN_FORCE' AND lines_json LIKE '%\"RUN\"%' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  )) {
    const free = !plan.category_code && plan.item_ids_json === "[]",
      kept =
        free ||
        g.s.one(
          `SELECT 1 FROM qa_material_lots t JOIN qa_test_plans p ON p.id=t.plan_id JOIN inv_grn_lines l ON l.id=t.grn_line_id
           WHERE t.company_id=? AND t.project_id=? AND p.material=? AND t.state<>'REJECTED' AND l.accepted_milli>l.used_milli+l.returned_milli AND t.deleted_at IS NULL LIMIT 1`,
          g.s.c,
          g.projectId,
          plan.material,
        );
    if (!kept) continue;
    for (const l of linesOf(plan)) {
      if (l.frequency !== "RUN" || !l.everyDays) continue;
      const last = lastOf(g, plan.material, l.key);
      if (!last && !free) continue;
      const due = last
        ? offset(last.due_on, l.everyDays)
        : offset(indiaDay(plan.created_at), l.dueDays);
      if (last && due > offset(g.day, 1)) continue;
      addTest(g, plan, l, {
        kind: "PERIODIC",
        reference: nextNumber(g, "PT", undefined, { byServer: true }),
        item_id: last?.item_id ?? null,
        counted_milli: last?.counted_milli ?? null,
        // After a stop of the material the test is due now and not weeks ago.
        due_on: due < g.day ? g.day : due,
      });
      made++;
    }
  }
  return made;
}
// Once a day for every project, by the clock of the server.
const looked = new WeakMap();
export function scheduledTests(deps) {
  const day = today(deps),
    done = looked.get(deps.db);
  if (done === day) return;
  for (const p of deps.db
    .prepare("SELECT DISTINCT company_id,project_id FROM qa_test_plans WHERE state='IN_FORCE' AND deleted_at IS NULL")
    .all()) {
    const actor = { companyId: p.company_id, userId: "scheduler" };
    if (!isEnabled(deps.db, testFlag, deps.config.mode, p.company_id)) continue;
    atomic(deps.db, () =>
      periodicTests({ deps, actor, s: store(deps, actor), projectId: p.project_id, day }),
    );
  }
  looked.set(deps.db, day);
}
