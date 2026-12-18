import test from "node:test";
import assert from "node:assert/strict";
import { homeConfig } from "../src/client/modules/hr/home/homeConfig.js";
import { roster } from "../src/client/modules/hr/people.js";
import { hr } from "../src/client/modules/hr/index.js";
import { counts } from "../src/client/platform/workdesk/workFilters.js";
test("staff totals and project breakdowns", () => {
  const home = homeConfig(roster);
  assert.deepEqual(
    home.tiles.map((t) => t.values),
    [
      [498, 322, 176],
      [474, 305, 169],
      [6, 2, 4],
      [3, 1, 2],
    ],
  );
  assert.deepEqual(
    home.chart.data.map((row) => row.slice(1)),
    [
      [34, 18],
      [120, 60],
      [168, 98],
    ],
  );
  assert.deepEqual(counts(home.rows), { All: 6, Late: 3, Waiting: 1, Done: 1 });
  assert.equal(new Set(hr.map((p) => p.path)).size, 79);
});
import { alerts } from "../src/client/modules/hr/people.js";
test("expiry links open the correct person in the selected project", () => {
  for (const alert of alerts.filter((a) => a.id)) {
    const person = roster.find((p) => p.id === alert.id);
    assert.equal(person.name, alert.name);
    assert.equal(person.project, alert.project);
  }
});
