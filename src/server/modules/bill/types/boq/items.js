// The items of the client's BOQ with their part of the contract (ERP-147). They are read
// from the version in force of Step 11. Nobody types one here: what the client approves as
// an extra or a substituted item comes after them, and each such approval is the next
// version of the list. An item that stands only in the paper book of the contract is read
// from what was written down of it when the contract came into the ERP.
import { stageTree } from "../../../../../client/modules/proj/billingBasis.js";
import { projectData } from "../../../proj/setup.js";
import { priced, sum } from "../../calc.js";
import { partsOf } from "../../planning.js";
import { sameItem } from "./identity.js";
export const versionOf = (g) =>
  g.s.one(
    "SELECT r.* FROM proj_records r WHERE r.company_id=? AND r.project_id=? AND r.kind='VERSION' AND r.state='APPROVED' AND r.deleted_at IS NULL ORDER BY r.created_at DESC,r.rowid DESC LIMIT 1",
    g.s.c,
    g.projectId,
  ) ?? null;
const inside = (code, root) => code === root || code.startsWith(root + ".");
// The part of an item: as the contract says for it, else the one part whose stages name its
// place in the WBS, else the only part there is. Two parts that both name it name none.
function partFinder(g) {
  const parts = partsOf(g),
    only = parts.length === 1 ? parts[0].id : null,
    places = stageTree(projectData(g)?.terms ?? {}).flatMap((p) => {
      const part = parts.find((x) => x.name === p.name);
      return part ? p.stages.flatMap((s) => (s.wbs ?? []).map((code) => [code, part.id])) : [];
    });
  return (known, wbsCode) => {
    if (known?.part_id && parts.some((p) => p.id === known.part_id)) return { partId: known.part_id, partSaid: true };
    const found = wbsCode ? new Set(places.filter(([code]) => inside(wbsCode, code)).map(([, id]) => id)) : new Set();
    return { partId: found.size === 1 ? [...found][0] : only, partSaid: false };
  };
}
// Every item of the contract. `known` is the row of the forecast, the part and the time
// before the ERP.
export function contractItems(g) {
  const version = versionOf(g),
    rows = g.s.all("SELECT * FROM bill_qty_forecasts WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY updated_at", g.s.c, g.projectId),
    of = new Map(rows.flatMap((f) => (f.boq_line_id ? sameItem(g, f.boq_line_id).map((id) => [id, f]) : []))),
    part = partFinder(g),
    lines = version
      ? g.s.all(
          `SELECT b.id,b.unit,b.quantity_milli,b.rate_paise,b.section,coalesce(b.item_code,w.code) code,coalesce(b.item_title,w.name) name,coalesce(b.wbs_code,w.code) wbs FROM proj_boq_lines b LEFT JOIN proj_wbs w ON w.id=b.wbs_id
           WHERE b.company_id=? AND b.record_id=? AND b.quantity_milli>0 AND b.deleted_at IS NULL ORDER BY b.rowid`,
          g.s.c,
          version.id,
        )
      : [];
  return [
    ...lines.map((b) => ({
      key: b.id,
      source: "BOQ",
      boqLineId: b.id,
      code: b.code,
      name: b.name,
      unit: b.unit,
      wbsCode: b.wbs,
      contractMilli: b.quantity_milli,
      ratePaise: b.rate_paise,
      earlierMilli: of.get(b.id)?.earlier_milli ?? 0,
      known: of.get(b.id) ?? null,
      ...part(of.get(b.id), b.wbs),
    })),
    ...rows
      .filter((f) => !f.boq_line_id)
      .map((f) => ({
        key: f.item_code,
        source: "PAPER",
        boqLineId: null,
        code: f.item_code,
        name: f.description,
        unit: f.unit,
        wbsCode: f.wbs_code,
        contractMilli: f.contract_milli,
        ratePaise: f.rate_paise,
        earlierMilli: f.earlier_milli,
        known: f,
        ...part(f, f.wbs_code),
      })),
  ];
}
// What the client approved beside the BOQ, in the order of the approval.
export const approvedExtras = (g) =>
  g.s.all(
    "SELECT * FROM bill_extra_items WHERE company_id=? AND project_id=? AND kind<>'CHANGE_OF_SCOPE' AND state='APPROVED' AND deleted_at IS NULL ORDER BY decided_on,reference",
    g.s.c,
    g.projectId,
  );
export const extraLine = (g, x) => ({
  key: x.id,
  source: "EXTRA",
  extraItemId: x.id,
  boqLineId: null,
  code: x.reference,
  name: x.description,
  unit: x.unit,
  wbsCode: x.wbs_code,
  contractMilli: x.approved_milli,
  ratePaise: x.approved_rate_paise,
  earlierMilli: 0,
  known: null,
  partId: x.part_id ?? (partsOf(g).length === 1 ? partsOf(g)[0].id : null),
  partSaid: true,
});
// The versions of the list: the BOQ of Step 11 first, then one for each approval.
export function versionsOf(g) {
  const base = versionOf(g);
  return [
    { number: 1, reference: base?.reference ?? null, on: (base?.updated_at ?? base?.created_at)?.slice(0, 10) ?? null, kind: "BOQ", amountPaise: null },
    ...approvedExtras(g).map((x, i) => ({
      number: i + 2,
      reference: x.reference,
      on: x.decided_on,
      kind: x.kind,
      replaces: x.replaces_line_id ?? null,
      amountPaise: x.approved_paise,
    })),
  ];
}
const asLine = (i) => ({
  code: i.code,
  description: i.name,
  uom: i.unit,
  rateX4: i.ratePaise * 100,
  qtyTh: i.contractMilli,
  valuePaise: priced(i.contractMilli, i.ratePaise),
  weightBp: null,
});
// What a part is paid from. An item whose part nobody can say stands in every part, so
// that it is not lost; the page says so beside it.
export function masterOf(g, part) {
  const versions = versionsOf(g),
    lines = [...contractItems(g), ...approvedExtras(g).map((x) => extraLine(g, x))].filter((i) => i.ratePaise && (i.partId === part.id || !i.partId)).map(asLine);
  return {
    kind: "BOQ",
    name: versions[0].reference && versions[0].reference + (versions.length > 1 ? " · " + versions.length : ""),
    version: versions.length,
    valuePaise: part.amount_paise,
    itemsPaise: sum(lines, "valuePaise"),
    count: lines.length,
    lines,
  };
}
// The part that a new measurement of an item goes to.
export function partOfLine(g, boqLineId) {
  const same = new Set(sameItem(g, boqLineId));
  return contractItems(g).find((i) => same.has(i.boqLineId))?.partId ?? null;
}
