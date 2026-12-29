// What the page of a request and the page of its inspection share: every decision with
// its evidence, and giving the request to another inspector.
import { useState } from "react";
import { ClipboardCheck, UserCheck } from "lucide-react";
import { rejectReasons, requestStates } from "../../../shared/qa";
import { api } from "../../platform/api/client";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Checklist, Facts, moment, Photos, registerPath, StateWord, timeLeft } from "./rfiParts";
export const inspectPath = registerPath + "/inspect";
export const kilometres = (m) =>
  m < 1000 ? m + " m" : (m / 1000).toFixed(1) + " km";
const roles = { QCE: "Quality Engineer", PM: "Project Manager" };
// Several decisions of one request, each with the checklist and the photos of its own.
export function Decisions({ d, look, t }) {
  return d.decisions.map((x) => (
    <section className="siteCard" key={x.id} data-decision={x.no}>
      <DeskSection
        title={t("Decision") + " " + x.no}
        icon={ClipboardCheck}
        summary={x.elements.join(", ")}
      >
        <div className="siteHead">
          <h3>
            {x.elements.join(", ") || t("Whole place")}
            <small>
              {x.by} · {t(roles[x.role])}
            </small>
          </h3>
          <StateWord state={x.result} word={requestStates[x.result]} t={t} />
        </div>
        <Facts rows={decisionFacts(x, t)} />
        <Photos ids={x.photoIds} photos={d.photos} look={look} t={t} />
      </DeskSection>
      <Checklist lines={x.lines} open={false} photos={d.photos} look={look} t={t} bare />
    </section>
  ));
}
export const decisionFacts = (x, t) => [
  [t("Began"), moment(x.startedAt)],
  [t("Decided"), moment(x.decidedAt) + " IST"],
  [t("Decided late"), x.late ? timeLeft(x.minutesPast, t) : null],
  [t("Took effect"), x.finalizedAt && x.finalizedAt !== x.decidedAt ? moment(x.finalizedAt) + " IST" : null],
  [t("Distance from the site"), x.distanceM === null ? null : kilometres(x.distanceM)],
  [t("Drawings"), x.drawings.join(", ")],
  [t("Reason"), x.reasonCode && t(rejectReasons[x.reasonCode])],
  [t("Remark of the inspection"), x.remark],
  [t("Corrected at once"), x.correction],
  ["NCR", x.ncr?.reference],
];
export function HandOver({ d, refresh, t }) {
  const [who, choose] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  if (!d.can.handOver || !d.look.people.length) return null;
  const give = async (e) => {
    e.preventDefault();
    lock(true);
    fail("");
    try {
      await api(registerPath.slice(1) + "/" + d.id + "/hand-over", {
        method: "POST",
        body: { version: d.version, inspectorId: who },
      });
      choose("");
      refresh();
    } catch (x) {
      fail(x.message);
    }
    lock(false);
  };
  return (
    <section className="siteCard" data-hand-over>
      <DeskSection title={t("Give to another inspector")} icon={UserCheck} initial={false}>
        <form className="siteForm" onSubmit={give}>
          <label>
            {t("Quality Engineer")}
            <select required value={who} onChange={(e) => choose(e.target.value)}>
              <option value="" disabled>
                {t("Choose")}
              </option>
              {d.look.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <small>{t("The next person answers the checklist again")}</small>
          </label>
          {error && <p role="alert">{t(error)}</p>}
          <div className="siteActs">
            <button disabled={busy || !who}>{t("Give")}</button>
          </div>
        </form>
      </DeskSection>
    </section>
  );
}
