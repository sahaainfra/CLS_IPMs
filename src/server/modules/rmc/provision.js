import { scope } from "./service.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";

const positive = (n) => Number.isSafeInteger(n) && n > 0;
// All rows and workflow actions run inside the importing transaction.
export function provisionRmc(deps, actor, projectId) {
  const { db } = deps,
    s = scope(deps, actor, projectId, "rmc.batch.create");
  check(db.isTransaction, 409, "Batching import requires a transaction");
  function put(
    table,
    series,
    { code, day, ownerId = actor.userId, grade, quantityMilli },
    details,
  ) {
    const owner = s.person(ownerId);
    check(
      valid(code) &&
        date(day) &&
        valid(grade) &&
        positive(quantityMilli) &&
        owner &&
        can(owner, "rmc.register.view", { projectId }),
      422,
      "Check reference, day, owner, grade and volume",
    );
    const companyId = actor.companyId,
      id = [companyId, projectId, table, code].join(":");
    if (s.find(table, id)) return;
    const number = issueNumber(db, {
      companyId,
      projectId,
      actor,
      series,
      requestKey: id,
    });
    s.save(
      table,
      {
        project_id: projectId,
        source_code: code,
        day,
        owner_id: ownerId,
        number,
        grade,
        quantity_milli: quantityMilli,
        ...details,
      },
      null,
      id,
    );
    return { number, id };
  }
  return {
    pour(input) {
      const { title, pourTime = null, trucks = null, delivered = null } = input;
      check(
        valid(title) &&
          (pourTime === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(pourTime)) &&
          ((trucks === null && delivered === null) ||
            (positive(trucks) &&
              Number.isInteger(delivered) &&
              delivered >= 0 &&
              delivered <= trucks)),
      );
      const row = put("rmc_pours", "RMC", input, {
        title,
        pour_time: pourTime,
        trucks,
        delivered,
      });
      if (!row) return;
      workflow(deps).submit(
        actor,
        {
          projectId,
          docId: row.id,
          docType: "RMC_POUR",
          docNo: row.number,
          amount: 0,
        },
        row.id,
      );
      return row.id;
    },
    batch(input) {
      const { cementVarianceMilli, limitMilli } = input;
      check(Number.isSafeInteger(cementVarianceMilli) && positive(limitMilli));
      return put("rmc_batches", "BAT", input, {
        cement_variance_milli: cementVarianceMilli,
        limit_milli: limitMilli,
      });
    },
    ticket(input) {
      const { mixer, atSiteMinutes = null } = input;
      check(
        valid(mixer) &&
          (atSiteMinutes === null ||
            (Number.isSafeInteger(atSiteMinutes) && atSiteMinutes >= 0)),
      );
      return put("rmc_tickets", "DC", input, {
        mixer,
        at_site_minutes: atSiteMinutes,
      });
    },
  };
}
