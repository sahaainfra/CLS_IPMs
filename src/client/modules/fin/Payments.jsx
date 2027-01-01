import { Banknote, ChevronRight, Inbox, ListChecks, Scale } from "lucide-react";
import { useState } from "react";
import {
  holdLabels,
  lastFour,

  limitCodes,
  payModes,
  payView,
  paymentTabs,
  paymentsPath,
  priorities,
  runStates,
  runTones,
} from "../../../shared/payments";
import { cash } from "../../../shared/rupees";
import { say, texts } from "../../../shared/words/say";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { CashPayments } from "./CashPayments";
import { Badge } from "./Payables";
import { PaymentRun } from "./PaymentRun";
import { finText, fullDate } from "./words";
import "./accountSettings.css";
import "./postings.css";
import "./payables.css";
import "./payments.css";
// Payments: the runs, what is to pay with the word that holds it, the cash that
// the law limits, and the dated limits. One run opens in the same page.
export const paise = (v) => Math.round(Number(v || 0) * 100);
export const Wait = ({ error, t }) =>
  error ? (
    <ApiState error={error} t={t} />
  ) : (
    <p role="status">{t("Loading")}</p>
  );
export const Figures = ({ rows, t }) => (
  <dl className="postFigures payFigures prunFigures">
    {rows.map(([label, value, tone, note]) => (
      <div key={label} data-figure={label}>
        <dt>{t(label)}</dt>
        <dd data-tone={tone}>{value}</dd>
        {note && <small>{note}</small>}
      </div>
    ))}
  </dl>
);
/** A sheet with a form. `run` gets the values of its fields. */
export function FormSheet({ heading, help = null, label, close, t, busy, error, run, children }) {
  return (
    <Overlay title={heading} close={close} t={t}>
      <form
        className="accForm paySheet prunForm"
        onSubmit={(e) => {
          e.preventDefault();
          run(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        {help && <p className="accNote">{t(help)}</p>}
        {children}
        {error}
        <button type="submit" className="primary" disabled={busy}>
          {t(label)}
        </button>
      </form>
    </Overlay>
  );
}
export const Reason = ({ t, name = "reason" }) => (
  <label>
    {t("Reason")}
    <textarea name={name} rows={3} required minLength={10} maxLength={500} />
  </label>
);
/** The word of a payable: what holds it, or how near its day is. */
export function DueWord({ row, lang, t }) {
  if (row.holds?.length)
    return (
      <Badge tone={row.holds[0].key === "APPROVAL" ? "wait" : "bad"}>
        {t(holdLabels[row.holds[0].key])}
      </Badge>
    );
  if (row.priority === "CRITICAL") return <Badge tone="bad">{t("Critical")}</Badge>;
  if (row.lateDays > 0)
    return (
      <Badge tone="bad">
        {say(lang, "Overdue {n} days", { n: row.lateDays, count: row.lateDays })}
      </Badge>
    );
  return (
    <Badge tone="good">
      {row.dueOn
        ? say(lang, "Due {date}", { date: fullDate(row.dueOn) })
        : t("Due")}
    </Badge>
  );
}
export default function Payments(props) {
  const { actor, go, route, scope, hasPath } = props,
    lang = actor.language,
    t = finText(lang),
    // A site accountant enters cash and sees no payment run.
    tabs = actor.permissions.includes(payView) ? paymentTabs : paymentTabs.slice(2),
    tab = tabs.some(([q]) => q === route.q) ? route.q : tabs[0][0],
    shared = { actor, go, route, scope, hasPath, lang, t },
    home = () => go(paymentsPath, "All", "", scope, tab ? { q: tab } : {});
  if (route.id && !["cash", "limits"].includes(tab))
    return (
      <PaymentRun
        key={route.id}
        {...shared}
        id={route.id}
        back={home}
      />
    );
  const Body = { "": Runs, open: ToPay, cash: CashPayments, limits: Limits }[tab];
  return (
    <Body
      key={tab}
      {...shared}
      frame={(primary, children) => (
        <div className="accPage payPage prunPage">
          <PageHeader
            title={t("Payments")}
            parent={t("Accounts")}
            t={t}
            glyph={<Banknote />}
            back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
            primary={primary || null}
          />
          <DeskTabs label={t("Payments")}>
            {tabs.map(([q, label]) => (
              <button
                key={q}
                type="button"
                aria-pressed={tab === q}
                onClick={() => go(paymentsPath, "All", "", scope, q ? { q } : {})}
              >
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          {children}
        </div>
      )}
    />
  );
}
// ---------- the runs ----------
function Runs({ go, scope, lang, t, frame }) {
  const wide = !usePhone(899),
    [asking, ask] = useState(false),
    { data, error } = useServerData(true, "fin/payments/runs", "", { projectId: scope || "all" }, "", true),
    open = (id) => go(paymentsPath, "All", id, scope);
  if (!data) return frame(null, <Wait {...{ error, t }} />);
  return frame(
    data.canCreate && (
      <button type="button" className="primary" onClick={() => ask(true)}>
        {t("Propose a run")}
      </button>
    ),
    <>
      <Figures
        t={t}
        rows={[
          ["Waiting for approval", cash(data.totals.waitingPaise), data.totals.waiting ? "wait" : undefined],
          ["To release", cash(data.totals.approvedPaise), data.totals.approved ? "wait" : undefined],
          ["Released this month", cash(data.totals.releasedPaise), "good"],
        ]}
      />
      <section className="accCard payList">
        {!data.rows.length ? (
          <p className="accNote payEmpty">
            <Inbox size={18} aria-hidden="true" /> {t("No payment run yet")}
          </p>
        ) : wide ? (
          <div className="accTable payTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Payment run")}</th>
                  <th>{t("Project")}</th>
                  <th>{t("For")}</th>
                  <th className="num">{t("Lines")}</th>
                  <th className="num">{t("Held")}</th>
                  <th className="num">{t("Total")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} data-run={r.number}>
                    <th scope="row">
                      <button type="button" className="accLink" onClick={() => open(r.id)}>
                        {r.number}
                      </button>
                      <small>
                        {r.maker} · {t(payModes[r.mode])}
                      </small>
                    </th>
                    <td>{r.projects.join(", ")}</td>
                    <td>{fullDate(r.payOn)}</td>
                    <td className="num">{r.lines}</td>
                    <td className="num">{r.held}</td>
                    <td className="num postMoney">{cash(r.totalPaise)}</td>
                    <td>
                      <Badge tone={runTones[r.state]}>{t(runStates[r.state])}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="accRows payRows">
            {data.rows.map((r) => (
              <li key={r.id} data-run={r.number}>
                <button type="button" className="workRow accPick" onClick={() => open(r.id)}>
                  <span>
                    <b>{r.number}</b>
                    <small>
                      {say(lang, "For {date}", { date: fullDate(r.payOn) })} ·{" "}
                      {say(lang, "{n} lines", { n: r.lines, count: r.lines })}
                      {r.held > 0 && " · " + say(lang, "{n} held", { n: r.held })}
                    </small>
                    <span className="payLine">
                      <b className="postMoney">{cash(r.totalPaise)}</b>
                      <Badge tone={runTones[r.state]}>{t(runStates[r.state])}</Badge>
                    </span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {asking && (
        <Propose
          {...{ data, scope, t }}
          close={() => ask(false)}
          done={(r) => open(r.id)}
        />
      )}
    </>,
  );
}
function Propose({ data, scope, t, close, done }) {
  const { busy, send, error } = useSend("fin/payments/", t),
    [day, pick] = useState(data.day),
    [project, choose] = useState(scope && scope !== "all" ? scope : "all"),
    [account, take] = useState(""),
    fits = data.accounts.filter((a) =>
      !a.projects.length || (project !== "all" && a.projects.includes(project)),
    ),
    chosen = fits.find((a) => a.id === account) ?? fits[0];
  return (
    <FormSheet
      heading="Propose a run"
      help="The server takes what is owed in the order Statutory, MSME, Critical, then by due date, up to the cash limit. Nothing is paid by this step."
      label="Propose"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(
          "runs/propose",
          "POST",
          {
            projectId: project,
            payOn: f.payOn,
            dueTo: f.dueTo || undefined,
            limitPaise: f.limit ? paise(f.limit) : undefined,
            bankAccountId: chosen?.id,
            mode: f.mode,
          },
          done,
        )
      }
    >
      <label>
        {t("Project")}
        <select value={project} onChange={(e) => choose(e.target.value)}>
          <option value="all">{t("All projects")}</option>
          {data.projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Day of payment")}
        <input type="date" name="payOn" required min={data.day} value={day} onChange={(e) => pick(e.target.value)} />
      </label>
      <label>
        {t("Bills due up to")}
        <input type="date" name="dueTo" min={day} />
      </label>
      <label>
        {t("Cash limit of the day (₹)")}
        <input
          type="number"
          name="limit"
          inputMode="decimal"
          min="1"
          step="0.01"
          required={data.forecastPaise === null}
          defaultValue={data.forecastPaise === null ? "" : data.forecastPaise / 100}
        />
      </label>
      <label>
        {t("Our bank account")}
        <select required value={chosen?.id ?? ""} onChange={(e) => take(e.target.value)}>
          {fits.map((a) => (
            <option key={a.id} value={a.id}>
              {[a.code, a.bank, lastFour(a.last4)].join(" · ")}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Paid by")}
        <select name="mode">
          {Object.entries(payModes).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
    </FormSheet>
  );
}
// ---------- what is to pay ----------
// The reasons and headings that the server sends are words of ours; what a person wrote stays as it was written.
export const ownWords = (lang, text) =>
  (text || "")
    .split(" · ")
    .map((part) => {
      const [, head, n] = /^(.+) by ([\d.,]+)$/.exec(part) ?? [];
      if (texts.has(head + " by {n}")) return say(lang, head + " by {n}", { n });
      return texts.has(part) ? say(lang, part) : part;
    })
    .join(" · ");
export const payWords = (r, lang, t) =>
  [
    r.holds.map((h) => ownWords(lang, h.words)).filter(Boolean).join(" · "),
    r.openPaise > 0 && t("In proposal"),
    !r.holds.length && r.keptPaise > 0 && r.leftPaise > r.readyPaise && t("GST kept back: not in GSTR-2B"),
  ]
    .filter(Boolean)
    .join(" · ");
function ToPay({ go, scope, lang, t, frame }) {
  const wide = !usePhone(899),
    [version, refresh] = useState(0),
    [adding, add] = useState(null),
    [marking, mark] = useState(null),
    { data, error } = useServerData(true, "fin/payments/to-pay", "", { projectId: scope || "all" }, String(version), true);
  if (!data) return frame(null, <Wait {...{ error, t }} />);
  const act = (r) =>
    data.canCreate &&
    !r.holds.length &&
    r.readyPaise > 0 &&
    data.drafts.some((d) => d.projects.includes(r.project)) && (
      <button type="button" className="prunSmall" onClick={() => add(r)}>
        {t("Add to payment run")}
      </button>
    );
  const critical = (r) =>
    data.canCreate &&
    r.partnerCode &&
    r.priority !== "MSME" && (
      <button type="button" className="prunSmall" onClick={() => mark(r)}>
        {t(r.critical ? "Not critical any more" : "Mark as critical")}
      </button>
    );
  return frame(
    null,
    <>
      <Figures
        t={t}
        rows={[
          ["To pay", cash(data.totals.leftPaise)],
          ["Can be paid", cash(data.totals.readyPaise), "good"],
          ["Held", data.totals.held, data.totals.held ? "wait" : undefined],
          ["Overdue", cash(data.totals.latePaise), data.totals.latePaise ? "bad" : undefined],
        ]}
      />
      <section className="accCard">
        <DeskSection title={t("In the order of payment")} icon={ListChecks} count={data.rows.length}>
          {!data.rows.length ? (
            <p className="accNote payEmpty">{t("Nothing is owed")}</p>
          ) : wide ? (
            <div className="accTable payTable">
              <table>
                <thead>
                  <tr>
                    <th>{t("Priority")}</th>
                    <th>{t("Party")}</th>
                    <th>{t("Bill")}</th>
                    <th className="num">{t("Left to pay")}</th>
                    <th className="num">{t("Can be paid")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.source + r.id} data-paper={r.no}>
                      <th scope="row">{t(priorities[r.priority])}</th>
                      <td>
                        {r.partnerName}
                        <small>{r.project}</small>
                      </td>
                      <td>
                        {r.no}
                        <small>{ownWords(lang, r.about)}</small>
                      </td>
                      <td className="num postMoney">{cash(r.leftPaise)}</td>
                      <td className="num postMoney">{r.holds.length ? "—" : cash(r.readyPaise)}</td>
                      <td>
                        <DueWord {...{ row: r, lang, t }} />
                        {payWords(r, lang, t) && <small>{payWords(r, lang, t)}</small>}
                        <span className="prunActs">
                          {act(r)}
                          {critical(r)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="accLevels payReceipts prunRows">
              {data.rows.map((r) => (
                <li key={r.source + r.id} data-paper={r.no}>
                  <span>
                    <small className="prunKind">{t(priorities[r.priority])}</small>
                    <b>{r.partnerName}</b>
                    <small>
                      {r.no} · {r.project}
                    </small>
                    {payWords(r, lang, t) && <small>{payWords(r, lang, t)}</small>}
                    <span className="prunActs">
                      <DueWord {...{ row: r, lang, t }} />
                      {act(r)}
                      {critical(r)}
                    </span>
                  </span>
                  <span className="payEnd">
                    <b className="postMoney">{cash(r.leftPaise)}</b>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </DeskSection>
      </section>
      {adding && (
        <AddToRun
          {...{ row: adding, drafts: data.drafts, t }}
          close={() => add(null)}
          done={(r) => go(paymentsPath, "All", r.id, scope)}
        />
      )}
      {marking && (
        <Critical
          {...{ row: marking, day: data.day, t }}
          close={() => mark(null)}
          done={() => {
            mark(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>,
  );
}
function AddToRun({ row: r, drafts, t, close, done }) {
  const { busy, send, error } = useSend("fin/payments/proposals/", t);
  return (
    <FormSheet
      heading="Add to payment run"
      label="Add"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(f.run + "/lines", "POST", { source: r.source, sourceId: r.id, amountPaise: paise(f.amount) }, done)
      }
    >
      <p className="accNote">
        {r.partnerName} · {r.no}
      </p>
      <label>
        {t("Payment run")}
        <select name="run">
          {drafts
            .filter((d) => d.projects.includes(r.project))
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.number}
              </option>
            ))}
        </select>
      </label>
      <label>
        {t("Amount (₹)")}
        <input type="number" name="amount" required min="0.01" step="0.01" max={r.readyPaise / 100} defaultValue={r.readyPaise / 100} />
      </label>
    </FormSheet>
  );
}
function Critical({ row: r, day, t, close, done }) {
  const { busy, send, error } = useSend("fin/payments/", t),
    base = { projectId: r.project, partnerCode: r.partnerCode };
  return (
    <FormSheet
      heading={r.critical ? "Not critical any more" : "Mark as critical"}
      help="A critical supplier keeps the site working. Its bills are paid after Statutory and MSME, before the rest."
      label={r.critical ? "Take the mark away" : "Mark as critical"}
      {...{ close, t, busy, error }}
      run={(f) =>
        send("critical", "POST", r.critical ? { ...base, critical: false } : { ...base, reason: f.reason, endsOn: f.endsOn }, done)
      }
    >
      <p className="accNote">
        {r.partnerName} · {r.project}
        {r.critical && " · " + r.critical.reason}
      </p>
      {!r.critical && (
        <>
          <Reason t={t} />
          <label>
            {t("Up to")}
            <input type="date" name="endsOn" required min={day} />
          </label>
        </>
      )}
    </FormSheet>
  );
}
// ---------- the dated limits ----------
function Limits({ lang, t, frame }) {
  const [changing, change] = useState(null),
    [sent, told] = useState(null),
    [version, refresh] = useState(0),
    [adding, add] = useState(null),
    { data, error } = useServerData(true, "fin/payments/limits", "", {}, String(version), true);
  if (!data) return frame(null, <Wait {...{ error, t }} />);
  return frame(
    null,
    <>
      {sent && (
        <p className="accCard postTold" role="status">
          {t("The change waits for the Accounts Manager and the CFO")} · {sent}
        </p>
      )}
      <section className="accCard">
        <DeskSection title={t("Limits by date")} icon={Scale} count={data.limits.length}>
          <ul className="accLevels payReceipts prunRows">
            {data.limits.map((r) => (
              <li key={r.code} data-limit={r.code}>
                <span>
                  <b>{t(limitCodes[r.code].label)}</b>
                  {limitCodes[r.code].law && (
                    <small>
                      {t(limitCodes[r.code].law)} · {t("Confirm with the tax adviser.")}
                    </small>
                  )}
                  {r.history.map((h) => (
                    <small key={h.from}>
                      {t("From")} {fullDate(h.from)}: {h.state === "ACTIVE" ? cash(h.amountPaise) : t("Blocked")}
                    </small>
                  ))}
                  {data.canPropose && (
                    <span className="prunActs">
                      <button type="button" className="prunSmall" onClick={() => change(r)}>
                        {t("Propose a change")}
                      </button>
                    </span>
                  )}
                </span>
                <span className="payEnd">
                  <b className="postMoney">{r.amountPaise === null ? t("Not in the master") : cash(r.amountPaise)}</b>
                </span>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("Cases of an exception on cash")} icon={ListChecks} count={data.cases.length}>
          <ul className="accLevels payReceipts">
            {data.cases.map((c) => (
              <li key={c.code}>
                <span>
                  <b>{t(c.name)}</b>
                  <small>{c.code}</small>
                </span>
                <Badge tone={c.state === "ACTIVE" ? "good" : "bad"}>{t(c.state === "ACTIVE" ? "Active" : "Blocked")}</Badge>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      {data.accounts.length > 0 && (
        <section className="accCard">
          <DeskSection title={t("Cheques of our accounts")} icon={Banknote} count={data.accounts.length}>
            <ul className="accLevels payReceipts prunRows">
              {data.accounts.map((a) => (
                <li key={a.id} data-account={a.code}>
                  <span>
                    <b>{a.code}</b>
                    <small>{[a.bank, lastFour(a.last4)].join(" · ")}</small>
                    <span className="prunActs">
                      <button type="button" className="prunSmall" onClick={() => add(a)}>
                        {t("Add cheques")}
                      </button>
                    </span>
                  </span>
                  <span className="payEnd">
                    <b>{a.cheques.left}</b>
                    {a.cheques.next && <small>{say(lang, "next {no}", { no: a.cheques.next })}</small>}
                  </span>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      {adding && (
        <AddCheques
          {...{ account: adding, t }}
          close={() => add(null)}
          done={() => {
            add(null);
            refresh((n) => n + 1);
          }}
        />
      )}
      {changing && (
        <ChangeLimit
          {...{ row: changing, t }}
          close={() => change(null)}
          done={(r) => {
            change(null);
            told(r.reference);
          }}
        />
      )}
    </>,
  );
}
function AddCheques({ account: a, t, close, done }) {
  const { busy, send, error } = useSend("fin/payments/", t);
  return (
    <FormSheet
      heading="Add cheques"
      help="The numbers of a new cheque book. A release takes them in order, each once."
      label="Add"
      {...{ close, t, busy, error }}
      run={(f) =>
        send("cheque-books", "POST", { bankAccountId: a.id, firstNo: Number(f.first), lastNo: Number(f.last) }, done)
      }
    >
      <p className="accNote">{[a.code, a.bank, lastFour(a.last4)].join(" · ")}</p>
      <label>
        {t("First number")}
        <input type="number" name="first" required min="1" max="999999" step="1" />
      </label>
      <label>
        {t("Last number")}
        <input type="number" name="last" required min="1" max="999999" step="1" />
      </label>
    </FormSheet>
  );
}
function ChangeLimit({ row: r, t, close, done }) {
  const { busy, send, error } = useSend("fin/", t);
  return (
    <FormSheet
      heading="Propose a change"
      help="The earlier limit stays for the days before. The Accounts Manager checks the change and the CFO approves it."
      label="Send for approval"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(
          "changes",
          "POST",
          {
            reason: f.reason,
            items: [
              {
                kind: "PAY_LIMIT",
                key: r.code,
                values: { amountPaise: paise(f.amount), effectiveFrom: f.from, state: "ACTIVE" },
              },
            ],
          },
          done,
        )
      }
    >
      <p className="accNote">{t(limitCodes[r.code].label)}</p>
      <label>
        {t("Amount (₹)")}
        <input type="number" name="amount" required min="1" step="0.01" defaultValue={r.amountPaise === null ? "" : r.amountPaise / 100} />
      </label>
      <label>
        {t("From")}
        <input type="date" name="from" required min={r.history[0]?.from} />
      </label>
      <Reason t={t} />
    </FormSheet>
  );
}
