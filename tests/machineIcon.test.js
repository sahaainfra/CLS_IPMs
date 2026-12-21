import test from "node:test";
import assert from "node:assert/strict";
import { machineIcon } from "../src/client/platform/design/machineIcon.js";
test("Equipment class previews and canonical types", () => {
  for (const [className, key] of Object.entries({
    "Excavator 20 t": "excavator",
    "JCB 3DX backhoe loader": "backhoe",
    "DG set 125 kVA": "dg-set",
    "Piling rig": "machine",
  }))
    assert.equal(machineIcon({ className }), "erp.cx." + key);
  assert.equal(
    machineIcon({ machineType: "MCH", className: "Excavator" }),
    "erp.cx.machine",
  );
  assert.equal(
    machineIcon({ category: "CRN", className: "Excavator" }),
    "erp.cx.crane",
  );
});
