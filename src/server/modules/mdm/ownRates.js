import { can } from "../../platform/authz/index.js";
import { companyPaper } from "../../platform/workflow/companyPapers.js";
import { ownRateType, rateView } from "../../../shared/rateSchedules.js";
import { store } from "../updates/store.js";
import { rateGate } from "./rates.js";
// Our own rate of an item, central, for a state or for a city, apart from every
// authority's book. ERP-364 adds how a rate is made and listed; its approval is here.
export const ownRateResolver = (deps) =>
  companyPaper(deps, {
    type: ownRateType,
    table: "ra_own_rates",
    canView: (a) => rateGate(deps, a.companyId) && can(a, rateView),
    // A central rate needs the Commercial Manager, and so does a rate that the
    // Estimation Manager made: nobody approves their own.
    submitContext(a, _project, id) {
      const row = store(deps, a).find("ra_own_rates", id);
      return {
        commercial:
          row.level === "CENTRAL" || a.roles.some((r) => r.code === "ESTMGR"),
      };
    },
    details(d) {
      const r = store(deps, { companyId: d.company_id }).find(
        "ra_own_rates",
        d.doc_id,
      );
      return {
        rate: [
          r.level,
          r.state_code,
          r.city,
          r.description,
          r.unit,
          r.rate_paise,
        ],
      };
    },
    onApproved(s, row) {
      const old = s.one(
        "SELECT * FROM ra_own_rates WHERE company_id=? AND reference=? AND state='APPROVED' AND deleted_at IS NULL",
        s.c,
        row.reference,
      );
      if (old) s.save("ra_own_rates", { state: "SUPERSEDED" }, old);
    },
  });
