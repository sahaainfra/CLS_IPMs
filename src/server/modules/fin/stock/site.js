// Material at site (ERP-178): what was issued to each work, and the secured advance of the
// client beside the materials that it covers. A project that keeps stock at its works
// (`inv.opt.site_stock`) sees what is issued and not built in yet; for every other project
// an issue is use, as the books post it.
import { siteStockOption } from "../../../../shared/finStock.js";
import { damagedBin, issueType, returnType } from "../../../../shared/stores.js";
import { homeView as billView } from "../../../../shared/bill.js";
import { can } from "../../../platform/authz/index.js";
import { securedOutstanding } from "../../bill/deductions.js";
import { materialsAtSite } from "../../bill/materialsAtSite.js";
import { contractRules } from "../../bill/options.js";
import { share, unitOf, valueOf } from "../../inv/posting.js";
import { standardsOf } from "../../inv/standards.js";
import { setting } from "../../inv/transferGst.js";
import { stockScope } from "./ledger.js";
const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0),
  since = "0001-01-01";
// Issued to the works less what came back, at the value of its slips.
const issued = (g, project) =>
  g.s.all(
    `SELECT l.wbs_code work,w.name workName,m.item_id itemId,i.code,i.name item,sum(m.out_milli-m.in_milli) milli,sum(CASE WHEN m.out_milli>0 THEN m.value_paise ELSE -m.value_paise END) paise
     FROM inv_stock_moves m LEFT JOIN inv_return_lines r ON m.doc_type='${returnType}' AND r.id=m.line_id JOIN inv_issues l ON l.id=coalesce(r.issue_line_id,m.line_id) JOIN inv_issue_slips d ON d.id=l.slip_id
     JOIN mdm_items i ON i.id=m.item_id LEFT JOIN proj_wbs w ON w.company_id=m.company_id AND w.project_id=m.project_id AND w.code=l.wbs_code AND w.deleted_at IS NULL
     WHERE m.company_id=? AND m.project_id=? AND m.doc_type IN ('${issueType}','${returnType}') AND m.moved_on<=? AND coalesce(m.bin,'')<>'${damagedBin}' AND d.plant_id IS NULL AND d.machine_id IS NULL AND l.wbs_code IS NOT NULL AND m.deleted_at IS NULL
     GROUP BY l.wbs_code,m.item_id HAVING milli<>0 OR paise<>0 ORDER BY l.wbs_code,i.name,i.code`,
    g.s.c,
    project,
    g.day,
  );
function works(g, project, keeps) {
  const own = { deps: g.deps, actor: g.actor, s: g.s, projectId: project },
    stores = g.s.all("SELECT id FROM inv_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL", g.s.c, project).map((x) => x.id),
    theory = new Map(),
    partOf = (r, unit) => {
      if (!theory.has(r.itemId)) theory.set(r.itemId, standardsOf(own, stores, { ...g.s.find("mdm_items", r.itemId), unit }, since, g.day));
      return theory.get(r.itemId).find((p) => p.kind === "WORK" && p.id === r.work);
    };
  return [...Map.groupBy(issued(g, project), (r) => r.work)].map(([work, rows]) => {
    const list = rows.map((r) => {
      const unit = unitOf(g.s, r.itemId),
        part = keeps ? partOf(r, unit) : null,
        builtMilli = part?.shouldMilli ?? null,
        left = builtMilli === null ? null : Math.max(0, r.milli - builtMilli);
      return {
        itemId: r.itemId,
        code: r.code,
        item: r.item,
        unit,
        issuedMilli: r.milli,
        issuedPaise: r.paise,
        ...(keeps && { builtMilli, siteMilli: left, sitePaise: left === null || r.milli <= 0 ? null : share(r.paise, left, r.milli), why: part?.why ?? null }),
      };
    });
    return { work, name: rows[0].workName ?? work, issuedPaise: sum(list, "issuedPaise"), sitePaise: keeps ? sum(list, "sitePaise") : null, rows: list };
  });
}
// The advance that the client paid on materials, and what lies in the stores of them. The
// bills say what is outstanding now, so an earlier day has no answer.
function secured(g, project) {
  if (!can(g.actor, billView, { projectId: project })) return { hidden: true };
  const { s } = g,
    contract = s.one("SELECT id FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL LIMIT 1", s.c, project);
  if (!contract) return null;
  const own = { deps: g.deps, actor: g.actor, s, projectId: project, projects: g.projects.filter((p) => p.code === project), day: g.day },
    { terms, opt } = contractRules(own),
    outstandingPaise = securedOutstanding(own, ["IN_APPROVAL", "APPROVED", "SUBMITTED", "CERTIFIED"]);
  if (!opt("secured_advance") && !outstandingPaise) return null;
  const materials = materialsAtSite(own, terms.securedItems, g.day).map((m) => ({ ...m, valuePaise: valueOf(m.quantityMilli, m.ratePaise) })),
    last = s.one(
      `SELECT b.reference,b.period_to,b.state,b.deductions_json FROM bill_bills b WHERE b.company_id=? AND b.project_id=? AND b.state IN ('IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED') AND b.deleted_at IS NULL
       AND EXISTS(SELECT 1 FROM json_each(b.deductions_json) j WHERE json_extract(j.value,'$.kind')='SECURED_PAID') ORDER BY b.period_to DESC,b.reference DESC LIMIT 1`,
      s.c,
      project,
    );
  return {
    hidden: false,
    shareBp: terms.securedBp,
    outstandingPaise,
    bill: last && { reference: last.reference, on: last.period_to, materials: JSON.parse(last.deductions_json).find((l) => l.kind === "SECURED_PAID").materials ?? [] },
    materials,
    valuePaise: sum(materials, "valuePaise"),
    // What the materials of today carry at the share of the contract.
    coverPaise: share(sum(materials, "valuePaise"), terms.securedBp ?? 0, 10000),
  };
}
/** GET /fin/stock/at-site */
export function atSite(deps, a, q = {}) {
  const g = stockScope(deps, a, q);
  return {
    day: g.day,
    today: g.now,
    projects: g.projects.map(({ code, name }) => {
      const keeps = ["true", "1", "yes", "on"].includes(String(setting(g.s, code, siteStockOption) ?? "").toLowerCase()),
        list = works(g, code, keeps);
      return { id: code, name, keeps, issuedPaise: sum(list, "issuedPaise"), sitePaise: keeps ? sum(list, "sitePaise") : null, works: list, secured: g.day === g.now ? secured(g, code) : null };
    }),
  };
}
