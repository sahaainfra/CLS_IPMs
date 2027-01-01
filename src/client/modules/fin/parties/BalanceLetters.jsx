import {
  Check,
  FileText,
  MessageSquare,
  Plus,
  Printer,
  Scale,
  ScrollText,
  Send,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import {
  accountRoles,
  lettersPath,
  letterStates,
  partiesPath,
  partyLedgers,
  partyTo,
  sentWays,
} from "../../../../shared/finParties";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { PrintSheet } from "../../../platform/print/PrintSheet";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { fullDate } from "../words";
import { letterTones } from "./Party";
import { Fact, Figures, PaperNo, sided, State, partyText } from "./parts";
import "../accountSettings.css";
import "../postings.css";
import "./parties.css";
// The letters that ask a party to confirm its balance: the list of a quarter, and
// one letter with our figure, their figure and the reason of the difference.
// Nothing is sent from here. A person sends the paper and says so.
const root = "fin/balance-confirmations";
export default function BalanceLetters(props) {
  return props.route.id ? (
    <Letter key={props.route.id} {...props} />
  ) : (
    <Letters {...props} />
  );
}
function Letters({ actor, go, scope, hasPath }) {
  const lang = actor.language,
    t = partyText(lang),
    [asOf, choose] = useState(""),
    [page, turn] = useState(1),
    { data: d, error } = useServerData(
      true,
      root,
      "",
      { page: String(page), ...(asOf && { asOf }) },
      "",
      true,
    );
  return (
    <div className="accPage partyPage">
      <PageHeader
        title={t("Balance confirmations")}
        parent={t("Party ledgers")}
        t={t}
        glyph={<ScrollText />}
        back={() => go(partiesPath, "All", "", scope)}
      />
      {!d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <section className="accCard">
          <DeskSection title={t("Letters")} icon={ScrollText} count={d.total}>
            <div className="partyFind">
              <select
                aria-label={t("Balance on")}
                value={asOf}
                onChange={(e) => {
                  turn(1);
                  choose(e.target.value);
                }}
              >
                <option value="">{t("All days")}</option>
                {d.days.map((day) => (
                  <option key={day} value={day}>
                    {fullDate(day)}
                  </option>
                ))}
              </select>
            </div>
            {d.rows.length ? (
              <div className="accTable partyTable">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Number")}</th>
                      <th>{t("Party")}</th>
                      <th>{t("Balance on")}</th>
                      <th className="num">{t("Our figure")}</th>
                      <th className="num">{t("Their figure")}</th>
                      <th>{t("Answer")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map((x) => (
                      <tr key={x.id} data-letter={x.reference}>
                        <th scope="row">
                          <PaperNo
                            no={x.reference}
                            link={{
                              path: x.page ?? lettersPath,
                              id: x.id,
                              project: x.project ?? scope,
                            }}
                            {...{ go, hasPath }}
                          />
                        </th>
                        <td data-name={t("Party")}>
                          <span>
                            {x.party.name}
                            <small>{t(partyLedgers[x.type].one)}</small>
                          </span>
                        </td>
                        <td data-name={t("Balance on")}>{fullDate(x.asOf)}</td>
                        <td className="num" data-name={t("Our figure")}>
                          {sided(x.balancePaise, t)}
                        </td>
                        <td
                          className="num"
                          data-name={t("Their figure")}
                          data-none={x.theirPaise == null || undefined}
                        >
                          {x.theirPaise == null ? "" : sided(x.theirPaise, t)}
                        </td>
                        <td data-name={t("Answer")}>
                          <State tone={letterTones[x.state]}>
                            {t(letterStates[x.state])}
                          </State>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="accNote">{t("No balance confirmation yet")}</p>
            )}
            {(page > 1 || d.more) && (
              <div className="accActs">
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => turn(page - 1)}
                >
                  {t("Previous page")}
                </button>
                <button
                  type="button"
                  disabled={!d.more}
                  onClick={() => turn(page + 1)}
                >
                  {t("Next page")}
                </button>
              </div>
            )}
            <p className="accNote">
              {d.on
                ? say(
                    lang,
                    "The letters of the quarter are made after {day}. A person sends them.",
                    { day: fullDate(d.next) },
                  )
                : t("Balance confirmations are switched off")}
            </p>
          </DeskSection>
        </section>
      )}
    </div>
  );
}
function Letter({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = partyText(lang),
    [version, refresh] = useState(0),
    [printing, print] = useState(false),
    [form, open] = useState(""),
    { data: d, error } = useServerData(
      true,
      root + "/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    { busy, send, error: wrong } = useSend(root + "/" + route.id + "/", t),
    save = (path, body) =>
      send(path, "PUT", body, () => {
        open("");
        refresh((n) => n + 1);
      }),
    may = d?.can.send,
    asked = d?.sentOn,
    differs = d?.state === "DIFFERS";
  return (
    <div className="accPage partyPage">
      <PageHeader
        title={d?.reference ?? t("Balance confirmation")}
        parent={t("Balance confirmations")}
        t={t}
        glyph={<ScrollText />}
        back={() => go(lettersPath, "All", "", scope)}
        status={
          d ? <span className="status">{t(letterStates[d.state])}</span> : null
        }
        secondary={
          d ? (
            <button type="button" onClick={() => print(true)}>
              <Printer size={16} aria-hidden="true" />
              {t("PDF")}
            </button>
          ) : null
        }
      />
      {!d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <section className="accCard partyTop">
            <p>
              <PaperNo
                no={d.party.name}
                link={{ path: partiesPath }}
                hasPath={hasPath}
                go={() => go(partyTo(d.type, d.party.id), "All", "", scope)}
              />
            </p>
            <p>
              {[
                t(partyLedgers[d.type].one),
                say(lang, "Balances of {day}", { day: fullDate(d.asOf) }),
              ].join(" · ")}
            </p>
          </section>
          <Figures
            t={t}
            rows={[
              ["Our figure", sided(d.balancePaise, t)],
              d.theirPaise != null && [
                "Their figure",
                sided(d.theirPaise, t),
                "",
                differs ? "bad" : "good",
              ],
              differs && [
                "Difference",
                cash(Math.abs(d.differencePaise)),
                "",
                "bad",
              ],
              ...d.holds.map((h) => [
                accountRoles[h.role],
                cash(Math.abs(h.paise)),
              ]),
            ]}
          />
          {!form && wrong}
          {may && d.state !== "AGREED" && (
            <div className="accActs">
              {!differs && (
                <button
                  type="button"
                  className={asked ? "" : "primary"}
                  onClick={() => open("sent")}
                >
                  <Send size={16} aria-hidden="true" />
                  {t(asked ? "Sent again" : "I have sent it")}
                </button>
              )}
              {asked && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => open("reply")}
                >
                  <MessageSquare size={16} aria-hidden="true" />
                  {t(differs ? "Change the answer" : "Enter the answer")}
                </button>
              )}
            </div>
          )}
          <div className="partyTwo">
            <section className="accCard">
              <DeskSection
                title={t("Open papers")}
                icon={FileText}
                count={d.items.length}
              >
                {d.items.length ? (
                  <ul className="accLevels">
                    {d.items.map((i, n) => (
                      <Fact
                        key={n}
                        label={<b>{i.no}</b>}
                        note={[fullDate(i.day), i.project]
                          .filter(Boolean)
                          .join(" · ")}
                      >
                        {cash(i.openPaise)}
                      </Fact>
                    ))}
                  </ul>
                ) : (
                  <p className="accNote">{t("Nothing is open")}</p>
                )}
              </DeskSection>
            </section>
            <section className="accCard">
              <DeskSection title={t("Answer")} icon={Scale}>
                <ul className="accLevels">
                  <Fact
                    label={t("Sent on")}
                    note={[d.sentHow && t(sentWays[d.sentHow]), d.sentBy]
                      .filter(Boolean)
                      .join(" · ")}
                  >
                    {d.sentOn ? fullDate(d.sentOn) : t("Not sent yet")}
                  </Fact>
                  {d.repliedOn && (
                    <Fact
                      label={t(letterStates[d.state])}
                      note={[d.repliedBy, d.words].filter(Boolean).join(" · ")}
                    >
                      {fullDate(d.repliedOn)}
                    </Fact>
                  )}
                  {d.differences.map((i, n) => (
                    <li key={n} data-difference>
                      <span>{i.text}</span>
                      <span className="postMoney">
                        {cash(Math.abs(i.amountPaise))}
                      </span>
                    </li>
                  ))}
                  {differs && d.unexplainedPaise !== 0 && (
                    <li data-unexplained>
                      <span className="postWhy">{t("Not explained yet")}</span>
                      <span className="postMoney">
                        {cash(Math.abs(d.unexplainedPaise))}
                      </span>
                    </li>
                  )}
                </ul>
              </DeskSection>
            </section>
          </div>
          {form === "sent" && (
            <Overlay title={t("I have sent it")} close={() => open("")} t={t}>
              <Sent {...{ d, t, save, busy, wrong }} close={() => open("")} />
            </Overlay>
          )}
          {form === "reply" && (
            <Overlay
              title={t("Answer of the party")}
              close={() => open("")}
              t={t}
            >
              <Reply {...{ d, t, save, busy, wrong }} close={() => open("")} />
            </Overlay>
          )}
          {printing && (
            <PrintSheet
              path={root + "/" + d.id + "/print"}
              fileName={d.reference + ".pdf"}
              language={lang}
              close={() => print(false)}
              t={t}
              plain
            />
          )}
        </>
      )}
    </div>
  );
}
const End = ({ close, busy, t }) => (
  <div className="accActs">
    <button type="button" onClick={close}>
      {t("Close")}
    </button>
    <button className="primary" disabled={busy}>
      <Check size={16} aria-hidden="true" />
      {t("Save")}
    </button>
  </div>
);
function Sent({ d, t, save, busy, wrong, close }) {
  return (
    <form
      className="accForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save("sent", { how: f.get("how"), on: f.get("on") });
      }}
    >
      <p>
        {t("The app does not send this letter. Print it, send it and say how.")}
      </p>
      <label>
        {t("Sent how")}
        <select name="how" defaultValue="POST">
          {Object.entries(sentWays).map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Sent on")}
        <input
          type="date"
          name="on"
          min={d.asOf}
          max={d.today}
          defaultValue={d.today}
          required
        />
      </label>
      {wrong}
      <End {...{ close, busy, t }} />
    </form>
  );
}
const paise = (text) => Math.round(Number(text) * 100);
const rupees = (n) => (Math.abs(n) / 100).toFixed(2);
function Reply({ d, t, save, busy, wrong, close }) {
  // A balance of nothing may still get an answer of a creditor.
  const ours = d.balancePaise > 0 ? 1 : -1,
    [answer, choose] = useState(d.state === "DIFFERS" ? "DIFFERS" : "AGREED"),
    [side, turn] = useState(
      d.theirPaise == null ? ours : d.theirPaise > 0 ? 1 : -1,
    ),
    [items, put] = useState(() =>
      d.differences.map((i) => ({
        text: i.text,
        amount: String((i.amountPaise * ours) / 100),
      })),
    ),
    edit = (n, key, value) =>
      put((list) => list.map((x, i) => (i === n ? { ...x, [key]: value } : x))),
    differs = answer === "DIFFERS";
  return (
    <form
      className="accForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save("reply", {
          answer,
          version: d.version,
          ...(answer !== "NO_REPLY" && {
            repliedBy: f.get("by"),
            repliedOn: f.get("on"),
          }),
          words: f.get("words"),
          ...(differs && {
            theirPaise: paise(f.get("their")) * side,
            items: items.map((x) => ({
              text: x.text,
              amountPaise: paise(x.amount) * ours,
            })),
          }),
        });
      }}
    >
      <label>
        {t("Answer")}
        <select value={answer} onChange={(e) => choose(e.target.value)}>
          {["AGREED", "DIFFERS", "NO_REPLY"].map((key) => (
            <option key={key} value={key}>
              {t(letterStates[key])}
            </option>
          ))}
        </select>
      </label>
      {differs && (
        <div className="partyPair">
          <label>
            {t("Their figure in rupees")}
            <input
              name="their"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              defaultValue={d.theirPaise == null ? "" : rupees(d.theirPaise)}
              required
            />
          </label>
          <label>
            {t("Side")}
            <select value={side} onChange={(e) => turn(Number(e.target.value))}>
              <option value={-1}>{t("We owe them")}</option>
              <option value={1}>{t("They owe us")}</option>
            </select>
          </label>
        </div>
      )}
      {answer !== "NO_REPLY" && (
        <div className="partyPair">
          <label>
            {t("Who answered")}
            <input
              name="by"
              maxLength={100}
              defaultValue={d.repliedBy ?? ""}
              required
            />
          </label>
          <label>
            {t("Answered on")}
            <input
              type="date"
              name="on"
              min={d.sentOn}
              max={d.today}
              defaultValue={d.repliedOn ?? d.today}
              required
            />
          </label>
        </div>
      )}
      {differs && (
        <fieldset className="partyItems">
          <legend>{t("What makes the difference")}</legend>
          {items.map((x, n) => (
            <div key={n}>
              <input
                aria-label={t("Reason")}
                value={x.text}
                maxLength={200}
                onChange={(e) => edit(n, "text", e.target.value)}
                required
              />
              <input
                aria-label={t("Amount in rupees")}
                type="number"
                inputMode="decimal"
                step="0.01"
                value={x.amount}
                onChange={(e) => edit(n, "amount", e.target.value)}
                required
              />
              <button
                type="button"
                aria-label={t("Remove") + ": " + (x.text || n + 1)}
                onClick={() => put((list) => list.filter((_, i) => i !== n))}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => put((list) => [...list, { text: "", amount: "" }])}
          >
            <Plus size={16} aria-hidden="true" />
            {t("Add a line")}
          </button>
        </fieldset>
      )}
      <label>
        {t("Notes")}
        <textarea
          name="words"
          rows={2}
          maxLength={1000}
          defaultValue={d.words ?? ""}
        />
      </label>
      {wrong}
      <End {...{ close, busy, t }} />
    </form>
  );
}
