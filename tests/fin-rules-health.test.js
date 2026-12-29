import assert from "node:assert/strict";
import test from "node:test";
import { actor, db } from "./helpers/catchup.js";
import { inside, moment, row } from "./helpers/receipts.js";
import {
  registerSubledger,
  registerTaxFigure,
  rulesHealth,
} from "../src/server/modules/fin/health.js";
import { accountOptions } from "../src/shared/finOptions.js";
const now = moment("2026-12-18T05:10Z"),
  health = (who = "lakshmi.v") => rulesHealth(now, actor(who)),
  rule = (key) => health().rules.find((r) => r.key === key),
  words = (key) => [rule(key).state, rule(key).count];

test("the five rules answer, and none says Passing for a thing that is not there", () => {
  const { day, rules } = health();
  assert.equal(day, "2026-12-18");
  assert.deepEqual(
    rules.map((r) => r.key),
    ["POSTED_ONCE", "SUBLEDGERS", "CLOSED_PERIOD", "EDIT_LOG", "TAX_MASTERS"],
  );
  const { n } = row(
    "SELECT count(*) n FROM core_posting_queue WHERE journal_id IS NULL AND deleted_at IS NULL",
  );
  assert.ok(n > 0);
  assert.deepEqual(words("POSTED_ONCE"), ["FAILING", n]);
  assert.deepEqual(rule("SUBLEDGERS").state, "NOT_CHECKED");
  assert.deepEqual(rule("SUBLEDGERS").lines[0].text, "There is no general ledger yet");
  assert.deepEqual(words("CLOSED_PERIOD"), ["PASSING", 0]);
  assert.deepEqual(words("EDIT_LOG"), ["PASSING", 0]);
  // The figures that the switched-on options need, each named once.
  const needed = new Set(
    accountOptions.filter((o) => o.figure && o.standard.on).map((o) => o.figure),
  );
  assert.deepEqual(words("TAX_MASTERS"), ["FAILING", needed.size]);
  assert.deepEqual(new Set(rule("TAX_MASTERS").lines.map((l) => l.text)), needed);
});
test("a party ledger made unequal turns its word red", () =>
  inside(() => {
    // Two books of a test: what the clients owe, line by line and as one account.
    db.exec(`CREATE TEMP TABLE t_party(name TEXT,paise INTEGER);CREATE TEMP TABLE t_control(paise INTEGER);
      INSERT INTO t_party VALUES('NHAI',30000000),('Lakeview Developers',12000000);INSERT INTO t_control VALUES(42000000)`);
    const end = registerSubledger("CLIENTS", "Clients", (s) => [
      {
        name: "Clients",
        ledgerPaise: s.one("SELECT sum(paise) n FROM t_party").n,
        controlPaise: s.one("SELECT paise n FROM t_control").n,
      },
    ]);
    try {
      assert.deepEqual(words("SUBLEDGERS"), ["PASSING", 0]);
      db.exec("UPDATE t_party SET paise=paise-1 WHERE name='NHAI'");
      assert.deepEqual(words("SUBLEDGERS"), ["FAILING", 1]);
      assert.equal(rule("SUBLEDGERS").lines[0].differencePaise, -1);
      // Switched off, the rule is not checked. It does not pass.
      db.exec(`INSERT INTO fin_options(id,company_id,created_at,created_by,updated_at,updated_by,key,value)
        VALUES('t','CLS','2026-12-18','test','2026-12-18','test','fin.opt.subledger_daily_check','{"on":false}')`);
      assert.equal(rule("SUBLEDGERS").state, "NOT_CHECKED");
    } finally {
      end();
    }
  }));
test("a posting that failed or came for a closed year is counted", () =>
  inside(() => {
    const before = rule("POSTED_ONCE").count,
      q = row("SELECT id,project_id,posting_date FROM core_posting_queue WHERE state='WAITING' AND project_id='LVR-A' LIMIT 1");
    db.prepare(
      "UPDATE core_posting_queue SET state='FAILED',failure_reason='Period closed',updated_at='2026-12-18T05:00:00Z' WHERE id=?",
    ).run(q.id);
    assert.equal(rule("POSTED_ONCE").count, before);
    assert.deepEqual(rule("POSTED_ONCE").lines[0], { text: "Failed: {n}", n: 1 });
    db.prepare(
      "UPDATE core_financial_years SET state='Closed' WHERE project_id=? AND ? BETWEEN starts_on AND ends_on",
    ).run(q.project_id, q.posting_date);
    assert.deepEqual(words("CLOSED_PERIOD"), ["FAILING", 1]);
    // An entry in the books takes the paper off the list.
    db.prepare(
      "UPDATE core_posting_queue SET state='PICKED',journal_id='JV-1',picked_at='2020-01-01' WHERE id=?",
    ).run(q.id);
    assert.equal(rule("POSTED_ONCE").count, before - 1);
    assert.deepEqual(words("CLOSED_PERIOD"), ["PASSING", 0]);
  }));
test("a hole in the edit log is seen", () =>
  inside(() => {
    const c = row("SELECT id FROM fin_changes LIMIT 1");
    db.exec("PRAGMA defer_foreign_keys=ON");
    // The database refuses it since ERP-160: the lock is taken away first.
    db.exec("DROP TRIGGER core_audit_chain_no_delete");
    db.prepare(
      "DELETE FROM core_audit_chain WHERE audit_id IN (SELECT id FROM core_audit WHERE entity='fin_changes' AND record_id=?)",
    ).run(c.id);
    assert.equal(rule("EDIT_LOG").state, "FAILING");
  }));
test("a tax figure with a dated master leaves the list, and a party section without one joins it", () =>
  inside(() => {
    const before = rule("TAX_MASTERS").count,
      end = registerTaxFigure("Cash payment limit", (s, day) => day >= "2026-04-01");
    try {
      assert.equal(rule("TAX_MASTERS").count, before - 1);
    } finally {
      end();
    }
    const p = row("SELECT json_extract(details,'$.tds') t FROM mdm_catalog WHERE page='partners' AND state='APPROVED' AND COALESCE(json_extract(details,'$.tds'),'')<>'' LIMIT 1");
    const { n } = row("SELECT count(*) n FROM mdm_catalog WHERE page='partners' AND state='APPROVED' AND deleted_at IS NULL AND json_extract(details,'$.tds')=?", p.t);
    db.prepare("UPDATE mdm_tds_sections SET deleted_at='2026-12-18' WHERE code=?").run(p.t);
    assert.equal(rule("TAX_MASTERS").count, before + n);
  }));
test("a person of one project counts the papers of that project", () =>
  inside(() => {
    db.prepare("DELETE FROM iam_assignments WHERE user_id='CLS:naveen.k' AND project_id IS NOT 'NH44-B'").run();
    const { n } = row(
      "SELECT count(*) n FROM core_posting_queue WHERE journal_id IS NULL AND deleted_at IS NULL AND project_id='NH44-B'",
    );
    assert.equal(health("naveen.k").rules[0].count, n);
  }));
