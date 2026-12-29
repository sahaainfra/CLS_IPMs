// The cube sets that a pour should have had and that nobody cast. They can never be
// tested, so they stand in the tracker as missed until the Quality Manager closes
// them with a reason.
import { indiaDay } from "./service.js";
export function notCast(g, card, taken) {
  const missing = card.cube_sets_planned - taken;
  if (missing <= 0) return;
  const day = indiaDay(card.poured_to);
  g.s.save("qa_tests", {
    project_id: g.projectId,
    reference: card.reference + "/CUBES",
    kind: "NOT_CAST",
    pour_card_id: card.id,
    material: "CUBES",
    line_key: "NOT_CAST",
    title: "Cube sets not cast",
    place: "SITE",
    sets: missing,
    due_on: day,
    last_on: day,
  });
}
