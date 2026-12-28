import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { db, actor } from "./catchup.js";
import { withBudget } from "../../src/server/modules/bud/service.js";
import { ledger } from "../../src/server/modules/bud/ledger.js";
import { files } from "../../src/server/modules/core/files/service.js";
import {
  addPhoto,
  checkGrn,
  createGrn,
  oneGrn,
  postGrn,
} from "../../src/server/modules/inv/grns.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import { post } from "../../src/server/modules/inv/posting.js";
import { withMdm } from "../../src/server/modules/mdm/service.js";
import {
  createOrder,
  submitOrder,
} from "../../src/server/modules/proc/orders.js";
import { withProc } from "../../src/server/modules/proc/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
// The services of Stores at one moment, and the short words of its tests.
export const lake = "LVR-A",
  bridge = "NH44-B";
export const moment = (time) =>
  withMdm(
    withBudget(
      withProc(
        withInv({
          db,
          clock: () => Date.parse(time),
          config: { mode: "test", demo: true },
        }),
      ),
    ),
  );
let n = 0;
export const key = () => "receipt-" + n++;
export const refuses = (run, status, message) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, status, e.stack);
    assert.match(e.message, message);
    return true;
  });
export const inside = (run) => {
  db.exec("SAVEPOINT trial");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO trial;RELEASE trial");
  }
};
const picture = readFileSync(
  new URL("../../seeds/demo/challan.png", import.meta.url),
);
export function photo(deps, who, id, purpose = "CHALLAN") {
  const f = files(deps).generatedSitePhoto(
    actor(who),
    {
      projectId: oneGrn(deps, actor(who), id).project,
      name: "photo.png",
      purpose,
    },
    picture,
    key(),
  );
  return addPhoto(deps, actor(who), id, { purpose, fileId: f.id }, key());
}
export const row = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) =>
    db
      .prepare(sql)
      .all(...args)
      .map((r) => ({ ...r }));
export const storeId = (code) =>
  row("SELECT id FROM inv_stores WHERE code=?", code).id;
export const itemRow = (name, project = lake) =>
  row(
    "SELECT * FROM mdm_items WHERE project_id=? AND name=? AND deleted_at IS NULL",
    project,
    name,
  );
export const vendorId = (code) =>
  row(
    "SELECT id FROM mdm_catalog WHERE page='partners' AND code=? AND deleted_at IS NULL",
    code,
  ).id;
export const stock = (code, name, project) => {
  const r = row(
    "SELECT quantity_milli q,value_paise v FROM inv_stock WHERE store_id=? AND item_id=?",
    storeId(code),
    itemRow(name, project).id,
  );
  return [r?.q ?? 0, r?.v ?? 0];
};
// Committed and actual of a project, in paise.
export const cost = (projectId = lake) => {
  const who = actor("mahesh.r"),
    rows = ledger(
      {
        deps: moment("2026-12-18T06:00Z"),
        actor: who,
        s: store({ db }, who),
        projectId,
      },
      { by: "wbs" },
    );
  return [
    rows.reduce((x, r) => x + r.committed, 0),
    rows.reduce((x, r) => x + r.actual, 0),
  ];
};
export const receive = (deps, who, body) =>
  createGrn(
    deps,
    actor(who),
    { challanNo: "CH/" + key(), vehicleNo: "TS 07 1234", ...body },
    key(),
  );
export const postIt = (deps, who, id) => postGrn(deps, actor(who), id, key());
export const check = (deps, who, id, more) =>
  checkGrn(deps, actor(who), id, more, key());
// Stock that a test needs on the shelf, with no paper of its own.
export const bring = (deps, code, name, inMilli, ratePaise) =>
  atomic(db, () =>
    post(
      {
        deps,
        actor: actor("naresh.p"),
        s: store(deps, actor("naresh.p")),
        projectId: lake,
      },
      {
        docType: "TRY",
        docId: key(),
        docNo: key(),
        movedOn: new Date(deps.clock()).toISOString().slice(0, 10),
        lines: [
          {
            lineId: key(),
            storeId: storeId(code),
            itemId: itemRow(name).id,
            inMilli,
            valuePaise: Math.round((inMilli * ratePaise) / 1000),
          },
        ],
      },
    ),
  );
export const use = (deps, code, name, outMilli, wbsCode, docNo = key()) =>
  atomic(db, () =>
    post(
      {
        deps,
        actor: actor("naresh.p"),
        s: store(deps, actor("naresh.p")),
        projectId: lake,
      },
      {
        docType: "INV_ISSUE",
        docId: docNo,
        docNo,
        movedOn: new Date(deps.clock()).toISOString().slice(0, 10),
        lines: [
          {
            lineId: docNo,
            storeId: storeId(code),
            itemId: itemRow(name).id,
            outMilli,
            wbsCode,
          },
        ],
      },
    ),
  );
// Material that came without an order, received and checked.
export function awaited(deps, body = {}, line = {}) {
  const { id } = receive(deps, "naresh.p", {
    storeId: storeId("LVR-YD"),
    withoutOrder: true,
    kind: "PO_TO_COME",
    vendorId: vendorId("SKA"),
    ...body,
    lines: [
      {
        itemCode: itemRow("M-sand").code,
        deliveredMilli: 100000,
        wbsCode: "LVR-A.01",
        ...line,
      },
    ],
  });
  photo(deps, "naresh.p", id);
  postIt(deps, "naresh.p", id);
  return check(deps, "kiran.j", id);
}
export const order = (deps, who, body) =>
  atomic(db, () => createOrder(deps, actor(who), body, key()));
export const submit = (deps, who, id) =>
  atomic(db, () => submitOrder(deps, actor(who), id, key()));
export function decide(deps, who, docType, docId, action = "approve") {
  const flow = workflow(deps),
    a = actor(who);
  return flow.transition(
    a,
    flow.protocol(a, { docType, docId }).taskId,
    "act",
    { action, comment: "Checked the paper" },
    key(),
  );
}
// Gives a person one more role in a project, for a role that the demo lacks.
export function giveRole(login, role_code, project_id = lake) {
  const next = {
    ...row("SELECT * FROM iam_assignments WHERE deleted_at IS NULL LIMIT 1"),
    id: "test-role-" + key(),
    user_id: actor(login).userId,
    role_code,
    project_id,
    expires_on: null,
  };
  db.prepare(
    `INSERT INTO iam_assignments(${Object.keys(next).join()}) VALUES(${Object.keys(
      next,
    )
      .map(() => "?")
      .join()})`,
  ).run(...Object.values(next));
  return login;
}
