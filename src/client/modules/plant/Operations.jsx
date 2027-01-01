import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { Plus, Search } from "lucide-react";
import { AddBill, mayBill } from "./ServiceBills";
import { StartVisit } from "./ServiceVisits";
import { Master } from "./Master";
import { PlanForm, Bill } from "./Plans";
import { MachineBadge } from "../../platform/design/MachineBadge";
import RentDraft, { NameWork, RentFacts } from "./RentDraft";
import { ShiftHistory, FuelPanels } from "./MeterPanels";
import { fleetPage, fleetReports } from "../../../shared/fleet";

const lookup = (k) => operation(k) || fleetPage(k);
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
  "pm-schedule": ["job-cards"],
  "job-cards": ["pm-schedule"],
  "hire-agreements": ["hire-bill", "hire-comparison"],
  "hire-bill": ["hire-agreements", "hire-comparison"],
  "hire-comparison": ["hire-bill", "owning-cost"],
  "fleet-tower": ["equipment", "capacity", "replacement"],
  "owning-cost": ["replacement", "hire-comparison"],
  replacement: ["owning-cost", "fleet-tower"],
  capacity: ["resource-plans", "shortage-surplus"],
  "shortage-surplus": ["resource-plans", "capacity"],
  "resource-plans": ["capacity", "shortage-surplus"],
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
    : [
          "Shortage",
          "Expired",
          "Review",
          "over limit",
          "Dip variance",
          "REJECTED",
          "RETURNED",
        ].includes(state)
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
      aria-label={t(
        rows[0].days
          ? "Equipment Availability Gantt"
          : "Resource Capacity Heat-map",
      )}
    >
      <table data-no-cards="">
        <thead>
          <tr>
            <th>{t("Machine")}</th>
            {(rows[0].days || rows[0].cells.map((c) => c.day)).map((day) => (
              <th key={day}>{day}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th>
                {r.link ? (
                  <button onClick={() => follow(r.link)}>
                    {r.title}
                    <small>{r.projectId}</small>
                  </button>
                ) : (
                  <>
                    {r.title}
                    <small>{r.projectId}</small>
                  </>
                )}
              </th>
              {r.cells.map((v, i) => (
                <td
                  key={i}
                  className={
                    v?.state
                      ? v.gap < 0
                        ? "short"
                        : v.gap > 0
                          ? "extra"
                          : ""
                      : v
                        ? "booked"
                        : ""
                  }
                >
                  {v?.state ? (
                    <>
                      {t(v.state)}
                      <small>
                        {fmt(v.available)} / {fmt(v.required)}
                      </small>
                    </>
                  ) : v ? (
                    t(v)
                  ) : (
                    t("Free")
                  )}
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
  works = undefined,
}) {
  const [busy, wait] = useState(false),
    [message, set] = useState("");
  const form = fleetPage(r.kind) || operation(forms[r.kind]);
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
      <h2>
        {r.machineType && <MachineBadge machine={r} />}
        {t(r.title)}
      </h2>
      <p>{r.meta}</p>
      {r.kind === "job-cards" && !preview && mayBill(actor) && (
        <AddBill
          {...{ actor, go }}
          project={r.projectId}
          machine={r.machineId}
          link={"job:" + r.id}
        />
      )}
      {r.kind === "job-cards" &&
        !preview &&
        !mayBill(actor) &&
        actor.permissions.includes("plant.machine.create") &&
        actor.permissions.includes("core.file.attach") && (
          <Bill {...{ actor, t, r }} />
        )}
      {r.kind === "job-cards" &&
        !preview &&
        StartVisit({
          actor,
          go,
          project: r.projectId,
          machine: r.machineId,
          link: "job:" + r.id,
          fault: r.note,
        })}
      {r.rent && <RentFacts q={r.rent} t={t} />}
      {r.needsWork && works?.length > 0 && !preview && (
        <NameWork {...{ row: r, works, t, refresh }} />
      )}
      {r.kind === "logs" && !preview && (
        <ShiftHistory row={r} t={t} actor={actor} refresh={refresh} />
      )}
      {r.kind !== "logs" &&
        r.kind &&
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
          ...Object.entries(r.facts || {}),
        ]
          .filter(([, v]) => v != null && v !== "")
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
          <button
            onClick={() =>
              go(
                form.path,
                "All",
                r.id,
                r.projectId,
                fleetPage(r.kind)?.series ? { tab: "edit" } : {},
              )
            }
          >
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
        r.kind !== "logs" &&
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
    page = lookup(route.path.slice(7)),
    key = page.key,
    kind = fleetPage(key)?.series && route.tab === "edit" ? key : formKind(key),
    path = pageApi(key);
  const [range, changeRange] = useState(
    route.listParams.from && route.listParams.to
      ? { from: route.listParams.from, to: route.listParams.to }
      : {},
  );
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
    route.id && route.tab !== "plan" && actor.userId,
    path + "/record",
    scope,
    {
      id: route.id,
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
    },
    String(attempt),
  );
  const fail = error || selected.error;
  const change = (next) => open("", { ...filters, page: "1", ...next });
  const report =
    Object.hasOwn(fleetReports, "plant-" + key) ||
    ["fuel-reports", "utilisation"].includes(key);
  const board = key === "gantt" || key === "capacity";
  const nav = links[key]?.map(lookup).filter((p) => hasPath(p.path));
  const row = selected.data;
  const phone = usePhone();
  const actions =
    data && !fail && (!kind || (!!row && !row.editable)) && (!route.id || row);
  const add = nav?.find((p) => formKind(p.key));
  const primary =
    actions &&
    (key !== "hire-bill" && fleetPage(key)?.series && data.choices.length ? (
      <button
        className="primary"
        aria-label={t("New")}
        onClick={() => open("", { tab: "edit" })}
      >
        {phone ? <Plus size={18} /> : t("New")}
      </button>
    ) : (
      add && (
        <button
          className="primary"
          aria-label={t(add.label)}
          onClick={() => go(add.path, "All", "", scope)}
        >
          {phone ? <Plus size={18} /> : t(add.label)}
        </button>
      )
    ));
  const back = () =>
    hasPath("/plant/home")
      ? go("/plant/home", "All", "", scope)
      : history.back();
  if (
    (key === "equipment" || key === "equipment/new") &&
    (!route.id || row?.code) &&
    hasPath("/plant/home")
  )
    return (
      <Master
        {...{
          props,
          t,
          asset: row,
          create: key === "equipment/new",
          pending: data?.rows.filter((r) => !r.code) ?? [],
        }}
      />
    );
  if (key === "pm-schedule" && route.tab === "plan" && data?.choices.length)
    return (
      <section className="plantRegister plantOps stack">
        <PageHeader
          t={t}
          title={t(page.label)}
          back={() => open("")}
          parent={t("Machinery")}
        />
        <PlanForm choices={data.choices} {...{ route, t, open }} />
      </section>
    );
  const details = row && (
    <Detail
      key={row.id}
      {...{ ...props, row, t, refresh, open }}
      works={data.choices.find((c) => c.projectId === row.projectId)?.works}
    />
  );
  return (
    <section
      className={
        "plantRegister plantOps stack" +
        (row?.kind === "logs" && !kind ? " logReview" : "")
      }
    >
      <PageHeader
        t={t}
        back={back}
        title={t(page.label)}
        parent={t("Machinery")}
        primary={phone ? null : primary}
        icon={phone ? primary : null}
        more={
          actions && (
            <>
              {key === "pm-schedule" && data.choices.length > 0 && (
                <button onClick={() => open("", { tab: "plan" })}>
                  {t("Service set-up")}
                </button>
              )}
              {key === "owning-cost" && hasPath("/plant/machine-rates") && (
                <button
                  onClick={() => go("/plant/machine-rates", "All", "", scope)}
                >
                  {t("Machine rates")}
                </button>
              )}
              {nav
                ?.filter((p) => p !== add)
                .map((p) => (
                  <button
                    key={p.key}
                    className={formKind(p.key) ? "primary" : ""}
                    onClick={() => go(p.path, "All", "", scope)}
                  >
                    {t(p.label)}
                  </button>
                ))}
            </>
          )
        }
      />
      {!fail &&
        ["fuel-reports", "fuel-tanks", "fuel-dip", "fuel-anomalies"].includes(
          key,
        ) &&
        actor.permissions.includes("plant.fuel.report") && (
          <FuelPanels
            {...props}
            name={key}
            t={t}
            attempt={attempt}
            range={range}
            change={changeRange}
          />
        )}
      {fail ? (
        <>
          <ApiState error={fail} t={t} />
          <button onClick={refresh}>{t("Try again")}</button>
        </>
      ) : !data || (route.id && !row) ? (
        <div role="status" aria-label={t("Loading")} className="setupLoading">
          <div className="panel" />
        </div>
      ) : kind && data.choices.length && (!row || row.editable) ? (
        kind === "hire-bill" ? (
          <RentDraft
            {...{ choices: data.choices, t, actor, open, refresh, edit: row }}
          />
        ) : (
          <EntryForm
            key={row?.id || key}
            {...{ actor, kind, data, selected: row, t, go, open, refresh }}
          />
        )
      ) : (
        <>
          {key === "hire-bill" && !row && data.choices.length > 0 && (
            <RentDraft
              key={scope}
              {...{ choices: data.choices, t, actor, open, refresh }}
            />
          )}
          {key === "hire-bill" && row && details}
          <form
            className="plantFilters"
            onSubmit={(e) => {
              e.preventDefault();
              change({ search: new FormData(e.currentTarget).get("search") });
            }}
          >
            <Toolbar
              t={t}
              active={!!(filters.sort || filters.status || filters.from)}
              search={
                <>
                  <input
                    type="search"
                    name="search"
                    key={filters.search}
                    defaultValue={filters.search}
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
                  {(board || key === "shortage-surplus") && (
                    <label>
                      {t("Week from")}
                      <input
                        type="date"
                        value={filters.from || data.rows[0]?.day || ""}
                        onChange={(e) => change({ from: e.target.value })}
                      />
                    </label>
                  )}
                </>
              }
            />{" "}
          </form>
          {board ? (
            <Board
              rows={data.rows}
              t={t}
              follow={
                hasPath("/plant/record") ? follow : () => go("/plant/equipment")
              }
            />
          ) : (
            <div
              className={
                "plantSplit" + (row && key !== "hire-bill" ? " chosen" : "")
              }
            >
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
                      title: r.machineType ? (
                        <>
                          <MachineBadge machine={r} />
                          {r.assetCode} {t(r.title)}
                        </>
                      ) : (
                        t(r.title)
                      ),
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
              {key === "hire-bill"
                ? null
                : details ||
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
          {key === "capacity" && <small>{t("Available / required")}</small>}
          {report && (
            <DownloadButtons
              report={() =>
                download(
                  actor,
                  scope,
                  page,
                  key === "fuel-reports"
                    ? { ...filters, ...range, include: "comparison" }
                    : filters,
                  t,
                )
              }
              t={t}
            />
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
