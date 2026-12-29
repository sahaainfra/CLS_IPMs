import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { drawingText } from "../../platform/workdesk/DrawingFile";
// The drawings of a line. On an open sheet a later revision is something for the
// Quantity Surveyor to look at; an approved sheet says what it was measured on.
export function LineDrawings({ l, open, actor }) {
  if (!l.drawingRefs?.length) return null;
  const words = drawingText(actor.language);
  return (
    <DrawingRefChips
      actor={actor}
      refs={l.drawingRefs}
      old={(x) =>
        open &&
        words("Measured on Rev {old}; Rev {revision} now in force", {
          old: x.revision,
          revision: x.inForce ?? x.supersededBy ?? "—",
        })
      }
    />
  );
}
