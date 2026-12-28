import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { followUpPath, ordersPath } from "../../../shared/procurement";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { ApiState } from "../../platform/workdesk/ApiState";
import { fullDate } from "../fin/words";
import { cash } from "../../../shared/rupees";
import { plain, Shell, useSend } from "./parts";
import { procText, quantity } from "./words";
import "../fin/finance.css";
import "./proc.css";
const tones = {
  LATE: "Late",
  TODAY: "Waiting",
  DUE: "Waiting",
  VENDOR: "Waiting",
  RECEIVED: "Done",
  SHORT: "Done",
  PART: "Waiting",
};
/** @type {[string, string, (r: any) => boolean][]} */
const chips = [
  ["LATE", "Late", (r) => r.state === "LATE"],
  [
    "WEEK",
    "Due this week",
    (r) => r.soon && ["DUE", "TODAY"].includes(r.state),
  ],
  ["VENDOR", "Delivered by vendor", (r) => r.state === "VENDOR"],
  ["RECEIVED", "Received", (r) => ["RECEIVED", "SHORT"].includes(r.state)],
  ["ALL", "All", () => true],
];
const Word = ({ row, t }) => (
  <span className={"status " + tones[row.state]}>
    {row.state === "LATE"
      ? t(`Late ${row.lateDays} ${row.lateDays === 1 ? "day" : "days"}`)
      : ["SHORT", "PART"].includes(row.state)
        ? t(row.label)
        : t(
            {
              VENDOR: "Delivered by vendor",
              RECEIVED: "Received",
              TODAY: "Due today",
            }[row.state] ?? "Due",
          )}
  </span>
);
const Call = ({ call, t }) =>
  !call ? (
    <>—</>
  ) : (
    <>
      {call.by} · {fullDate(call.on)}
      <small>{call.note}</small>
      {call.promisedOn && (
        <small>
          {t("Promised")} {fullDate(call.promisedOn)}
        </small>
      )}
    </>
  );
