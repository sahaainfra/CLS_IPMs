import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { Plus, Search } from "lucide-react";
import {
  billFlag,
  billPath,
  billRight,
  billTabs,
} from "../../../shared/serviceBills";
import { cash } from "../../../shared/rupees";
import { visitPath, visitView } from "../../../shared/serviceVisits";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { equipmentApi } from "./api";
import { billText } from "./billLabels";
import ServiceBill from "./ServiceBill";
import { shortDay } from "./ServiceVisits";
import "./plant.css";
import "./visits.css";

export const mayBill = (actor, permission = billRight) =>
  actor.permissions.includes(permission) && actor.flags?.includes(billFlag);
// "Add invoice" on a visit, a machine and a job card.
export function AddBill({
  actor,
  go,
  project,
  machine,
  link = "",
  className = "",
}) {
  if (!mayBill(actor)) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        go(billPath, "All", "", project, {
          tab: "new",
          category: machine,
          ...(link ? { by: link } : {}),
        })
      }
    >
      {billText(actor.language)("Add invoice")}
    </button>
  );
}
export const billTone = (state) =>
  ["APPROVED", "PAID"].includes(state)
    ? "Done"
    : ["HELD", "RETURNED", "REJECTED", "WITHDRAWN"].includes(state)
      ? "Late"
      : "Waiting";
export const waitingLine = (w, t) =>
  w ? [t(w.label), w.names.join(", ")].filter(Boolean).join(" · ") : "—";
const heldWord = (r, t) =>
  r.holds.length ? t(r.stateWord) + ": " + t(r.holds[0].word) : t(r.stateWord);
