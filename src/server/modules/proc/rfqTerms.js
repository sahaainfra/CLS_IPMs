import {
  fillText,
  numberClauses,
  percent,
} from "../../../shared/orderTerms.js";
import { priceBases } from "../../../shared/procurement.js";
import { check } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { groupOf, snapshot } from "./orderTerms.js";
import {
  byCode,
  inUse,
  libraryNo,
  templateFor,
  templateOut,
  templatesInUse,
  termsOn,
} from "./terms.js";
// A request carries the terms that the order will have. They are kept with it,
// so vendor and buyer mean the same words when a later version is approved.
const orderTypeOf = { MATERIAL: "PO", HIRE: "HIRE", SERVICE: "SERVICE" };
export function templateChoices(g) {
  if (!termsOn(g.deps, g.s.c)) return [];
  const active = byCode(inUse(g.s));
  return templatesInUse(g.s)
    .filter((t) => [null, g.projectId].includes(t.project_id))
    .map((t) => templateOut(g.s, t, active));
}
export function termsToAsk(g, kind, lines, templateId) {
  if (!termsOn(g.deps, g.s.c)) return {};
  const type = orderTypeOf[kind],
    template = templateId
      ? templatesInUse(g.s).find(
          (t) =>
            t.id === templateId &&
            t.order_type === type &&
            [null, g.projectId].includes(t.project_id),
        )
      : templateFor(g.s, type, groupOf(g, type, lines), g.projectId);
  check(
    !templateId || template,
    422,
    "Choose a template of this kind of order",
  );
  if (!template) return {};
  return {
    tc_template_id: template.id,
    terms_json: JSON.stringify({
      templateId: template.id,
      libraryNo: libraryNo(g.s),
      clauses: snapshot(g, template),
    }),
  };
}
const later = "______";
// The clauses of a request in words. What only the order knows stays open.
export function askedTerms(g, rfq, vendor) {
  if (!rfq.terms_json || !termsOn(g.deps, g.s.c)) return null;
  const { templateId, libraryNo, clauses } = JSON.parse(rfq.terms_json),
    template = g.s.find("proc_tc_templates", templateId),
    project = g.s.one(
      "SELECT name,place FROM proj_projects WHERE company_id=? AND code=?",
      g.s.c,
      g.projectId,
    ),
    values = {
      vendor: vendor?.name ?? null,
      project: project.name,
      deliverySite: [project.name, project.place].filter(Boolean).join(", "),
      ldPctPerWeek: percent(template.ld_week_bp),
      ldCapPct: percent(template.ld_cap_bp),
      warrantyMonths: template.warranty_months,
      priceBasis: priceBases.DELIVERED,
    },
    rows = clauses.flatMap(({ clauseId, on }, position) => {
      const c = on && g.s.find("proc_tc_clauses", clauseId);
      return c
        ? [
            {
              code: c.code,
              category: c.category,
              title: c.title,
              text: fillText(c.text, values, later),
              position,
              included: true,
            },
          ]
        : [];
    });
  return {
    templateId,
    template: template.name,
    libraryNo,
    count: rows.length,
    groups: numberClauses(rows).map((x) => ({
      title: x.title,
      no: x.no,
      clauses: x.clauses.map(({ code, no, title, text }) => ({
        code,
        no,
        title,
        text,
      })),
    })),
  };
}
const kept = (g, quoteId) =>
  g.s.all(
    "SELECT * FROM proc_quote_tc_exceptions WHERE company_id=? AND quote_id=? AND deleted_at IS NULL ORDER BY created_at,rowid",
    g.s.c,
    quoteId,
  );
const clausesAsked = (g, rfq) =>
  new Map(
    (askedTerms(g, rfq)?.groups ?? []).flatMap((x) =>
      x.clauses.map((c) => [c.code, c]),
    ),
  );
export function exceptionsOf(g, rfq, quoteId) {
  const rows = kept(g, quoteId);
  if (!rows.length) return [];
  const asked = clausesAsked(g, rfq);
  return rows.map((r) => ({
    code: r.clause_code,
    no: asked.get(r.clause_code)?.no ?? null,
    title: asked.get(r.clause_code)?.title ?? r.clause_code,
    words: r.words,
  }));
}
// What the vendor does not accept as written, in the vendor's own words.
export function saveExceptions(g, rfq, quoteId, list) {
  check(Array.isArray(list) && list.length <= 200, 422, "Check the exceptions");
  const asked = clausesAsked(g, rfq),
    old = kept(g, quoteId);
  check(
    new Set(list.map((x) => x?.code)).size === list.length,
    422,
    "A clause is there twice",
  );
  for (const x of list) {
    const words = typeof x?.words === "string" ? x.words.trim() : "";
    check(asked.has(x?.code), 422, "Choose a clause of this request");
    check(
      words.length >= 5 && words.length <= 1000,
      422,
      "Write what the vendor says",
    );
    const before = old.find((r) => r.clause_code === x.code);
    if (before?.words !== words)
      g.s.save(
        "proc_quote_tc_exceptions",
        {
          project_id: g.projectId,
          quote_id: quoteId,
          clause_code: x.code,
          words,
        },
        before,
      );
  }
  for (const r of old)
    if (!list.some((x) => x.code === r.clause_code))
      g.s.save(
        "proc_quote_tc_exceptions",
        { deleted_at: instant(g.deps) },
        r,
      );
}
