// What the two pages of price variation and consumption share (ERP-136): the head with its
// tabs, the list with its buttons, a figure of an index, and the words of a waiting thing.
import { Scale } from "lucide-react";
import "../../../shared/words/billPrice.js";
import "../../../shared/words/billTerms.js";
import { consumptionPath, pricePath, waitingWords } from "../../../shared/billPrice";
import { sentences } from "../../../shared/words/sentences.js";
import words from "../../../shared/words/text/billPrice.json" with { type: "json" };
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { monthName } from "./bookParts";
import { raText } from "./raWords";
import "./price.css";
const sentence = sentences(words);
// A word that means something else on other pages has its own entry here.
const own = new Set(["Base", "Theory", "Used", "Rule", "Working"]);
export const priceText = (lang) => {
  const common = raText(lang);
  return (key) => (lang === "en" ? key : (sentence(lang, own.has(key) ? key + "|price" : key) ?? common(key)));
};
export const index = (milli) => (milli == null ? "—" : (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }));
export const waitText = (w, t, language) => t(waitingWords[w.kind]).replace("{month}", w.of && w.names ? monthName(w.of, language) : "").replace("{bill}", w.of ?? "");
export const Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>);
// The list with its buttons: below it on a desk, in the bar of the thumb on a phone.
export function Shell({ buttons = [], children, t, ...more }) {
  const phone = usePhone(),
    list = buttons.filter(Boolean);
  return (
    <>
      <div className="siteScroll siteList" {...more}>
        {children}
        {!phone && list.length > 0 && <div className="siteButtons">{list}</div>}
      </div>
      {phone && list.length > 0 && <PhoneActionBar t={t}>{list}</PhoneActionBar>}
    </>
  );
}
export function PriceHead({ path, go, scope, projects = [], picked, pick, t }) {
  // The whole title has no room on a phone; there the page carries the name of its tab.
  const phone = usePhone(),
    title = !phone ? "Price variation and consumption" : path === pricePath ? "Price variation" : "Consumption check";
  return (
    <>
      <PageHeader
        title={t(title)}
        parent={t("Client billing")}
        glyph={<Scale />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        project={
          projects.length > 1 ? (
            <select aria-label={t("Project")} value={picked} onChange={(e) => pick(e.target.value)}>
              {projects.map((x) => (
                <option key={x.projectId} value={x.projectId}>
                  {x.projectName}
                </option>
              ))}
            </select>
          ) : null
        }
      />
      <DeskTabs label={t("Price variation and consumption")}>
        {[
          [pricePath, "Price variation"],
          [consumptionPath, "Consumption check"],
        ].map(([to, label]) => (
          <button
            key={to}
            type="button"
            aria-pressed={path === to}
            data-tab={to.split("/").at(-1)}
            onClick={() => go(to, "All", "", scope, picked ? { q: picked } : {})}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
    </>
  );
}
