import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import {
  adjustmentsPath,
  bands,
  placeParts,
  reconCreate,
  reconsPath,
  reorderPath,
  stockPath,
  stockWords,
  writeOffSources,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { milli, Shell, useSend } from "../proc/parts";
import { Fields, Sheet } from "./Receipt";
import { useLabels, wordTone } from "./Stock";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// Every move of one item in one store, with the balance after each.
export default function ItemCard({ actor, route, go, scope, hasPath }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    today = todayIST(),
    [period, set] = useState({ from: today.slice(0, 8) + "01", to: today }),
    [paper, show] = useState(false),
    [off, writeOff] = useState(null),
    [busy, lock] = useState(false),
    [failed, fail] = useState(""),
    labels = useLabels(),
    [storeId, itemId] = placeParts(route.id) ?? ["", ""],
    title = t("Item card"),
    back = () => go(stockPath, "All", "", scope),
    query = { storeId, itemId, ...period };
  const { data, error } = useServerData(
    !!storeId && !!period.from && !!period.to,
    "inv/ledger",
    "",
    query,
    "",
    true,
  );
  if (!storeId)
    return <Shell {...{ title, back, t }} selection="Choose an item" />;
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const { now } = data,
    q = (v) => quantity(v, t(now.unit)),
    worth = (v) => (v === null ? null : cash(v));
  async function excel() {
    lock(true);
    fail("");
    try {
      const { blob } = await paperFile("inv/ledger", {
        ...query,
        format: "xlsx",
      });
      saveBlob(blob, "item-card-" + now.code + ".xlsx");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={now.item}
        parent={t("Stock")}
        back={back}
        secondary={
          <button
            disabled={labels.busy}
            onClick={() =>
              labels.print({ id: storeId, code: data.storeCode }, [itemId])
            }
          >
            {t("Print label")}
          </button>
        }
      />
      <dl className="panel padBox storesFigures storesHead">
        {[
          ["Store", data.store],
          ["Stock", q(now.quantityMilli)],
          ["Free", q(now.freeMilli)],
          ["Reserved", q(now.reservedMilli)],
          now.heldMilli > 0 && ["On hold", q(now.heldMilli)],
          now.damagedMilli > 0 && ["Damaged bin", q(now.damagedMilli)],
          now.transitMilli > 0 && ["In transit", q(now.transitMilli)],
          data.values && ["Value", cash(now.valuePaise)],
          data.values && ["Average rate", cash(now.ratePaise)],
          data.ageing && [
            "Ageing",
            t(bands[data.ageing.band]) +
              " · " +
              t(data.ageing.days + (data.ageing.days === 1 ? " day" : " days")),
          ],
          data.ageing?.reducedPaise > 0 && [
            "Reduction so far",
            cash(data.ageing.reducedPaise),
          ],
          data.values &&
            data.ageing && ["Current value", cash(data.ageing.currentPaise)],
          now.days !== null && ["Days of stock", String(now.days)],
          now.minimumMilli !== null && ["Minimum", q(now.minimumMilli)],
        ]
          .filter(Boolean)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className="storesWords">
        {now.words.map((w) => (
          <span key={w} className={"status " + wordTone[w]}>
            {t(stockWords[w])}
          </span>
        ))}
      </p>
      <div className="finReportBar">
        {["from", "to"].map((k) => (
          <label key={k}>
            {t(k === "from" ? "From" : "To")}
            <input
              type="date"
              value={period[k]}
              onChange={(e) =>
                e.target.value && set({ ...period, [k]: e.target.value })
              }
            />
          </label>
        ))}
        <div className="chips downloads">
          <button type="button" disabled={busy} onClick={excel}>
            <FileSpreadsheet size={16} aria-hidden />
            {t("Excel")}
          </button>
          <button type="button" onClick={() => show(true)}>
            <FileText size={16} aria-hidden />
            {t("PDF")}
          </button>
          {hasPath(reorderPath) && now.minimumMilli !== null && (
            <button
              type="button"
              onClick={() => go(reorderPath, "All", now.id, data.project)}
            >
              {t("Reorder")}
            </button>
          )}
          {hasPath(reconsPath) && actor.permissions.includes(reconCreate) && (
            <button
              type="button"
              onClick={() =>
                go(reconsPath, "All", "", data.project, {
                  q: ["new", storeId, itemId].join("~"),
                })
              }
            >
              {t("Create material reconciliation")}
            </button>
          )}
          {hasPath(adjustmentsPath) &&
            data.writeOff.map((x) => (
              <button key={x.source} type="button" onClick={() => writeOff(x)}>
                {t("Write off")}: {t(writeOffSources[x.source])}
              </button>
            ))}
        </div>
      </div>
      {(failed || labels.error || error) && (
        <p role="alert">{t(failed || labels.error || error.message)}</p>
      )}
      <Balance {...{ data, q, t }} />
      {phone ? (
        <PhoneMoves {...{ data, q, worth, t }} open={open} />
      ) : (
        <Moves {...{ data, q, t }} open={open} />
      )}
      {off && (
        <WriteOff
          {...{ off, storeId, itemId, q, t }}
          item={now.item}
          unit={t(now.unit)}
          close={() => writeOff(null)}
          done={(a) => go(adjustmentsPath, "All", a.id, data.project)}
        />
      )}
      {paper && (
        <PrintSheet
          path="inv/ledger"
          fileName={"item-card-" + now.code + ".pdf"}
          extra={{ ...query, format: "pdf" }}
          plain
          t={t}
          language={actor.language}
          close={() => show(false)}
        />
      )}
    </div>
  );
  function open(r) {
    const at = r.path && hasPath(r.path);
    return at ? (
      <button
        type="button"
        className="storesRoad"
        onClick={() => go(r.path, "All", r.docId, data.project)}
      >
        {r.reference}
      </button>
    ) : (
      r.reference
    );
  }
}
export function WriteOff({
  off,
  storeId,
  itemId,
  item,
  unit,
  q,
  close,
  done,
  t,
}) {
  const { busy, send, error } = useSend("inv/adjustments", t);
  return (
    <Sheet label={t("Write off")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Send for approval"
        submit={(f) =>
          send(
            "",
            "POST",
            {
              storeId,
              itemId,
              source: off.source,
              quantityMilli: milli(f.quantity),
              note: f.note,
            },
            done,
          )
        }
      >
        <p>
          {item} · {t(writeOffSources[off.source])} {q(off.milli)}.{" "}
          {t("The stock changes with the last approval only")}
        </p>
        <label>
          {t("Quantity")} ({unit})
          <input
            name="quantity"
            type="number"
            inputMode="decimal"
            min="0.001"
            step="0.001"
            max={off.milli / 1000}
            required
          />
        </label>
        <label>
          {t("Reason")}
          <input name="note" required minLength={3} maxLength={300} />
        </label>
      </Fields>
    </Sheet>
  );
}
// The balance at the end of each day. The table below has every figure.
function Balance({ data, q, t }) {
  const { days, now } = data,
    level = now.minimumMilli ?? 0,
    top = Math.max(1, level, ...days.map((d) => d.milli)),
    x = (i) => (300 * i) / days.length,
    y = (v) => 6 + (68 * (top - v)) / top,
    words = (d) => fullDate(d.on) + " · " + q(d.milli);
  // A balance stays until the next move, so the line goes in steps.
  const line = days
    .flatMap((d, i) => [x(i) + "," + y(d.milli), x(i + 1) + "," + y(d.milli)])
    .join(" ");
  return (
    <section className="panel padBox">
      <h2>{t("Balance by day")}</h2>
      <figure className="finRateLine storesLine">
        <svg
          viewBox="0 0 300 80"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            t("Balance by day") +
            ": " +
            words(days[0]) +
            ", " +
            words(days.at(-1))
          }
        >
          {level > 0 && (
            <line
              className="storesLevel"
              x1="0"
              x2="300"
              y1={y(level)}
              y2={y(level)}
            />
          )}
          <polyline points={line} />
          {days.map((d, i) => (
            <rect
              key={d.on}
              x={x(i)}
              y="0"
              width={300 / days.length}
              height="80"
            >
              <title>{words(d)}</title>
            </rect>
          ))}
        </svg>
        <figcaption>
          <span>
            {fullDate(days[0].on)}
            <b>{q(days[0].milli)}</b>
          </span>
          {level > 0 && (
            <span>
              {t("Dashed line: minimum")}
              <b>{q(level)}</b>
            </span>
          )}
          <span>
            {fullDate(days.at(-1).on)}
            <b>{q(days.at(-1).milli)}</b>
          </span>
        </figcaption>
      </figure>
    </section>
  );
}
function Moves({ data, open, t }) {
  const n = (v) => (v ? quantity(v, "").trim() : ""),
    v = data.values,
    line = (label, r, more = {}) => (
      <tr className="storesSum">
        <th scope="row">{more.on ?? ""}</th>
        <th scope="row">{t(label)}</th>
        <td className="num">{n(more.in)}</td>
        <td className="num">{n(more.out)}</td>
        {v && (
          <>
            <td className="num" />
            <td className="num" />
          </>
        )}
        <td className="num">{quantity(r.quantityMilli, "").trim()}</td>
        {v && (
          <>
            <td className="num">{cash(r.valuePaise)}</td>
            <td className="num">{cash(r.averagePaise)}</td>
          </>
        )}
      </tr>
    );
  return (
    <div className="treeTable panel asTable storesMoves">
      <table>
        <thead>
          <tr>
            {[
              "Date",
              "Document",
              "In",
              "Out",
              v && "Rate",
              v && "Value",
              "Balance",
              v && "Balance value",
              v && "Average rate",
            ]
              .filter(Boolean)
              .map((c) => (
                <th
                  key={c}
                  scope="col"
                  className={
                    ["Date", "Document"].includes(c) ? undefined : "num"
                  }
                >
                  {t(c)}
                </th>
              ))}
          </tr>
        </thead>
        <tbody>
          {line("Opening balance", data.opening, { on: fullDate(data.from) })}
          {data.rows.map((r) => (
            <tr key={r.id}>
              <td>{fullDate(r.on)}</td>
              <td>{open(r)}</td>
              <td className="num">{n(r.inMilli)}</td>
              <td className="num">{n(r.outMilli)}</td>
              {v && (
                <>
                  <td className="num">
                    {r.ratePaise ? cash(r.ratePaise) : ""}
                  </td>
                  <td className="num">{cash(r.valuePaise)}</td>
                </>
              )}
              <td className="num">{quantity(r.balanceMilli, "").trim()}</td>
              {v && (
                <>
                  <td className="num">{cash(r.balancePaise)}</td>
                  <td className="num">{cash(r.averagePaise)}</td>
                </>
              )}
            </tr>
          ))}
          {line("Closing balance", data.closing, {
            on: fullDate(data.to),
            in: data.totals.inMilli,
            out: data.totals.outMilli,
          })}
          {v && (
            <tr>
              <td colSpan={9}>
                {t("Value in")} <b>{cash(data.totals.inPaise)}</b> ·{" "}
                {t("Value out")} <b>{cash(data.totals.outPaise)}</b>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
function PhoneMoves({ data, q, worth, open, t }) {
  const end = (label, x, more = "") => (
    <li className="storesSum">
      <span>
        <b>{t(label)}</b>
        {more && <small>{more}</small>}
      </span>
      <span>
        <b>{q(x.quantityMilli)}</b>
        {x.valuePaise !== null && <small>{cash(x.valuePaise)}</small>}
      </span>
    </li>
  );
  return (
    <section className="panel padBox storesSite">
      <ul>
        {end(
          "Closing balance",
          data.closing,
          [
            t("In") +
              " " +
              q(data.totals.inMilli) +
              (data.values ? ", " + cash(data.totals.inPaise) : ""),
            t("Out") +
              " " +
              q(data.totals.outMilli) +
              (data.values ? ", " + cash(data.totals.outPaise) : ""),
          ].join(" · "),
        )}
        {data.rows.toReversed().map((r) => (
          <li key={r.id}>
            <span>
              {open(r)}
              <small>
                {fullDate(r.on)} · {t("Balance")} {q(r.balanceMilli)}
              </small>
            </span>
            <span>
              {r.inMilli
                ? "+ " + q(r.inMilli)
                : r.outMilli
                  ? "− " + q(r.outMilli)
                  : t("Rate corrected")}
              {worth(r.valuePaise) && <small>{worth(r.valuePaise)}</small>}
            </span>
          </li>
        ))}
        {end("Opening balance", data.opening, fullDate(data.from))}
      </ul>
    </section>
  );
}
