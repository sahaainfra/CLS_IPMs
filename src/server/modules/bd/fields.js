import { can } from "../../platform/authz/index.js";
import { tenderView } from "../../../shared/bd.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { nameOf, partnerRows } from "../mdm/partnerMaster.js";
// One reader for each kind of field of a request.
export const text = (v, message, max = 200) => {
  check(valid(v) && v.trim().length <= max, 422, message);
  return v.trim();
};
const empty = (v) => v === undefined || v === null || v === "";
export const note = (v, message = "Check the note", max = 1000) =>
  empty(v) ? null : text(v, message, max);
export const amount = (v, message = "Check the amount") => {
  check(Number.isSafeInteger(v) && v >= 0, 422, message);
  return v;
};
export const whole = (v, message, from = 1, to = 100000) => {
  check(Number.isSafeInteger(v) && v >= from && v <= to, 422, message);
  return v;
};
export const day = (v, message = "Check the date") => {
  check(date(v), 422, message);
  return v;
};
// A time as it stands in the NIT, in India: 2026-12-23T15:00.
export const moment = (v, message = "Check the date and the time") => {
  check(
    typeof v === "string" &&
      /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(v) &&
      date(v.slice(0, 10)),
    422,
    message,
  );
  return new Date(v + ":00+05:30").toISOString();
};
// The day in India of a time that is kept in UTC.
export const dayOf = (at) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const choice = (list, v, message) => {
  check(typeof v === "string" && Object.hasOwn(list, v), 422, message);
  return v;
};
export const orNull = (read, v, ...more) =>
  empty(v) ? null : read(v, ...more);
// The client is a partner of the master, or a name until the master has it.
export function clientOf(s, b) {
  if (empty(b.clientCode))
    return {
      client_id: null,
      client_name: text(b.clientName, "Choose the client"),
    };
  const row = partnerRows(s, String(b.clientCode)).find(
    (r) => JSON.parse(r.details).kind === "Customer",
  );
  check(row, 422, "Choose the client");
  return { client_id: row.id, client_name: null };
}
export const clientName = (s, row) =>
  row.client_id
    ? nameOf(s, s.find("mdm_catalog", row.client_id)?.code)
    : row.client_name;
// The days of a tender follow each other.
export function inOrder(t) {
  const days = [
    t.published_on && moment(t.published_on + "T00:00"),
    t.prebid_at,
    t.submission_at,
    t.opening_at,
  ].filter(Boolean);
  check(
    days.every((d, i) => !i || days[i - 1] <= d),
    422,
    "Check the order of the dates",
  );
}
// A person who can open a tender. The team and the owner are such people.
export function member(s, id) {
  const person = s.person(id);
  check(person && can(person, tenderView), 422, "Choose a person of tenders");
  return person;
}