export function BillRows({ rows, t, open }) {
  return rows.map((r) => (
    <WorkRow
      key={r.id}
      row={{
        title: [r.machines?.join(", ") || r.number, r.firm].join(" · "),
        meta: [
          r.number,
          r.totalPaise != null && cash(r.totalPaise),
          r.state === "HELD" && t(r.holds[0]?.word ?? r.stateWord),
          r.waiting && t("Waiting for") + ": " + waitingLine(r.waiting, t),
        ]
          .filter(Boolean)
          .join(" · "),
        status: billTone(r.state),
        label: t(r.state === "SUBMITTED" ? "Waiting" : r.stateWord),
        date: shortDay(r.dueOn ?? r.invoiceDate),
      }}
      onClick={() => open(r)}
    />
  ));
}
function BillTable({ rows, t, open }) {
  const money = rows.some((r) => r.totalPaise != null);
  return (
    <div className="panel visitTable">
      <table data-no-cards="">
        <thead>
          <tr>
            {[
              "Machine",
              "Firm",
              "Invoice date",
              "Due date",
              ...(money ? ["Total"] : []),
              "Status",
              "Waiting for",
            ].map((h) => (
              <th key={h} className={h === "Total" ? "num billSum" : undefined}>
                {t(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th>
                <button onClick={() => open(r)}>{r.machines.join(", ")}</button>
                <small>
                  {r.number} · {r.projectId}
                </small>
              </th>
              <td>
                {r.firm}
                <small>{r.invoiceNo ?? t("Cash expense")}</small>
              </td>
              <td>{shortDay(r.invoiceDate)}</td>
              <td>{shortDay(r.dueOn)}</td>
              {money && (
                <td className="num billSum">
                  {r.totalPaise == null ? "—" : cash(r.totalPaise)}
                </td>
              )}
              <td>{heldWord(r, t)}</td>
              <td>
                {r.waiting ? t(r.waiting.label) : "—"}
                {r.waiting?.names.length > 0 && (
                  <small>
                    {r.waiting.names.join(", ")}
                    {r.waiting.since &&
                      " · " + shortDay(r.waiting.since.slice(0, 10))}
                  </small>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Unbilled({ rows, t, go, canBill }) {
  return (
    <div className="panel worklist plantRows">
      {rows.map((v) => (
        <WorkRow
          key={v.id}
          row={{
            title: v.machine + " · " + v.firm,
            meta: [v.number, v.maker].join(" · "),
            status: "Waiting",
            label: t(canBill.includes(v.projectId) ? "Add invoice" : "Missing"),
            date: shortDay(v.date),
          }}
          onClick={() =>
            canBill.includes(v.projectId)
              ? go(billPath, "All", "", v.projectId, {
                  tab: "new",
                  category: v.machineId,
                  by: "visit:" + v.id,
                })
              : go(visitPath, "All", v.id, v.projectId)
          }
        />
      ))}
    </div>
  );
}
const tiles = [
  ["Labour", "labour"],
  ["Parts", "parts"],
  ["Visit or travel", "travel"],
  ["Tax", "tax"],
  ["Total", "total"],
];
// "Service and cost" of one machine, on Equipment 360.
export function MachineCost({ actor, go, machine }) {
  const t = billText(actor.language),
    show = mayBill(actor, "plant.fleet.costs");
  const { data } = useServerData(
    show && actor.userId,
    equipmentApi(machine.id) + "/service-cost",
    machine.projectId,
  );
  if (!show || !data) return null;
  const open = (r) => go(billPath, "All", r.id, r.projectId);
  return (
    <section className="panel padBox stack visits machineCost">
      <div className="heading">
        <h2>{t("Service and cost")}</h2>
        <AddBill
          {...{ actor, go }}
          project={machine.projectId}
          machine={machine.id}
        />
      </div>
      <div className="visitTable">
        <table data-no-cards="">
          <thead>
            <tr>
              <th />
              <th className="num billSum">{t("This financial year")}</th>
              <th className="num billSum">{t("All time")}</th>
            </tr>
          </thead>
          <tbody>
            {tiles.map(([label, key]) => (
              <tr key={key}>
                <th>{t(label)}</th>
                <td className="num billSum">{cash(data.year[key])}</td>
                <td className="num billSum">{cash(data.all[key])}</td>
              </tr>
            ))}
            {[
              ["Visits", "visits"],
              ["Came again", "cameAgain"],
            ].map(([label, key]) => (
              <tr key={key}>
                <th>{t(label)}</th>
                <td className="num billSum">{data.year[key]}</td>
                <td className="num billSum">{data.all[key]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.lines.length > 0 && (
        <div className="visitTable">
          <table data-no-cards="">
            <thead>
              <tr>
                <th>{t("Service bill")}</th>
                <th className="num billSum">{t("Total")}</th>
                <th className="num billSum">{t("Running total")}</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map((r, i) => (
                <tr key={i}>
                  <th>
                    <button onClick={() => open(r)}>{r.number}</button>
                    <small>
                      {[shortDay(r.day), r.firm, r.invoiceNo]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </th>
                  <td className="num billSum">{cash(r.totalPaise)}</td>
                  <td className="num billSum">{cash(r.runningPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.open.length > 0 && (
        <>
          <h3>{t("Not approved yet")}</h3>
          <div className="visitTable">
            <table data-no-cards="">
              <tbody>
                {data.open.map((r, i) => (
                  <tr key={i}>
                    <th>
                      <button onClick={() => open(r)}>{r.number}</button>
                      <small>
                        {t("Waiting for")}: {waitingLine(r.waiting, t)}
                      </small>
                    </th>
                    <td className="num billSum">{cash(r.totalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
// Service spend and waiting bills, on the Machinery home.
export function BillsPanel({ actor, go, scope }) {
  const t = billText(actor.language),
    show = mayBill(actor, visitView);
  const { data } = useServerData(
    show && actor.userId,
    "plant/service-bills/waiting",
    scope,
  );
  if (!show || !data) return null;
  const old = data.oldest;
  return (
    <section className="panel padBox stack visits billsPanel">
      <div className="heading">
        <h2>{t("Service bills")}</h2>
        <button onClick={() => go(billPath, "All", "", scope)}>
          {t("Bills waiting")} · {data.count}
        </button>
      </div>
      <dl className="facts">
        {data.spend.map((p) => (
          <div key={p.projectId}>
            <dt>
              {t("Service spend this year")} · {p.projectId}
            </dt>
            <dd>
              {cash(p.yearPaise)}
              <small>
                {t(p.word)}
                {p.budgetPaise != null &&
                  " · " + t("Budget") + " " + cash(p.budgetPaise)}
              </small>
            </dd>
          </div>
        ))}
        <div>
          <dt>{t("Work done with no invoice")}</dt>
          <dd>{data.unbilled}</dd>
        </div>
      </dl>
      {old && (
        <div className="worklist plantRows">
          <b>{t("Oldest")}</b>
          <BillRows
            rows={[old]}
            t={t}
            open={(r) => go(billPath, "All", r.id, r.projectId)}
          />
        </div>
      )}
    </section>
  );
}
export default function ServiceBills(props) {
  const { actor, route } = props,
    t = billText(actor.language),
    f = route.listParams;
  if (route.id || route.tab === "new")
    return (
      <ServiceBill
        key={route.id || [f.category, f.by].join()}
        {...props}
        t={t}
      />
    );
  return <Register {...props} t={t} f={f} />;
}
function Register({ actor, scope, go, hasPath, t, f }) {
  const narrow = usePhone(1023),
    phone = usePhone(),
    tab = Object.hasOwn(billTabs, f.status ?? "") ? f.status : "waiting";
  const { data, error } = useServerData(
    actor.userId,
    "plant/service-bills",
    scope,
    {
      tab,
      ...(f.search ? { search: f.search } : {}),
      ...(f.category ? { machineId: f.category } : {}),
      ...(f.page ? { page: f.page } : {}),
    },
  );
  const change = (next) =>
    go(billPath, "All", "", scope, { ...f, page: "1", ...next });
  const open = (r) => go(billPath, "All", r.id, r.projectId);
  const add = data?.canBill.length > 0 && (
    <button
      className="primary"
      aria-label={t("New service bill")}
      onClick={() => go(billPath, "All", "", scope, { tab: "new" })}
    >
      {phone ? <Plus size={18} /> : t("New service bill")}
    </button>
  );
  return (
    <section className="plantRegister plantOps visits stack">
      <PageHeader
        t={t}
        title={t("Service bills")}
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
          active={!!f.category}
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
            <select
              aria-label={t("Machine")}
              value={f.category || ""}
              onChange={(e) => change({ category: e.target.value })}
            >
              <option value="">
                {t("Machine")} · {t("All")}
              </option>
              {(data?.machines ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          }
        />
      </form>
      <DeskTabs navigation className="billTabs" label={t("Service bills")}>
        {Object.entries(billTabs).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={key === tab}
            onClick={() => change({ status: key })}
          >
            {t(label)}
            {data ? " · " + data.counts[key] : ""}
          </button>
        ))}
      </DeskTabs>
      {error ? (
        <ApiState error={error} t={t} />
      ) : !data ? (
        <div role="status" className="setupLoading" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
      ) : !data.total ? (
        <p className="panel padBox">{t("No matching records")}</p>
      ) : tab === "unbilled" ? (
        <Unbilled {...{ t, go }} rows={data.rows} canBill={data.canBill} />
      ) : narrow ? (
        <div className="panel worklist plantRows">
          <BillRows rows={data.rows} t={t} open={open} />
        </div>
      ) : (
        <BillTable rows={data.rows} t={t} open={open} />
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
