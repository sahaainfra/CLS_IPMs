// The items of the contract against their deviation limit (ERP-137): what the contract has,
// what is measured, what is still to come, and the statements that the client has.
import { useState } from "react";
import { FileText, Gauge, Scale } from "lucide-react";
import { answers, deviationsPath, limitTones, limitWords } from "../../../shared/billDeviation";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { EntryForm, useSend } from "../qa/testParts";
import { shortDay } from "../site/deskParts";
import { milliOf, money, much, plain } from "./bookParts";
import { AnswerForm, FileLink, Known, ItemWord, PaperFlow, SendForm, VariationTabs, Wait } from "./deviationParts";
import { percent } from "./deductionParts";
import { variationText } from "./deviationWords";
const statements = "bill/deviation-statements",
  few = 8,
  signed = (bp) => (bp > 0 ? "+" : "") + (bp / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %";
export default function Deviations({ actor, go, route, scope, hasPath }) {
  const t = variationText(actor.language),
    project = scope && scope !== "all" ? scope : "all",
    [turn, bump] = useState(0),
    [form, open] = useState(null),
    { data, error } = useServerData(true, statements, "", { projectId: project }, String(turn), true),
    close = () => open(null),
    refresh = () => bump((n) => n + 1),
    done = () => {
      close();
      refresh();
    },
    props = { actor, open, refresh, t, today: data?.today },
    sheet = { actor, close, done, t, today: data?.today };
  return (
    <div className="sitePage bookPage cbPage varPage">
      <PageHeader
        title={t("Deviations and extra items")}
        parent={t("Client billing")}
        glyph={<Scale />}
        t={t}
        back={() => go(hasPath("/bill/home") ? "/bill/home" : "/home", "All", "", scope)}
      />
      <VariationTabs path={deviationsPath} {...{ go, scope, hasPath, t }} />
      {!data ? (
        <Wait error={error} t={t} />
      ) : !data.projects.length ? (
        <p className="siteCard siteNote" role="status">
          {t("No approved client contract in this project yet.")}
        </p>
      ) : (
        <div className="siteScroll siteList">
          {data.projects.map((p) => (
            <Items key={p.projectId} p={p} {...props} />
          ))}
          {data.projects.flatMap((p) => p.statements.map((d) => <Statement key={d.id} d={d} asked={route.id === d.id} {...props} />))}
        </div>
      )}
      {form?.forecast && <Forecast item={form.forecast} projectId={form.projectId} {...sheet} />}
      {form?.statement && <StatementForm {...form} {...sheet} />}
      {form?.send && <SendForm x={form.send} path={statements} {...sheet} />}
      {form?.answer && <Answer d={form.answer} {...sheet} />}
    </div>
  );
}
// How much of the limit is used, with a mark at 80 % and at 100 %. The words say the same.
const LimitBar = ({ i, t }) =>
  i.usedBp === null ? null : (
    <span
      className="varBar"
      role="img"
      data-tone={limitTones[i.word]}
      aria-label={`${percent(i.usedBp)} ${t("of the limit")}`}
    >
      <span className="varFill" style={{ width: Math.min(i.usedBp, 12500) / 125 + "%" }} />
    </span>
  );
const against = (i, t) =>
  i.limitBp === null
    ? signed(i.deviationBp)
    : i.word === "BEYOND"
      ? `${signed(i.deviationBp)} (${t("Limit")} ${percent(i.limitBp)})`
      : i.usedBp > 0
        ? `${signed(i.deviationBp)} · ${percent(i.usedBp)} ${t("of the limit")}`
        : t("No more than the contract");
const ofItem = (p, i) => p.statements.find((d) => d.itemKey === i.key && d.state !== "WITHDRAWN");
function LimitWord({ p, i, t }) {
  const d = ofItem(p, i),
    told = i.alerts.at(-1);
  return (
    <span className="varWord">
      <span className="siteState" data-word={i.word} data-tone={limitTones[i.word]}>
        {t(limitWords[i.word])}
      </span>
      {d?.sentOn ? (
        <small>
          {d.reference} {t("sent")} {shortDay(d.sentOn)}
        </small>
      ) : (
        told && (
          <small>
            {t("Alert at")} {percent(told.levelBp)} · {shortDay(told.on)}
          </small>
        )
      )}
    </span>
  );
}
function Items({ p, open, t }) {
  const phone = usePhone(),
    [near, only] = useState(false),
    [all, more] = useState(false),
    list = p.items.filter((i) => !near || ["NEAR", "BEYOND"].includes(i.word)),
    rows = all ? list : list.slice(0, few),
    tools = (i) => {
      const d = ofItem(p, i);
      return p.can.forecast ? (
        <span className="varTools">
          <button type="button" className="siteView" onClick={() => open({ forecast: i, projectId: p.projectId })}>
            {t(i.forecastMilli === null ? "Enter what is to come" : "Change what is to come")}
          </button>
          {i.deviationBp > 0 && i.forecastMilli !== null && (!d || d.state === "CLOSED") && (
            <button type="button" className="siteView" onClick={() => open({ statement: i, projectId: p.projectId })}>
              {t("Make the statement")}
            </button>
          )}
        </span>
      ) : null;
    };
  return (
    <section className="siteCard" data-limit-project={p.projectId}>
      <DeskSection title={phone ? p.name : t("Items against the limit")} icon={Gauge} summary={phone ? undefined : p.name} count={p.counts.near + p.counts.beyond || null}>
        <p className="siteNote">
          {p.limitBp === null ? t("No limit in the contract") : t("Deviation limit") + " " + percent(p.limitBp)} · {t("Near the limit")} {p.counts.near} ·{" "}
          {t("Beyond the limit")} {p.counts.beyond}
          {!p.alertsOn && " · " + t("The alerts are switched off for this contract")}
        </p>
        <div className="siteButtons varFilter">
          {[false, true].map((k) => (
            <button key={String(k)} type="button" className="siteView" aria-pressed={near === k} onClick={() => only(k)}>
              {t(k ? "Near the limit or beyond" : "All items")}
            </button>
          ))}
        </div>
        {!rows.length ? (
          <p className="siteNote" role="status">
            {t("No item is near its limit")}
          </p>
        ) : phone ? (
          <ul className="bookDays varItems">
            {rows.map((i) => (
              <li key={i.key} data-limit-item={i.code} data-word={i.word}>
                <span>
                  <b>{[i.code, i.name].filter(Boolean).join(" · ")}</b>
                  <small>
                    {t("Contract")} {much(i.contractMilli, i.unit)} · {t("Executed")} {much(i.executedMilli, i.unit)} · {t("At completion")}{" "}
                    {i.forecastMilli === null ? "—" : much(i.totalMilli, i.unit)}
                  </small>
                  <small>{against(i, t)}</small>
                  <LimitBar i={i} t={t} />
                  <LimitWord {...{ p, i, t }} />
                  {tools(i)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rfiTable cbTable varTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Item")}</th>
                  <th className="bookNumber">{t("Contract")}</th>
                  <th className="bookNumber">{t("Executed")}</th>
                  <th className="bookNumber">{t("At completion")}</th>
                  <th>{t("Against the limit")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.key} data-limit-item={i.code} data-word={i.word}>
                    <th scope="row">
                      {[i.code, i.name].filter(Boolean).join(" · ")}
                      {tools(i)}
                    </th>
                    <td className="bookNumber">{much(i.contractMilli, i.unit)}</td>
                    <td className="bookNumber">{much(i.executedMilli, i.unit)}</td>
                    <td className="bookNumber">{i.forecastMilli === null ? "—" : much(i.totalMilli, i.unit)}</td>
                    <td>
                      {against(i, t)}
                      <LimitBar i={i} t={t} />
                    </td>
                    <td>
                      <LimitWord {...{ p, i, t }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.length > few && (
          <div className="siteButtons">
            <button type="button" className="siteView" onClick={() => more(!all)}>
              {all ? t("Show less") : t("Show all") + " " + list.length}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
function Statement({ d, asked, actor, open, refresh, t }) {
  const { busy, run, error } = useSend(t),
    buttons = [
      d.can.submit && (
        <button key="submit" type="button" className="primary" disabled={busy} onClick={() => run((send) => send(`${statements}/${d.id}/submit`, {}), refresh)}>
          {t("Send for approval")}
        </button>
      ),
      d.can.edit && (
        <button key="edit" type="button" onClick={() => open({ statement: { key: d.itemKey, code: d.code, name: d.name }, projectId: d.projectId, old: d })}>
          {t("Change")}
        </button>
      ),
      d.can.send && (
        <button key="send" type="button" className="primary" onClick={() => open({ send: d })}>
          {t("Send to the client")}
        </button>
      ),
      d.can.answer && (
        <button key="answer" type="button" onClick={() => open({ answer: d })}>
          {t("Record the answer")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <section className="siteCard" data-statement={d.reference} data-state={d.state}>
      <DeskSection title={d.reference + " · " + d.code} icon={FileText} summary={signed(d.deviationBp)} initial={asked || d.state !== "CLOSED"}>
        <div className="siteHead">
          <h3>
            {d.name}
            <small>{t("Deviation statement")}</small>
          </h3>
          <ItemWord x={d} t={t} />
        </div>
        <Known
          rows={[
            [t("Contract"), much(d.contractMilli, d.unit)],
            [t("Executed"), much(d.executedMilli, d.unit)],
            [t("Quantity still to come"), much(d.forecastMilli, d.unit)],
            [t("Against the limit"), signed(d.deviationBp) + (d.limitBp === null ? "" : ` (${t("Limit")} ${percent(d.limitBp)})`)],
            [t("Beyond the limit"), d.beyondMilli > 0 && much(d.beyondMilli, d.unit)],
            [t("Reason"), d.reason],
            [t("Date of the statement"), shortDay(d.statementOn)],
            [t("Sent on"), d.sentOn && [shortDay(d.sentOn), d.sentRef].filter(Boolean).join(" · ")],
            [t("Sent back"), d.sentBack],
            [t("Answer of the client"), d.answer && t(answers[d.answer]) + " · " + shortDay(d.answeredOn)],
            [t("Accepted quantity beyond the limit"), d.answer && d.answer !== "REFUSED" && much(d.acceptedMilli, d.unit)],
            [t("Rate beyond the limit"), d.beyondRatePaise && money(d.beyondRatePaise) + " / " + d.unit],
            [t("Not billed yet"), d.leftMilli !== null && much(d.leftMilli, d.unit)],
            [t("Document of the client"), d.file && <FileLink file={d.file} t={t} />],
          ]}
        />
        {error}
        {buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
        <PaperFlow x={{ ...d, answer: d.said }} {...{ actor, refresh, t }} />
      </DeskSection>
    </section>
  );
}
const Forecast = ({ item, projectId, close, done, t }) => (
  <EntryForm
    title={t("Quantity still to come") + " · " + item.code}
    {...{ close, done, t }}
    save={(v, send) => {
      const forecastMilli = milliOf(v.quantity);
      if (forecastMilli === null) throw Error("Enter the quantity that is still to come");
      return send(
        "bill/qty-forecasts",
        { projectId, itemKey: item.key, forecastMilli, note: v.note || undefined, version: item.forecastVersion ?? undefined },
        { method: "PUT" },
      );
    }}
  >
    <p className="siteNote">
      {t("Contract")} {much(item.contractMilli, item.unit)} · {t("Executed")} {much(item.executedMilli, item.unit)}
    </p>
    <label>
      {t("Quantity still to come")} ({item.unit})
      <input name="quantity" inputMode="decimal" required defaultValue={plain(item.forecastMilli)} />
    </label>
    <label>
      {t("Note")}
      <input name="note" maxLength={300} />
    </label>
    <p className="siteNote">{t("This is the only quantity that is typed. What is executed comes from the approved measurements.")}</p>
  </EntryForm>
);
const StatementForm = ({ statement: item, old, projectId, close, done, t }) => (
  <EntryForm
    title={t("Deviation statement") + " · " + item.code}
    {...{ close, done, t }}
    save={(v, send) =>
      old
        ? send(`${statements}/${old.id}`, { reason: v.reason, version: old.version }, { method: "PUT" })
        : send(statements, { projectId, itemKey: item.key, reason: v.reason })
    }
  >
    <p className="siteNote">{t("The quantities are taken from the page as they stand now.")}</p>
    <label>
      {t("Why does the quantity go up?")}
      <textarea name="reason" rows={3} required maxLength={500} defaultValue={old?.reason ?? ""} />
    </label>
  </EntryForm>
);
function Answer({ d, actor, today, close, done, t }) {
  const [said, say] = useState("ACCEPTED");
  return (
    <AnswerForm
      x={d}
      path={statements}
      {...{ actor, today, close, done, t }}
      read={(v) => {
        const acceptedMilli = said === "REFUSED" ? undefined : milliOf(v.quantity);
        if (acceptedMilli === null) throw Error("Enter the quantity that the client accepts");
        const rate = v.rate?.trim() ? Math.round(Number(v.rate) * 100) : undefined;
        if (rate !== undefined && !(rate > 0)) throw Error("Check the rate");
        return { answer: said, acceptedMilli, beyondRatePaise: rate };
      }}
    >
      <label>
        {t("Decision of the client")}
        <select value={said} onChange={(e) => say(e.target.value)}>
          {Object.entries(answers).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {said !== "REFUSED" && (
        <div className="sitePair">
          <label>
            {t("Accepted quantity beyond the limit")} ({d.unit})
            <input name="quantity" inputMode="decimal" required defaultValue={plain(d.beyondMilli)} />
          </label>
          <label>
            {t("Rate beyond the limit")} (₹)
            <input name="rate" inputMode="decimal" placeholder={t("The rate of the contract")} />
          </label>
        </div>
      )}
    </AnswerForm>
  );
}
