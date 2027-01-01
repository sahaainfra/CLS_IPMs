// Small parts that the pages of the requests for inspection share.
import { useState } from "react";
import { ArrowUpRight, Boxes, ListChecks } from "lucide-react";
import {
  pointTypes,
  purposes,
  requestStates,
} from "../../../shared/qa";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Overlay } from "../../platform/shell/ShellParts";
import { compareWith } from "../site/SiteQueue";
import { amount, clock, Facts, quantity, shortDay } from "../site/deskParts";
import { lineText } from "./words";
import "./requests.css";
export const registerPath = "/qa/inspection-requests",
  formPath = registerPath + "/new";
export { amount, clock, Facts, quantity, shortDay };
export const moment = (at) => (at ? shortDay(at) + ", " + clock(at) : null);
// What the date field of the browser holds, in Indian time.
export const toField = (iso) =>
  new Date(Date.parse(iso) + 19800000).toISOString().slice(0, 16);
export const fromField = (value) =>
  value ? new Date(value + ":00+05:30").toISOString() : "";
const tones = {
  APPROVED: "good",
  APPROVED_WITH_COMMENTS: "good",
  CLEARED: "good",
  REJECTED: "bad",
};
export const StateWord = ({ state = "", word, t, late = false }) => (
  <span className="siteState" data-state={state} data-tone={late ? "bad" : tones[state]}>
    {t(word)}
  </span>
);
// brief: in a list a request that waits says so in one word, and a rejected one that
// was asked again stays "Rejected".
const briefly = { SUBMITTED: "Waiting", CLOSED: "Rejected", APPROVED_WITH_COMMENTS: "Approved" };
export const RequestState = ({ row, t, brief = false }) => (
  <StateWord
    t={t}
    state={brief && row.state === "CLOSED" ? "REJECTED" : row.state}
    late={row.late}
    word={
      row.partial
        ? "Partly cleared"
        : ((brief && briefly[row.state]) || (row.stateWord ?? requestStates[row.state]))
    }
  />
);
export const purposeNames = { STEEL: "Steel", SHUTTERING: "Shuttering", CONCRETE: "Concrete" };
// "1 h 20 min to the time" and "35 min past the time".
export function timeLeft(minutes, t) {
  if (minutes === null || minutes === undefined) return "";
  const n = Math.abs(minutes),
    h = Math.floor(n / 60),
    d = Math.floor(h / 24),
    words = d
      ? d + " " + t("d") + " " + (h % 24) + " " + t("h")
      : [h && h + " " + t("h"), (n % 60 || !h) && (n % 60) + " " + t("min")]
          .filter(Boolean)
          .join(" ");
  return words + " " + t(minutes > 0 ? "past the time" : "to the time");
}
export const purposeWords = (row, t) =>
  [row.purpose && t(purposes[row.purpose]), t(pointTypes[row.pointType])]
    .filter(Boolean)
    .join(" · ");
export const stepLine = (p, t) =>
  t("Step") + " " + p.stepNo + " · " + p.itp + " · " + p.title;
export const whose = (w, t) =>
  [
    w.own ? t("Our gang") : [w.subcontractor, w.workOrder].filter(Boolean).join(" · "),
    w.foreman && t("Foreman") + " " + w.foreman,
  ]
    .filter(Boolean)
    .join(" · ");
export function LinkButton({ children, onClick, ...more }) {
  return (
    <button type="button" className="siteView" onClick={onClick} {...more}>
      <ArrowUpRight size={15} aria-hidden="true" />
      {children}
    </button>
  );
}
// The lines that the Quality Engineer ticks, with what was found once it is there.
const found = { OK: "OK", NOT_OK: "Not OK", NA: "Not applicable" },
  yesNo = { OK: "Yes", NOT_OK: "No" };
