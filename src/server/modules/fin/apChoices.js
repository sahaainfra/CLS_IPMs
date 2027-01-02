import {
  apCreate,
  expenseHeads,
} from "../../../shared/payables.js";
import { check } from "../eng/validators.js";
import { budgetInForce } from "../proc/service.js";
import { actions } from "../plant/actions.js";
import { taxBook } from "../mdm/tax.js";
import { today } from "../updates/store.js";
import { apScope, billedOf, supplierOf } from "./ap.js";
import { receivedParts } from "./apMatch.js";
import { defaultSection, ourRegistration, supplierFacts } from "./apTax.js";
import { ruleOn } from "./gst/rules.js";
import { blockedHead, costCodes, placeOfCode } from "./directBills.js";
// What the form of a supplier bill offers: the suppliers, and for the chosen
// one its receipts, orders and hire agreements that have something to bill.
const sameName = (a, b) =>
  a.trim().toLowerCase() === String(b).trim().toLowerCase();
export function billChoices(deps, a, q = {}) {
  const g = apScope(deps, a, q.projectId, apCreate),
    { s, projectId } = g,
    day = today(deps),
    partner = q.supplier ? supplierOf(s, q.supplier) : null;
  check(!q.supplier || partner, 422, "Choose a supplier of the partner master");
  const { lines } = budgetInForce(g),
    { current } = taxBook(s, projectId, day),
    reverse = ruleOn(s, "RCM_HEADS", day) ?? [];
  return {
    projectId,
    suppliers: s.all(
      `SELECT code,min(name) name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL
       AND json_extract(details,'$.kind') NOT IN ('Client') GROUP BY code ORDER BY name`,
      s.c,
    ),
    ourGstin: ourRegistration(s, projectId, day)?.gstin ?? null,
    gstCodes: [...current.values()]
      .filter((r) => !r.closed)
      .map((r) => ({ code: r.code, rate: r.rate })),
    sections: s.all(
      "SELECT code,min(nature) nature,min(section) section,min(section_code_2025) section2025 FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND deleted_at IS NULL GROUP BY code ORDER BY code",
      s.c,
    ),
    works: [
      ...new Set(lines.map((l) => l.wbs_code)),
    ].sort(),
    costCodes: costCodes(s).map((c) => ({
      code: c.code,
      name: c.name,
      place: placeOfCode(c),
    })),
    heads: Object.keys(expenseHeads).map((key) => ({
      key,
      blocked: blockedHead(s, key),
      reverse: reverse.includes(key),
    })),
    machines: s.all(
      "SELECT id,name||' '||site_tag name FROM plant_machines WHERE company_id=? AND project_id=? AND hired=1 AND deleted_at IS NULL ORDER BY site_tag",
      s.c,
      projectId,
    ),
    supplier: partner ? ofSupplier(g, partner, day) : null,
  };
}
function ofSupplier(g, partner, day) {
  const { s, projectId } = g,
    facts = supplierFacts(s, partner.code, day),
    orderLines = s
      .all(
        `SELECT l.*,o.reference,o.type,o.state order_state,i.name item FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id JOIN mdm_catalog p ON p.id=o.vendor_id LEFT JOIN mdm_items i ON i.id=l.item_id
         WHERE l.company_id=? AND l.project_id=? AND p.code=? AND o.state IN ('APPROVED','ISSUED','CLOSED') AND l.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY o.reference,l.position`,
        s.c,
        projectId,
        partner.code,
      )
      .map((l) => ({
        id: l.id,
        type: l.type,
        reference: l.reference,
        item: l.item ?? l.description,
        unit: l.unit,
        orderedMilli: l.quantity_milli,
        openMilli: Math.max(0, l.quantity_milli - billedOf(s, "order_line_id", l.id)),
        ratePaise: l.rate_paise + l.freight_paise,
        gstCode: l.gst_code,
        basis: l.hire_unit,
      }));
  return {
    code: partner.code,
    name: partner.name,
    gstins: facts.gstins.map(({ gstin, stateCode, status }) => ({
      gstin,
      stateCode,
      status,
    })),
    msme: facts.msme?.category ?? null,
    sections: Object.fromEntries(
      ["GOODS", "HIRE", "SERVICE", "DIRECT"].map((k) => [
        k,
        defaultSection(s, k, facts),
      ]),
    ),
    orders: orderLines.filter((l) => l.type !== "OPENING"),
    receipts: s
      .all(
        `SELECT l.*,d.reference,d.received_on,d.kind,d.challan_no,i.name item FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_catalog p ON p.id=d.vendor_id JOIN mdm_items i ON i.id=l.item_id
         WHERE l.company_id=? AND d.project_id=? AND p.code=? AND d.state='POSTED' AND l.accepted_milli>0 AND l.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.received_on,d.reference,l.position`,
        s.c,
        projectId,
        partner.code,
      )
      .map((l) => {
        const { parts, pending } = receivedParts(s, l),
          order = parts[0]?.order,
          all = parts.reduce((n, p) => n + p.milli, 0) + pending;
        return {
          id: l.id,
          grnNo: l.reference,
          receivedOn: l.received_on,
          challanNo: l.challan_no,
          item: l.item,
          unit: parts[0]?.unit ?? l.unit,
          orderNo: order?.reference ?? null,
          ratePaise: parts[0]?.ratePaise ?? null,
          gstCode: order?.gst_code ?? null,
          pendingMilli: pending,
          openMilli: Math.max(0, all - billedOf(s, "grn_line_id", l.id)),
        };
      })
      .filter((l) => l.openMilli > 0),
    agreements: actions(s, projectId)
      .filter(
        (r) =>
          r.kind === "hire-agreements" &&
          r.state === "APPROVED" &&
          (sameName(r.note, partner.name) || sameName(r.note, partner.code)),
      )
      .map((r) => ({
        id: r.id,
        number: r.number,
        machineId: r.machine_id,
        machine: r.machine + " " + r.tag,
        from: r.day,
        to: r.through_on,
        ratePaise: r.rate_paise,
        basis: s.find("plant_hire_terms", r.id)?.basis ?? "DAY",
        gstCode: s.find("plant_hire_terms", r.id)?.gst_code ?? null,
      })),
  };
}
