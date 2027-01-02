// What waits for a person beside the bill (ERP-137): an instruction that nobody made an
// item of, a paper to send to the client, and an item near its deviation limit.
import { billCheck, billPrepare, billSubmit } from "../../../shared/bill.js";
import { itemKey } from "./types/boq/identity.js";
import { deviationsPath, extrasPath, instructionsPath } from "../../../shared/billDeviation.js";
export function variationNeeds(g, has, need) {
  const list = (sql) => g.s.all(sql + " LIMIT 50", g.s.c, g.projectId);
  if (has(billPrepare))
    for (const d of list(
      `SELECT i.id,i.reference,i.description,i.updated_at FROM bill_client_instructions i WHERE i.company_id=? AND i.project_id=? AND i.state<>'WITHDRAWN' AND (i.leads_to IS NULL OR i.leads_to IN ('EXTRA','SUBSTITUTED','CHANGE_OF_SCOPE')) AND i.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM bill_extra_items x WHERE x.instruction_id=i.id AND x.state<>'WITHDRAWN' AND x.deleted_at IS NULL) ORDER BY i.given_on`,
    ))
      need(d, "Client instruction to price", d.description, null, instructionsPath);
  if (has(billSubmit))
    for (const [table, path] of [["bill_extra_items", extrasPath], ["bill_deviation_statements", deviationsPath]])
      for (const d of list(
        `SELECT id,reference,description,updated_at FROM ${table} WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND approved_at IS NOT NULL AND deleted_at IS NULL ORDER BY approved_at`,
      ))
        need(d, "To send to the client", d.description, null, path);
  // The surveyor and the Billing Manager are told, until the statement is with the client.
  if ([billPrepare, billCheck].some(has)) {
    // An item keeps its statement when a new version of the BOQ gives it another line.
    const key = (id) => itemKey(g, id),
      sent = new Set(
        g.s
          .all("SELECT boq_line_id,item_code FROM bill_deviation_statements WHERE company_id=? AND project_id=? AND state IN ('WITH_CLIENT','CLOSED') AND deleted_at IS NULL", g.s.c, g.projectId)
          .map((d) => key(d.boq_line_id) ?? d.item_code),
      );
    for (const a of g.s
      .all(
        "SELECT a.id,a.item_code,a.updated_at,max(a.level_bp) level,a.item_key FROM bill_deviation_alerts a WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL GROUP BY a.item_key ORDER BY a.alerted_on",
        g.s.c,
        g.projectId,
      )
      .filter((a) => !sent.has(key(a.item_key)))
      .slice(0, 50))
      need({ id: a.id, reference: a.item_code, updated_at: a.updated_at }, a.level >= 10000 ? "Over the deviation limit" : "Near the deviation limit", "", null, deviationsPath);
  }
}
