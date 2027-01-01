// The papers of Shuttering in the approval engine.
import { can } from "../../platform/authz/index.js";
import {
  hireType,
  lossType,
  moveEntity,
  shutFlag as flag,
  shutView,
  transferType,
} from "../../../shared/shuttering.js";
import { stopped } from "../../platform/workflow/paperFacts.js";
import { isEnabled } from "../core/flags.js";
import { partnerName } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { hireResolver } from "./hireBills.js";
import { decideLoss, decideTransfer, linesOf, moveLink } from "./moves.js";
const read = (deps, companyId, id) =>
  valid(id) ? store(deps, { companyId }).find(moveEntity, id) : null;
const resolver = (deps, type, kind, stops, decide, more = {}) => ({
  chain: type,
  lateHours: 24,
  withdrawReturned: true,
  canView(a, id) {
    const m = read(deps, a.companyId, id);
    return (
      m?.kind === kind &&
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      [m.project_id, m.to_project_id]
        .filter(Boolean)
        .some((projectId) => can(a, shutView, { projectId }))
    );
  },
  submitContext(a, projectId, id) {
    const m = read(deps, a.companyId, id);
    check(
      m?.project_id === projectId && m.kind === kind && m.state === "SUBMITTED",
      403,
      "Submit your own paper",
    );
    return {};
  },
  card(d) {
    const s = store(deps, { companyId: d.company_id }),
      m = s.find(moveEntity, d.doc_id);
    return {
      vendor:
        kind === "LOSS"
          ? (partnerName(s, m.responsible_partner_id) ??
            s.person(m.responsible_user_id)?.name)
          : m.project_id + " → " + m.to_project_id,
      amountPaise: m.amount_paise,
      note: m.reason,
      link: moveLink(d),
    };
  },
  // A paper that is changed after it was sent is not the paper that was sent.
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      m = s.find(moveEntity, d.doc_id);
    return {
      shuttering: [
        m.reference,
        m.reason,
        linesOf(s, m.id).map((l) => [
          l.item_id,
          l.from_state,
          l.outcome,
          l.quantity_milli,
          l.value_paise,
        ]),
      ],
    };
  },
  enrich(_a, _d, result) {
    result.blocked = stopped(stops, result);
  },
  onDecision: (a, d) => decide(deps, a, d),
  ...more,
});
export const resolvers = (deps) => {
  const placesOf = (d) => {
    const m = read(deps, d.company_id, d.doc_id);
    return m ? [m.project_id, m.to_project_id] : [d.project_id];
  };
  return {
    [transferType]: resolver(
      deps,
      transferType,
      "TRANSFER",
      "Not dispatched",
      decideTransfer,
      {
        // Each Project Manager decides for the own project.
        places: placesOf,
        placeOf(d, step) {
          const [from, to] = placesOf(d);
          return step.code === "PMFROM" ? from : step.code === "PMTO" ? to : null;
        },
      },
    ),
    [hireType]: hireResolver(deps),
    [lossType]: resolver(
      deps,
      lossType,
      "LOSS",
      "Not written off",
      decideLoss,
    ),
  };
};
