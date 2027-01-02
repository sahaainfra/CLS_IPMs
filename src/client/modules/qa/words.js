import { sentences } from "../../../shared/words/sentences.js";
import qa from "../../../shared/words/text/qa.json" with { type: "json" };
import rfi from "../../../shared/words/text/qaRfi.json" with { type: "json" };
import look from "../../../shared/words/text/qaInspect.json" with { type: "json" };
import portal from "../../../shared/words/text/qaPortal.json" with { type: "json" };
import tests from "../../../shared/words/text/qaTests.json" with { type: "json" };
import checklists from "../../../shared/words/text/qaChecklists.json" with { type: "json" };
import pour from "../../../shared/words/text/qaPour.json" with { type: "json" };
import ncr from "../../../shared/words/text/qaNcr.json" with { type: "json" };
import additions from "../../../shared/words/text/qaAdditions.json" with { type: "json" };
import approvals from "../../../shared/words/text/qaApprovals.json" with { type: "json" };
import contract from "../../../shared/words/text/qaContract.json" with { type: "json" };
import { siteText } from "../site/words.js";
const sentence = sentences({ ...qa, ...rfi, ...look, ...portal, ...tests, ...checklists, ...pour, ...ncr, ...additions, ...contract, ...approvals });
export const qaText = (lang) => {
  const common = siteText(lang);
  return Object.assign(
    // The shared parts of Site work give the figures of a sentence beside it.
    (key, values) => {
      const said = lang === "en" ? String(key).split("|")[0] : (sentence(lang, key) ?? common(key));
      return values ? said.replace(/\{(\w+)\}/g, (_, k) => values[k]) : said;
    },
    { lang },
  );
};
// A check line in the language of the page: its own Telugu, else the word list.
export const lineText = (l, t) => (t.lang === "te" && l.te ? l.te : t(l.text));
