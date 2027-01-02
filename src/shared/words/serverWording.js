import { say, texts } from "./say.js";
import { templates } from "./templates.js";
import server from "./text/server.json" with { type: "json" };
import stores from "./text/inv.json" with { type: "json" };
import purchase from "./text/proc.json" with { type: "json" };
import orderTerms from "./text/procTerms.json" with { type: "json" };
import budget from "./text/bud.json" with { type: "json" };
import ohp from "./text/ohp.json" with { type: "json" };
import basicRates from "./text/basicRates.json" with { type: "json" };
import engg from "./text/engg.json" with { type: "json" };
import enggRegister from "./text/enggRegister.json" with { type: "json" };
import enggPicker from "./text/enggPicker.json" with { type: "json" };
import enggMovement from "./text/enggMovement.json" with { type: "json" };
import enggDesign from "./text/enggDesign.json" with { type: "json" };
import enggApprovals from "./text/enggApprovals.json" with { type: "json" };
import site from "./text/site.json" with { type: "json" };
import siteMeasure from "./text/siteMeasure.json" with { type: "json" };
import siteDpr from "./text/siteDpr.json" with { type: "json" };
import siteRequests from "./text/siteRequests.json" with { type: "json" };
import siteHindrance from "./text/siteHindrance.json" with { type: "json" };
import siteProductivity from "./text/siteProductivity.json" with { type: "json" };
import siteApprovals from "./text/siteApprovals.json" with { type: "json" };
import qa from "./text/qa.json" with { type: "json" };
import qaTests from "./text/qaTests.json" with { type: "json" };
import qaChecklists from "./text/qaChecklists.json" with { type: "json" };
import qaContract from "./text/qaContract.json" with { type: "json" };
import qaInspect from "./text/qaInspect.json" with { type: "json" };
import qaPour from "./text/qaPour.json" with { type: "json" };
import qaAdditions from "./text/qaAdditions.json" with { type: "json" };
import qaApprovals from "./text/qaApprovals.json" with { type: "json" };
import qaPortal from "./text/qaPortal.json" with { type: "json" };
import qaNcr from "./text/qaNcr.json" with { type: "json" };
import hse from "./text/hse.json" with { type: "json" };
import hseWorkers from "./text/hseWorkers.json" with { type: "json" };
import hsePpe from "./text/hsePpe.json" with { type: "json" };
import hseChecks from "./text/hseChecks.json" with { type: "json" };
import hsePenalties from "./text/hsePenalties.json" with { type: "json" };
import hseRisk from "./text/hseRisk.json" with { type: "json" };
import hsePermits from "./text/hsePermits.json" with { type: "json" };
import hseIncidents from "./text/hseIncidents.json" with { type: "json" };
import bill from "./text/bill.json" with { type: "json" };
import finAccounts from "./text/finAccounts.json" with { type: "json" };
import finParties from "./text/finParties.json" with { type: "json" };
import finCentres from "./text/finCentres.json" with { type: "json" };
import finAssets from "./text/finAssets.json" with { type: "json" };
import finPayrollPlant from "./text/finPayrollPlant.json" with { type: "json" };
import finBooks from "./text/finBooks.json" with { type: "json" };
import finGst from "./text/finGst.json" with { type: "json" };
import finBudget from "./text/finBudget.json" with { type: "json" };
import finPostings from "./text/finPostings.json" with { type: "json" };
import finTrace from "./text/finTrace.json" with { type: "json" };
import payables from "./text/payables.json" with { type: "json" };
import approvalAlerts from "./text/approvalAlerts.json" with { type: "json" };
import payments from "./text/payments.json" with { type: "json" };
import finProtocol from "./text/finProtocol.json" with { type: "json" };
import tenders from "./text/tenders.json" with { type: "json" };

const matches = [
  templates([
    ...Object.keys(server),
    ...Object.keys(stores),
    ...Object.keys(purchase),
    ...Object.keys(orderTerms),
    ...Object.keys(budget),
    ...Object.keys(ohp),
    ...Object.keys(basicRates),
    ...Object.keys(engg),
    ...Object.keys(enggRegister),
    ...Object.keys(enggMovement),
    ...Object.keys(enggPicker),
    ...Object.keys(enggDesign),
    ...Object.keys(enggApprovals),
    ...Object.keys(site),
    ...Object.keys(siteMeasure),
    ...Object.keys(siteDpr),
    ...Object.keys(siteRequests),
    ...Object.keys(siteHindrance),
    ...Object.keys(siteProductivity),
    ...Object.keys(siteApprovals),
    ...Object.keys(qa),
    ...Object.keys(qaTests),
    ...Object.keys(qaChecklists),
    ...Object.keys(qaContract),
    ...Object.keys(qaInspect),
    ...Object.keys(qaPour),
    ...Object.keys(qaAdditions),
    ...Object.keys(qaApprovals),
    ...Object.keys(qaPortal),
    ...Object.keys(qaNcr),
    ...Object.keys(hse),
    ...Object.keys(hseWorkers),
    ...Object.keys(hsePpe),
    ...Object.keys(hseChecks),
    ...Object.keys(hsePenalties),
    ...Object.keys(hseRisk),
    ...Object.keys(hsePermits),
    ...Object.keys(hseIncidents),
    ...Object.keys(bill),
    ...Object.keys(finAccounts),
    ...Object.keys(finParties),
    ...Object.keys(finCentres),
    ...Object.keys(finPayrollPlant),
    ...Object.keys(finAssets),
    ...Object.keys(finBooks),
    ...Object.keys(finGst),
    ...Object.keys(finBudget),
    ...Object.keys(finPostings),
    ...Object.keys(finTrace),
    ...Object.keys(payables),
    ...Object.keys(payments),
    ...Object.keys(finProtocol),
    ...Object.keys(approvalAlerts),
    ...Object.keys(tenders),
  ]),
];
// The words of a module that come later than the first load.
export const addMessages = (keys) => matches.push(templates(keys));
function match(message) {
  for (const find of matches) {
    const found = find(message);
    if (found) return found;
  }
}

// Preserve the API's English message for clients that act on it. Only split
// known patterns, never expose an exception, stack or the request body.
export function serverWording(message) {
  if (!texts.has(message)) return match(message);
}

export function displayError(error, language) {
  const message = error?.message || "Request failed";
  if (language !== "te" && language !== "hi") return message;
  if (texts.has(message)) return say(language, message);
  const wording = error?.wording ?? serverWording(message);
  if (!wording || !texts.has(wording.key)) return message;
  const values = { ...wording.values };
  // Only states are controlled vocabulary. A name that happens to be an
  // English label must stay in the language in which it was entered.
  if (values.state) {
    const state = values.state[0].toUpperCase() + values.state.slice(1);
    if (texts.has(state)) values.state = say(language, state);
  }
  return say(language, wording.key, values);
}
