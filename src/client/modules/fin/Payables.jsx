import { ChevronRight, FileText, Inbox, PackageOpen, Scale } from "lucide-react";
import { useState } from "react";
import {
  apKinds,
  apStates,
  billFilters,
  matchWord,
  matchWords,
  payablesPath,
  payableTabs,
} from "../../../shared/payables";
import { msmeCategories } from "../../../shared/partners";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PayableBill, SelectedBill } from "./PayableBill";
import { PayableForm } from "./PayableForm";
import { finText, fullDate } from "./words";
import "./accountSettings.css";
import "./postings.css";
import "./payables.css";
// Supplier bills: the match desk, the list of the bills and what was received
// and has no bill. One bill and the form of a bill open in the same page.
export const stateTones = {
  MATCHED: "good",
  APPROVED: "good",
  PAID: "good",
  HELD: "bad",
  RETURNED: "bad",
  REJECTED: "bad",
};
export const Badge = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
/** The word of a bill: what holds it, or its state. */
export function BillWord({ row, lang, t }) {
  const words = (k, v) => say(lang, k, v),
    held = row.state === "HELD",
    own = matchWords[row.word.key]?.hold;
  return (
    <span className="payWords">
      <Badge tone={stateTones[row.state]}>
        {held && own ? matchWord(row.word, words) : t(apStates[row.state])}
      </Badge>
      {row.twin && <Badge tone="wait">{t("Possible duplicate")}</Badge>}
    </span>
  );
}
export const msmeWord = (row, t) =>
  row.msme && "MSME " + t(msmeCategories[row.msme].split("|")[0]);
const tabOf = (route) =>
  payableTabs.some(([q]) => q === route.q) ? (route.q ?? "") : "";
