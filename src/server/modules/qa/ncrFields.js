// What an NCR takes over from the test that failed: the place, the work, and the one whose
// cost it is until the Quality Manager decides.
import { lineOf } from "./lots.js";
export const testFields = {
  // Concrete of our plant is the cost of the plant until the cores say more.
  qa_cube_tests(g, t) {
    const sample = g.s.find("qa_cube_samples", t.sample_id),
      card = sample.pour_card_id && g.s.find("qa_pour_cards", sample.pour_card_id),
      // The set may name only its load or its pour card. Both know the plant.
      plant =
        sample.plant_id ??
        (sample.ticket_id && g.s.find("rmc_tickets", sample.ticket_id)?.plant_id) ??
        (card?.rmc_requisition_id && g.s.find("rmc_pours", card.rmc_requisition_id)?.plant_id) ??
        null;
    return {
      location: sample.location,
      wbs_code: sample.wbs_code,
      activity_id: card?.activity_id ?? null,
      budget_line_id: card?.budget_line_id ?? null,
      drawing_refs_json: card?.drawing_refs_json ?? "[]",
      cost_owner: plant ? "PLANT" : "SUPPLIER",
      responsible_plant_id: plant,
    };
  },
  qa_tests: (_g, t) => ({ location: t.reference, cost_owner: "SUPPLIER" }),
  qa_material_lots(g, lot) {
    const line = lineOf(g, lot);
    return {
      location: line.grn_no,
      wbs_code: line.wbs_code,
      cost_owner: "SUPPLIER",
      responsible_type: "SUPPLIER",
      responsible_id: lot.supplier || lot.reference,
    };
  },
};
