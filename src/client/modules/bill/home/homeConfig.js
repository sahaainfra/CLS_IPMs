import { cash } from "../../../../shared/rupees";
import { fullDate } from "../../../../shared/longDate";
import { shortMoney } from "../../../platform/workdesk/HomeWidgets";
import { say } from "../../../../shared/words/say";
import "../../../../shared/words/billHome";
import "../../../../shared/words/billRa";
// The tiles of the two dashboards: the label, the short one of a phone, and the
// line under the figure. The figures come from the server.
export const wordsOf = (language) => (key, values) => say(language, key, values);
export const percent = (bp) =>
  bp == null ? "—" : (bp / 100).toFixed(bp % 100 ? 2 : 0) + " %";
const days = (n, t) => t("{count} days", { count: n }),
  join = (...parts) => parts.filter(Boolean).join(" · ");
export const notes = {
  billed: (x, t) =>
    x.againstPlanPaise == null
      ? t("No billing plan yet")
      : (x.againstPlanPaise < 0 ? t("Behind") : t("Ahead")) +
        " " +
        cash(Math.abs(x.againstPlanPaise)),
  certified: (x, t) => percent(x.bp) + " " + t("of the sale value"),
  waiting: (x, t) =>
    join(
      t("{count} bills", { count: x.count }),
      x.dueOn && t("due {day}", { day: fullDate(x.dueOn) }),
    ),
  receivable: (x, t) =>
    join(
      x.overduePaise > 0 && t("Overdue") + " " + cash(x.overduePaise),
      x.days > 0 && days(x.days, t),
      !x.overduePaise && x.dueOn && t("due {day}", { day: fullDate(x.dueOn) }),
    ),
  overdue: (x, t) => x.days > 0 && days(x.days, t),
  held: (x, t) =>
    x.count > 0 && join(t("{count} lines", { count: x.count }), x.reasons.join(", ")),
  kept: (x, t) =>
    join(
      t("Retention") + " " + cash(x.retentionPaise),
      x.withheldPaise > 0 && t("Withheld") + " " + cash(x.withheldPaise),
    ),
  nextBill: (x, t) =>
    x.reference &&
    join(
      cash(x.value) + " " + t("so far"),
      x.minimumMet === false && t("below the minimum bill"),
    ),
  "qs.wip": (x, t) => t("not with the client yet"),
  "qs.receivable": (x, t) =>
    x.overduePaise > 0 && t("Overdue") + " " + cash(x.overduePaise),
  "qs.variations": (x, t) =>
    join(
      x.withClientPaise !== 0 && cash(x.withClientPaise) + " " + t("with the client"),
      x.rates > 0 && t("Rate needed") + " " + x.rates,
    ),
  "qs.margin": (x, t) => x.value > 0 && t("paid above the client"),
  "qs.subBills": (x, t) =>
    x.days != null && t("the oldest {count} days", { count: x.days }),
  "qs.escalation": (x, t) => t("{count} bills", { count: x.bills }),
};
// A tile of a phone is half as wide: one short line, or none.
export const phoneNotes = {
  billed: (x, t) =>
    x.againstPlanPaise == null
      ? null
      : (x.againstPlanPaise < 0 ? t("Behind") : t("Ahead")) +
        " " +
        shortMoney(Math.abs(x.againstPlanPaise)),
  waiting: (x) => x.dueOn && fullDate(x.dueOn),
  receivable: (x) => x.dueOn && fullDate(x.dueOn),
  overdue: notes.overdue,
  "qs.variations": (x) => x.withClientPaise !== 0 && shortMoney(x.withClientPaise),
};
const tiles = (rows) =>
  rows.map(([key, labelKey, shortKey = null]) => ({ key, labelKey, shortKey }));
export const homeConfig = {
  titleKey: "Client billing dashboard",
  tiles: tiles([
    ["billed", "Billed against the plan", "Billed"],
    ["certified", "Certified to date"],
    ["waiting", "Waiting for certification", "With the client"],
    ["receivable", "Receivable"],
    ["receivedMonth", "Received this month"],
    ["held", "Held by a gate"],
    ["kept", "Retention, deposit and withheld"],
    ["nextBill", "Next bill"],
    ["overdue", "Overdue"],
    ["unbilled", "Work done, not billed yet"],
    ["advance", "Mobilisation advance to give back"],
    ["guarantees", "Guarantees to act on"],
  ]),
  // Two rows of four; the other four stand in the card beside the list.
  shown: ["billed", "certified", "waiting", "receivable", "receivedMonth", "held", "kept", "nextBill"],
  phone: ["billed", "waiting", "receivable", "overdue"],
  beside: ["unbilled", "advance", "guarantees"],
};
export const qsConfig = {
  titleKey: "QS dashboard",
  tiles: tiles([
    ["wip", "Work done, not billed yet", "Not billed"],
    ["receivable", "Certified, not received"],
    ["variations", "Variations open"],
    ["margin", "Margin alerts"],
    ["subBills", "Subcontractor papers to check", "To check"],
    ["escalation", "Price variation of this quarter"],
  ]),
  shown: ["wip", "receivable", "variations", "margin", "subBills", "escalation"],
  phone: ["wip", "subBills", "variations", "margin"],
};
const moneyKeys = [
  "billed", "certified", "waiting", "receivable", "receivedMonth", "held", "kept",
  "nextBill", "overdue", "unbilled", "advance", "wip", "escalation",
];
// One figure in words, for the lists under the tiles and for the printed snapshot.
export const metric = (key, n) =>
  n == null ? "—" : moneyKeys.includes(key) ? cash(n) : n.toLocaleString("en-IN");
