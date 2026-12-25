import { offset } from "../updates/store.js";
import { workRows } from "./home.js";

const localDay = (stamp) =>
  new Date(stamp).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
// Resolve only the document IDs already selected by company, project and firm.
// Never send audit payloads or private registration fields to the browser.
export function activity(s, papers, day) {
  const selected = new Map(papers.map((p) => [p.id, p]));
  const events = s.all(
    `SELECT a.id,a.record_id,u.name,
 json_extract(a.after_json,'$.state') AS state,
 json_extract(a.after_json,'$.answer') AS answer,
 coalesce(json_extract(a.after_json,'$.updated_at'),a.created_at) AS at
 FROM core_audit a LEFT JOIN iam_users u ON u.id=a.created_by AND u.company_id=a.company_id
 WHERE a.company_id=? AND a.entity LIKE 'ctr_%' AND a.record_id IN (SELECT value FROM json_each(?))
 AND (json_extract(a.before_json,'$.state') IS NOT json_extract(a.after_json,'$.state')
 OR json_extract(a.before_json,'$.answer') IS NOT json_extract(a.after_json,'$.answer'))
 ORDER BY at DESC,a.created_at DESC,a.id DESC LIMIT 20`,
    s.c,
    JSON.stringify([...selected.keys()]),
  );
  return events.map((e) => {
    const d = selected.get(e.record_id);
    return {
      id: e.id,
      reference: d.reference,
      kind: d.kind,
      state: e.answer === "DISPUTED" ? "DISPUTED" : e.state,
      at: e.at,
      day: localDay(e.at),
      by: e.name,
      changedSinceYesterday: localDay(e.at) >= offset(day, -1),
    };
  });
}
export function pipeline(data, papers, day) {
  const wanted = new Set(papers.map((p) => p.id));
  return workRows(data)
    .filter((r) => wanted.has(r.id))
    .map((r) => ({
      reference: r.reference,
      kind: r.kind,
      state: r.label,
      owner: r.owner,
      due: r.due,
      age: Math.max(
        0,
        Math.floor(
          (Date.parse(day) - Date.parse(localDay(r.since))) / 86400000,
        ),
      ),
    }))
    .sort((a, b) => b.age - a.age);
}
