// The terms of a client contract that a bill follows, as numbers. Step 11 owns
// them (proj_contracts and its clauses) and they are read, never copied. What
// Step 11 has no field for stands in bill_contract_terms, which ERP-132 fills.
// No rate and no limit is written in code: what the contract does not say is null.
const absent = "Not in contract",
  points = (percent) => {
    const n = Math.round(Number(percent) * 100);
    return percent === "" || percent == null || !Number.isFinite(n) ? null : n;
  },
  // Step 11 keeps an amount in rupees as text.
  paise = (rupees) => {
    const n = Math.round(Number(rupees) * 100);
    return rupees === "" || rupees == null || !Number.isSafeInteger(n) ? null : n;
  };
const clause = (terms, name) =>
  terms[name] && terms[name] !== absent ? terms[name] : null;
// "10 % of each bill from 10 % to 80 % progress" or "10 % to 90 % progress".
export function recoveryRule(text) {
  const words = String(text ?? ""),
    each = words.match(/([\d.]+)\s*% of each bill/i),
    band = words.match(/([\d.]+)\s*% to ([\d.]+)\s*%/i);
  return each || band
    ? {
        perBillBp: each ? points(each[1]) : null,
        fromBp: band ? points(band[1]) : 0,
        toBp: band ? points(band[2]) : 10000,
      }
    : null;
}
export const ownTerms = (g, contractId) =>
  g.s.one(
    "SELECT * FROM bill_contract_terms WHERE company_id=? AND contract_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY revision DESC LIMIT 1",
    g.s.c,
    contractId,
  );
// "Interest free" and no word at all mean the same.
const chargesInterest = (text) =>
  !!text && text !== absent && !/free|^(no|none|nil)\b/i.test(text);
export function billTerms(g, contract) {
  const terms = JSON.parse(contract.terms || "{}"),
    own = ownTerms(g, contract.id),
    more = JSON.parse(own?.more_json ?? "{}"),
    valuePaise = g.projects[0].value_paise,
    get = (name) => clause(terms, name),
    // The rate of one deduction that the client makes from a bill.
    taken = (name) =>
      points(
        (Array.isArray(terms["Deductions from bills"])
          ? terms["Deductions from bills"]
          : []
        ).find((r) => r.item === name)?.Percent,
      ),
    deposit = get("Security deposit"),
    share = (bp) => (bp == null ? null : Math.round((valuePaise * bp) / 10000)),
    materials = get("Quantity variation");
  return {
    contractId: contract.id,
    contractNo: contract.contract_no,
    client: contract.client_code,
    valuePaise,
    retentionBp: contract.retention_bp,
    retentionLimitPaise: share(contract.retention_limit_bp),
    securityBp: contract.security_bp ?? points(deposit?.Percent),
    securityLimitPaise: share(contract.security_limit_bp) ?? paise(deposit?.Amount),
    recovery: recoveryRule(contract.recovery_band),
    securedBp: points(get("Secured advance")?.Percent),
    // The stock items that the contract lists for it, and the rate of the interest that it
    // charges on the mobilisation advance (ERP-135). Both stand in the billing terms.
    securedItems: (more.securedItems ?? []).map((i) => i.itemId),
    advanceInterest: !!contract.advance_bp && chargesInterest(contract.advance_interest),
    advanceInterestBp: more.advanceInterestBp ?? null,
    lateInterestBp: more.lateInterestBp ?? null,
    bankRateBp: more.bankRateBp ?? null,
    minimumPaise: paise(get("Minimum interim bill")?.Amount),
    gstBp: contract.gst_bp,
    sacCode: own?.sac_code ?? null,
    tdsBp: taken("Income tax TDS"),
    gstTdsBp: taken("GST TDS"),
    cessBp: taken("Labour cess"),
    paymentDays: contract.payment_days,
    deviationBp: contract.deviation_bp,
    priceVariation: get("Price escalation")?.Applies === "Yes",
    // The formula of the price variation beyond what Step 11 holds (ERP-136).
    price: {
      components: more.priceComponents ?? [],
      cycle: more.priceCycle ?? null,
      value: more.priceValue ?? null,
      parts: more.priceParts ?? [],
    },
    // What an item of the BOQ takes of a material by the contract, and which stock items are
    // that material (ERP-136).
    norms: more.consumptionNorms ?? [],
    normItems: more.consumptionItems ?? [],
    consumptionRule: more.consumptionRule ?? null,
    consumption: (Array.isArray(materials) ? materials : [])
      .map((r) => ({
        material: r.item,
        plusBp: points(r.Plus),
        minusBp: points(r.Minus),
      }))
      .filter((r) => r.plusBp || r.minusBp),
    // From bill_contract_terms. null: the contract does not say.
    termsId: own?.id ?? null,
    // The minimum of a bill of one part; the other bills follow minimumPaise.
    partMinimum: Object.fromEntries(
      (more.partMinimum ?? []).map((r) => [r.partId, r.paise]),
    ),
    stagePartClaim: own?.stage_part_claim == null ? null : !!own.stage_part_claim,
    // The share of its rate that an extra item is paid before the client approves it.
    extraOnAccountBp: own?.extra_on_account_bp ?? null,
    checkShare: own?.check_share_json ? JSON.parse(own.check_share_json) : null,
    labourDocuments: !!own?.labour_documents,
    registersRule: own?.registers_rule ?? "NONE",
    certificationDays: own?.certification_days ?? null,
    certifyingChain: own ? JSON.parse(own.certifying_chain_json) : [],
  };
}
