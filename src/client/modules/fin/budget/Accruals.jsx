import { BookOpenCheck, CalendarRange, ReceiptText } from "lucide-react";
import { useState } from "react";
import {
  accrualBases,
  accrualKinds,
  accrualStates,
  monthFrom,
  spreadNatures,
} from "../../../../shared/budgetActual";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../../platform/workdesk/PhoneActionBar";
import { useSend } from "../../proc/parts";
import { monthWord } from "../centres/parts";
import { fullDate } from "../words";
import { Figures, Loaded, money, Paper, quantity, State } from "./parts";
// The run of a month: what was used and has no bill, by kind, each line with its
// paper. The Accounts Manager or the CFO confirms it. Under it the costs that
// belong to several months.
const rupees = (v) => Math.round(Number(v) * 100);
export function Accruals({ tools, project, frame }) {
  const { lang, t } = tools,
    phone = usePhone(),
    [month, pick] = useState(""),
    [changed, set] = useState(null),
    [sheet, open] = useState(null),
    page = useServerData(
      true,
      "fin/accruals",
      "",
      { project: project || "all", ...(month && { month }) },
      "",
      true,
    ),
    { busy, send, error } = useSend("fin/", t),
    // The answer of a write is the page as it stands now.
    d =
      changed && page.data && changed.month === page.data.month && changed.project === page.data.project
        ? changed
        : page.data;
  const close = () => open(null),
    done = (data) => {
      set(data);
      close();
    };
  if (!d) return frame(null, <Loaded of={page} t={t} children={() => null} />);
  const counted = d.rows.filter((r) => r.state !== "DROPPED"),
    place = { projectId: d.project, month: d.month },
    // A receipt of the last evening comes in with another reading.
    read = d.can.run && (
      <button
        type="button"
        className={d.run ? undefined : "primary"}
        disabled={busy}
        onClick={() => send("accruals/run", "POST", place, done)}
      >
        {t(d.run ? "Read the papers again" : "Run the accruals")}
      </button>
    ),
    main =
      d.can.confirm && counted.length > 0 ? (
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => open({ confirm: true })}
        >
          {t("Confirm the accruals")}
        </button>
      ) : null,
    months = Array.from({ length: 12 }, (_, i) => monthFrom(d.newest, -i));
  return frame(
    d,
    <>
      <div className="bcaBar">
        <label>
          {t("Month")}
          <select value={d.month} onChange={(e) => {
              set(null);
              pick(e.target.value);
            }}>
            {[...new Set([...months, d.month])].map((m) => (
              <option key={m} value={m}>
                {monthWord(m, lang)}
              </option>
            ))}
          </select>
        </label>
        <State
          tone={
            !d.run ? undefined : d.run.state === "CONFIRMED" ? "good" : "wait"
          }
        >
          {!d.run
            ? t("Not run yet")
            : d.run.state === "CONFIRMED"
              ? say(lang, "Confirmed by {name}, {date}", {
                  name: d.run.confirmedBy ?? "—",
                  date: fullDate(d.run.confirmedOn),
                })
              : t("To confirm")}
        </State>
      </div>
      {error}
      {d.run && (
        <Figures
          t={t}
          rows={[
            ["Accrued", money(d.totalPaise)],
            ["Lines", counted.length],
            [
              "Written by this run",
              money(
                counted
                  .filter((r) => r.posted === "RUN")
                  .reduce((n, r) => n + r.amountPaise, 0),
              ),
            ],
          ]}
        />
      )}
      <p className="accNote">
        {say(
          lang,
          "The entry counts on {last} and is taken back on {first}. A receipt and a measurement are in the books already, until their bill comes.",
          { last: fullDate(d.asOf), first: fullDate(d.backOn) },
        )}
      </p>
      {d.hidden > 0 && (
        <p className="accNote">
          {say(lang, "Lines of the head office, not shown: {n}", { n: d.hidden })}
        </p>
      )}
      {Object.entries(accrualKinds).map(([kind, label]) => {
        const rows = d.rows.filter((r) => r.kind === kind);
        return rows.length || (kind === "EXPENSE" && d.vouchers.length) ? (
          <section key={kind} className="accCard" data-kind={kind}>
            <DeskSection
              title={t(label)}
              icon={ReceiptText}
              count={rows.length}
              summary={money(
                rows
                  .filter((r) => r.state !== "DROPPED")
                  .reduce((n, r) => n + r.amountPaise, 0),
              )}
            >
              <Lines {...{ rows, tools, d, open }} />
              {kind === "EXPENSE" && <Vouchers {...{ d, lang, t }} />}
            </DeskSection>
          </section>
        ) : null;
      })}
      {d.run && !d.rows.length && (
        <section className="accCard">
          <p className="accNote">{t("Every cost of this month has its bill")}</p>
        </section>
      )}
      <Spreads {...{ d, tools, open, busy }} />
      {phone && (main || read) && (
        <PhoneActionBar t={t}>
          {read}
          {main}
        </PhoneActionBar>
      )}
      {sheet?.confirm && (
        <Overlay title={t("Confirm the accruals")} close={close} t={t}>
          <div className="accForm">
            <p>
              {say(lang, "{n} lines, {amount}, for {month}", {
                n: counted.length,
                amount: money(d.totalPaise),
                month: monthWord(d.month, lang),
              })}
            </p>
            {error}
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() =>
                send("accruals/confirm", "POST", { ...place, totalPaise: d.totalPaise }, done)
              }
            >
              {t("Confirm")}
            </button>
          </div>
        </Overlay>
      )}
      {sheet?.line && (
        <LineSheet {...{ r: sheet.line, close, busy, error, lang, t }}
          change={(body) => send("accruals/" + sheet.line.id, "PUT", body, done)}
          drop={(body) => send("accruals/" + sheet.line.id + "/drop", "POST", body, done)}
        />
      )}
      {sheet?.spread && (
        <SpreadSheet {...{ d, close, busy, error, t }}
          make={(body) => send("spreads", "POST", { ...place, ...body }, done)}
        />
      )}
      {sheet?.decide && (
        <Overlay title={sheet.decide.number} close={close} t={t}>
          <div className="accForm">
            <p>
              {say(
                lang,
                "{amount} leaves the cost of this month and comes back with {n} months",
                { amount: money(sheet.decide.amountPaise), n: sheet.decide.months },
              )}
            </p>
            {error}
            <div className="accActs">
              {[
                ["drop", "Leave it out"],
                ...(d.can.confirmSpread && !sheet.decide.mine
                  ? [["confirm", "Confirm"]]
                  : []),
              ].map(([path, label]) => (
                <button
                  key={path}
                  type="button"
                  className={path === "confirm" ? "primary" : undefined}
                  disabled={busy}
                  onClick={() =>
                    send(
                      "spreads/" + sheet.decide.id + "/" + path,
                      "POST",
                      { version: sheet.decide.version, month: d.month },
                      done,
                    )
                  }
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
        </Overlay>
      )}
    </>,
    { primary: main || read || null, secondary: (main && read) || null, phoneAction: true },
  );
}
function Lines({ rows, tools, d, open }) {
  const { lang, t } = tools;
  return (
    <ul className="accLevels bcaLines">
      {rows.map((r) => {
        const may =
          d.can.run &&
          r.posted === "RUN" &&
          r.kind !== "SPREAD" &&
          r.state !== "CONFIRMED";
        return (
          <li key={r.id} data-accrual={r.number} data-state={r.state}>
            <span>
              <b>
                {r.number} ·{" "}
                {r.kind === "SPREAD" ? t(spreadNatures[r.title]) : t(r.title)}
              </b>
              <small>
                {[r.party, r.office && say(lang, "Head office|place"), r.wbs, r.costCode]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <small>
                {t(accrualBases[r.basis])} ·{" "}
                <Paper paper={r.paper} no={r.sourceNo} tools={tools} />
                {r.sourceOn && " · " + fullDate(r.sourceOn)}
              </small>
              {r.quantityMilli != null && r.ratePaise != null && (
                <small>
                  {quantity(r.quantityMilli)} {t(r.unit)} × {money(r.ratePaise)}
                </small>
              )}
              {(r.journal || r.back) && (
                <small>
                  {[
                    r.journal &&
                      say(lang, "In the books: {name}, {date}", {
                        name: r.journal.number,
                        date: fullDate(r.journal.day),
                      }),
                    r.back &&
                      say(lang, "Taken back: {name}, {date}", {
                        name: r.back.number,
                        date: fullDate(r.back.day),
                      }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              )}
              {r.reason && (
                <small>
                  {[t(r.reason), r.changedBy].filter(Boolean).join(" · ")}
                </small>
              )}
            </span>
            <span className="bcaEnd">
              <span className="postMoney">
                {r.basis === "RATE_OPEN" ? "—" : money(r.amountPaise)}
              </span>
              {r.state === "DROPPED" ? (
                <State>{t(accrualStates.DROPPED)}</State>
              ) : r.missing.length ? (
                <State tone="bad">{t("Work and cost code missing")}</State>
              ) : r.basis === "RATE_OPEN" ? (
                <State tone="wait">{t("Rate to be given")}</State>
              ) : r.waitsInPostings ? (
                <State tone="bad">{t("Not in the books yet")}</State>
              ) : r.billOpen ? (
                <State tone="wait">{t("Bill not in")}</State>
              ) : r.state === "CONFIRMED" ? (
                <State tone="good">{t(accrualStates.CONFIRMED)}</State>
              ) : null}
              {may && (
                <button
                  type="button"
                  aria-label={t("Change") + " " + r.number}
                  onClick={() => open({ line: r })}
                >
                  {t("Change")}
                </button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
const Vouchers = ({ d, lang, t }) =>
  d.vouchers.length > 0 && (
    <ul className="accLevels" data-vouchers="true">
      {d.vouchers.map((v) => (
        <li key={v.number}>
          <span>
            <b>
              {v.number} · {v.narration}
            </b>
            <small>
              {[
                t("Manual voucher"),
                fullDate(v.day),
                v.reverseOn &&
                  say(lang, "Taken back on {date}", { date: fullDate(v.reverseOn) }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <span className="postMoney">{money(v.amountPaise)}</span>
        </li>
      ))}
    </ul>
  );
function LineSheet({ r, close, busy, error, change, drop, lang, t }) {
  const [leaving, leave] = useState(false);
  return (
    <Overlay title={r.number + " · " + t(r.title)} close={close} t={t}>
      <form
        className="accForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          if (leaving) return drop({ version: r.version, reason: f.reason });
          change({
            version: r.version,
            reason: f.reason,
            amountPaise: rupees(f.amount),
            ...(!r.office && { wbsCode: f.wbs, costCode: f.costCode }),
          });
        }}
      >
        <p>
          {say(lang, "The papers say {amount}", { amount: money(r.foundPaise) })}
        </p>
        {!leaving && (
          <>
            <label>
              {t("Amount (₹)")}
              <input
                name="amount"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                required
                defaultValue={r.amountPaise / 100}
              />
            </label>
            {!r.office && (
              <div className="bcaPair">
                <label>
                  {t("WBS")}
                  <input name="wbs" defaultValue={r.wbs ?? ""} maxLength={60} />
                </label>
                <label>
                  {t("Cost code")}
                  <input name="costCode" defaultValue={r.costCode ?? ""} maxLength={40} />
                </label>
              </div>
            )}
          </>
        )}
        <label>
          {t("Reason")}
          <textarea name="reason" rows={3} required minLength={5} maxLength={300} />
        </label>
        {error}
        <div className="accActs">
          <button type="button" disabled={busy} onClick={() => leave((v) => !v)}>
            {t(leaving ? "Keep the line" : "Leave it out")}
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {t(leaving ? "Leave it out" : "Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// ---------- costs that belong to several months ----------
function Spreads({ d, tools, open }) {
  const { lang, t } = tools;
  if (!d.spreads.length && !d.can.spread) return null;
  return (
    <section className="accCard" data-group="Costs paid in advance">
      <DeskSection
        title={t("Costs paid in advance")}
        icon={CalendarRange}
        count={d.spreads.length}
      >
        {d.spreads.length ? (
          <ul className="accLevels">
            {d.spreads.map((x) => (
              <li key={x.id} data-spread={x.number}>
                <span>
                  <b>
                    {x.number} · {t(spreadNatures[x.nature])}
                  </b>
                  <small>
                    {x.party} · <Paper paper={x.paper} no={x.billNo} tools={tools} />
                  </small>
                  <small>
                    {say(lang, "{n} months from {month}, {amount} a month", {
                      n: x.months,
                      month: monthWord(x.firstMonth, lang),
                      amount: money(x.sharePaise),
                    })}
                  </small>
                  {x.state === "CONFIRMED" && (
                    <small>
                      {say(lang, "Still to come: {amount}", { amount: money(x.leftPaise) })}
                    </small>
                  )}
                </span>
                <span className="bcaEnd">
                  <span className="postMoney">{money(x.amountPaise)}</span>
                  <State
                    tone={{ CONFIRMED: "good", PROPOSED: "wait" }[x.state]}
                  >
                    {t(accrualStates[x.state])}
                  </State>
                  {x.state === "PROPOSED" && (d.can.spread || d.can.confirmSpread) && (
                    <button
                      type="button"
                      aria-label={t("Decide") + " " + x.number}
                      onClick={() => open({ decide: x })}
                    >
                      {t("Decide")}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="accNote">
            {t("Insurance, guarantee commission or rent in advance goes to its months here")}
          </p>
        )}
        {d.can.spread && d.spreadBills.length > 0 && (
          <div className="bcaMore">
            <button type="button" onClick={() => open({ spread: true })}>
              <BookOpenCheck size={16} aria-hidden="true" />
              {t("Spread a bill over months")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
function SpreadSheet({ d, close, busy, error, make, t }) {
  return (
    <Overlay title={t("Spread a bill over months")} close={close} t={t}>
      <form
        className="accForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          make({
            billId: f.bill,
            nature: f.nature,
            firstMonth: f.first,
            months: Number(f.months),
          });
        }}
      >
        <label>
          {t("Bill")}
          <select name="bill" required>
            {d.spreadBills.map((b) => (
              <option key={b.id} value={b.id}>
                {[b.number, b.party, money(b.amountPaise)].join(" · ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("What the cost is")}
          <select name="nature" required>
            {Object.entries(spreadNatures).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <div className="bcaPair">
          <label>
            {t("First month")}
            <input name="first" type="month" required defaultValue={d.month} />
          </label>
          <label>
            {t("Months")}
            <input
              name="months"
              type="number"
              inputMode="numeric"
              min="2"
              max="60"
              required
              defaultValue="12"
            />
          </label>
        </div>
        {error}
        <button type="submit" className="primary" disabled={busy}>
          {t("Send to confirm")}
        </button>
      </form>
    </Overlay>
  );
}