// bare: inside the card of another section.
export function Checklist({ lines, title = "", number = "", open = true, photos = null, look = null, bare = false, t }) {
  return (
    <section className={bare ? "" : "siteCard"}>
      <DeskSection title={t("Checklist")} icon={ListChecks} count={lines.length} initial={open}>
        {title && (
          <p className="siteNote">
            {t(title)}
            {number && " · " + number}
          </p>
        )}
        <ol className="rfiChecks">
          {lines.map((l) => (
            <li key={l.key} data-check={l.key}>
              <span>
                {lineText(l, t)}
                <small>
                  {[
                    l.extra && t("Extra line of this inspection"),
                    l.hold && t("Hold line"),
                    l.photo && t("Photo needed"),
                    l.kind === "VALUE" &&
                      [
                        l.least !== null && l.least !== undefined && t("At least") + " " + amount(l.least),
                        l.most !== null && l.most !== undefined && t("At most") + " " + amount(l.most),
                      ]
                        .filter(Boolean)
                        .join(" · ") +
                        " " +
                        l.unit,
                    l.valueMilli !== null &&
                      l.valueMilli !== undefined &&
                      t("Found") + " " + quantity(l.valueMilli, l.unit),
                    l.note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                {photos && <Photos ids={l.photoIds ?? []} photos={photos} look={look} t={t} />}
              </span>
              {l.answer && (
                <StateWord
                  t={t}
                  state={l.answer === "OK" ? "CLEARED" : l.answer === "NOT_OK" ? "REJECTED" : ""}
                  word={(l.kind === "YES_NO" && yesNo[l.answer]) || found[l.answer]}
                />
              )}
            </li>
          ))}
        </ol>
      </DeskSection>
    </section>
  );
}
// Element by element. Different materials and units never come into one sum.
export function Quantities({ rows, t, note = true }) {
  const groups = new Map();
  for (const x of rows) {
    const key = [x.material, x.grade, x.unit].join("|");
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  if (!rows.length) return null;
  return (
    <section className="siteCard">
      <DeskSection title={t("Planned quantities")} icon={Boxes} count={groups.size}>
        {[...groups.values()].map((list) => {
          const whole = list.filter((x) => !x.gap && !x.gaps?.length);
          return (
            <table className="siteSums" key={list[0].key} data-material={list[0].material}>
              <thead>
                <tr>
                  <th>{list[0].grade || list[0].material}</th>
                  <th>{t("Source")}</th>
                  <th className="num">{list[0].unit}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.key}>
                    <th scope="row">{x.element ?? x.elementCode}</th>
                    <td>
                      {x.sheet}
                      {(x.gap || x.gaps?.length > 0) && (
                        <small className="siteGap">
                          {(x.gaps ?? x.gap.split(". ")).map((g) => t(g)).join(". ")}
                        </small>
                      )}
                    </td>
                    <td className="num">{amount(x.milli)}</td>
                  </tr>
                ))}
              </tbody>
              {whole.length > 0 && (
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={2}>
                      {t("Total")}
                    </th>
                    <td className="num" data-sum={list[0].unit}>
                      {amount(whole.reduce((n, x) => n + x.milli, 0))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          );
        })}
        {note && (
          <p className="siteNote">
            {t("Planned quantities from approved sheets. They are no measurement.")}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
export function Photos({ ids, photos, look, t }) {
  const seen = ids.filter((id) => photos[id]?.small);
  if (!seen.length) return null;
  return (
    <div className="sitePhotos">
      {seen.map((id, i) => (
        <button
          key={id}
          type="button"
          aria-label={t("Photo") + " " + (i + 1)}
          onClick={() => look(photos[id])}
        >
          <img src={photos[id].small} alt="" />
        </button>
      ))}
    </div>
  );
}
export function useLargePhoto(t) {
  const [photo, look] = useState(null);
  return {
    look,
    large: photo && (
      <Overlay title={photo.by} close={() => look(null)} t={t}>
        <img className="siteLarge" src={photo.large} alt={t("Photo")} />
        <p className="siteNote">
          {photo.by}
          {photo.takenAt && " · " + moment(photo.takenAt)}
        </p>
      </Overlay>
    ),
  };
}
compareWith("qa/inspection-requests", (mine, now, t) => [
  [t("Asked for"), moment(mine.requestedFor) ?? "—", moment(now.requestedFor) ?? "—"],
  [t("Remark"), mine.description || "—", now.description || "—"],
]);
