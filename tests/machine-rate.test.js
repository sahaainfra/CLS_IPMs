import test from "node:test";
import assert from "node:assert/strict";
import * as client from "../src/client/platform/rates/machineRate.js";
import * as server from "../src/shared/machineRate.js";
for (const [name, { machineRate, hireToHourly }] of Object.entries({
  client,
  server,
}))
  test(name + " machine conversions round to paise once", () => {
    assert.equal(hireToHourly(208000, "MONTH", 26, 8), 1000);
    assert.equal(hireToHourly(8004, "DAY", 26, 8), 1001);
    const m = {
      owningPaise: 10000,
      operatorPaise: 5000,
      repairsPaise: 1000,
      dieselPaise: 2400,
      hoursMilli: 3000,
      hoursPerDay: 9,
    };
    assert.equal(machineRate(m, { withDiesel: false }), 5333);
    assert.equal(machineRate(m, { withDiesel: true }), 6133);
    assert.equal(machineRate(m, { basis: "DAY" }), 55200);
    assert.equal(machineRate({ ...m, meter: "KM" }, { basis: "DAY" }), 6133);
    assert.throws(() => machineRate({ ...m, hoursMilli: 0 }));
  });
