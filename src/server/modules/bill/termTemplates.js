// A template of a tender loads into the billing terms of a client contract. The
// first call shows line by line what it would fill; only a second one, with
// confirm, writes it into a draft version. A value that a bill followed stays,
// a term of Step 11 is only compared, and what the tender leaves open goes to
// the points to raise as a question.
import {
  controls,
  ownField,
  sourceRefused,
  templates,
  termsEdit,
} from "../../../shared/billTerms.js";
import { homeView } from "../../../shared/bill.js";
import { check, valid } from "../eng/validators.js";
import { raisePoints, pointsOf } from "../proj/pointsToRaise.js";
import { atomic } from "../updates/store.js";
import {
  addClause,
  billsWith,
  changed,
  clauseFields,
  clausesOf,
  draftOf,
  getClauses,
  getTerms,
  putTerms,
  standing,
  termsScope,
} from "./contractTerms.js";
import {
  nitClauses,
  nitParts,
  nitPoints,
  nitProjectTerms,
  nitSource,
  nitTerms,
} from "./nitTemplate.js";
import { online } from "./service.js";
import { asColumns, ownValues, projectLabel, projectValues, same } from "./termRows.js";
const sources = {
  GOV_EPC_2024: {
    source: nitSource,
    parts: nitParts,
    terms: nitTerms,
    project: nitProjectTerms,
    clauses: nitClauses,
    points: nitPoints,
  },
};
// The template with the parts of this contract in place of its own.
function forContract(g, from, parts) {
  const chosen = {};
  for (const [key, id] of Object.entries(parts ?? {})) {
    check(Object.hasOwn(from.parts, key), 422, "Choose a part of this contract");
    if (id) chosen[key] = id;
  }
  const ids = Object.values(chosen);
  check(ids.every(valid) && new Set(ids).size === ids.length, 422, "Choose two parts that differ");
  const named = ({ part, ...r }) => ({
    ...r,
    ...(chosen[part] ? { partId: chosen[part] } : { part: from.parts[part] }),
  });
  const { partMinimum, certifyingChain, ...rest } = from.terms;
  return {
    // A minimum counts for a part of the contract, so it needs both of them.
    missing: ids.length < Object.keys(from.parts).length ? { partMinimum } : {},
    values: changed(g, {}, {
      ...rest,
      certifyingChain: certifyingChain.map(named),
      ...(ids.length === Object.keys(from.parts).length && {
        partMinimum: partMinimum.map(named),
      }),
    }),
  };
}
const nameOf = (c) => (c.clause_no ?? c.no) + "|" + (c.title ?? "");
export function loadTemplate(deps, r) {
  const { actor, body: b = {} } = r;
  check(actor?.userId, 401, "Sign in required");
  online(b);
  const g = termsScope(deps, actor, b.contractId, termsEdit),
    from = sources[Object.hasOwn(sources, b.template ?? "") ? b.template : ""];
  check(from, 422, "Choose a template");
  return atomic(deps.db, () => {
    const { force, next } = standing(g);
    check(next?.state !== "SUBMITTED", 409, "This version waits for approval");
    const base = next ?? force,
      now = ownValues(base),
      kept = billsWith(g).length ? ownValues(force) : {};
    check(now.template !== b.template, 409, "This template is loaded already");
    const { values, missing } = forContract(g, from, b.parts),
      line = (key, value, state) => ({
        key,
        label: ownField(key).label,
        kind: ownField(key).kind,
        value,
        now: now[key] ?? null,
        state,
      }),
      terms = [
        ...Object.entries(values).map(([key, value]) =>
          line(
            key,
            value,
            same(now[key], value)
              ? "SAME"
              : kept[key] !== undefined
                ? "KEPT"
                : now[key] === undefined
                  ? "FILL"
                  : "CHANGE",
          ),
        ),
        ...Object.entries(missing).map(([key, value]) =>
          line(
            key,
            value.map((r) => ({ ...r, part: from.parts[r.part] })),
            "NEEDS_PARTS",
          ),
        ),
      ],
      held = projectValues(g.contract, g.terms),
      there = clausesOf(g, base?.id),
      known = new Set(there.map(nameOf)),
      raised = new Set(pointsOf(g.contract).map((p) => p.item)),
      plan = {
        template: { key: b.template, name: templates[b.template], source: from.source },
        parts: Object.entries(from.parts).map(([key, name]) => ({ key, name })),
        terms,
        // What Step 11 holds: the same there, or to be changed there.
        project: Object.entries(from.project).map(([key, value]) => ({
          key,
          label: projectLabel(key),
          kind: {
            minimumPaise: "MONEY",
            priceVariation: "YESNO",
            consumption: "BANDS",
          }[key] ?? "PERCENT",
          value,
          now: held[key] ?? null,
          state: same(held[key], value) ? "SAME" : "DIFFERS",
          ...(!same(held[key], value) && { note: sourceRefused }),
        })),
        clauses: from.clauses.map((c) => ({
          no: c.no,
          title: c.title,
          rule: c.rule,
          note: controls[c.control].note,
          state: known.has(nameOf(c)) ? "KEPT" : "FILL",
        })),
        points: from.points.map((item) => ({
          item,
          state: raised.has(item) ? "SAME" : "FILL",
        })),
      };
    if (b.confirm !== true) return { plan };
    const row = draftOf(g, {
      newVersion: true,
      note: "Template " + templates[b.template] + ", " + from.source,
    });
    g.s.save(
      "bill_contract_terms",
      asColumns({
        ...ownValues(row),
        ...Object.fromEntries(
          terms
            .filter((t) => ["FILL", "CHANGE"].includes(t.state))
            .map((t) => [t.key, t.value]),
        ),
        template: b.template,
      }),
      row,
    );
    let last = clausesOf(g, row.id).at(-1)?.position ?? 0;
    for (const c of from.clauses)
      if (!known.has(nameOf(c))) addClause(g, row.id, ++last, clauseFields(c));
    raisePoints(g, from.points);
    return { plan, id: row.id };
  });
}
export const routes = [
  ["get", "/bill/terms", homeView, getTerms],
  ["put", "/bill/terms", termsEdit, putTerms],
  ["get", "/bill/term-clauses", homeView, getClauses],
  ["post", "/bill/terms/load-template", termsEdit, loadTemplate],
];
