import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import { milestoneLink } from "../src/shared/milestoneLink.js";
import { exposure } from "../src/server/modules/plan/milestones.js";
test("Forecast links, achieved, late, early, payment risk and capped LD", async () => {
  const api = await login("sravani.t"),
    projectId = "NH44-B",
    q = "?projectId=" + projectId;
  assert.equal(
    milestoneLink({ code: "LVR-A.MS-14" }, [{ code: "M-14" }]).code,
    "M-14",
  );
  const d = (await api("plan/schedules" + q)).rows[0];
  const path = "plan/schedules/" + d.id + "/milestones" + q;
  await (
    await login("anitha.r")
  )("plan/schedules/" + d.id + "/milestones", "GET", undefined, 403);
  const { rows } = await api(path),
    m = (code) => rows.find((r) => r.code === code);
  assert.equal(m("M-13").status, "22 days late · At risk");
  assert.equal(m("M-13").payment, 1075000000);
  assert.equal(m("M-20").ld.amount, 1419000000);
  assert.equal(m("M-01").status, "Achieved");
  assert.equal(m("M-11").status, "On track");
  assert.equal(
    exposure({ ld_bp: 5, ld_cap_bp: 1000, value_paise: 86000000000 }, 300)
      .amount,
    8600000000,
  );
  const lake = (await api("plan/milestones?projectId=LVR-A")).rows;
  assert.equal(lake.find((r) => r.code === "M-25").status, "9 days early");
  assert.equal(lake.find((r) => r.code === "M-15").status, "5 days late");
  assert.equal(
    (await (await login("prasad.n"))(path)).rows.find((r) => r.code === "M-13")
      .payment,
    null,
  );
  db.prepare("UPDATE proj_milestones SET forecast_date=NULL WHERE id=?").run(
    m("M-13").project_milestone_id,
  );
  await api("plan/schedules/calculate", "POST", {
    projectId,
    id: d.id,
    version: d.version,
  });
  assert.equal(
    db
      .prepare("SELECT forecast_date FROM proj_milestones WHERE id=?")
      .get(m("M-13").project_milestone_id).forecast_date,
    "2027-04-22",
  );
  assert.equal(
    (await api("proj/projects/NH44-B/milestones")).rows.find(
      (r) => r.code === "M-13",
    ).forecastDate,
    "2027-04-22",
  );
  assert.equal(
    db
      .prepare(
        "SELECT forecast_date FROM ctr_milestones WHERE project_id='NH44-B' AND code='M-13'",
      )
      .get().forecast_date,
    "2027-04-22",
  );
});
