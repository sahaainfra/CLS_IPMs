// The penalties of December (ERP-122): two violations through their approval steps, each
// with its draft debit note, and the answer of Krishna Piling to the second one. The
// schedule, the violations and the penalty of the client are made in hse.js. All of it is
// invented, and all of it goes through the services.
import { hash } from "../../src/server/platform/auth/crypto.js";
import { acknowledge, answerer } from "../../src/server/modules/ctr/debitAnswer.js";
import { entry, noteScope, update } from "../../src/server/modules/ctr/debitNotes.js";
import { decidePenalty, proposePenalty } from "../../src/server/modules/hse/violations.js";
import { atomic, instant, offset } from "../../src/server/modules/updates/store.js";
import { debitMake } from "../../src/shared/debitNotes.js";
import { hseDesk } from "./hse.js";
export function seedHsePenaltyRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = hseDesk(db, config, { SDN: debitMake }),
    { s, at, call } = d,
    changes = () => s.one("SELECT total_changes() n").n,
    find = (reference) => s.one("SELECT * FROM hse_observations WHERE company_id=? AND reference=?", s.c, reference);
  // Without the two violations there is nothing to do.
  if (!find("OBS-0451") || find("OBS-0451").penalty_state) return 0;
  const before = changes();
  return atomic(db, () => {
    for (const [reference, sdn, steps] of [
      ["OBS-0447", 5, [["farhan.s", "2026-12-15 17:20"], ["naveen.t", "2026-12-16 09:30"], ["venkat.s", "2026-12-16 11:00"]]],
      ["OBS-0451", 4, [["anil.r", "2026-12-17 17:10"], ["naveen.t", "2026-12-18 08:50"], ["ramesh.p", "2026-12-18 09:30"]]],
    ]) {
      const { id } = find(reference),
        [[maker, made], ...approvers] = steps;
      at(made);
      call(proposePenalty, maker, {}, { id }, "demo-penalty-" + reference);
      for (const [login, time] of approvers) {
        at(time);
        d.number("SDN", sdn);
        call(decidePenalty, login, { action: "approve" }, { id }, `demo-penalty-${reference}-${login}`);
      }
    }
    d.number("SDN", 6);
    // The Quantity Surveyor sends SDN-0005, and Ramakrishna P agrees to it with the code.
    at("2026-12-16 16:00");
    const qs = d.who("mounika.s"),
      id = s.one("SELECT id FROM ctr_debit_notes WHERE company_id=? AND reference='SDN-0005'", s.c).id;
    call(update, "mounika.s", { costCode: "SOH-STAFF" }, { id });
    const g = noteScope(d.deps, qs, id, debitMake),
      who = answerer(g),
      code = "000122",
      sent = instant(d.deps);
    g.s.save(
      "ctr_debit_notes",
      {
        state: "SENT",
        sent_by: qs.userId,
        sent_at: sent,
        answer_due_at: offset(sent.slice(0, 10), 3) + sent.slice(10),
        representative: who.name,
        masked_mobile: "******" + who.mobile.slice(-4),
        code_check: hash(code + ":" + who.mobile),
        code_at: sent,
        attempts: 0,
        history: entry(g, "Sent", who.name),
      },
      g.note,
    );
    at("2026-12-17 11:30");
    call(acknowledge, "mounika.s", { code }, { id }, "demo-sdn-5-yes");
    return changes() - before;
  });
}
