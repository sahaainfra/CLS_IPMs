import { can } from "../../platform/authz/index.js";
import {
  grnFlag as flag,
  grnView,
  holdPath,
  testEdit,
} from "../../../shared/stores.js";
import { check } from "../eng/validators.js";
import { markCategory, markItem, markOf } from "../mdm/testMarks.js";
import { atomic, instant, today } from "../updates/store.js";
import { categories, categoryOf } from "./holds.js";
import { invScope } from "./service.js";
// The materials that wait for a test report. The mark is on the category, and
// an item may have its own. It acts on receipts from then on.
const saidOf = (g, column, value) => {
  const r = g.s.one(
    `SELECT reason,created_by,created_at FROM inv_test_marks WHERE company_id=? AND project_id=? AND ${column}=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    value,
  );
  return {
    reason: r?.reason ?? null,
    by: (r && g.s.person(r.created_by)?.name) ?? null,
    on: r?.created_at ?? null,
  };
};
const itemRow = (g, i) => ({
  code: i.code,
  name: i.name,
  category: categoryOf(g, i)?.name ?? null,
  needsTest: markOf(i.needs_test),
  categoryNeedsTest: markOf(categoryOf(g, i)?.needs_test),
  ...saidOf(g, "item_id", i.id),
});
const items = (g, where, ...args) =>
  g.s
    .all(
      `SELECT i.id,i.code,i.name,i.project_id,p.needs_test FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id
       WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND i.deleted_at IS NULL AND ${where} ORDER BY i.name LIMIT 50`,
      g.s.c,
      g.projectId,
      ...args,
    )
    .map((i) => itemRow(g, i));
export function marksOf(g, find = "") {
  const text = String(find ?? "").trim();
  check(text.length <= 80, 422, "The text is too long");
  return {
    canEdit: can(g.actor, testEdit, { projectId: g.projectId }),
    categories: categories(g.s, g.projectId).map((c) => ({
      code: c.code,
      name: c.name,
      needsTest: markOf(c.needs_test),
      ...saidOf(g, "category_code", c.code),
    })),
    items: items(g, "p.needs_test IS NOT NULL"),
    found:
      text.length > 1
        ? items(
            g,
            "(instr(lower(i.name),lower(?))>0 OR instr(lower(i.code),lower(?))>0)",
            text,
            text,
          ).slice(0, 10)
        : [],
  };
}
const words = (needs) =>
  needs === null ? "As its category" : needs ? "Needs a test" : "No test needed";
export function changeNeedsTest(deps, actor, b) {
  const g = invScope(deps, actor, b?.projectId, testEdit, flag),
    { s, projectId } = g,
    reason = String(b.reason ?? "").trim(),
    needs = b.needsTest ?? null;
  check(
    reason.length >= 10 && reason.length <= 500,
    422,
    "Give the reason in 10 letters or more",
  );
  check(
    typeof needs === "boolean" || (b.needsTest === null && b.itemCode),
    422,
    "Choose Needs a test or No test needed",
  );
  const category =
      b.categoryId &&
      categories(s, projectId).find((c) => c.code === b.categoryId),
    item =
      b.itemCode &&
      s.one(
        "SELECT * FROM mdm_items WHERE company_id=? AND project_id=? AND code=? COLLATE NOCASE AND deleted_at IS NULL",
        s.c,
        projectId,
        String(b.itemCode),
      );
  check(
    !category !== !item && !(b.categoryId && b.itemCode),
    422,
    "Choose a material of the list",
  );
  const now = category
    ? category.needs_test
    : s.find("mdm_item_profiles", item.id)?.needs_test;
  check(markOf(now) !== needs, 422, "It has this mark already");
  return atomic(deps.db, () => {
    if (category) markCategory(deps, s, actor, category, needs);
    else markItem(s, item.id, needs);
    s.save("inv_test_marks", {
      project_id: projectId,
      category_code: category?.code ?? null,
      item_id: item?.id ?? null,
      needs_test: needs === null ? null : +needs,
      reason,
    });
    const what = (category ?? item).name + ": " + words(needs);
    for (const role of ["PM", "QCE", "SK"]) {
      const who = s.role(role, projectId, actor.userId);
      if (!who) continue;
      s.assign(
        [
          "inv-test",
          instant(deps),
          projectId,
          category?.code ?? item.id,
          who.id,
        ].join(":"),
        who.id,
        projectId,
        "inv",
        "Test before use · " + what,
        reason,
        today(deps),
        holdPath + "?" + new URLSearchParams({ project: projectId }),
        grnView,
      );
    }
    return marksOf(g);
  });
}
