import { useState } from "react";
import { lastRatesPath, ordersPath } from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { Shell, useSend } from "./parts";
import { procText } from "./words";
import "../fin/finance.css";
import "./proc.css";
// What the company last paid for an item, and which library rates it left behind.
export default function LastRates({ actor, route, go, scope, hasPath }) {
  const t = procText(actor.language),
    [version, refresh] = useState(0),
    [typed, type] = useState(""),
    q = { projectId: scope || "all" };
  const list = useServerData(true, "proc/last-rates", "", q, "", true),
    ideas = useServerData(
      true,
      "proc/rate-suggestions",
      "",
      q,
      String(version),
      true,
    );
  const title = t("Last purchase rates"),
    back = () =>
      route.id
        ? go(lastRatesPath, "All", "", scope)
        : go("/proc", "All", "", scope);
  if (!list.data) return <Shell {...{ title, back, t }} error={list.error} />;
  const { items, projects } = list.data,
    item = items.find((i) => i.id === route.id),
    words = typed.trim().toLowerCase(),
    found = items.filter((i) =>
      [i.name, ...i.codes].some((w) => w.toLowerCase().includes(words)),
    ),
    order = (r) =>
      hasPath(ordersPath) ? (
        <button
          type="button"
          className="finLink"
          onClick={() => go(ordersPath, "All", r.orderId, r.project)}
        >
          {r.reference}
        </button>
      ) : (
        r.reference
      ),
    name = (code) => projects.find((p) => p.code === code)?.name;
  return (
    <div className="finMaster procPage procRates">
      <PageHeader
        t={t}
        title={item ? item.name : title}
        parent={t(item ? "Last purchase rates" : "Procurement")}
        back={back}
      />
      {item ? (
        <Rates key={item.id} {...{ item, q, order, name, t }} />
      ) : (
        <>
          <input
            type="search"
            aria-label={t("Search an item")}
            placeholder={t("Search an item")}
            value={typed}
            onChange={(e) => type(e.target.value)}
          />
          {found.length ? (
            <ul className="procFound procItems">
              {found.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => go(lastRatesPath, "All", i.id, scope)}
                  >
                    {i.name}
                    <small>{i.codes.join(", ")}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel padBox">{t("No item bought with this name")}</p>
          )}
          <Suggestions
            {...{ ideas, order, name, t }}
            done={() => refresh((n) => n + 1)}
          />
        </>
      )}
    </div>
  );
}
const money = (paise) => (paise === null ? "—" : cash(paise));
function Rates({ item, q, order, name, t }) {
  const phone = usePhone(),
    { data, error } = useServerData(
      true,
      "proc/last-rates",
      "",
      { ...q, itemId: item.id },
      "",
      true,
    );
  if (!data)
    return (
      <div className="panel padBox">
        {error ? <ApiState error={error} t={t} /> : t("Loading")}
      </div>
    );
  const figures = (r) => [
    ["Rate", r.ratePaise],
    ["Landed rate", r.landedPaise],
    ["Budget rate", r.budgetRatePaise],
    ["Library rate", r.libraryRatePaise],
  ];
  if (phone)
    return (
      <ul className="panel procCards">
        {data.rows.map((r) => (
          <li key={r.id}>
            <div>
              <b>{r.vendor}</b>
              {order(r)}
            </div>
            <small>
              {name(r.project)} · {fullDate(r.on)} · {t("for one")} {t(r.unit)}
            </small>
            {figures(r).map(([label, paise]) => (
              <div key={label}>
                <small>{t(label)}</small>
                <span>{money(paise)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    );
  return (
    <section className="panel finRates procLines procGrid">
      <table>
        <thead>
          <tr>
            {[
              "Vendor",
              "Date",
              "Project",
              "Rate",
              "Landed rate",
              "Budget rate",
              "Library rate",
              "Order no.",
            ].map((label) => (
              <th
                key={label}
                scope="col"
                className={
                  label.includes("ate") && label !== "Date" ? "num" : undefined
                }
              >
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.vendor}</th>
              <td className="procDate">{fullDate(r.on)}</td>
              <td>{name(r.project)}</td>
              {figures(r).map(([label, paise]) => (
                <td key={label} className="num">
                  {money(paise)}
                  {label === "Rate" && (
                    <small>
                      {t("for one")} {t(r.unit)}
                    </small>
                  )}
                </td>
              ))}
              <td>{order(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
function Suggestions({ ideas, order, name, done, t }) {
  const { busy, send, error } = useSend("proc/rate-suggestions", t);
  return (
    <section className="panel procHook" aria-label={t("Rate suggestions")}>
      <h2>{t("Rate suggestions")}</h2>
      <p className="procNote">
        {t(
          "Latest order rates more than 3 % away from the rate library. The approval of the rate decides.",
        )}
      </p>
      {error}
      {!ideas.data ? (
        <p>
          {ideas.error ? <ApiState error={ideas.error} t={t} /> : t("Loading")}
        </p>
      ) : !ideas.data.rows.length ? (
        <p>{t("No suggestions now")}</p>
      ) : (
        <ul className="procCards">
          {ideas.data.rows.map((r) => (
            <li key={r.id}>
              <div>
                <b>{r.item}</b>
                <b>
                  {r.differencePercent > 0 ? "+" : "−"}
                  {Math.abs(r.differencePercent)} %
                </b>
              </div>
              <span>
                {t("Library rate")} {cash(r.libraryRatePaise)} ·{" "}
                {t("Latest order rate")} {cash(r.orderRatePaise)} ·{" "}
                {t("for one")} {t(r.unit)}
              </span>
              <div>
                <small>
                  {order(r)} {name(r.project)} · {fullDate(r.on)}
                </small>
                {r.canSend ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => send("/" + r.id + "/send", "POST", {}, done)}
                  >
                    {t(
                      r.state === "RETURNED"
                        ? "Send again"
                        : "Send to the rate library",
                    )}
                  </button>
                ) : (
                  <span className="status Waiting">
                    {t("Waiting for approval")}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
