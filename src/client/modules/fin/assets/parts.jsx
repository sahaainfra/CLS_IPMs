import { assetStates, paperStates } from "../../../../shared/finAssets";
import { displayError } from "../../../../shared/words/serverWording";
import { say } from "../../../../shared/words/say";
import { money, State } from "../centres/parts";
import { finText, fullDate } from "../words";
import "./assets.css";
// What the tabs and the page of an asset share.
export { money, State };
/** The words of this module, and a refusal of the server with its number in it. */
export const assetText = (lang) => {
  const t = finText(lang);
  return (key) => {
    if (lang === "en" || typeof key !== "string") return key;
    const words = t(key);
    return words === key ? displayError({ message: key }, lang) : words;
  };
};
export const Fact = ({ label, t, children }) => (
  <div data-fact={label}>
    <dt>{t(label)}</dt>
    <dd>{children}</dd>
  </div>
);
const tones = {
  ACTIVE: "good",
  WAITING: "wait",
  BUILDING: "wait",
  APPROVED: "good",
  SUBMITTED: "wait",
  RETURNED: "bad",
  REJECTED: "bad",
};
export const AssetState = ({ of, t }) => (
  <State tone={tones[of]}>{t(assetStates[of])}</State>
);
export const PaperState = ({ of, t }) => (
  <State tone={tones[of]}>{t(paperStates[of])}</State>
);
/** Whether the accountant confirmed a life or a rate. */
export const Confirmed = ({ yes, t }) => (
  <State tone={yes ? "good" : "wait"}>
    {t(yes ? "Confirmed by the accountant" : "Demo rate, the accountant confirms")}
  </State>
);
/** The papers of a machine in one word with the paper behind it. */
export function PapersWord({ of, lang, t }) {
  if (!of) return "—";
  return (
    <State tone={{ VALID: "good", ENDS: "wait" }[of.state] ?? "bad"}>
      {of.state === "VALID"
        ? t("Papers valid")
        : say(
            lang,
            {
              ENDED: "{paper} ended",
              MISSING: "{paper} missing",
              ENDS: "{paper} ends {date}",
            }[of.state],
            { paper: t(of.paper), date: of.on ? fullDate(of.on) : "" },
          )}
    </State>
  );
}
export const percent = (bp) =>
  bp == null ? "—" : (bp / 100).toFixed(bp % 100 ? 2 : 0) + "\u00a0%";
export const years = (months, lang) =>
  months % 12
    ? say(lang, "{n} months", { n: months })
    : say(lang, "{n} years", { n: months / 12 });
