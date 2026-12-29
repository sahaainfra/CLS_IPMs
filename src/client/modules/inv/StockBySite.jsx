import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { itemsPath, placeKey, transfersPath } from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Shell } from "../proc/parts";
import { Pages } from "./Issues";
import { Sheet } from "./Receipt";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// Every item once, with each store of both projects beside the others.
export default function StockBySite({ actor, go, scope, hasPath }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    [q, find] = useState(""),
    [category, choose] = useState(""),
    [page, turn] = useState(1),
    title = t("Stock by site"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/stock/by-site",
    "",
    { q, categoryId: category, page: String(page) },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const start = data.canRequest && (
      <button
        className="primary"
        onClick={() => go(transfersPath, "All", "", scope, { q: "new" })}
      >
        {t("New transfer")}
      </button>
    ),
    open = (r) => go(transfersPath, "All", r.id, scope),
    // The figure of a store opens its item card.
    card = (c, x, text) =>
      hasPath(itemsPath) ? (
        <button
          type="button"
          className="storesRoad"
          onClick={() =>
            go(itemsPath, "All", placeKey(c.storeId, c.itemId), x.project)
          }
        >
          {text}
        </button>
      ) : (
        text
      );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={start}
        phoneAction
      />
      <div className="storesBar">
        <input
          type="search"
          aria-label={t("Search")}
          placeholder={t("Item name or code")}
          maxLength={80}
          value={q}
          onChange={(e) => {
            find(e.target.value);
            turn(1);
          }}
        />
        <DeskTabs>
          {[{ code: "", name: "All" }, ...data.categories].map((c) => (
            <button
              key={c.code}
              aria-pressed={category === c.code}
              className={category === c.code ? "active" : ""}
              onClick={() => {
                choose(c.code);
                turn(1);
              }}
            >
              {t(c.name)}
            </button>
          ))}
        </DeskTabs>
      </div>
      {!data.rows.length ? (
        <p className="panel padBox">{t("No stock here")}</p>
      ) : phone ? (
        data.rows.map((r) => (
          <Card key={r.id} {...{ r, data, open, card, t }} />
        ))
      ) : (
        <Table {...{ data, open, card, t }} />
      )}
      <Pages page={data.page} turn={turn} t={t} />
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
const moreOf = (c, q, t) =>
  [
    c.freeMilli !== c.quantityMilli && t("Free") + " " + q(c.freeMilli),
    c.days !== null && c.days + " " + t("days"),
    c.damagedMilli > 0 && t("Damaged") + " " + q(c.damagedMilli),
  ]
    .filter(Boolean)
    .join(" · ");
const Spare = ({ c, q, t }) =>
  c.spareMilli > 0 && (
    <span className="status Done">
      {t("Spare")} {q(c.spareMilli)}
    </span>
  );
const Road = ({ r, open, t }) =>
  r.transit.map((x) => (
    <button
      key={x.id}
      type="button"
      className="storesRoad"
      onClick={() => open(x)}
      aria-label={x.reference + " " + t("In transit")}
    >
      {x.reference}
    </button>
  ));
const sum = (rows, key) => rows.reduce((n, x) => n + (x[key] ?? 0), 0);
const Name = ({ r }) => (
  <>
    <b>{r.name}</b>
    <small>{[...r.also, ...r.codes].join(" · ")}</small>
  </>
);
function Table({ data, open, card, t }) {
  return (
    <div className="treeTable panel asTable storesSites">
      <table>
        <thead>
          <tr>
            <th scope="col">{t("Item")}</th>
            {data.stores.map((x) => (
              <th key={x.id} scope="col" className="num">
                {x.name}
              </th>
            ))}
            <th scope="col" className="num">
              {t("In transit")}
            </th>
            <th scope="col" className="num">
              {t("Total")}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => {
            const q = (v) => quantity(v, t(r.unit)),
              value = (v) => v !== null && <small>{cash(v)}</small>;
            return (
              <tr key={r.id}>
                <th scope="row">
                  <Name r={r} />
                </th>
                {data.stores.map((x) => {
                  const c = r.cells.find((y) => y.storeId === x.id);
                  return (
                    <td key={x.id} className="num">
                      {c ? (
                        <>
                          {card(c, x, q(c.quantityMilli))}
                          {value(c.valuePaise)}
                          <small>{moreOf(c, q, t)}</small>
                          <Spare {...{ c, q, t }} />
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  );
                })}
                <td className="num">
                  {r.transit.length ? (
                    <>
                      {q(sum(r.transit, "quantityMilli"))}
                      {r.totalPaise !== null &&
                        value(sum(r.transit, "valuePaise"))}
                      <Road {...{ r, open, t }} />
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="num">
                  <b>{q(r.totalMilli)}</b>
                  {value(r.totalPaise)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
function Card({ r, data, open, card, t }) {
  const q = (v) => quantity(v, t(r.unit)),
    money = (v) => (v === null ? "" : " · " + cash(v));
  return (
    <section className="panel padBox storesSite" aria-label={r.name}>
      <header>
        <span>
          <Name r={r} />
        </span>
        <span>
          <b>{q(r.totalMilli)}</b>
          {r.totalPaise !== null && <small>{cash(r.totalPaise)}</small>}
        </span>
      </header>
      <ul>
        {r.cells.map((c) => (
          <li key={c.storeId}>
            <span>
              {data.stores.find((x) => x.id === c.storeId).name}
              <small>{moreOf(c, q, t)}</small>
            </span>
            <span>
              {card(
                c,
                data.stores.find((x) => x.id === c.storeId),
                q(c.quantityMilli),
              )}
              {c.valuePaise !== null && <small>{cash(c.valuePaise)}</small>}
              <Spare {...{ c, q, t }} />
            </span>
          </li>
        ))}
        {r.transit.map((x) => (
          <li key={x.id}>
            <span>
              {t("In transit")}
              <Road r={{ transit: [x] }} {...{ open, t }} />
            </span>
            <span>
              {q(x.quantityMilli)}
              <small>{money(x.valuePaise).slice(3)}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
// Which stores can spare what a site needs, the nearest first.
export function FindStock({ line, milli, toStoreId, go, project, close, t }) {
  const { data, error } = useServerData(
    true,
    "inv/stock/find",
    "",
    { itemId: line.itemId, qty: String(milli), toStoreId },
    "",
    true,
  );
  return (
    <Sheet label={t("Find stock")} {...{ close, t }}>
      <div className="sheetContents storesFound">
        <p>
          {line.item} · {t("Needed")} {quantity(milli, t(line.unit))}
        </p>
        {error && <p role="alert">{t(error.message ?? String(error))}</p>}
        {!data && !error && <p role="status">{t("Loading")}</p>}
        {data && !data.rows.length && (
          <p>{t("No store has spare stock of this item")}</p>
        )}
        {data?.rows.map((r) => {
          const q = (v) => quantity(v, t(r.unit));
          return (
            <div key={r.storeId + r.itemId} className="storesWhat">
              <b>
                {r.store} · {q(r.spareMilli)} {t("spare")}
              </b>
              <small>
                {[
                  r.item !== line.item && r.item,
                  t("Free") + " " + q(r.freeMilli),
                  r.ratePaise !== null &&
                    cash(r.ratePaise) +
                      " " +
                      t("per") +
                      " " +
                      t(r.unit) +
                      ", " +
                      t("before transfer costs"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              {data.canRequest && (
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    go(transfersPath, "All", "", project, {
                      q: [
                        "new",
                        toStoreId,
                        r.storeId,
                        r.itemId,
                        Math.min(milli, r.spareMilli) / 1000,
                        line.wbsCode ?? "",
                      ].join("~"),
                    })
                  }
                >
                  {t("Request transfer")}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
