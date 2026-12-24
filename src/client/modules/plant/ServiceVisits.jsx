import { Plus, Search } from "lucide-react";
import {
  faultGroups,
  results,
  visitFlag,
  visitPath,
  visitRecord,
  visitView,
  waitingFor,
} from "../../../shared/serviceVisits";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { equipmentApi } from "./api";
import ServiceVisit from "./ServiceVisit";
import { visitText } from "./visitLabels";
import "./plant.css";
import "./visits.css";

const allowed = (actor, permission) =>
  actor.permissions.includes(permission) && actor.flags?.includes(visitFlag);
// "Service engineer" on a machine, a breakdown and a job card.
export function StartVisit({
  actor,
  go,
  project,
  machine,
  link = "",
  fault = "",
}) {
  if (!allowed(actor, visitRecord)) return null;
  return (
    <button
      type="button"
      onClick={() =>
        go(visitPath, "All", "", project, {
          tab: "new",
          category: machine,
          ...(link ? { by: link } : {}),
          ...(fault ? { search: fault } : {}),
        })
      }
    >
      {visitText(actor.language)("Service engineer")}
    </button>
  );
}
const words = {
  APPROVED: ["Certified", "Done"],
  SUBMITTED: ["With the approvers", "Waiting"],
  RETURNED: ["Sent back", "Late"],
  REJECTED: ["Rejected", "Late"],
  WITHDRAWN: ["Withdrawn", "Late"],
};
export const certificateWord = (v) =>
  words[v.certificateState] ??
  (v.planned
    ? ["Next visit planned", "Waiting"]
    : ["Not certified yet", "Waiting"]);
const resultTone = { COMPLETED: "Done", PARTLY: "Waiting", NOT: "Late" };
export function ResultWord({ v, t }) {
  return v.result ? (
    <span className={"status " + resultTone[v.result]}>
      {t(results[v.result])}
    </span>
  ) : (
    <span className="muted">—</span>
  );
}
export const shortDay = (day) =>
  day
    ? new Date(day + "T00:00:00Z").toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
    : "—";
const waitingText = (v, t) =>
  v.waiting ? v.waiting.names.join(", ") || t(v.waiting.step) : "—";
