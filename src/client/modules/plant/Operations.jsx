import { useState } from "react";
import { WorkRow, Status } from "../../platform/workdesk/WorkList";
import { ApiState } from "../../platform/workdesk/ApiState";
import { useServerData } from "../../platform/shell/useNavigation";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { StepBar } from "../../platform/workdesk/StepBar";
import { forms, formKind, operation } from "../../../shared/plantPages";
import { pageApi, download, submitDraft } from "./api";
import EntryForm from "./EntryForm";
import { plantText } from "./labels";
import "./plant.css";
import "../../platform/workdesk/dashboard.css";

const links = {
  equipment: ["equipment/new", "allocations"],
  requisitions: ["requisitions/new", "allocations"],
  allocations: ["allocations/new", "gantt"],
  gantt: ["allocations/new", "allocations"],
  logs: ["log-entry", "log-verification", "utilisation"],
  "log-verification": ["logs"],
  utilisation: ["logs"],
  "fuel-issues": ["fuel-issue", "fuel-tanks", "fuel-reports"],
  "fuel-tanks": ["fuel-dip", "fuel-issues", "fuel-anomalies"],
  "fuel-reports": ["fuel-issues", "fuel-anomalies"],
  "fuel-anomalies": ["fuel-reports", "fuel-tanks"],
};
const fmt = (n) => n.toLocaleString("en-IN");
const status = (state) =>
  ["Working", "APPROVED", "Free"].includes(state)
    ? "Done"
    : ["over limit", "Dip variance", "REJECTED", "RETURNED"].includes(state)
      ? "Late"
      : state === "SUBMITTED"
        ? "Waiting"
        : "Progress";
