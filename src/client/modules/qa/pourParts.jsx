// Small parts that the pages of the pour cards and the hold points share.
import { Check, Circle, Clock } from "lucide-react";
import { cardsPath, holdsPath } from "../../../shared/qa";
import { displayError } from "../../../shared/words/serverWording";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { quantity } from "./rfiParts";
import "./pour.css";
export const cardsApi = cardsPath.slice(1),
  holdsApi = holdsPath.slice(1);
const tones = { HELD: "bad", RELEASED: "good", POURING: "good", POURED: "good" };
export const CardWord = ({ d, t, big = false }) => (
  <span className={"siteState" + (big ? " pourWord" : "")} data-place={d.place} data-tone={tones[d.place]}>
    {t(d.stateWord)}
  </span>
);
// What the plant said, in the language of the page.
export const plantSays = (words, t) => displayError({ message: words }, t.lang);
/** "Shuttering RFI-0144 · With Sunitha K" */
export const holdLine = (h, t) =>
  [
    [t(h.what), h.request].filter(Boolean).join(" "),
    h.waitingWith.length ? t("With") + " " + h.waitingWith.join(", ") : t(h.why),
  ].join(" · ");
const marks = {
  DONE: [Check, "Done"],
  WAIVED: [Check, "Waived"],
  REQUESTED: [Clock, "Requested"],
  PLANNED: [Circle, "Planned"],
};
// A step as a small tick with its name. The word of the state is read out, and shown on
// the pointer.
export function Tick({ state, name, t }) {
  const [Icon, word] = marks[state];
  return (
    <span className="pourTick" data-state={state} role="img" aria-label={name + ": " + t(word)} title={t(word)}>
      <Icon size={13} aria-hidden="true" />
      {name}
    </span>
  );
}
export const cubic = (milli) => quantity(milli, "m³");
export const slumpRange = (x, t) =>
  x?.least === null || x?.least === undefined
    ? null
    : `${x.least / 1000} ${t("to")} ${x.most / 1000} mm`;
export function PourTabs({ at, go, project, t }) {
  const cards = useServerData(true, cardsApi, "", { projectId: project, size: 1 }, "", true).data;
  return (
    <DeskTabs label={t("Hold points and pour cards")}>
      {[
        [cardsPath, "Pour cards", cards?.counts.open],
        [holdsPath, "Hold points"],
      ].map(([path, label, n]) => (
        <button key={path} type="button" aria-pressed={at === path} data-tab={path} onClick={() => at !== path && go(path, "All", "", project)}>
          {t(label)} {n ?? ""}
        </button>
      ))}
    </DeskTabs>
  );
}
