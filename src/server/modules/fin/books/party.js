// A line on a control account that names no party, or a party of another kind, goes
// to its party by a voucher of two lines on the same account. The account stays
// equal to the register of its module, and the approval is the one of every
// manual voucher.
import { partiesView, partyLedgers } from "../../../../shared/finParties.js";
import { can } from "../../../platform/authz/index.js";
import { check } from "../../eng/validators.js";
import { partiesOf } from "../parties/ledgers.js";
import { salaryFree } from "../salary.js";
const columnOf = { partner: "partner_code", employee: "employee_code" };
/** The kind of party of an account that a voucher can name. */
export const placedType = (code) =>
  Object.keys(partyLedgers).find(
    (type) =>
      Object.hasOwn(columnOf, partyLedgers[type].key) &&
      Object.hasOwn(partyLedgers[type].accounts, code),
  ) ?? null;
const placedBy = (s, lineId, self = "") =>
  s.one(
    "SELECT id,number,state,journal_id FROM fin_vouchers WHERE company_id=? AND places_line_id=? AND id<>? AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
    s.c,
    lineId,
    self,
  ) ?? null;
/** The line with what the person may do with it. */
export function strayLine(g, id, self = "") {
  const { s, actor } = g,
    l = s.one(
      "SELECT l.*,a.code account,j.module,j.source_id,j.source_type FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE l.company_id=? AND l.id=?",
      s.c,
      String(id ?? ""),
    );
  check(l, 404, "Line not found");
  check(
    (l.project_id
      ? g.projects.some((p) => p.code === l.project_id)
      : g.company) &&
      // The last check at the approval runs without a person.
      (!actor ||
        (can(actor, partiesView, { projectId: l.project_id }) &&
          salaryFree(actor, l.module, l.project_id))),
    403,
    "Project access denied",
  );
  const type = placedType(l.account);
  check(type, 422, "A line of this account names no party");
  const parties = partiesOf(s, type),
    has = l[columnOf[partyLedgers[type].key]];
  check(
    !has || !parties.has(has),
    409,
    "This line stands with its party already",
  );
  check(
    !s.one(
      "SELECT 1 FROM fin_journals j WHERE j.company_id=? AND (j.reverses_id=?2 OR (j.id=?2 AND (j.kind='REVERSAL' OR EXISTS(SELECT 1 FROM fin_vouchers v WHERE v.journal_id=j.id AND v.places_line_id IS NOT NULL))))",
      s.c,
      l.journal_id,
    ),
    409,
    "This line is taken back already",
  );
  check(
    !placedBy(s, l.id, self),
    409,
    "There is a voucher for this line already",
  );
  return { line: l, type, parties };
}
/** GET /fin/vouchers/parties/:line: the line and the parties of its kind. */
export function placeChoices(g, id) {
  const { line: l, type, parties } = strayLine(g, id);
  return {
    id: l.id,
    account: l.account,
    project: l.project_id,
    netPaise: l.debit_paise - l.credit_paise,
    type,
    parties: [...parties].map(([code, p]) => ({ code, name: p.name })),
  };
}
/** The two lines: the line taken back as it stands, and the same with its party. */
export function placement(g, { placesLine, party, voucherId }) {
  const { line: l, type, parties } = strayLine(g, placesLine, voucherId),
    p = parties.get(String(party ?? ""));
  check(p, 422, "Choose the party of the line");
  const key = partyLedgers[type].key,
    same = {
      accountId: l.account_id,
      project: l.project_id,
      wbs: l.wbs_code,
      costCode: l.cost_code,
      costCentre: l.cost_centre,
      profitCentre: l.profit_centre,
      department: l.department,
      branch: l.branch,
      site: l.site,
    },
    amount = l.debit_paise || l.credit_paise,
    [out, back] = l.debit_paise
      ? ["creditPaise", "debitPaise"]
      : ["debitPaise", "creditPaise"];
  return {
    line: l,
    party: { code: String(party), name: p.name },
    amount,
    lines: [
      {
        ...same,
        [out]: amount,
        ...(l.partner_code && {
          partner: { code: l.partner_code, name: l.partner_name },
        }),
        employee: l.employee_code,
      },
      {
        ...same,
        [back]: amount,
        ...(key === "partner"
          ? { partner: { code: String(party), name: p.name } }
          : { employee: String(party) }),
      },
    ],
  };
}
