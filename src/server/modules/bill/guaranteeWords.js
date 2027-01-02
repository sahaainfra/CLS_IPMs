// What the dates and the money say of every guarantee, of the retention and of the deposit
// (ERP-140), worked out each time and stored nowhere. The dashboard, the gate of a bill,
// the alerts and the page read the same answer.
import { releaseRule } from "../../../shared/billGuarantees.js";
import { plus } from "../../../client/modules/proj/contractTerms.js";
import { rows } from "../proj/provision.js";
import { shareOf, sum } from "./calc.js";
import { completion, receivedAdvances } from "./deductions.js";
import { daysAfter } from "./followups.js";
export const contractRow = (g) => rows(g.s, "proj_contracts", g.projectId)[0] ?? null;
const projectOf = (g) => g.projects?.[0] ?? g.s.one("SELECT * FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId);
// The completion in force (after an approved extension of time), the day on which the work
// was completed, and the end of the defects period of the contract. A part with a longer
// period of its own, such as waterproofing, has its own bond and does not move this day.
// Completed means that no milestone of the contract is open; the certificate of the client
// comes with ERP-142 and is attached to the request until then.
export function contractDates(g, contract = contractRow(g)) {
  const completionOn = contract?.revised_completion || projectOf(g).end_date,
    completedOn = completion(g)?.achievedOn ?? null,
    months = contract?.dlp_months || 0,
    parts = rows(g.s, "proj_defects", g.projectId).filter((d) => d.ends_on && d.months === months),
    planned = parts.map((d) => d.ends_on).sort().at(-1) ?? (months ? plus(completionOn, months) : null),
    defectsEndOn = completedOn && months ? plus(completedOn, months) : planned;
  return {
    completionOn,
    completedOn,
    defectsEndOn: defectsEndOn || null,
    // Without a defects period the work is over with its completion.
    defectsOver: !!completedOn && (!defectsEndOn || defectsEndOn < g.day),
  };
}
// "110 % bank guarantee" in the terms of the contract; null where it gives no share.
export function coverShare(contract) {
  const given = JSON.parse(contract?.terms || "{}")["Mobilisation advance"]?.Guarantee,
    share = Number(String(given ?? "").match(/([\d.]+)\s*%/)?.[1]);
  return share > 0 ? Math.round(share * 100) : null;
}
// What the guarantees of the advance still have to cover: the advance that is not recovered,
// with the instalment that the client has not paid yet, because its guarantee goes first.
export function advanceCover(g, contract) {
  const advances = receivedAdvances(g),
    receivedPaise = sum(advances, "amount_paise"),
    outstandingPaise = receivedPaise - sum(advances, "recovered_paise"),
    comingPaise = Math.max(0, shareOf(projectOf(g).value_paise, contract?.advance_bp ?? 0) - receivedPaise),
    bp = coverShare(contract);
  return {
    bp,
    receivedPaise,
    outstandingPaise,
    neededPaise: bp === null ? null : shareOf(outstandingPaise + comingPaise, bp),
    over: receivedPaise > 0 && outstandingPaise + comingPaise === 0,
  };
}
// Two guarantees of one advance are reduced one after the other, the one that ends first
// before the other, so that together they still cover what the contract asks.
function leftToCover(list, cover) {
  const keep = new Map();
  let left = cover.neededPaise;
  if (left === null) return keep;
  for (const x of list.filter((x) => x.kind === "ADVANCE").toSorted((a, b) => (b.valid_to ?? "").localeCompare(a.valid_to ?? ""))) {
    const amount = Math.min(x.amount_paise, left);
    keep.set(x.id, amount);
    left -= amount;
  }
  return keep;
}
export function guaranteeFacts(g, contract = contractRow(g)) {
  const list = rows(g.s, "proj_guarantees", g.projectId),
    dates = contractDates(g, contract),
    cover = advanceCover(g, contract),
    keep = leftToCover(list, cover),
    lastDay = [dates.completionOn, dates.defectsEndOn].filter(Boolean).sort().at(-1);
  const facts = list.map((x) => {
    const advance = x.kind === "ADVANCE",
      toPaise = advance && !cover.over && keep.has(x.id) ? keep.get(x.id) : null,
      reducible = toPaise !== null && toPaise < x.amount_paise,
      done = advance ? cover.over || toPaise === 0 : dates.defectsOver,
      daysLeft = x.valid_to ? daysAfter(x.valid_to, g.day) : null,
      short = !advance && !!x.valid_to && x.valid_to < lastDay,
      word = done
        ? "CAN_RETURN"
        : !x.valid_to
          ? "NO_DATE"
          : daysLeft < 0
            ? "ENDED"
            : short
              ? "EXTENSION_NEEDED"
              : daysLeft <= 60
                ? "EXPIRING"
                : reducible
                  ? "CAN_REDUCE"
                  : "VALID";
    return {
      id: x.id,
      row: x,
      word,
      daysLeft,
      // The day that it ends before, and what that day is.
      before: short ? (x.valid_to < dates.completionOn ? { what: "COMPLETION", on: dates.completionOn } : { what: "DEFECTS", on: dates.defectsEndOn }) : null,
      reduceToPaise: reducible && toPaise > 0 ? toPaise : null,
      neededUntil: done || advance ? null : lastDay,
    };
  });
  return { dates, cover, facts };
}
// ---------- money that comes back ----------
// What the client released already, by kind. A request that is on its way is counted by
// the one who asks (releases.js).
export const releasedPaise = (g, kind, to = "9999-12-31") =>
  g.s.one(
    "SELECT coalesce(sum(released_paise),0) n FROM bill_security_requests WHERE company_id=? AND project_id=? AND kind=? AND state IN ('RELEASED','CLOSED') AND answered_on<=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    kind,
    to,
  ).n;
// The parts in which money comes back, each with its day and whether its condition is met.
// due: what may be asked for today, before the requests that are on their way.
export function releasePlan(text, dates, deductedPaise, released) {
  const rule = releaseRule(text);
  if (!rule) return { text: text || null, known: false, inExchange: false, parts: [], duePaise: 0, duePart: null };
  let share = 0,
    before = 0,
    gone = released;
  const parts = rule.parts.map((p) => {
    share += p.bp;
    const upTo = shareOf(deductedPaise, share),
      whole = upTo - before,
      back = Math.min(gone, whole);
    before = upTo;
    gone -= back;
    return {
      part: p.part,
      bp: p.bp,
      on: p.part === "COMPLETION" ? (dates.completedOn ?? dates.completionOn) : dates.defectsEndOn,
      met: p.part === "COMPLETION" ? !!dates.completedOn : dates.defectsOver,
      amountPaise: whole - back,
      releasedPaise: back,
    };
  });
  const met = parts.filter((p) => p.met);
  return {
    text,
    known: true,
    inExchange: rule.inExchange,
    parts,
    duePaise: sum(met),
    duePart: met.at(-1)?.part ?? null,
  };
}
// Released money that did not come yet: a receivable from the day of the client's letter.
// What Accounts entered and nobody approved yet counts as come, as for a bill.
export const openReleases = (g) =>
  g.s.all(
    `SELECT r.id,r.reference,r.kind,r.answered_on AS on_day,r.released_paise AS amountPaise,r.released_paise-coalesce((SELECT sum(x.amount_paise) FROM bill_receipts x WHERE x.release_id=r.id AND x.state IN ('SUBMITTED','APPROVED') AND x.deleted_at IS NULL),0) AS openPaise
     FROM bill_security_requests r WHERE r.company_id=? AND r.project_id=? AND r.state='RELEASED' AND r.deleted_at IS NULL ORDER BY r.answered_on,r.reference`,
    g.s.c,
    g.projectId,
  );
