// What the tests of the permits share: calls as the pages make them, on the demo of 18 Dec
// 2026, 10:40. A test that changes the demo takes it back.
import assert from "node:assert/strict";
import { actor, db, deps as base } from "./catchup.js";
import { advance, clock } from "./auth.js";
import { hseDesk } from "../../seeds/demo/hse.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { withEngg } from "../../src/server/modules/engg/index.js";
import { withHse } from "../../src/server/modules/hse/index.js";
import { authorisePermit, issuePermit, requestPermit } from "../../src/server/modules/hse/permits.js";
import { withQa } from "../../src/server/modules/qa/index.js";
import { withSite } from "../../src/server/modules/site/index.js";
import { createItem } from "../../src/server/modules/site/workItems.js";
export const deps = withHse(withQa(withCtr(withSite(withEngg({ ...base, clock }))))),
  lake = "LVR-A",
  bridge = "NH44-B",
  tc2 = "CLS:LVR-A:machine:TC-2",
  spot = { [lake]: { lat: 17.4, lng: 78.48 }, [bridge]: { lat: 15.83, lng: 78.05 } },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  later = (hours) => new Date(clock() + hours * 3600000).toISOString(),
  permit = (reference) => one("SELECT * FROM hse_permits WHERE reference=?", reference),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  worker = (code) => one("SELECT id FROM hse_workers WHERE code=?", code).id,
  gates = (gate) => one("SELECT count(*) n FROM hse_gate_log WHERE ? IS NULL OR gate=?", gate ?? null, gate ?? null).n,
  call = (fn, who, body, params, k = key()) => fn(deps, { actor: actor(who), body, params, query: body }, k),
  // A refused call leaves nothing behind but its row in the log, as over HTTP.
  fails = (fn, status, message) => {
    let error;
    db.exec("SAVEPOINT f");
    try {
      fn();
    } catch (e) {
      error = e;
    }
    db.exec("ROLLBACK TO f; RELEASE f");
    assert.ok(error, "refused");
    assert.deepEqual([error.status, message ? error.message : ""], [status, message ?? ""]);
    error.afterRollback?.();
  },
  undone = (fn) => {
    const before = clock();
    db.exec("SAVEPOINT t");
    try {
      return fn();
    } finally {
      db.exec("ROLLBACK TO t; RELEASE t");
      advance(before - clock());
    }
  };
let desk,
  shot = 0;
export const start = () => {
  now("2026-12-18T05:10:00Z");
  desk = hseDesk(db, { mode: "test", demo: true });
};
export const photos = (who, project, n) =>
    Array.from({ length: n }, () => desk.photo(who, project, "ptw-" + ++shot, new Date(clock()).toISOString().slice(0, 16).replace("T", " "))),
  // A planned work of today that belongs to Kiran J at Lakeview and to Gopal K at NH-44.
  work = (more = {}, projectId = lake, who = projectId === lake ? "kiran.j" : "gopal.k") =>
    one(
      "SELECT * FROM site_work_items WHERE id=?",
      createItem(deps, { actor: actor(who), body: { projectId, kind: "PLAN", title: "Edge rail", dueOn: "2026-12-18", day: "2026-12-18", ...more } }, key()),
    ),
  ask = (who, more = {}, k = key()) => call(requestPermit, who, { projectId: lake, from: later(3), to: later(7), ...more }, undefined, k),
  issue = (who, id, more = {}) => {
    const p = one("SELECT * FROM hse_permits WHERE id=?", id);
    return call(
      issuePermit,
      who,
      {
        version: p.version,
        place: spot[p.project_id],
        answers: Object.fromEntries(JSON.parse(p.lines_json).map((l) => [l.key, true])),
        photoIds: photos(who, p.project_id, 2),
        ...more,
      },
      { id },
    );
  },
  authorise = (who, id) => call(authorisePermit, who, { version: one("SELECT version FROM hse_permits WHERE id=?", id).version }, { id }),
  // Asked for, issued and authorised: active from now on.
  activePermit = (who, more = {}) => {
    const p = ask(who, { from: later(0), to: later(6), urgentReason: "The crew is waiting", ...more }),
      engineer = p.projectId === lake ? ["anil.r", "ramya.d"] : ["farhan.s", "srikanth.m"];
    issue(engineer[0], p.id);
    return p.highRisk ? authorise(engineer[1], p.id) : p;
  };
