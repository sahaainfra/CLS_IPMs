import { Smartphone } from "lucide-react";
import { useState } from "react";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { keepMine, takeServers, useEntries } from "./offline";
import { siteText } from "./words";
import "./siteOptions.css";
import "./siteQueue.css";
// What was entered without signal and waits on this phone. Where the server holds
// another version both stand side by side, and the person picks one.
const plain = (v, t) =>
  v === null || v === undefined || v === ""
    ? "—"
    : typeof v === "boolean"
      ? t(v ? "On" : "Off")
      : Array.isArray(v)
        ? v.map((x) => (typeof x === "object" ? (x.id ?? "") : x)).join(", ") ||
          "—"
        : String(v);
/** The two versions as rows. A page gives its own `compare`, this is the general one.
 * @type {Record<string,(mine:any, now:any, t:(k:string)=>string)=>[string,string,string][]>} */
const compare = {
  "site/selection": (mine, now, t) => [
    [t("Elements"), plain(mine.elements, t), plain(now.elements, t)],
  ],
};
/** @param {string} path @param {(mine:any, now:any, t:(k:string)=>string)=>[string,string,string][]} rows */
export const compareWith = (path, rows) => {
  compare[path] = rows;
};
const rowsOf = ({ site, conflict }, t) =>
  // "*/requisition" is for the end of a path, and closer than its beginning.
  (compare["*" + site.path.slice(site.path.lastIndexOf("/"))] ??
    Object.entries(compare).find(
      ([path]) => site.path === path || site.path.startsWith(path + "/"),
    )?.[1])?.(site.body, conflict.current, t) ?? [];
function Entry({ item, t }) {
  const { site, blocked, conflict, words } = item,
    [busy, lock] = useState(false),
    act = (run) => async () => {
      lock(true);
      // What the server refuses again stands on the entry with its reason.
      await run(item).catch(() => {});
      lock(false);
    };
  return (
    <li className="siteEntry" data-entry={site.record}>
      <p>
        <b>{site.name}</b>
        <small>
          {[
            site.projectId,
            new Date(site.madeAt).toLocaleString("en-GB", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Asia/Kolkata",
            }),
            site.photos.length > 0 && t("Photos") + " " + site.photos.length,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </p>
      {!blocked ? (
        <span className="siteState">{t("Waiting to send")}</span>
      ) : (
        <span className="siteState" data-tone="bad">
          {t("Refused")}
        </span>
      )}
      {blocked && (
        <p role="alert">
          {conflict
            ? t("The server holds another version. Pick the one to keep.")
            : words}
        </p>
      )}
      {conflict && (
        <table>
          <thead>
            <tr>
              <td />
              <th>{t("On phone")}</th>
              <th>{t("On server")}</th>
            </tr>
          </thead>
          <tbody>
            {rowsOf(item, t).map(([label, mine, now]) => (
              <tr key={label} data-differs={mine !== now || undefined}>
                <th scope="row">{label}</th>
                <td>{mine}</td>
                <td>{now}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {blocked && (
        <div className="siteActs">
          <button type="button" disabled={busy} onClick={act(takeServers)}>
            {t(conflict ? "Use server version" : "Discard")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={act(keepMine)}
          >
            {t(conflict ? "Send phone version" : "Try again")}
          </button>
        </div>
      )}
    </li>
  );
}
/** `project` keeps the entries of one project, "all" or nothing keeps every one. */
export function SiteQueue({ actor, project = "" }) {
  const t = siteText(actor.language),
    rows = useEntries(actor).filter(
      ({ site }) => !project || project === "all" || site.projectId === project,
    );
  if (!rows.length) return null;
  return (
    <section className="siteCard siteQueue">
      <DeskSection
        title={t("Waiting on this phone")}
        icon={Smartphone}
        count={rows.length}
      >
        <ul>
          {rows.map((item) => (
            <Entry key={item.key} item={item} t={t} />
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
