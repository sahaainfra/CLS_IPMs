import { check } from "../eng/validators.js";
import { integer } from "./sheets.js";
export const addons = [
  "utilities",
  "overhead",
  "profit",
  "contingency",
  "insurance",
  "escalation",
];
export function setting(s, code) {
  const row = s.one(
    "SELECT * FROM est_settings WHERE company_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    code,
  );
  return row && { ...row, value: JSON.parse(row.payload) };
}
export function setDefaults(s, code, value) {
  check(
    [
      "est.margin.target",
      "est.unbalanced.band",
      "est.gst.treatment",
      "est.addons.default",
    ].includes(code),
  );
  if (code === "est.addons.default")
    check(
      value &&
        addons.every((k) => integer(value[k], 0, 100000)) &&
        Object.keys(value).every((k) => addons.includes(k)),
    );
  else if (code === "est.gst.treatment")
    check(["CREDIT", "LOAD"].includes(value), 422, "Choose a GST treatment");
  else check(integer(value, 0, 100000));
  return s.save(
    "est_settings",
    { code, payload: JSON.stringify(value) },
    setting(s, code),
  );
}
