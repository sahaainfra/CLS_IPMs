import { login } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
test("WBS codes, BOQ links, weighted progress and duplicate generation", async () => {
  const api = await login("sravani.t"),
    site = await login("kiran.j");
  for (const [projectId, wbs, mode, count] of [
    ["LVR-A", "LVR-A.03.004", "TEMPLATE", 20],
    ["NH44-B", "NH44-B.04.001", "BOQ", 8],
  ]) {
    const q = "?projectId=" + projectId,
      d = (await api("plan/schedules" + q)).rows[0];
    const body = {
      projectId,
      scheduleId: d.id,
      wbs,
      mode,
      title: "Next cycle",
      chain: true,
      template: "RCC",
    };
    for (const path of ["generate", "generate/preview"])
      await api("plan/" + path, "POST", { ...body, prefix: "wrong" }, 422);
    const preview = await api("plan/generate/preview", "POST", body);
    assert.equal(preview.rows.length, count);
    if (mode === "BOQ") {
      assert.ok(preview.rows.slice(0, 6).every((r) => r.existing));
      assert.deepEqual(
        preview.rows.slice(6).map((r) => [r.code, r.quantity_milli]),
        [
          [wbs + "-P7", 192000],
          [wbs + "-P8", 192000],
        ],
      );
      continue;
    }
    assert.ok(
      preview.rows.some((r) => r.code === wbs + "-TB-S11" && r.existing),
    );
    const path = "plan/schedules/" + d.id + "/activities" + q + "&groupBy=wbs";
    const scopedPath = "plan/schedules/" + d.id + "/activities?groupBy=wbs";
    await (
      await login("prasad.n")
    )(scopedPath, "GET", undefined, 403);
    const sections = (await api(scopedPath)).rows;
    assert.equal(sections.find((r) => r.code === null).budget, null);
    const section = sections.find((r) => r.code === wbs);
    assert.equal(section.budget.amountPaise, 11714680800);
    assert.equal(section.lines[0].quantity_milli, 18640000);
    const sum = (f) =>
      section.activities.reduce((v, t) => v + t.duration * f(t), 0);
    assert.equal(
      section.percent,
      Math.round(sum((t) => t.progress_bp) / sum(() => 1)) / 100,
    );
    assert.equal(
      (await site(path)).rows.find((r) => r.code === wbs).budget,
      null,
    );
    assert.equal(
      (await api("bud/budgets/" + section.budget.id + q)).revision,
      0,
    );
    await site("bud/budgets/" + section.budget.id + q, "GET", undefined, 403);
    const created = await api("plan/generate", "POST", body);
    assert.ok(created.created > 0);
    assert.equal((await api("plan/generate", "POST", body)).created, 0);
    const a = (
      await api("plan/activities" + q + "&scheduleId=" + created.id)
    ).rows.find((r) => r.wbs_code === wbs);
    const link = "plan/activities/" + a.id + "/boq",
      data = {
        projectId,
        lineIds: [section.lines[0].id],
        quantityMilli: 1000,
        version: a.version,
      };
    await site(link, "PUT", data, 403);
    await api(link, "PUT", data);
  }
});
