import { can } from "../../platform/authz/index.js";
import {
  grnFlag as flag,
  grnView,
  holdEdit,
  holdPath,
  qualityStates,
} from "../../../shared/stores.js";
import { testedCodes } from "../mdm/testMarks.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { chooseProject, invScope } from "./service.js";
import { marksOf } from "./needsTest.js";
import { leftOf, usedBy } from "./uses.js";
// Cement and steel stay held when a whole project is switched off.
const kept = testedCodes;
export const categories = (s, projectId) =>
  s.all(
    "SELECT * FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL ORDER BY code",
    s.c,
    projectId,
  );
// The category of an item: the one it was made with, the one it was given, or
// the one its code starts with.
export function categoryOf(g, item) {
  const { s } = g,
    made = s.one(
      "SELECT category_id FROM mdm_item_specs WHERE company_id=? AND id=?",
      s.c,
      item.id,
    )?.category_id,
    given = s.find("mdm_item_profiles", item.id)?.category_code,
    all = categories(s, item.project_id ?? g.projectId);
  return (
    all.find((c) => c.id === made) ??
    all.find((c) => c.code === (given || item.code.split("-")[0])) ??
    null
  );
}
// Whether an item needs a test: its own mark, or the mark of its category.
export function needsTest(g, item, category = categoryOf(g, item)) {
  const own = g.s.find("mdm_item_profiles", item.id)?.needs_test;
  return !!(own ?? category?.needs_test);
}
const level = (r, projectId, code) =>
  r.project_id === projectId && r.category_code === code
    ? 0
    : r.project_id === projectId && !r.category_code
      ? 1
      : !r.project_id && r.category_code === code
        ? 2
        : !r.project_id && !r.category_code
          ? 3
          : null;
// The rule that decides: project and category, project, company and category,
// company. The newest row of a level is the one in force. A company that never
// changed it holds.
export function holdRule(s, projectId, code) {
  const rows = s
    .all(
      "SELECT * FROM inv_quality_hold_rules WHERE company_id=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC",
      s.c,
    )
    .map((r) => ({ ...r, level: level(r, projectId, code) }))
    .filter((r) => r.level !== null);
  return (
    rows.sort((a, b) => a.level - b.level)[0] ?? {
      hold: 1,
      level: 3,
      reason: null,
      created_by: null,
      created_at: null,
    }
  );
}
// What Quality does with a received line: hook(g, receipt, line). It runs inside the
// posting, after the line has its word (src/server/modules/qa/lots.js).
export const receiptHooks = new Set();
// What a contract says of a material, in words: hook(g, category code). The sheet of the
// hold shows it, because without a hold the test of the contract stays due.
export const contractWords = new Set();
// A line whose lot has a test that failed: no rule and no release opens it.
const failedLot = (s, lineId) =>
  !!s.one(
    `SELECT 1 FROM qa_material_lots t JOIN qa_tests x ON x.lot_id=t.id
     WHERE t.company_id=? AND t.grn_line_id=? AND x.passed=0 AND x.state<>'CANCELLED' AND x.deleted_at IS NULL AND t.deleted_at IS NULL`,
    s.c,
    lineId,
  );
// The word a received line is posted with.
export function wordOnArrival(g, item) {
  const category = categoryOf(g, item);
  if (!needsTest(g, item, category)) return "NO_TEST";
  return holdRule(g.s, g.projectId, category?.code ?? null).hold
    ? "HOLD"
    : "NO_REPORT";
}
// The company's own rule belongs to the Project Director of every project.
const mayCompany = (s, actor) =>
  actor.roles.some((r) => r.code === "PD") &&
  s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    )
    .every((p) => can(actor, holdEdit, { projectId: p.code }));
const held = (s, projectId, code = null) =>
  s
    .all(
      `SELECT l.*,d.reference,d.project_id AS place,i.name AS item,i.code AS item_code,i.project_id AS item_project FROM inv_grn_lines l
       JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id
       WHERE l.company_id=? AND l.quality_state='HOLD' AND d.state='POSTED' AND l.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.reference`,
      s.c,
    )
    .filter((l) => !projectId || l.place === projectId)
    .filter(
      (l) =>
        !code ||
        categoryOf(
          { s, projectId: l.place },
          { id: l.item_id, code: l.item_code, project_id: l.item_project },
        )?.code === code,
    );
