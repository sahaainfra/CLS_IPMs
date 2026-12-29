// Which entries of Site work are open when a later revision of their drawing
// goes to the site. Their people are told then, and the drawing page lists them.
import { hindranceType, measureType } from "../../../shared/site.js";
import { registerDrawingUseSource } from "../engg/drawingRefs.js";
const revisionsIn = (rows) =>
  rows.flatMap((r) => JSON.parse(r.drawing_refs_json)).map((x) => x.revisionId);
const source = (docType, name, table, open, more = () => ({})) =>
  registerDrawingUseSource(
    "site",
    docType,
    ({ s, docId }) => {
      const row = s.find(table, docId);
      return (
        !!row &&
        open(row) && {
          makerId: row.created_by,
          ...more(row, s),
        }
      );
    },
    { name },
  );
source(
  "SITE_WORK_ITEM",
  "Work item",
  "site_work_items",
  (w) => !["CLOSED", "REJECTED"].includes(w.state),
  // The person who has the work now builds from the drawing.
  (w) => ({ holders: [w.holder_id], revisionIds: revisionsIn([w]) }),
);
source(
  hindranceType,
  "Hindrance",
  "site_hindrances",
  (h) => h.state !== "CLOSED",
  (h) => ({ revisionIds: revisionsIn([h]) }),
);
source(
  measureType,
  "Daily measurement",
  "site_daily_measure_sheets",
  (m) => m.state !== "APPROVED",
  (m, s) => ({
    revisionIds: revisionsIn(
      s.all(
        "SELECT drawing_refs_json FROM site_daily_measures WHERE company_id=? AND sheet_id=? AND deleted_at IS NULL",
        s.c,
        m.id,
      ),
    ),
  }),
);
