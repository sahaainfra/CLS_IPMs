import { useState } from "react";
import {
  adjustmentsPath,
  ageingKind,
  allCategories,
  bands,
  itemsPath,
  reductionsPath,
  transfersPath,
} from "../../../shared/stores";
import { setupPath } from "../../../shared/finance";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { Shell, useSend } from "../proc/parts";
import { WriteOff } from "./ItemCard";
import { Fields, Sheet } from "./Receipt";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
export const bandTone = {
  MOVING: "Done",
  SHELF: "Done",
  SLOW: "Waiting",
  NON_MOVING: "Late",
};
export const percent = (n) =>
  n.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }) + " %";
export const money = (v) => (v === null ? "—" : cash(v));
const days = (n) => n + (n === 1 ? " day" : " days");
// A figure of a table stays on one line.
const one = (text, key) => (
  <span key={key} className="procDate">
    {text}
  </span>
);
// How long each item has not moved, and what it is worth now.
export default function Ageing(props) {
  const { actor, route, go, scope, hasPath } = props,
    t = storesText(actor.language),
    [storeId, choose] = useState(""),
    [band, pick] = useState(""),
    [open, show] = useState(route.id ?? ""),
    [version, refresh] = useState(0),
    title = t("Stock ageing"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/ageing",
    "",
    { projectId: scope || "all", storeId, band },
    String(version),
    true,
  );
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const row = data.rows.find((r) => r.id === open),
    values = data.totals.costPaise !== null;
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        secondary={
          hasPath(reductionsPath) && (
            <button onClick={() => go(reductionsPath, "All", "", scope)}>
              {t("Value reductions")}
            </button>
          )
        }
      />
      <Buckets rows={data.buckets} t={t} />
      <div className="storesBar">
        <select
          aria-label={t("Store")}
          value={storeId}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{t("All stores")}</option>
          {data.stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <div className="chips" role="group" aria-label={t("Ageing")}>
          {[["", "All"], ...Object.entries(bands)].map(([key, label]) => (
            <button
              key={label}
              aria-pressed={band === key}
              className={band === key ? "active" : ""}
              onClick={() => pick(key)}
            >
              {t(label)}{" "}
              {key
                ? data.counts[key]
                : Object.values(data.counts).reduce((n, x) => n + x, 0)}
            </button>
          ))}
        </div>
      </div>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Item",
            "Store",
            "Quantity",
            "Ageing",
            ...(values
              ? [
                  "Original value",
                  "Reduction so far",
                  "Current value",
                  "This month",
                ]
              : []),
          ].map(t)}
          selected=""
          select={show}
          groups={[
            {
              id: "ageing",
              label: "",
              flat: true,
              items: data.rows.map((r) => ({
                id: r.id,
                title: r.item,
                detail: [
                  r.store,
                  t(days(r.days)),
                  values && cash(r.currentPaise),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: t(bands[r.band]),
                tone: bandTone[r.band],
                cells: [
                  r.store,
                  one(quantity(r.quantityMilli, t(r.unit)), "quantity"),
                  <span key="band">
                    <span className={"status " + bandTone[r.band]}>
                      {t(bands[r.band])}
                    </span>
                    <small>{t(days(r.days))}</small>
                  </span>,
                  ...(values
                    ? [
                        one(cash(r.costPaise), "cost"),
                        one(cash(r.reducedPaise), "reduced"),
                        one(cash(r.currentPaise), "current"),
                        one(
                          r.document?.reference ??
                            (r.proposedPaise ? cash(r.proposedPaise) : "—"),
                          "month",
                        ),
                      ]
                    : []),
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No stock here")}</p>
      )}
      {values && (
        <p className="storesTotals">
          {[
            ["Original value", data.totals.costPaise],
            ["Reduction so far", data.totals.reducedPaise],
            ["Current value", data.totals.currentPaise],
          ].map(([label, v]) => (
            <span key={label}>
              {t(label)} <b>{cash(v)}</b>
            </span>
          ))}
        </p>
      )}
      <Rules {...props} t={t} />
      {row && (
        <Item
          key={row.id}
          {...props}
          {...{ row, t }}
          close={() => show("")}
          again={() => refresh((n) => n + 1)}
        />
      )}
    </div>
  );
}
// One bar for each stretch of time, by value, or by items where values are not
// shown.
function Buckets({ rows, t }) {
  const size = (b) => b.costPaise ?? b.items,
    top = Math.max(1, ...rows.map(size));
  return (
    <ul className="panel padBox storesAges" aria-label={t("Stock by age")}>
      {rows.map((b) => (
        <li key={b.label}>
          <span>{t(b.label)}</span>
          <span className="storesAgeBar" aria-hidden>
            <span style={{ width: (100 * size(b)) / top + "%" }} />
          </span>
          <b>
            {b.costPaise === null
              ? t(b.items === 1 ? "1 item" : b.items + " items")
              : cash(b.costPaise)}
          </b>
          <small>
            {b.quantities
              .map((x) => quantity(x.quantityMilli, t(x.unit)))
              .join(" · ") || "—"}
          </small>
        </li>
      ))}
    </ul>
  );
}
// The figures of one item and what can be done with it, the best first.
function Item({ row, actor, go, scope, hasPath, close, again, t }) {
  const [act, choose] = useState(""),
    { busy, send, error } = useSend("inv/ageing/notes/", t),
    q = (v) => quantity(v, t(row.unit)),
    slow = ["SLOW", "NON_MOVING"].includes(row.band),
    pass = (sale) => () =>
      go(transfersPath, "All", "", row.project, {
        tab: "passes",
        q: [
          "new",
          row.storeId,
          row.itemId,
          row.quantityMilli / 1000,
          sale ? "sale" : "vendor",
        ].join("~"),
      });
  if (act === "site")
    return <FindSite {...{ row, actor, go, scope, close, t }} />;
  if (act === "off")
    return (
      <WriteOff
        off={{ source: "UNUSED", milli: row.quantityMilli }}
        {...{ q, close, t }}
        storeId={row.storeId}
        itemId={row.itemId}
        item={row.item}
        unit={t(row.unit)}
        done={(a) => go(adjustmentsPath, "All", a.id, row.project)}
      />
    );
  return (
    <Sheet label={row.item} {...{ close, t }}>
      <div className="sheetContents storesFound">
        <dl className="storesFigures">
          {[
            ["Store", row.store],
            ["Quantity", q(row.quantityMilli)],
            [
              "Last issue or transfer out",
              row.lastOut ? fullDate(row.lastOut) : "—",
            ],
            ["Last receipt", row.lastReceipt ? fullDate(row.lastReceipt) : "—"],
            ["Days without a movement", row.days],
            ["Ageing", t(bands[row.band])],
            row.costPaise !== null && ["Original value", cash(row.costPaise)],
            row.costPaise !== null && [
              "Reduction so far",
              cash(row.reducedPaise),
            ],
            row.costPaise !== null && ["Current value", cash(row.currentPaise)],
            row.proposedPaise > 0 && [
              "Proposed this month",
              cash(row.proposedPaise) + " (" + percent(row.rate) + ")",
            ],
          ]
            .filter(Boolean)
            .map(([label, v]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
        {row.band === "SHELF" && (
          <p>{t("This item follows its shelf life, not these rules")}</p>
        )}
        {slow && (
          <div className="storesDo" role="group" aria-label={t("What to do")}>
            <b>{t("What to do")}</b>
            <button
              type="button"
              className="primary"
              onClick={() => choose("site")}
            >
              {t("Find a site that needs it")}
            </button>
            {row.canWriteOff && (
              <>
                {hasPath(transfersPath) && (
                  <>
                    <button type="button" onClick={pass(false)}>
                      {t("Return to vendor")}
                    </button>
                    <button type="button" onClick={pass(true)}>
                      {t("Sell as scrap")}
                    </button>
                  </>
                )}
                <button type="button" onClick={() => choose("off")}>
                  {t("Write off")}
                </button>
              </>
            )}
          </div>
        )}
        <div className="storesDo">
          {hasPath(itemsPath) && (
            <button
              type="button"
              onClick={() => go(itemsPath, "All", row.id, row.project)}
            >
              {t("Item card")}
            </button>
          )}
          {row.document && (
            <button
              type="button"
              onClick={() =>
                go(reductionsPath, "All", row.document.id, row.project)
              }
            >
              {row.document.reference}
            </button>
          )}
          {row.noteId && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                send(row.noteId + "/seen", "POST", {}, () => {
                  close();
                  again();
                })
              }
            >
              {t("I have seen this")}
            </button>
          )}
        </div>
        {error}
      </div>
    </Sheet>
  );
}
// Stores that ask for the item come first. The others can be called.
function FindSite({ row, go, close, t }) {
  const { data, error } = useServerData(
      true,
      "inv/stock/find",
      "",
      { itemId: row.itemId, fromStoreId: row.storeId },
      "",
      true,
    ),
    q = (v) => quantity(v, t(row.unit));
  return (
    <Sheet label={t("Find a site that needs it")} {...{ close, t }}>
      <div className="sheetContents storesFound">
        <p>
          {row.item} · {row.store}
          {data && " · " + t("Free") + " " + q(data.freeMilli)}
        </p>
        {error && <p role="alert">{t(error.message ?? String(error))}</p>}
        {!data && !error && <p role="status">{t("Loading")}</p>}
        {data && !data.rows.some((r) => r.needMilli > 0) && (
          <p>{t("No site has asked for it. Call these stores")}</p>
        )}
        {data?.rows.map((r) => (
          <div key={r.storeId} className="storesWhat">
            <b>
              {r.store} · {r.project}
            </b>
            <small>
              {r.needMilli > 0
                ? t("Needs") + " " + q(r.needMilli)
                : t(r.known ? "Needs nothing now" : "Does not keep this item")}
              {r.freeMilli > 0 && " · " + t("Free") + " " + q(r.freeMilli)}
            </small>
            {data.canRequest && r.known && data.freeMilli > 0 && (
              <button
                type="button"
                className={r.needMilli > 0 ? "primary" : undefined}
                onClick={() =>
                  go(transfersPath, "All", "", row.project, {
                    q: [
                      "new",
                      r.storeId,
                      row.storeId,
                      row.itemId,
                      Math.min(r.needMilli || data.freeMilli, data.freeMilli) /
                        1000,
                      "",
                    ].join("~"),
                  })
                }
              >
                {t(r.project === row.project ? "Move stock" : "Offer")}
              </button>
            )}
          </div>
        ))}
      </div>
    </Sheet>
  );
}
// The rules in force. Everyone reads them, Finance asks for a change.
function Rules({ go, hasPath, t }) {
  const [edit, open] = useState(false),
    [version, refresh] = useState(0),
    { data, error } = useServerData(
      true,
      "inv/ageing/settings",
      "",
      undefined,
      String(version),
      true,
    );
  if (error)
    return <p role="alert">{t(error.message ?? "Settings unavailable")}</p>;
  if (!data) return null;
  return (
    <section className="panel padBox storesRules">
      <div className="heading">
        <h2>{t("Ageing rules")}</h2>
        {data.canEdit && (
          <button type="button" onClick={() => open(true)}>
            {t("Change")}
          </button>
        )}
      </div>
      <ul>
        {data.rows.map((r) => (
          <li key={r.category}>
            <b>{r.category === allCategories ? t(r.name) : r.name}</b>
            <span>
              {t(bands.SLOW)}: {t(r.slowDays + " days")}, {percent(r.slowRate)}{" "}
              {t("a month")} · {t(bands.NON_MOVING)}:{" "}
              {t(r.nonMovingDays + " days")}, {percent(r.nonMovingRate)}{" "}
              {t("a month")} · {t("Not below")} {percent(r.floor)}
            </span>
            <small>
              {r.by
                ? t("Changed by") +
                  " " +
                  r.by +
                  ", " +
                  fullDate(r.at.slice(0, 10))
                : t(r.source)}
            </small>
          </li>
        ))}
      </ul>
      <p>
        {t(
          "Defaults offered on the owner's call; to be confirmed by the owner and Finance",
        )}
      </p>
      {data.waiting.map((c) => (
        <p key={c.id}>
          {hasPath(setupPath) ? (
            <button
              type="button"
              className="storesRoad"
              onClick={() => go(setupPath, "All", c.id, "")}
            >
              {c.reference}
            </button>
          ) : (
            c.reference
          )}{" "}
          {t("Waiting for approval")}
        </p>
      ))}
      {edit && (
        <Change
          {...{ data, t }}
          close={() => open(false)}
          done={() => {
            open(false);
            refresh((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}
function Change({ data, close, done, t }) {
  const [category, choose] = useState(allCategories),
    { busy, send, error } = useSend("fin/changes", t),
    now = data.rows.find((r) => r.category === category) ?? data.rows[0],
    number = (name, label, max, step) => (
      <label key={name}>
        {t(label)}
        <input
          name={name}
          type="number"
          inputMode="decimal"
          required
          min={step === "1" ? "1" : "0"}
          max={max}
          step={step}
          defaultValue={now[name]}
        />
      </label>
    );
  return (
    <Sheet label={t("Ageing rules")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Send for approval"
        submit={({ reason, ...f }) =>
          send(
            "",
            "POST",
            {
              reason,
              items: [
                {
                  kind: ageingKind,
                  key: category,
                  values: Object.fromEntries(
                    Object.entries(f).map(([k, v]) => [k, Number(v)]),
                  ),
                },
              ],
            },
            done,
          )
        }
      >
        <label>
          {t("Item category")}
          <select value={category} onChange={(e) => choose(e.target.value)}>
            <option value={allCategories}>{t("All items")}</option>
            {data.categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div key={category} className="storesTwos">
          {number("slowDays", "Slow-moving from days", 3650, "1")}
          {number("slowRate", "Slow-moving, % a month", 100, "0.01")}
          {number("nonMovingDays", "Non-moving from days", 3650, "1")}
          {number("nonMovingRate", "Non-moving, % a month", 100, "0.01")}
          {number("floor", "Lowest value, % of cost", 100, "0.01")}
        </div>
        <label>
          {t("Reason")}
          <input name="reason" required minLength={3} maxLength={300} />
        </label>
        <p>{t("100 % keeps the full value, for example for steel")}</p>
      </Fields>
    </Sheet>
  );
}
