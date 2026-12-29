// The inspections of a planned work beside its elements: for each picked element
// where steel, shuttering and concrete stand, and the form with everything filled in.
import { useEffect, useState } from "react";
import { ClipboardCheck, ListChecks } from "lucide-react";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { formPath, registerPath, StateWord } from "./rfiParts";
import { qaText } from "./words";
const names = { STEEL: "Steel", SHUTTERING: "Shuttering", CONCRETE: "Concrete" };
// s: the picks of the person. picks: their ids as the page shows them now. before():
// saves the picks that still wait, because the server reads the saved ones.
export function PurposeStates({ actor, s, picks, canOpen, before, go }) {
  const t = qaText(actor.language),
    [saved, set] = useState(""),
    wanted = picks.join();
  useEffect(() => {
    let active = true;
    before().then(() => active && set(wanted + "|"));
    return () => {
      active = false;
    };
  }, [wanted]);
  const { data, error } = useServerData(
    !!saved,
    registerPath.slice(1) + "/elements",
    "",
    { workItemId: s.workItemId, day: s.day, shift: s.shift },
    saved,
    true,
  );
  if (!data) return error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
  const first = data.purposes[0].states,
    // Four elements stand beside each other on a phone. More go into the next part.
    parts = [];
  for (let i = 0; i < first.length; i += 4) parts.push(i);
  const open = async () => {
    await before();
    go(formPath, "All", "", data.projectId, {
      q: "work." + data.workItemId + "." + data.day,
    });
  };
  const waits = data.purposes.flatMap((p) =>
    p.states
      .filter((x) => x.request && x.state !== "CLEARED")
      .map((x) => ({ ...x, purpose: p.purpose })),
  );
  return (
    <>
      <section className="siteCard" data-purposes>
        <DeskSection title={t("Inspections before the pour")} icon={ListChecks}>
          {parts.map((from) => (
            <table className="siteSums rfiMatrix" key={from}>
              <thead>
                <tr>
                  <th>{t("Purpose")}</th>
                  {first.slice(from, from + 4).map((x) => (
                    <th key={x.code}>{x.code || t("Whole place")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.purposes.map((p) => (
                  <tr key={p.purpose} data-purpose={p.purpose}>
                    <th scope="row">{t(names[p.purpose])}</th>
                    {p.states.slice(from, from + 4).map((x) => (
                      <td key={x.code} data-at={x.code} data-state={x.state}>
                        {t(short[x.state])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
          <p className="siteNote">
            {t("Later concrete tests do not hold the pour. The pour card has its own release.")}
          </p>
          {canOpen && data.canRaise && (
            <div className="siteButtons">
              <button type="button" className="primary" data-open-rfi onClick={open}>
                <ClipboardCheck size={15} aria-hidden="true" />
                {t("Open RFI")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      {waits.length > 0 && (
        <section className="siteCard">
          <DeskSection title={t("Open requests")} icon={ClipboardCheck}>
            <ul className="siteRows">
              {[...new Map(waits.map((x) => [x.request.id, x])).values()].map((x) => (
                <li key={x.request.id}>
                  <button
                    type="button"
                    className="workRow sitePick deskRow"
                    data-rfi={x.request.reference}
                    onClick={() => go(registerPath, "All", x.request.id, data.projectId)}
                  >
                    <span>
                      <b>{x.request.reference + " · " + x.title}</b>
                      <small>{[t(names[x.purpose]), x.with.join(", ")].filter(Boolean).join(" · ")}</small>
                    </span>
                    <StateWord state={x.state} word={x.request.stateWord} t={t} />
                  </button>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
    </>
  );
}
const short = {
  CLEARED: "Cleared",
  OPEN: "Waiting",
  REJECTED: "Rejected",
  HELD: "Held",
  FREE: "Not asked yet",
  LATER: "Later",
  NONE: "—",
};