export function listHolds(deps, actor, asked, item = "") {
  const { projects, project } = chooseProject(deps, actor, asked, grnView),
    g = invScope(deps, actor, project, grnView, flag),
    { s } = g;
  const said = (r) => ({
    hold: !!r.hold,
    level: r.level,
    reason: r.reason,
    by: (r.created_by && s.person(r.created_by)?.name) ?? null,
    on: r.created_at,
  });
  const named = s
    .all(
      `SELECT i.id,i.code,i.name,i.project_id,p.needs_test FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id
       WHERE i.company_id=? AND i.project_id=? AND p.needs_test=1 AND i.deleted_at IS NULL`,
      s.c,
      project,
    )
    .map((i) => categoryOf(g, i)?.code);
  return {
    projects,
    project,
    canEdit: can(actor, holdEdit, { projectId: project }),
    canCompany: mayCompany(s, actor),
    project_rule: said(holdRule(s, project, null)),
    heldLines: held(s, project).length,
    rows: categories(s, project)
      .filter((c) => c.needs_test || named.includes(c.code))
      .map((c) => ({
        code: c.code,
        name: c.name,
        kept: kept.includes(c.code),
        heldLines: held(s, project, c.code).length,
        contract: [...contractWords].flatMap((say) => say(g, c.code)),
        ...said(holdRule(s, project, c.code)),
      })),
    // Which materials need a test at all. The Quality Manager says so.
    tests: marksOf(g, item),
    history: s
      .all(
        "SELECT * FROM inv_quality_hold_rules WHERE company_id=? AND (project_id IS NULL OR project_id=?) AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 50",
        s.c,
        project,
      )
      .map((r) => ({
        id: r.id,
        category: r.category_code,
        company: !r.project_id,
        ...said(r),
      })),
  };
}
export function changeHold(deps, actor, b) {
  check(actor?.userId, 401, "Sign in required");
  const projectId = b?.projectId || null,
    code = b?.categoryId || null,
    s = store(deps, actor);
  check(
    projectId ? can(actor, holdEdit, { projectId }) : mayCompany(s, actor),
    403,
    "Stores access denied",
  );
  if (projectId) invScope(deps, actor, projectId, holdEdit, flag);
  check(typeof b.hold === "boolean", 422, "Choose On or Off");
  const reason = String(b.reason ?? "").trim();
  check(
    reason.length >= 10 && reason.length <= 500,
    422,
    "Give the reason in 10 letters or more",
  );
  check(
    !code ||
      s.one(
        "SELECT 1 FROM mdm_catalog WHERE company_id=? AND page='categories' AND code=? AND state='APPROVED' AND deleted_at IS NULL",
        s.c,
        code,
      ),
    422,
    "Choose a material of the list",
  );
  return atomic(deps.db, () => {
    const add = (category_code, hold, why = reason) =>
      s.save("inv_quality_hold_rules", {
        project_id: projectId,
        category_code,
        hold: +hold,
        reason: why,
      });
    // Read before the change: cement and steel keep what they have now.
    const stay =
      !b.hold && !code && projectId
        ? kept.filter((c) => {
            const r = holdRule(s, projectId, c);
            return r.hold && r.level > 0;
          })
        : [];
    add(code, b.hold);
    for (const c of stay)
      add(c, true, "Stays On when the project is switched Off");
    let released = 0;
    if (!b.hold && b.releaseHeld === true)
      for (const l of held(s, projectId, code)) {
        const g = { deps, actor, s, projectId: l.place },
          item = s.find("mdm_items", l.item_id),
          rule = holdRule(s, l.place, categoryOf(g, item)?.code ?? null);
        if (rule.hold || failedLot(s, l.id)) continue;
        setWord(g, l.id, "NO_REPORT", { reason });
        released++;
      }
    const places = projectId
      ? [projectId]
      : s
          .all(
            "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
            s.c,
          )
          .map((p) => p.code);
    const what =
      (code
        ? s.one(
            "SELECT name FROM mdm_catalog WHERE company_id=? AND page='categories' AND code=? AND deleted_at IS NULL",
            s.c,
            code,
          ).name
        : "All materials") +
      ": " +
      (b.hold ? "On" : "Off");
    for (const place of places)
      for (const role of ["QCMGR", "QCE", "SK"]) {
        const who = s.role(role, place, actor.userId);
        // The Quality Manager is told; without one, the Quality Engineer.
        if (!who || (role === "QCE" && s.role("QCMGR", place))) continue;
        const id = [
          "inv-hold",
          instant(deps),
          place,
          code ?? "all",
          who.id,
        ].join(":");
        s.assign(
          id,
          who.id,
          place,
          "inv",
          "Hold until test report · " + what,
          reason,
          today(deps),
          holdPath + "?" + new URLSearchParams({ project: place }),
          grnView,
        );
      }
    return { released };
  });
}
// Changes the word of one received line, and of its lot.
export function setWord(g, lineId, word, { reason = null, report } = {}) {
  const { s } = g,
    line = s.find("inv_grn_lines", lineId);
  check(Object.hasOwn(qualityStates, word), 422, "Choose the result");
  s.save(
    "inv_grn_lines",
    {
      quality_state: word,
      on_hold: +(word === "HOLD"),
      quality_reason: reason,
      quality_by: s.me,
      quality_on: today(g.deps),
      ...(report !== undefined && { test_report: report }),
    },
    line,
  );
  const lot = s.one(
    "SELECT * FROM inv_lots WHERE company_id=? AND source_id=? AND deleted_at IS NULL",
    s.c,
    lineId,
  );
  if (lot)
    s.save(
      "inv_lots",
      {
        quality_state: word,
        ...(word === "PASSED" && { released_on: today(g.deps) }),
      },
      lot,
    );
}
// The result of a test, or the release of one line without a report.
export function releaseLine(deps, actor, grnId, lineId, b) {
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor),
    line = s.find("inv_grn_lines", String(lineId)),
    grn = line && s.find("inv_grns", line.grn_id);
  check(
    grn && [grn.id, grn.reference].includes(String(grnId)),
    404,
    "Receipt unavailable",
  );
  const g = invScope(deps, actor, grn.project_id, grnView, flag),
    holds = (code) =>
      actor.roles.some(
        (r) =>
          r.code === code && (!r.projectId || r.projectId === grn.project_id),
      ),
    quality = ["QCE", "QCMGR"].some(holds);
  check(
    quality || holds("PM"),
    403,
    "Only the Quality Engineer or the Project Manager can release",
  );
  check(grn.created_by !== s.me, 403, "The receiver cannot release");
  check(grn.state === "POSTED", 409, "The receipt is not posted");
  const word = b?.result ?? "NO_REPORT",
    report = String(b?.testReport ?? "").trim(),
    reason = String(b?.reason ?? "").trim();
  check(
    ["PASSED", "FAILED", "NO_REPORT"].includes(word),
    422,
    "Choose the result",
  );
  check(line.quality_state !== "NO_TEST", 409, "This item needs no test");
  check(
    line.quality_state !== "FAILED",
    409,
    "A failed test stops the material. Nothing opens it.",
  );
  if (word === "NO_REPORT") {
    check(line.quality_state === "HOLD", 409, "The line is not on hold");
    check(
      reason.length >= 10 && reason.length <= 500,
      422,
      "Give the reason in 10 letters or more",
    );
  } else {
    check(quality, 403, "Only Quality enters a test result");
    check(
      valid(report) && report.length <= 60,
      422,
      "Enter the number of the test report",
    );
  }
  check(
    !failedLot(s, line.id),
    409,
    "A failed test stops the material. Nothing opens it.",
  );
  // With a lot in Quality the result is the decision about the lot.
  check(
    word === "NO_REPORT" ||
      !s.one(
        "SELECT 1 FROM qa_material_lots WHERE company_id=? AND grn_line_id=? AND deleted_at IS NULL",
        s.c,
        line.id,
      ),
    409,
    "This material has a lot in Quality. The Quality Manager accepts or rejects it there",
  );
  return atomic(deps.db, () =>
    settleLine(g, line, word, { reason: reason || null, report: report || null }),
  );
}
// The word of a decided line. When it failed, the people who decide what happens
// with the material that is used already are told where it is.
export function settleLine(g, line, word, { reason, report }) {
  const { deps, s } = g,
    grn = s.find("inv_grns", line.grn_id);
  setWord(g, line.id, word, { reason, report });
  const slips = word === "FAILED" ? usedBy(s, line.id) : [];
  if (word === "FAILED") {
    const item = s.find("mdm_items", line.item_id);
    for (const role of ["PM", "QCMGR", "QCE"]) {
      const who = s.role(role, grn.project_id);
      if (!who) continue;
      s.assign(
        "inv-failed:" + line.id + ":" + who.id,
        who.id,
        grn.project_id,
        "inv",
        qualityStates.FAILED + " · " + item.name,
        grn.reference +
          " · " +
          (slips.length
            ? "Used already: " +
              slips
                .map((u) => [u.docNo, u.wbsCode].filter(Boolean).join(" · "))
                .join(", ")
            : "Nothing was used"),
        today(deps),
        "/inv/grn?" +
          new URLSearchParams({ project: grn.project_id, id: grn.id }),
        grnView,
      );
    }
  }
  const now = s.find("inv_grn_lines", line.id);
  return {
    id: line.id,
    qualityState: now.quality_state,
    word: qualityStates[now.quality_state],
    leftMilli: leftOf(now),
    usedIn: slips,
  };
}
