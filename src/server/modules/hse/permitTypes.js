// The permit types of the company with their checklist, certificates, PPE, hours
// and conflicts. The Safety Manager keeps them. A permit copies the lines of its type,
// so a later change never touches a permit at work.
import {
  certificateKinds,
  permitCodes,
  permitFlag,
  permitView,
  rulesEdit,
} from "../../../shared/hse.js";
import { listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { everywhere } from "../engg/service.js";
import { sameVersion, wholeOf } from "../site/service.js";
import { atomic, store } from "../updates/store.js";
import { option } from "./options.js";
import { hseProjects, oneOf } from "./service.js";
const types = "hse_permit_types";
// The company of a change that is not of one project.
function companyScope(deps, actor, flag) {
  hseProjects(deps, actor, null, rulesEdit, flag);
  const s = store(deps, actor);
  check(everywhere(s, actor, rulesEdit), 403, "Safety access denied");
  return { deps, actor, s, projectId: null };
}
const lineKey = /^[A-Z][A-Z0-9_]{1,39}$/;
// One line of a checklist. stop: No here refuses the permit. locked: no project
// switches it off.
export function lineOf(l) {
  check(lineKey.test(l?.key ?? ""), 422, "Check the lines");
  return {
    key: l.key,
    text: textOf(l.text, "Write the text of the line", { needed: true, most: 200 }),
    stop: !!l.stop,
    locked: !!l.locked,
  };
}
export function savePermitType(deps, { actor, body: b }) {
  const g = companyScope(deps, actor, permitFlag),
    code = oneOf(b?.code, permitCodes, "Choose the permit type"),
    certificates = listOf(b.certificates, "Choose the certificates", 10),
    conflicts = listOf(b.conflicts, "Choose the permit types", 10),
    lines = listOf(b.lines, "Check the lines", 60).map(lineOf),
    hours = wholeOf(b.maxHours, "Check the hours", { most: 24 }),
    // From this height or depth a work item needs the permit.
    fromMilli = wholeOf(b.fromMilli, "Check the height or the depth", { most: 1e6 });
  check(certificates.every((k) => Object.hasOwn(certificateKinds, k)), 422, "Choose the certificates");
  check(
    conflicts.every((k) => Object.hasOwn(permitCodes, k) && k !== code),
    422,
    "Choose the permit types",
  );
  check(lines.length && new Set(lines.map((l) => l.key)).size === lines.length, 422, "Check the lines");
  check(hours !== 0, 422, "Check the hours");
  return atomic(deps.db, () => {
    const old = typeOf(g, code);
    if (old) sameVersion(old, b, () => typeView(old));
    g.s.save(
      types,
      {
        code,
        title: textOf(b.title, "Write the title", { needed: true }),
        risk: b.highRisk ? "HIGH" : "NORMAL",
        certificates_json: JSON.stringify(certificates),
        lines_json: JSON.stringify(lines),
        ppe_json: JSON.stringify(
          listOf(b.ppe, "Check the PPE", 20).map((x) => textOf(x, "Check the PPE", { needed: true })),
        ),
        conflicts_json: JSON.stringify(conflicts),
        gas_test: Number(!!b.gasTest),
        isolation: Number(!!b.isolation),
        max_hours: hours,
        from_milli: fromMilli,
      },
      old,
    );
    return typeView(typeOf(g, code));
  });
}
export const typeOf = (g, code) =>
  valid(code)
    ? g.s.one("SELECT * FROM hse_permit_types WHERE company_id=? AND code=? AND deleted_at IS NULL", g.s.c, code)
    : null;
// The work that the gates hold: every permit type but the general one. No option names
// these, so none can take a type away from the gates.
export const isGated = (code) => code !== "GEN" && Object.hasOwn(permitCodes, code);
// High risk: the option of the project names the type. It asks for the JSA and for the
// Construction Manager, and has no say in the gates.
export const isHighRisk = (g, code) => option(g, "high_risk_types").includes(code);
const typeView = (t) => ({
  id: t.id,
  version: t.version,
  code: t.code,
  title: t.title,
  highRisk: t.risk === "HIGH",
  certificates: JSON.parse(t.certificates_json),
  lines: JSON.parse(t.lines_json),
  ppe: JSON.parse(t.ppe_json),
  conflicts: JSON.parse(t.conflicts_json),
  gasTest: !!t.gas_test,
  isolation: !!t.isolation,
  maxHours: t.max_hours,
  fromMilli: t.from_milli,
});
export const listTypes = (deps, { actor }) => {
  hseProjects(deps, actor, null, permitView, permitFlag);
  const s = store(deps, actor);
  return {
    rows: s
      .all("SELECT * FROM hse_permit_types WHERE company_id=? AND deleted_at IS NULL ORDER BY code", s.c)
      .map(typeView),
  };
};
export const routes = [
  ["get", "/hse/permit-types", permitView, listTypes],
  ["put", "/hse/permit-types", rulesEdit, savePermitType],
];
