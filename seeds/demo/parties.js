import { loadConfig } from "../../src/server/platform/config/index.js";
import { ensureSeries } from "../../src/server/modules/core/numbering/index.js";
import { withFinance } from "../../src/server/modules/fin/changes.js";
import { writeJournal } from "../../src/server/modules/fin/journals.js";
import {
  letterReply,
  letterSent,
  quarterLetters,
} from "../../src/server/modules/fin/parties/letters.js";
import { postingsRun } from "../../src/shared/finPostings.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
// The party ledgers of the demo: two balances from before the ERP, each a journal
// of its own series OP. The advance of Kiran J stands there without his name, so
// the control account of the staff advances differs from the employees until a
// voucher puts it right. The letter to Deccan TMT Traders for 30 Sep comes back
// with another figure. The part runs once.
const advance = 240000,
  steel = 1864000000,
  invoice = 60000000;
export function seedParties(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-10-01T04:30:00Z";
    const deps = withFinance({ db, config, clock: () => Date.parse(at) }),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (
      s.one(
        "SELECT 1 FROM fin_journals WHERE company_id=? AND voucher_type='OP' LIMIT 1",
        s.c,
      )
    )
      return 0;
    ensureSeries(db, {
      companyId: s.c,
      series: "OP",
      format: "{PREFIX}/{YY}/{SEQ:4}",
      reset: "YEARLY",
      createPermission: postingsRun,
    });
    const account = (code) =>
        s.one(
          "SELECT id FROM fin_accounts WHERE company_id=? AND code=?",
          s.c,
          code,
        ).id,
      steelFirm = { code: "DTT", name: "Deccan TMT Traders" },
      open = (no, day, narration, lines) =>
        writeJournal(s, {
          projectId: "LVR-A",
          voucherType: "OP",
          kind: "OPENING",
          postingDate: day,
          module: "fin",
          sourceType: "OPENING_BALANCE",
          sourceId: no,
          sourceNo: no,
          sourceKey: "OPENING_BALANCE|" + no,
          narration,
          lines: lines.map((l) => ({ project: "LVR-A", ...l })),
        });
    open("Staff advance", "2026-04-01", "Staff advance of Kiran J", [
      { accountId: account("160003"), debitPaise: advance },
      { accountId: account("310001"), creditPaise: advance },
    ]);
    open("Steel to Sep 2026", "2026-09-30", "Steel supplied and not paid", [
      { accountId: account("310001"), debitPaise: steel },
      {
        accountId: account("230001"),
        creditPaise: steel,
        partner: steelFirm,
      },
    ]);
    quarterLetters(s, "2026-09-30");
    const naveen = s.person("CLS:naveen.k"),
      { id } = s.one(
        "SELECT id FROM fin_balance_confirmations WHERE company_id=? AND party_code=? AND as_of='2026-09-30'",
        s.c,
        steelFirm.code,
      );
    at = "2026-10-03T05:30:00Z";
    letterSent(deps, naveen, id, { how: "POST" });
    at = "2026-10-12T06:00:00Z";
    letterReply(deps, naveen, id, {
      answer: "DIFFERS",
      repliedBy: "Accounts of Deccan TMT Traders",
      theirPaise: -(steel + invoice),
      words: "Their statement has one invoice more",
      items: [
        {
          text: "Invoice DTT/880 has not reached us. The goods receipt note is asked for",
          amountPaise: -invoice,
        },
      ],
    });
    return count() - before;
  });
}
