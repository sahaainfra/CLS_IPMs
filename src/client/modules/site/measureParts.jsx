// Parts that the pages of the daily measurement share.
import { useState } from "react";
import { Layers } from "lucide-react";
import { checkWords, measureStates } from "../../../shared/siteMeasure";
import { crewWord } from "../../../shared/siteDesk";
import { Overlay } from "../../platform/shell/ShellParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { compareWith } from "./SiteQueue";
import { quantity } from "./deskParts";
import "./measure.css";
export const share = (bp) => (bp === null ? "—" : (bp / 100).toFixed(2) + " %");
export const SheetState = ({ state, sentBack, t }) => (
  <span
    className="siteState"
    data-tone={
      state === "APPROVED"
        ? "good"
        : state === "DRAFT" && sentBack
          ? "bad"
          : undefined
    }
  >
    {t(state === "DRAFT" && sentBack ? "Sent back" : measureStates[state])}
  </span>
);
// Who does the work: our gang, or the subcontractor with the item of the order.
export const doneBy = (r, t) =>
  r.subcontractor
    ? `${r.subcontractor} · ${r.orderNo} ${t("item")} ${r.itemNo}`
    : t("Our gang");
const bad = ["BEYOND_ORDER", "BEYOND_BUDGET", "ABOVE_PLAN", "NCR"];
export const Words = ({ row, t }) =>
  row.words.length > 0 && (
    <p className="measureWords">
      {row.words.map((w) => (
        <span
          key={w}
          className="siteState"
          data-tone={bad.includes(w) ? "bad" : undefined}
          data-word={w}
        >
          {t(checkWords[w])}
          {w === "NCR" && " " + row.ncrs.map((n) => n.reference).join(", ")}
        </span>
      ))}
    </p>
  );
export const crewText = (r, t) =>
  r.crew === null || r.crew === undefined
    ? null
    : r.crewNeeded
      ? `${r.crew} / ${r.crewNeeded} · ${t(crewWord(r.crew, r.crewNeeded))}`
      : String(r.crew);
export function Photos({ ids, photos, t }) {
  const [open, look] = useState(null),
    shown = ids.filter((id) => photos[id]?.small);
  if (!shown.length) return null;
  return (
    <div className="sitePhotos">
      {shown.map((id, i) => (
        <button
          key={id}
          type="button"
          aria-label={t("Photo") + " " + (i + 1)}
          onClick={() => look(photos[id])}
        >
          <img src={photos[id].small} alt="" />
        </button>
      ))}
      {open && (
        <Overlay title={open.by} close={() => look(null)} t={t}>
          <img className="siteLarge" src={open.large} alt={t("Photo")} />
        </Overlay>
      )}
    </div>
  );
}
// One measured row as it stands on a sheet. `field` takes the place of the figure
// while the sheet is written, `more` stands under it.
export function MeasureRow({ row: r, actor, t, field = null, more = null, photos = null }) {
  return (
    <li className="measureRow" data-row={r.location}>
      <div className="measureWhat">
        <small>{doneBy(r, t)}</small>
        <b>{r.location || t("Write the place")}</b>
        {r.work && (
          <small>
            {r.workNo} · {r.work}
          </small>
        )}
        <DrawingRefChips refs={r.drawingRefs ?? []} actor={actor} />
        {r.elements?.length > 0 && (
          <small className="measureElements">
            <Layers size={14} aria-hidden="true" />{" "}
            {r.elements.map((e) => e.code).join(", ")}
          </small>
        )}
        {r.reason && (
          <small>
            {t("Reason")}: {r.reason}
          </small>
        )}
        <Words row={r} t={t} />
      </div>
      <dl className="measureFigures">
        <div>
          <dt>{t("Planned")}</dt>
          <dd>{quantity(r.plannedMilli, r.unit)}</dd>
        </div>
        {field ?? (
          <div data-done>
            <dt>{t("Done")}</dt>
            <dd>{quantity(r.doneMilli, r.unit)}</dd>
          </div>
        )}
        <div>
          <dt>{t("Crew")}</dt>
          <dd>{crewText(r, t) ?? "—"}</dd>
        </div>
        {!field && (
          <div>
            <dt>{t("Photos")}</dt>
            <dd>{r.photoIds.length}</dd>
          </div>
        )}
      </dl>
      {photos}
      {more}
    </li>
  );
}
export function grouped(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = r.activityId ?? "";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()];
}
// The two versions of a day side by side, row by row.
compareWith("site/measure-sheets", (mine, now, t) => {
  const key = (r) =>
      [
        r.location,
        r.workOrderItemId ?? r.work_order_item_id ?? "",
        r.activityId ?? r.activity_id ?? "",
      ].join("|"),
    figure = (r) =>
      !r
        ? "—"
        : quantity(r.quantityMilli ?? r.quantity_milli ?? null, r.unit ?? ""),
    a = new Map(mine.rows.map((r) => [key(r), r])),
    b = new Map(now.rows.map((r) => [key(r), r]));
  return [...new Set([...a.keys(), ...b.keys()])].map((k) => [
    (a.get(k) ?? b.get(k)).location || t("Done"),
    // The figure of the dimensions is worked out by the server.
    a.get(k)?.working?.length && a.get(k).quantityMilli === undefined
      ? t("From dimensions")
      : figure(a.get(k)),
    figure(b.get(k)),
  ]);
});