export default function FollowUp({ actor, route, go, scope }) {
  const t = procText(actor.language),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [calling, call] = useState(null);
  const { data, error } = useServerData(
    true,
    "proc/follow-up",
    "",
    { projectId: scope || "all" },
    String(version),
    true,
  );
  const title = t("Delivery follow-up"),
    back = () => go("/proc", "All", "", scope);
  if (!data) return <Shell {...{ title, error, back, t }} />;
  const [tab, , test] = chips.find(([k]) => k === route.q) ?? chips[0],
    rows = data.rows.filter(test),
    several = !scope || scope === "all",
    name = (code) => data.projects.find((p) => p.code === code)?.name;
  const order = (r) => (
      <button
        type="button"
        className="finLink"
        onClick={() => go(ordersPath, "All", r.orderId, r.project)}
      >
        {r.reference}
      </button>
    ),
    acts = (r) => (
      <>
        {r.phone && !["RECEIVED", "SHORT"].includes(r.state) && (
          <a
            className="procCall"
            href={"tel:" + r.phone.replaceAll(" ", "")}
            aria-label={t("Call") + " " + r.vendor}
          >
            {t("Call")}
          </a>
        )}
        {r.canLog && (
          <button
            type="button"
            aria-label={
              t("Log a call") + " " + r.reference + " " + fullDate(r.dueOn)
            }
            onClick={() => call(r)}
          >
            {t("Log a call")}
          </button>
        )}
      </>
    ),
    came = (r) => (
      <>
        <small>
          {t("Vendor delivered")} {quantity(r.vendorMilli, t(r.unit))}
        </small>
        <small>
          {t("Received")}{" "}
          {r.receivedMilli === null
            ? "—"
            : quantity(r.receivedMilli, t(r.unit))}
        </small>
      </>
    );
  return (
    <div className="finMaster procPage procFollow">
      <PageHeader t={t} title={title} parent={t("Procurement")} back={back} />
      <DeskTabs>
        {chips.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            className={tab === key ? "active" : ""}
            onClick={() => go(followUpPath, "All", "", scope, { q: key })}
          >
            {t(label)} {data.counts[key] ?? data.rows.length}
          </button>
        ))}
      </DeskTabs>
      {!rows.length ? (
        <p className="panel padBox">{t("No deliveries here")}</p>
      ) : phone ? (
        <ul className="panel procCards">
          {rows.map((r) => (
            <li key={r.id}>
              <div>
                <b>{r.item}</b>
                <Word row={r} t={t} />
              </div>
              <span>
                {t("Due on")} {fullDate(r.dueOn)} ·{" "}
                <b>{quantity(r.quantityMilli, t(r.unit))}</b>
              </span>
              <small>
                {r.vendor}
                {several && " · " + name(r.project)}
              </small>
              {came(r)}
              <span>
                {t("Last call")}: <Call call={r.last} t={t} />
              </span>
              <div>
                {order(r)}
                <span className="procCalls">{acts(r)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <section className="panel finRates procLines procGrid">
          <table>
            <thead>
              <tr>
                {[
                  "Order no.",
                  "Vendor",
                  "Item",
                  "Due date",
                  "Quantity",
                  "Status",
                  "Last call",
                  "",
                ].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className={label === "Quantity" ? "num" : undefined}
                  >
                    {label ? (
                      t(label)
                    ) : (
                      <span className="srOnly">{t("Actions")}</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    {order(r)}
                    {several && <small>{name(r.project)}</small>}
                  </th>
                  <td>{r.vendor}</td>
                  <td>{r.item}</td>
                  <td className="procDate">{fullDate(r.dueOn)}</td>
                  <td className="num">
                    {quantity(r.quantityMilli, t(r.unit))}
                    {came(r)}
                  </td>
                  <td>
                    <Word row={r} t={t} />
                  </td>
                  <td>
                    <Call call={r.last} t={t} />
                  </td>
                  <td>
                    <span className="procCalls">{acts(r)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {data.receivedNote && (
        <p className="procNote">
          {t("Received")}: {t(data.receivedNote)}
        </p>
      )}
      {calling && (
        <CallSheet
          key={calling.id}
          row={calling}
          t={t}
          close={() => call(null)}
          done={() => {
            call(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
function CallSheet({ row, close, done, t }) {
  const ref = useRef(null),
    { busy, send, error } = useSend("proc/orders/" + row.orderId, t);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="kitSheet"
      aria-label={t("Log a call")}
      onClose={close}
    >
      <div className="heading">
        <h2>{t("Log a call")}</h2>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={() => ref.current.close()}
        >
          <X size={18} />
        </button>
      </div>
      <form
        className="sheetContents procEnd"
        onSubmit={(e) => {
          e.preventDefault();
          send(
            "/follow-ups",
            "POST",
            {
              scheduleId: row.id,
              ...Object.fromEntries(new FormData(e.currentTarget)),
            },
            done,
          );
        }}
      >
        <p>
          {row.reference} · {row.vendor}
          <br />
          {row.item} · {quantity(row.quantityMilli, t(row.unit))} ·{" "}
          {fullDate(row.dueOn)}
        </p>
        <label>
          {t("What the vendor said")}
          <textarea name="note" required maxLength={500} rows={3} />
        </label>
        <label>
          {t("Promised date")}
          <input type="date" name="promisedDate" />
        </label>
        <label>
          {t("Delivered by the vendor so far")} ({t(row.unit)})
          <input
            type="number"
            inputMode="decimal"
            name="vendorDeliveredQty"
            min="0"
            step="0.001"
            defaultValue={plain(row.vendorMilli, 1000)}
          />
        </label>
        {error}
        <button className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </form>
    </dialog>
  );
}
// On the order page: the deliveries with their calls, and what Stores and the
// vendor bills will fill.
export function Deliveries({ data, t }) {
  const phone = usePhone(),
    take = useServerData(true, "proc/orders/" + data.id + "/receivable"),
    match = useServerData(true, "proc/orders/" + data.id + "/match");
  const failed = take.error ?? match.error;
  if (!take.data || !match.data)
    return (
      <section className="panel padBox">
        {failed ? <ApiState error={failed} t={t} /> : t("Loading")}
      </section>
    );
  const { lines, note, tolerancePercent, followUps } = take.data,
    several = data.lines.length > 1;
  return (
    <>
      <Panel
        title={t("Deliveries")}
        note={
          (note ? t(note) + " · " : "") +
          t("Tolerance") +
          " " +
          tolerancePercent +
          " %"
        }
        phone={phone}
        columns={["Due date", "Quantity", "Received", "Can take", "Status"]}
        rows={lines.map((l) => ({
          id: l.scheduleId,
          head: (
            <>
              {fullDate(l.dueOn)}
              {several && <small>{l.item}</small>}
            </>
          ),
          cells: [
            quantity(l.quantityMilli, t(l.unit)),
            figure(l.receivedMilli, t(l.unit)),
            <>
              {quantity(l.openMilli, t(l.unit))}
              {l.mostMilli > l.openMilli && (
                <small>
                  {t("At most")} {quantity(l.mostMilli, t(l.unit))}
                </small>
              )}
            </>,
            <Word key="word" row={l} t={t} />,
          ],
        }))}
        t={t}
      >
        <h3>{t("Calls to the vendor")}</h3>
        {followUps.length ? (
          <ul className="procCards">
            {followUps.map((f) => {
              const l = lines.find((x) => x.scheduleId === f.scheduleId);
              return (
                <li key={f.id}>
                  <span>
                    <Call call={f} t={t} />
                  </span>
                  {l && (
                    <small>
                      {t("Due date")} {fullDate(l.dueOn)}
                    </small>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p>{t("No calls yet")}</p>
        )}
      </Panel>
      <Panel
        title={t("Ordered, received and billed")}
        note={match.data.note.map(t).join(" · ")}
        phone={phone}
        columns={["Item", "Ordered", "Received", "Billed"]}
        rows={match.data.lines.map((l) => ({
          id: l.id,
          head: l.item,
          cells: [
            <>
              {quantity(l.orderedMilli, t(l.unit))}
              <small>{cash(l.ratePaise)}</small>
            </>,
            figure(l.receivedMilli, t(l.unit)),
            <>
              {figure(l.billedMilli, t(l.unit))}
              {l.billedRatePaise !== null && (
                <small>{cash(l.billedRatePaise)}</small>
              )}
            </>,
          ],
        }))}
        t={t}
      />
    </>
  );
}
const figure = (milli, unit) => (milli === null ? "—" : quantity(milli, unit));
function Panel({ title, note, columns, rows, phone, children = null, t }) {
  const figures = figureColumns(rows.map((r) => r.cells));
  return (
    <section className="panel procHook" aria-label={title}>
      <h2>{title}</h2>
      {note && <p className="procNote">{note}</p>}
      {phone ? (
        <ul className="procCards">
          {rows.map((r) => (
            <li key={r.id}>
              <b>{r.head}</b>
              {r.cells.map((cell, i) => (
                <div key={columns[i + 1]}>
                  <small>{t(columns[i + 1])}</small>
                  <span>{cell}</span>
                </div>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <div className="finRates procLines procGrid">
          <table>
            <thead>
              <tr>
                {columns.map((label, i) => (
                  <th key={label} scope="col" className={num(figures[i - 1])}>
                    {t(label)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{r.head}</th>
                  {r.cells.map((cell, i) => (
                    <td key={columns[i + 1]} className={num(figures[i])}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {children}
    </section>
  );
}
