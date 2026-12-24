import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login as signIn } from "./helpers/catchup.js";
import { commonKinds } from "../src/server/modules/mdm/common.js";
import {
  currencies,
  tdsSections,
} from "../src/server/modules/mdm/commonLists.js";
import { validateCatalog } from "../src/server/modules/mdm/catalog.js";
import { store } from "../src/server/modules/updates/store.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
const of = (data, code) => data.rows.find((r) => r.code === code);
test("a TDS section answers both section numbers and the vendors that use it", async () => {
  const data = await (await login("lakshmi.v"))("mdm/common/tds-sections");
  const works = of(data, "194C");
  assert.deepEqual([works.section, works.section2025], ["194C", "393"]);
  assert.deepEqual(
    works.vendors.map((v) => v.code),
    ["PILING"],
  );
  assert.equal(of(data, "194H").vendors.length, 0);
  assert.equal(of(data, "GST-TDS").section2025, "");
  assert.match(data.note, /^Check these sections and rates with the company/);
});
test("the number of the new Act changes through approval", async () => {
  const c = await (
    await login("lakshmi.v")
  )(
    "fin/changes",
    "POST",
    {
      reason: "Entry given by the tax adviser",
      items: [
        {
          kind: "TDS_SECTION",
          key: "194H",
          values: { section2025: "393, entry of the adviser" },
        },
      ],
    },
    202,
  );
  assert.deepEqual(c.items[0].changes, [
    { field: "section2025", old: "393", new: "393, entry of the adviser" },
  ]);
  assert.equal(
    of(tdsSections(deps, actor("lakshmi.v")), "194H").section2025,
    "393",
  );
});
test("a partner takes an active TDS section only", () => {
  const s = store(deps, actor("lakshmi.v")),
    partner = (tds) =>
      validateCatalog(
        s,
        "partners",
        "LVR-A",
        { kind: "Supplier", gstin: "", tds },
        () => true,
      );
  partner("194C");
  partner("");
  for (const code of ["NOPE", "GST-TDS"])
    assert.throws(() => partner(code), {
      status: 422,
      message: "Choose an active TDS section",
    });
});
test("a payment term of a contract cannot be blocked", async () => {
  const get = await login("lakshmi.v"),
    data = await get("mdm/common/payment-terms");
  const used = of(data, "CLIENT-RA30");
  assert.equal(used.contracts.length, 2);
  assert.equal(
    used.usedText,
    "Used by the contract of Lakeview Residency and NH-44 Bridge Package",
  );
  const block = (key, status) =>
    get(
      "fin/changes",
      "POST",
      {
        reason: "Not wanted any more",
        items: [{ kind: "PAYMENT_TERM", key, values: { state: "BLOCKED" } }],
      },
      status,
    );
  await block("CLIENT-RA30", 409);
  const s = store(deps, actor("lakshmi.v")),
    kind = commonKinds.PAYMENT_TERM;
  assert.throws(
    () =>
      kind.write(s, "CLIENT-RA30", {
        ...kind.read(s, "CLIENT-RA30"),
        state: "BLOCKED",
      }),
    { status: 409, message: used.usedText },
  );
  assert.equal(of(data, "SUP-45").usedText, "");
  await block("SUP-45", 202);
});
test("a rate is old after seven days", () => {
  const on = (day) => {
    const { rows } = currencies(
      { ...deps, clock: () => Date.parse(day + "T06:00:00Z") },
      actor("lakshmi.v"),
    );
    return Object.fromEntries(rows.map((r) => [r.code, r.old]));
  };
  assert.deepEqual(on("2026-12-25"), { USD: false, EUR: false, INR: false });
  assert.deepEqual(on("2026-12-26"), { USD: true, EUR: true, INR: false });
});
test("a bank account is masked for people who do not manage it", async () => {
  const get = await login("naveen.k"),
    { rows } = await get("fin/bank-accounts");
  assert.deepEqual(rows.map((r) => r.ending).sort(), ["0417", "2290"]);
  assert.ok(rows.every((r) => !("number" in r) && "lastChange" in r));
  const one = await get("fin/bank-accounts/" + rows[0].code);
  assert.ok(!one.number);
  assert.equal(
    db.prepare("SELECT count(*) n FROM fin_bank_accounts").get().n,
    2,
  );
});
