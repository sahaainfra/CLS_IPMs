import { sentences } from "../../../shared/words/sentences.js";
import site from "../../../shared/words/text/site.json" with { type: "json" };
import { procText } from "../proc/words.js";
import siteMeasure from "../../../shared/words/text/siteMeasure.json" with { type: "json" };
import siteDpr from "../../../shared/words/text/siteDpr.json" with { type: "json" };
import siteRequests from "../../../shared/words/text/siteRequests.json" with { type: "json" };
import siteHindrance from "../../../shared/words/text/siteHindrance.json" with { type: "json" };
import siteApprovals from "../../../shared/words/text/siteApprovals.json" with { type: "json" };
import siteProductivity from "../../../shared/words/text/siteProductivity.json" with { type: "json" };
const sentence = sentences({ ...site, ...siteMeasure, ...siteDpr, ...siteRequests, ...siteHindrance, ...siteApprovals, ...siteProductivity });
// The first step of a requisition is another word than the invoice that is raised.
const meanings = { Raised: "Raised|request" };
export const siteText = (lang) => {
  const common = procText(lang);
  return (key) =>
    lang === "en"
      ? key
      : (sentence(lang, meanings[key] ?? key) ?? common(key));
};
