// What Safety says of one activity of the plan or one work item: its HIRA, the permits it
// needs, its JSA, and the next three days. Planning and the work desk show the same part.
import { ClipboardList, ListChecks, ShieldCheck } from "lucide-react";
import { hiraPath, jsaPath } from "../../../shared/hseRisk";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, RecordLink } from "../../platform/workdesk/DeskParts";
import { Facts, shortDay } from "../site/deskParts";
import { askFor, canAskHere, NeedWord, whyWords } from "./PermitNeeds";
import { Risk, TypeChips } from "./riskParts";
import { Wait } from "./workerParts";
import { hseText } from "./words";
/** @param {any} props */
function Part({ actor, projectId, activityId = undefined, workItemId = undefined, version = 0, go, t }) {
  const { data: d, error } = useServerData(true, "hse/work-safety", "", { projectId, ...(workItemId ? { workItemId } : { activityId }) }, String(version), true);
  if (!d) return <Wait error={error} t={t} />;
  const link = (path, x, icon) => (
    <span className="riskLink">
      <RecordLink icon={icon} onOpen={() => go(path, "All", x.id, projectId)}>
        {x.reference}
      </RecordLink>
      <small>{x.title}</small>
    </span>
  );
  return (
    <div data-safety={d.hira?.reference ?? "MISSING"}>
      <Facts
        rows={[
          [
            "HIRA",
            d.hira ? (
              <>
                {link(hiraPath, d.hira, ListChecks)} <Risk score={d.hira.residual} t={t} />
              </>
            ) : (
              <span className="siteState" data-tone="bad">
                {t("HIRA missing")}
              </span>
            ),
          ],
          [
            t("Permits needed"),
            <>
              <TypeChips types={d.types.map((x) => x.code)} t={t} />
              {d.types.some((x) => x.by !== "HIRA") && (
                <small>
                  {d.types
                    .filter((x) => x.by !== "HIRA")
                    .map((x) => whyWords(x, t))
                    .join(", ")}
                </small>
              )}
            </>,
          ],
          ["JSA", d.jsa ? link(jsaPath, d.jsa, ClipboardList) : t("No released JSA")],
        ]}
      />
      {!d.hira && <p className="siteNote">{t("Nobody has approved the hazards of this work. It gets no permit.")}</p>}
      {d.days.length > 0 && (
        <ul className="siteRows">
          {d.days.map((x) => (
            <li key={x.day + x.type + x.id} className="hseRow riskNeed">
              <span>
                <b>
                  {shortDay(x.day)} · {t("Permit needed")}: {x.type}
                </b>
              </span>
              <span className="riskEnd">
                <NeedWord x={x} t={t} />
                {d.canAsk && canAskHere(x) && (
                  <button type="button" onClick={() => askFor(go, x)}>
                    {t("Request permit")}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {d.canJsa && (
        <div className="siteButtons">
          <button type="button" onClick={() => go(jsaPath, "All", "", projectId, { q: "new:" + workItemId })}>
            {t("New JSA")}
          </button>
        </div>
      )}
    </div>
  );
}
// The part as a card: of a work item, or in the panel of an activity.
/** @param {any} props */
export function WorkSafety({ actor, ...props }) {
  const t = hseText(actor.language);
  return (
    <section className="siteCard hseRisk">
      <DeskSection title={t("Safety")} icon={ShieldCheck}>
        <Part {...{ actor, t }} {...props} />
      </DeskSection>
    </section>
  );
}
