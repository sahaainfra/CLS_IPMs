// The scenario of the samples of lots at the outside laboratory (ERP-109): the lots of
// ERP-108 with TPS-0011, and before them the cement LOT-0027 whose report is late.
// tests/qa-contract-rules.test.js and e2e/qa-thirdparty.spec.js load it.
import { takeSample } from "../../src/server/modules/qa/testSteps.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { packAndSend } from "./qaContract.js";
import { lotsDesk, receipt, seedQaLots } from "./qaLots.js";
export function seedQaExternal(db, config) {
  const made = seedQaLots(db, config);
  if (!made) return 0;
  const d = lotsDesk(db, config),
    { s, at, call } = d,
    bridge = "NH44-B",
    changes = () => s.one("SELECT total_changes() n").n,
    before = changes();
  return (
    made +
    atomic(db, () => {
      at("2026-11-27 10:00");
      d.number("LOT", 27);
      const lot = receipt(d, {
        projectId: bridge,
        storeCode: "NH44-MS",
        itemCode: "CEM-00902",
        milli: 15000,
        vendor: "KCD",
        challanNo: "KCD/2204",
        madeOn: "2026-11-20",
      });
      d.number("LOT", 33);
      const tests = s.all("SELECT * FROM qa_tests WHERE company_id=? AND lot_id=? ORDER BY rowid", s.c, lot.id);
      at("2026-11-27 12:00");
      for (const t of tests)
        call(
          takeSample,
          "yusuf.m",
          {
            version: t.version,
            sampledOn: "2026-11-27",
            photoIds: [d.photo("yusuf.m", bridge, "sample-" + t.reference.replace("/", "-"), "2026-11-27 12:00")],
          },
          { kind: "material", id: t.id },
          "demo-sample-" + t.id,
        );
      packAndSend(d, "yusuf.m", {
        no: "TPS-0008",
        projectId: bridge,
        tests: tests.filter((t) => t.line_key !== "DAY28").map((t) => ({ kind: "material", id: t.id })),
        title: "LOT-0027, cement OPC 53",
        testAsked: "Setting, strength at 3 and 7 days, fineness",
        pieces: 1,
        pieceUnit: "sealed bag",
        element: "LOT-0027",
        sealNo: "S-4431",
        packed: "2026-11-27 17:00",
        sent: "2026-11-28 10:00",
        expectedOn: "2026-12-05",
        carrier: "Site vehicle, Anjaneyulu",
        atLab: "2026-11-28 15:00",
      });
      d.number("TPS", 14);
      return changes() - before;
    })
  );
}