function Board({ rows, t, follow }) {
  if (!rows.length) return <p>{t("No matching records")}</p>;
  return (
    <div
      className="panel plantBoard"
      tabIndex={0}
      role="region"
      aria-label={t("Equipment Availability Gantt")}
    >
      <table data-no-cards="">
        <thead>
          <tr>
            <th>{t("Machine")}</th>
            {rows[0].days.map((day) => (
              <th key={day}>{day}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th>
                <button onClick={() => follow(r.link)}>
                  {r.title}
                  <small>{r.projectId}</small>
                </button>
              </th>
              {r.cells.map((v, i) => (
                <td key={i} className={v ? "booked" : ""}>
                  {v ? t(v) : t("Free")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Detail({
  row: r,
  preview = false,
  t,
  actor,
  follow,
  go,
  open,
  refresh,
  hasPath,
}) {
  const [busy, wait] = useState(false),
    [message, set] = useState("");
  const form = operation(forms[r.kind]);
  async function send() {
    wait(true);
    try {
      await submitDraft(r.kind, {
        id: r.id,
        version: r.version,
        projectId: r.projectId,
      });
      refresh();
    } catch (e) {
      set(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <article className="panel padBox stack detail">
      <div className="heading">
        <Status row={{ status: status(r.state), label: t(r.state) }} />
        {!preview && <button onClick={() => open("")}>{t("Close")}</button>}
      </div>
      <h2>{t(r.title)}</h2>
      <p>{r.meta}</p>
      {r.kind &&
        form &&
        ["DRAFT", "SUBMITTED", "APPROVED"].includes(r.state) && (
          <StepBar
            steps={["DRAFT", "SUBMITTED", "APPROVED"].map(t)}
            current={["DRAFT", "SUBMITTED", "APPROVED"].indexOf(r.state)}
          />
        )}
      <dl className="facts">
        {[
          ["Project", r.projectId],
          ["Date", r.day],
          ["Site tag", r.tag],
          ["Ownership", r.ownership],
          ["Available hours", r.available],
          ["Owner", r.owner],
          ["Details", r.note !== r.title ? r.note : null],
          ["Approved request", r.request],
          ["Meter", r.meter],
          ["Utilisation", r.utilisation],
          ["Store", r.store],
          ["Issued", r.issued],
          ["Before dip", r.expected],
          ["Balance", r.actual],
          ["Variance", r.variance],
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{t(value)}</dd>
            </div>
          ))}
      </dl>
      {r.link && hasPath("/plant/record") && (
        <button onClick={() => follow(r.link)}>{t("Machinery record")}</button>
      )}
      {r.editable && hasPath(form.path) && (
        <div className="plantLinks">
          <button onClick={() => go(form.path, "All", r.id, r.projectId)}>
            {t("Edit")}
          </button>
          <button disabled={busy} className="primary" onClick={send}>
            {t("Submit")}
          </button>
        </div>
      )}
      {message && <p role="alert">{t(message)}</p>}
      {preview ? (
        <button onClick={() => open(r.id)}>{t("Open")}</button>
      ) : (
        r.docType && (
          <ApprovalProtocol
            docType={r.docType}
            docId={r.id}
            language={actor.language}
            onChange={() => {
              open("");
              refresh();
            }}
          />
        )
      )}
    </article>
  );
}
export default function Operations(props) {
  const { actor, route, scope, hasPath, go, follow } = props;
  const t = plantText(actor.language),
    page = operation(route.path.slice(7)),
    key = page.key,
    kind = formKind(key),
    path = pageApi(key);
  const [attempt, reload] = useState(0);
  const refresh = () => reload((n) => n + 1);
  const filters = route.listParams;
  const open = (id, params = filters) =>
    go(page.path, "All", id, scope, params);
  const { data, error } = useServerData(
    actor.userId,
    path,
    scope,
    filters,
    String(attempt),
  );
  const selected = useServerData(
    route.id && actor.userId,
    path + "/record",
    scope,
    { id: route.id },
    String(attempt),
  );
  const fail = error || selected.error;
  const change = (next) => open("", { ...filters, page: "1", ...next });
  const report = ["fuel-reports", "utilisation"].includes(key);
  const board = key === "gantt";
  const nav = links[key]?.map(operation).filter((p) => hasPath(p.path));
  const row = selected.data;
  const details = row && (
    <Detail key={row.id} {...{ ...props, row, t, refresh, open }} />
  );
  return (
    <section className="plantRegister plantOps stack">
      <div className="heading">
        <h1>{t(page.label)}</h1>
        {hasPath("/plant/home") && (
          <button onClick={() => go("/plant/home", "All", "", scope)}>
            {t("Machinery")}
          </button>
        )}
      </div>
      {fail ? (
        <>
          <ApiState error={fail} t={t} />
          <button onClick={refresh}>{t("Try again")}</button>
        </>
      ) : !data || (route.id && !row) ? (
        <div role="status" aria-label={t("Loading")} className="setupLoading">
          <div className="panel" />
        </div>
      ) : kind ? (
        <EntryForm
          key={row?.id || key}
          {...{ actor, kind, data, selected: row, t, go, open, refresh }}
        />
      ) : (
        <>
          <nav className="plantLinks">
            {nav.map((p) => (
              <button
                key={p.key}
                className={formKind(p.key) ? "primary" : ""}
                onClick={() => go(p.path)}
              >
                {t(p.label)}
              </button>
            ))}
          </nav>
          <form
            className="plantFilters"
            onSubmit={(e) => {
              e.preventDefault();
              change({ search: new FormData(e.currentTarget).get("search") });
            }}
          >
            <input
              type="search"
              name="search"
              key={filters.search}
              defaultValue={filters.search}
              aria-label={t("Search")}
              placeholder={t("Search")}
              maxLength={120}
            />
            <button>{t("Search")}</button>
            <select
              aria-label={t("Status")}
              value={filters.status || ""}
              onChange={(e) => change({ status: e.target.value })}
            >
              <option value="">{t("All")}</option>
              {data.states.map((v) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </select>
            <select
              aria-label={t("Sort")}
              value={filters.sort || ""}
              onChange={(e) => change({ sort: e.target.value })}
            >
              <option value="">{t("Latest")}</option>
              <option value="name">{t("Name")}</option>
              <option value="oldest">{t("Oldest")}</option>
            </select>
            {board && (
              <label>
                {t("Week from")}
                <input
                  type="date"
                  value={filters.from || data.rows[0]?.day || ""}
                  onChange={(e) => change({ from: e.target.value })}
                />
              </label>
            )}
          </form>
          {report && (
            <DownloadButtons
              report={() => download(actor, scope, page, filters, t)}
              t={t}
            />
          )}
          {board ? (
            <Board
              rows={data.rows}
              t={t}
              follow={
                hasPath("/plant/record") ? follow : () => go("/plant/equipment")
              }
            />
          ) : (
            <div className={"plantSplit" + (row ? " chosen" : "")}>
              <div className="panel worklist plantRows">
                <h2 className="groupTitle">
                  {t(page.label)} · {fmt(data.total)}
                </h2>
                {!data.total && (
                  <p className="padBox">{t("No matching records")}</p>
                )}
                {data.rows.map((r) => (
                  <WorkRow
                    key={r.id}
                    row={{
                      title: t(r.title),
                      meta: r.meta,
                      label: t(r.state),
                      status: status(r.state),
                      date: [r.projectId, r.through ? null : r.day]
                        .filter(Boolean)
                        .join(" · "),
                    }}
                    selected={row?.id === r.id}
                    onClick={() => open(r.id)}
                  />
                ))}
              </div>
              {details ||
                (data.rows.length > 0 && (
                  <div className="plantHint">
                    <Detail
                      row={data.rows[0]}
                      {...{ ...props, t, refresh, open }}
                      preview
                    />
                  </div>
                ))}
            </div>
          )}
          {data.total > data.size && (
            <nav className="plantLinks">
              <button
                disabled={data.page === 1}
                onClick={() => change({ page: String(data.page - 1) })}
              >
                {t("Previous")}
              </button>
              <span>
                {fmt(data.page)} / {fmt(Math.ceil(data.total / data.size))}
              </span>
              <button
                disabled={data.page * data.size >= data.total}
                onClick={() => change({ page: String(data.page + 1) })}
              >
                {t("Next")}
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
