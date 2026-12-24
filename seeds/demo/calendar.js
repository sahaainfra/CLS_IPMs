import { workflow } from "../../src/server/platform/workflow/service.js";
import {
  saveDrafts,
  submitDrafts,
} from "../../src/server/modules/core/companyHolidays.js";
import { seedHolidays } from "../../src/server/modules/core/holidaySources.js";
import { holidayResolver } from "../../src/server/modules/core/companyHolidays.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";

// Demo projects in three states and a few approved company holidays.
export function seedCalendar(db, config) {
  if (!config?.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = {
    db,
    config,
    workflowResolvers: { CORE_HOLIDAY: null },
    now: () => Date.now(),
  };
  deps.workflowResolvers.CORE_HOLIDAY = holidayResolver(deps);
  return atomic(db, () => {
    const s = store(deps, { companyId: "CLS", userId: "seed" });
    seedHolidays(deps, { companyId: "CLS", userId: "seed" });
    for (const [code, state] of [
      ["LVR-A", "TS"],
      ["NH44-B", "AP"],
    ]) {
      const project = s.one(
        "SELECT * FROM proj_projects WHERE company_id=? AND code=?",
        s.c,
        code,
      );
      if (project && !project.state_code)
        s.save(
          "proj_projects",
          { state_code: state, state_source: "HAND" },
          project,
        );
    }
    const site = "NH44-B-SITE-MP";
    if (
      s.one(
        "SELECT 1 FROM proj_projects WHERE company_id=? AND code='NH44-B'",
        s.c,
      ) &&
      !s.one(
        "SELECT 1 FROM proj_sites WHERE company_id=? AND code=?",
        s.c,
        site,
      )
    )
      s.save("proj_sites", {
        project_id: "NH44-B",
        code: site,
        name: "Material yard, Madhya Pradesh",
        state_code: "MP",
        state_source: "HAND",
      });
    const hr = s.person("CLS:suresh.k"),
      director = s.person("CLS:ravi.s");
    if (
      !hr ||
      !director ||
      s.one(
        "SELECT 1 FROM core_company_holidays WHERE company_id=? AND scope='COMPANY'",
        s.c,
      )
    )
      return;
    const listed = (state, name) =>
      s.one(
        "SELECT holiday_on AS date,name_en AS name,name_te AS nameTe FROM core_state_holidays WHERE company_id=? AND state_code=? AND holiday_year=2027 AND name_en LIKE ? AND deleted_at IS NULL ORDER BY holiday_on",
        s.c,
        state,
        name,
      );
    const rows = [
      ...["Republic Day%", "Independence Day%", "%Gandhi%"].map((name) => ({
        scope: "COMPANY",
        decision: "HOLIDAY",
        ...listed("AP", name),
      })),
      ...["TS", "AP"].map((state) => ({
        scope: "STATE",
        scopeId: state,
        decision: "HOLIDAY",
        sitesWork: true,
        ...listed(state, "%Ugadi%"),
      })),
      {
        scope: "STATE",
        scopeId: "MP",
        decision: "HOLIDAY",
        ...listed("MP", "Holi (%"),
      },
    ].filter((r) => r.date);
    saveDrafts(deps, hr, { rows });
    const { batches } = submitDrafts(deps, hr, "demo-holidays");
    const flow = workflow(deps),
      { taskId } = flow.protocol(director, {
        docType: "CORE_HOLIDAY",
        docId: batches[0],
      });
    flow.transition(
      director,
      taskId,
      "act",
      { action: "approve" },
      "demo-holidays-approve",
    );
    // The demo holidays are not news, so nobody's Home starts with them.
    db.prepare(
      "UPDATE ui_work_items SET deleted_at=updated_at WHERE company_id=? AND id LIKE 'holiday-news:%' AND deleted_at IS NULL",
    ).run(s.c);
  });
}
