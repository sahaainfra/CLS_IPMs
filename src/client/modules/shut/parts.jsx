import { useState } from "react";
import { ChevronRight, Download, Printer, Search } from "lucide-react";
import { count, measure, shutReports } from "../../../shared/shuttering";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { todayIST } from "../../../shared/today";
import "../engg/engg.css";
import "./shut.css";
export const goodStates = ["POSTED", "APPROVED", "RECEIVED"];
export const badStates = ["REJECTED", "RETURNED", "WITHDRAWN"];
export const State = ({ tone = undefined, children }) => (
  <span className="enggState" data-tone={tone}>
    {children}
  </span>
);
export const paperTone = (state) =>
  goodStates.includes(state)
    ? "good"
    : badStates.includes(state)
      ? "bad"
      : undefined;
// Own and rented stand beside every item, so that nobody takes one for the other.
export const Owner = ({ of, t }) => (
  <span className="shutOwner" data-owner={of}>
    {t(of === "OWN" ? "Own" : "Rented")}
  </span>
);
export const pieces = (milli, unit, t) => count(milli) + " " + t(unit);
export const square = (milli) => measure(milli) + " m²";
export function Page({
  title,
  t,
  back,
  parent = null,
  glyph = null,
  data = null,
  error = null,
  children,
  phoneAction = false,
  ...header
}) {
  const phone = usePhone(),
    // On a phone the first action stands at the bottom, so the title has its room.
    bar = phone && !phoneAction && !!header.primary;
  return (
    <div className="enggPage shutPage">
      <PageHeader
        {...{ title, t, back, parent, glyph }}
        {...header}
        phoneAction={phoneAction || bar}
      />
      {data ? (
        children
      ) : error ? (
        <ApiState error={error} t={t} />
      ) : (
        <p role="status">{t("Loading")}</p>
      )}
      {bar && data && <PhoneActionBar t={t}>{header.primary}</PhoneActionBar>}
    </div>
  );
}
export const Tabs = ({ list, at, pick, label, t }) => (
  <DeskTabs label={t(label)}>
    {Object.entries(list).map(([key, words]) => (
      <button
        key={key}
        type="button"
        aria-pressed={key === at}
        onClick={() => pick(key)}
      >
        {t(words)}
      </button>
    ))}
  </DeskTabs>
);
export const Pick = ({ label, value, change, options, empty = "", ...more }) => (
  <label className="shutPick">
    <span>{label}</span>
    <select value={value} onChange={(e) => change(e.target.value)} {...more}>
      {empty && <option value="">{empty}</option>}
      {options.map(([key, words]) => (
        <option key={key} value={key}>
          {words}
        </option>
      ))}
    </select>
  </label>
);
export const Find = ({ value, change, label }) => (
  <label className="shutPick shutFind">
    <span>{label}</span>
    <span className="shutSearch">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        maxLength={80}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </span>
  </label>
);
export const Facts = ({ rows, t }) => (
  <dl className="shutFacts">
    {rows
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([label, v]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{v}</dd>
        </div>
      ))}
  </dl>
);
// One line of a list on every width: the name and its facts, then the figures.
export function Line({
  title,
  facts,
  figure = null,
  small = null,
  state = null,
  open = null,
  tone = undefined,
}) {
  const body = (
    <>
      <span>
        <b>{title}</b>
        {facts
          .filter(Boolean)
          .map((f, i) => (typeof f === "string" ? <small key={i}>{f}</small> : f))}
      </span>
      <span className="shutFigure" data-tone={tone}>
        {figure && <b className="num">{figure}</b>}
        {small && <small className="num">{small}</small>}
        {state}
      </span>
      {open && <ChevronRight size={17} aria-hidden="true" />}
    </>
  );
  return open ? (
    <button type="button" className="workRow shutLine" onClick={open}>
      {body}
    </button>
  ) : (
    <div className="shutLine">{body}</div>
  );
}
// A table on a desk, rows of their own on a phone and a tablet, where a table of
// seven columns would break its words. A cell with a figure is right.
export function List({ heads, rows, empty, t }) {
  const narrow = usePhone(899);
  if (!rows.length) return <p className="enggNote shutEmpty">{t(empty)}</p>;
  if (narrow)
    return (
      <div className="shutLines">
        {rows.map((r) => (
          <Line key={r.id} {...r.line} open={r.open} />
        ))}
      </div>
    );
  return (
    <div className="shutTable">
      <table>
        <thead>
          <tr>
            {heads.map(([label, figure]) => (
              <th key={label} scope="col" className={figure ? "num" : undefined}>
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-tone={r.tone}>
              {r.cells.map((c, i) => (
                <td key={i} className={heads[i][1] ? "num" : undefined}>
                  {i === 0 && r.open ? (
                    <button type="button" className="shutOpen" onClick={r.open}>
                      {c}
                    </button>
                  ) : (
                    c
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
// Excel and PDF of one list, with the filters that are on.
export function useReport(key, query, t, language) {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [open, show] = useState(false),
    report = shutReports.find((r) => r.key === key),
    name = report.logKey + "-" + todayIST();
  async function excel() {
    lock(true);
    fail("");
    try {
      const { blob } = await paperFile("shut/reports/" + key, {
        ...query,
        format: "xlsx",
      });
      saveBlob(blob, name + ".xlsx");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return {
    actions: [
      <button key="xlsx" type="button" disabled={busy} onClick={excel}>
        <Download size={16} aria-hidden="true" />
        {t("Excel")}
      </button>,
      <button key="pdf" type="button" onClick={() => show(true)}>
        <Printer size={16} aria-hidden="true" />
        {t("PDF")}
      </button>,
    ],
    sheet: (
      <>
        {error && <p role="alert">{t(error)}</p>}
        {open && (
          <PrintSheet
            path={"shut/reports/" + key}
            fileName={name + ".pdf"}
            extra={{ ...query, format: "pdf" }}
            plain
            t={t}
            language={language}
            close={() => show(false)}
          />
        )}
      </>
    ),
  };
}
export function Turn({ page, turn, t }) {
  const last = Math.ceil(page.total / page.size);
  return last > 1 ? (
    <div className="shutTurn">
      <button
        type="button"
        disabled={page.page === 1}
        onClick={() => turn(page.page - 1)}
      >
        {t("Previous")}
      </button>
      <span>
        {page.page} / {last}
      </span>
      <button
        type="button"
        disabled={page.page === last}
        onClick={() => turn(page.page + 1)}
      >
        {t("Next")}
      </button>
    </div>
  ) : null;
}
