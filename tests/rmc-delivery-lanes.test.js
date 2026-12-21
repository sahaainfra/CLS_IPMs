import test from "node:test";
import assert from "node:assert/strict";
import { lane, lanes, trips } from "../src/server/modules/rmc/delivery.js";
test("Dispatch, arrival, unload, receipt and rejection lanes", () => {
  const t = { state: "DISPATCHED" };
  for (const [i, step] of [
    {},
    { departed_at: "a" },
    { state: "ARRIVED" },
    { unload_start: "b" },
    { state: "RECEIVED" },
    { state: "REJECTED" },
  ].entries())
    assert.equal(lane(Object.assign(t, step)), lanes[i]);
  assert.equal(lane({ ...t, state: "ARRIVED", unload_end: "c" }), "At site");
});
test("Turns use return or next departure, without averaging unfinished trips", () => {
  const day = "2026-12-18",
    at = (h) => day + "T" + h + ":00.000Z";
  const row = {
    project_id: "A",
    truck_no: "TM-3",
    equipment_id: "a",
    quantity_milli: 7000,
    day,
  };
  const result = trips(
    [
      { ...row, departed_at: at("12:00") },
      { ...row, departed_at: at("09:00"), returned_at: at("10:00") },
      {
        ...row,
        departed_at: at("10:30"),
        state: "REJECTED",
        quantity_milli: 4000,
      },
      row,
    ],
    day,
    day,
  );
  assert.deepEqual(result, [
    {
      projectId: "A",
      truckNo: "TM-3",
      equipmentId: "a",
      trips: 3,
      averageTurnMinutes: 75,
      loadMilli: 6000,
      rejected: 1,
    },
  ]);
});