export default function Payables({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    tab = tabOf(route),
    shared = { actor, go, route, scope, hasPath, lang, t },
    open = (id) => go(payablesPath, "All", id, scope, tab ? { q: tab } : {});
  if (route.id === "new" || route.q === "edit")
    return (
      <PayableForm
        {...shared}
        id={route.q === "edit" ? route.id : null}
        close={(id) =>
          go(payablesPath, "All", id ?? "", scope, id ? {} : { q: "bills" }, true)
        }
      />
    );
  if (route.id)
    return (
      <PayableBill
        key={route.id}
        {...shared}
        id={route.id}
        back={() => go(payablesPath, "All", "", scope, tab ? { q: tab } : {})}
      />
    );
  return <Desk {...{ ...shared, tab, open }} />;
}
function Desk({ actor, go, scope, hasPath, lang, t, tab, open }) {
  const wide = !usePhone(1099),
    [version, refresh] = useState(0),
    [chosen, choose] = useState(null),
    query = { projectId: scope || "all" },
    desk = useServerData(
      true,
      "fin/ap/match-desk",
      "",
      query,
      String(version),
      true,
    ),
    { data } = desk,
    rows = data?.rows ?? [],
    selected = rows.find((r) => r.id === chosen) ?? rows[0] ?? null;
  const add = data?.canCreate && (
    <button
      type="button"
      className="primary"
      onClick={() => go(payablesPath, "All", "new", scope)}
    >
      {t("Enter a bill")}
    </button>
  );
  return (
    <div className="accPage payPage">
      <PageHeader
        title={t("Supplier bills")}
        parent={t("Accounts")}
        t={t}
        glyph={<FileText />}
        back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
        primary={add || null}
      />
      <DeskTabs label={t("Supplier bills")}>
        {payableTabs.map(([q, label]) => (
          <button
            key={q}
            type="button"
            aria-pressed={tab === q}
            onClick={() => go(payablesPath, "All", "", scope, q ? { q } : {})}
          >
            {t(label)}
            {q === "grni" && data?.counts.oldReceipts > 0 &&
              " " + data.counts.oldReceipts}
          </button>
        ))}
      </DeskTabs>
      {tab === "bills" ? (
        <Bills {...{ query, lang, t, open }} />
      ) : tab === "grni" ? (
        <Received {...{ query, lang, t }} />
      ) : !data ? (
        desk.error ? (
          <ApiState error={desk.error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <dl className="postFigures payFigures">
            {[
              ["Waiting", data.counts.waiting],
              ["Matched", data.counts.matched, "good"],
              ["Held", data.counts.held, "wait"],
              ["Differs", data.counts.differs, "bad"],
            ].map(([label, value, tone]) => (
              <div key={label} data-figure={label}>
                <dt>{t(label)}</dt>
                <dd data-tone={value ? tone : undefined}>{value}</dd>
              </div>
            ))}
          </dl>
          {!rows.length && (
            <p className="accCard accNote payEmpty">
              {t("No bill waits for its match")}
            </p>
          )}
          {wide && selected && (
            <SelectedBill
              key={selected.id + version}
              id={selected.id}
              {...{ actor, lang, t, open }}
              changed={() => refresh((n) => n + 1)}
            />
          )}
          {rows.length > (wide ? 1 : 0) && (
            <section className="accCard">
              <DeskSection
                title={t(wide ? "Other bills that wait" : "Bills that wait")}
                icon={Scale}
                count={wide ? rows.length - 1 : rows.length}
              >
                {wide ? (
                  <BillTable
                    rows={rows.filter((r) => r !== selected)}
                    pick={choose}
                    short
                    {...{ lang, t }}
                  />
                ) : (
                  <BillRows {...{ rows, lang, t, open }} />
                )}
              </DeskSection>
            </section>
          )}
        </>
      )}
    </div>
  );
}
function BillRows({ rows, lang, t, open }) {
  return (
    <ul className="accRows payRows">
      {rows.map((r) => (
        <li key={r.id} data-bill={r.invoiceNo}>
          <button
            type="button"
            className="workRow accPick"
            onClick={() => open(r.id)}
          >
            <span>
              <b>{r.supplier}</b>
              <small>
                {[r.invoiceNo, fullDate(r.invoiceDate), msmeWord(r, t)]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <span className="payLine">
                <b className="postMoney">{cash(r.netPaise)}</b>
                <BillWord {...{ row: r, lang, t }} />
              </span>
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
function BillTable({ rows, pick, short = false, lang, t }) {
  return (
    <div className="accTable payTable">
      <table>
        <thead>
          <tr>
            <th>{t("Supplier")}</th>
            <th>{t("Bill")}</th>
            <th>{t("Project")}</th>
            {!short && <th className="num">{t("Taxable")}</th>}
            {!short && <th className="num">{t("GST")}</th>}
            {!short && <th className="num">{t("TDS")}</th>}
            <th className="num">{t("Net")}</th>
            {!short && <th>{t("Due")}</th>}
            <th>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-bill={r.invoiceNo}>
              <th scope="row">
                {r.supplier}
                {r.msme && <small>{msmeWord(r, t)}</small>}
              </th>
              <td>
                <button
                  type="button"
                  className="accLink"
                  onClick={() => pick(r.id)}
                >
                  {r.invoiceNo}
                </button>
                <small>
                  {fullDate(r.invoiceDate)}
                  {short && r.item ? " · " + r.item : ""}
                </small>
              </td>
              <td>{r.project}</td>
              {!short && (
                <td className="num postMoney">{cash(r.taxablePaise)}</td>
              )}
              {!short && <td className="num postMoney">{cash(r.gstPaise)}</td>}
              {!short && <td className="num postMoney">{cash(r.tdsPaise)}</td>}
              <td className="num postMoney">{cash(r.netPaise)}</td>
              {!short && (
                <td>
                  {r.dueOn ? fullDate(r.dueOn) : "—"}
                  {r.lateDays > 0 && r.state !== "PAID" && (
                    <small className="postWhy">
                      {say(lang, "Overdue {n} days", { n: r.lateDays, count: r.lateDays })}
                    </small>
                  )}
                </td>
              )}
              <td>
                <BillWord {...{ row: r, lang, t }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Bills({ query, lang, t, open }) {
  const wide = !usePhone(1099),
    [filter, choose] = useState(""),
    [search, type] = useState(""),
    [asked, find] = useState(""),
    [page, turn] = useState(1),
    { data, error } = useServerData(
      true,
      "fin/ap/bills",
      "",
      { ...query, filter, search: asked, page: String(page) },
      "",
      true,
    ),
    last = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  return (
    <section className="accCard payList">
      <form
        className="payBar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          find(search);
          turn(1);
        }}
      >
        <DeskTabs label={t("Status")}>
          {Object.entries(billFilters).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => {
                choose(k);
                turn(1);
              }}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        <input
          type="search"
          value={search}
          aria-label={t("Search supplier or invoice number")}
          placeholder={t("Search supplier or invoice number")}
          onChange={(e) => {
            type(e.target.value);
            if (!e.target.value) find("");
          }}
        />
      </form>
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : !data.rows.length ? (
        <p className="accNote payEmpty">
          <Inbox size={18} aria-hidden="true" /> {t("No supplier bills here")}
        </p>
      ) : wide ? (
        <>
          <BillTable rows={data.rows} pick={open} {...{ lang, t }} />
          <p className="paySum">
            <span>
              {t("Taxable")} <b>{cash(data.totals.taxablePaise)}</b>
            </span>
            <span>
              {t("GST")} <b>{cash(data.totals.gstPaise)}</b>
            </span>
            <span>
              {t("Total")} <b>{cash(data.totals.totalPaise)}</b>
            </span>
          </p>
        </>
      ) : (
        <BillRows rows={data.rows} {...{ lang, t, open }} />
      )}
      {last > 1 && (
        <p className="payPages">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => turn(page - 1)}
          >
            {t("Previous")}
          </button>
          <span>
            {page} / {last}
          </span>
          <button
            type="button"
            disabled={page === last}
            onClick={() => turn(page + 1)}
          >
            {t("Next")}
          </button>
        </p>
      )}
    </section>
  );
}
const amountOf = (milli, unit) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }) +
  " " +
  unit;
function Received({ query, lang, t }) {
  const wide = !usePhone(899),
    [old, only] = useState(false),
    { data, error } = useServerData(true, "fin/ap/grni", "", query, "", true);
  if (!data)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status">{t("Loading")}</p>
    );
  const rows = old ? data.rows.filter((r) => r.old) : data.rows,
    days = (r) => (
      <span data-old={r.old || undefined} className={r.old ? "postWhy" : ""}>
        {say(lang, "{n} days", { n: r.days })}
      </span>
    );
  return (
    <section className="accCard payList">
      <DeskSection
        title={t("Received, not billed")}
        summary={fullDate(data.day)}
        icon={PackageOpen}
        count={data.rows.length}
      >
        <div className="payBar">
          <DeskTabs label={t("Received, not billed")}>
            {[
              [false, "All"],
              [true, "Past the alert days"],
            ].map(([k, label]) => (
              <button
                key={String(label)}
                type="button"
                aria-pressed={old === k}
                onClick={() => only(!!k)}
              >
                {t(label)}
                {k && data.old > 0 ? " " + data.old : ""}
              </button>
            ))}
          </DeskTabs>
          <p className="payTotal" data-figure="grni">
            {t("Total")} <b>{cash(data.totalPaise)}</b>
          </p>
        </div>
        {!rows.length ? (
          <p className="accNote payEmpty">{t("Every receipt has its bill")}</p>
        ) : wide ? (
          <div className="accTable payTable">
            <table>
              <thead>
                <tr>
                  <th>{t("GRN")}</th>
                  <th>{t("Supplier")}</th>
                  <th>{t("Item")}</th>
                  <th className="num">{t("Not billed")}</th>
                  <th className="num">{t("Value")}</th>
                  <th>{t("Since")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-grn={r.grnNo}>
                    <th scope="row">
                      {r.grnNo}
                      <small>
                        {[r.project, r.orderNo].filter(Boolean).join(" · ")}
                      </small>
                    </th>
                    <td>
                      {r.supplier}
                      {r.waitingBills && (
                        <small>
                          {t("Bill that waits")}: {r.waitingBills}
                        </small>
                      )}
                    </td>
                    <td>{r.item}</td>
                    <td className="num">{amountOf(r.openMilli, r.unit)}</td>
                    <td className="num postMoney">{cash(r.openPaise)}</td>
                    <td>
                      {fullDate(r.receivedOn)}
                      <small>{days(r)}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="accLevels payReceipts">
            {rows.map((r) => (
              <li key={r.id} data-grn={r.grnNo}>
                <span>
                  <b>{r.item}</b>
                  <small>
                    {[r.grnNo, r.supplier, fullDate(r.receivedOn)].join(
                      " · ",
                    )}
                  </small>
                  {r.waitingBills && (
                    <small>
                      {t("Bill that waits")}: {r.waitingBills}
                    </small>
                  )}
                </span>
                <span className="payEnd">
                  <b className="postMoney">{cash(r.openPaise)}</b>
                  <small>{amountOf(r.openMilli, r.unit)}</small>
                  <small>{days(r)}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </DeskSection>
    </section>
  );
}
export const kindWord = (k, t) => t(apKinds[k]);