export function VisitRows({ rows, t, open }) {
  return rows.map((v) => {
    const [label, status] = certificateWord(v);
    return (
      <WorkRow
        key={v.id}
        row={{
          title: v.machine + " · " + v.fault,
          meta: [
            v.number,
            v.result && t(results[v.result]),
            v.cameAgain && t("Came again"),
            v.waiting && t("Waiting for") + " " + waitingText(v, t),
          ]
            .filter(Boolean)
            .join(" · "),
          status,
          label: t(label),
          date: shortDay(v.date),
        }}
        onClick={() => open(v)}
      />
    );
  });
}
function VisitTable({ rows, t, open }) {
  return (
    <div className="panel visitTable">
      <table data-no-cards="">
        <thead>
          <tr>
            {[
              "Machine",
              "Date",
              "Service firm",
              "Engineer",
              "Fault",
              "Result",
              "Certificate",
              "Waiting for",
            ].map((h) => (
              <th key={h}>{t(h)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v.id}>
              <th>
                <button onClick={() => open(v)}>{v.machine}</button>
                <small>
                  {v.number} · {v.projectId}
                </small>
              </th>
              <td>{shortDay(v.date)}</td>
              <td>{v.firm || "—"}</td>
              <td>{v.engineer || "—"}</td>
              <td>
                {v.fault}
                <small>
                  {t(faultGroups[v.faultGroup])}
                  {v.cameAgain && " · " + t("Came again")}
                </small>
              </td>
              <td>
                <ResultWord v={v} t={t} />
              </td>
              <td>{t(certificateWord(v)[0])}</td>
              <td>
                {waitingText(v, t)}
                {v.waiting && <small>{t(v.waiting.step)}</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
// The visits of one machine, on Equipment 360.
export function MachineVisits({ actor, go, machine }) {
  const t = visitText(actor.language),
    show = allowed(actor, visitView);
  const { data } = useServerData(
    show && actor.userId,
    equipmentApi(machine.id) + "/service-visits",
    machine.projectId,
  );
  if (!show || !data?.rows.length) return null;
  return (
    <div className="panel worklist plantRows">
      <h2 className="groupTitle">
        {t("Service engineer visits")} · {data.rows.length}
      </h2>
      <VisitRows
        rows={data.rows}
        t={t}
        open={(v) => go(visitPath, "All", v.id, v.projectId)}
      />
    </div>
  );
}
export default function ServiceVisits(props) {
  const { actor, route, scope, go, hasPath } = props,
    t = visitText(actor.language),
    f = route.listParams;
  if (route.id || route.tab === "new")
    return (
      <ServiceVisit
        key={route.id || [f.category, f.by].join()}
        {...props}
        t={t}
      />
    );
  return <Register {...{ actor, scope, go, hasPath, t, f }} />;
}
function Register({ actor, scope, go, hasPath, t, f }) {
  const narrow = usePhone(1023),
    phone = usePhone();
  const { data, error } = useServerData(
    actor.userId,
    "plant/service-visits",
    scope,
    {
      ...(f.search ? { search: f.search } : {}),
      ...(f.category ? { machineId: f.category } : {}),
      ...(f.itemType ? { result: f.itemType } : {}),
      ...(f.status ? { waiting: f.status } : {}),
      ...(f.page ? { page: f.page } : {}),
    },
  );
  const change = (next) =>
    go(visitPath, "All", "", scope, { ...f, page: "1", ...next });
  const choice = (name, key, options) => (
    <select
      aria-label={t(name)}
      value={f[key] || ""}
      onChange={(e) => change({ [key]: e.target.value })}
    >
      <option value="">
        {t(name)} · {t("All")}
      </option>
      {options.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
  const words = (list) => Object.entries(list).map(([k, v]) => [k, t(v)]);
  const open = (v) => go(visitPath, "All", v.id, v.projectId);
  const add = data?.canRecord.length > 0 && (
    <button
      className="primary"
      aria-label={t("New visit")}
      onClick={() => go(visitPath, "All", "", scope, { tab: "new" })}
    >
      {phone ? <Plus size={18} /> : t("New visit")}
    </button>
  );
  return (
    <section className="plantRegister plantOps visits stack">
      <PageHeader
        t={t}
        title={t("Service engineer visits")}
        parent={t("Machinery")}
        back={() =>
          hasPath("/plant/home")
            ? go("/plant/home", "All", "", scope)
            : history.back()
        }
        primary={phone ? null : add}
        icon={phone ? add : null}
      />
      <form
        className="plantFilters"
        onSubmit={(e) => {
          e.preventDefault();
          change({ search: new FormData(e.currentTarget).get("search") });
        }}
      >
        <Toolbar
          t={t}
          active={!!(f.category || f.itemType || f.status)}
          search={
            <>
              <input
                type="search"
                name="search"
                key={f.search}
                defaultValue={f.search}
                aria-label={t("Search")}
                placeholder={t("Search")}
                maxLength={120}
              />
              <button aria-label={t("Search")}>
                <Search size={17} />
              </button>
            </>
          }
          filters={
            <>
              {choice(
                "Machine",
                "category",
                (data?.machines ?? []).map((m) => [m.id, m.title]),
              )}
              {choice("Result", "itemType", words(results))}
              {choice("Waiting for", "status", words(waitingFor))}
            </>
          }
        />
      </form>
      {error ? (
        <ApiState error={error} t={t} />
      ) : !data ? (
        <div role="status" className="setupLoading" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
      ) : !data.total ? (
        <p className="panel padBox">{t("No matching records")}</p>
      ) : narrow ? (
        <div className="panel worklist plantRows">
          <VisitRows rows={data.rows} t={t} open={open} />
        </div>
      ) : (
        <VisitTable rows={data.rows} t={t} open={open} />
      )}
      {data?.total > data?.size && (
        <nav className="plantLinks">
          <button
            disabled={data.page === 1}
            onClick={() => change({ page: String(data.page - 1) })}
          >
            {t("Previous")}
          </button>
          <span>
            {data.page} / {Math.ceil(data.total / data.size)}
          </span>
          <button
            disabled={data.page * data.size >= data.total}
            onClick={() => change({ page: String(data.page + 1) })}
          >
            {t("Next")}
          </button>
        </nav>
      )}
    </section>
  );
}
