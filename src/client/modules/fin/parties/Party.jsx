import {
  CalendarClock,
  Download,
  FileText,
  Hourglass,
  Landmark,
  Printer,
  ReceiptText,
  Scale,
  ScrollText,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import {
  accountRoles,
  letterStates,
  lettersPath,
  partiesPath,
  partyTabs,
  partyTo,
} from "../../../../shared/finParties";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { paperFile, saveBlob } from "../../../platform/print/paperFiles";
import { PrintSheet } from "../../../platform/print/PrintSheet";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { fullDate } from "../words";
import { Words } from "./Parties";
import {
  Fact,
  Figures,
  known,
  PaperNo,
  sided,
  State,
  partyText,
} from "./parts";
import "../accountSettings.css";
import "../postings.css";
import "./parties.css";
// Everything of one party on one page: what is due, what is held on either side,
// its tax position, its statement and its letters.
const gstStates = {
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  CANCELLED: "Cancelled",
};
export const letterTones = {
  AGREED: "good",
  DIFFERS: "bad",
  NO_REPLY: "off",
  MADE: "off",
};
export default function Party({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = partyText(lang),
    path =
      "fin/parties/" + route.partyType + "/" + encodeURIComponent(route.id),
    asked = !!route.partyType && !!route.id,
    [printing, print] = useState(null),
    { data: d, error } = useServerData(asked, path, "", {
      projectId: scope || "all",
    }),
    { busy, send, error: wrong } = useSend("fin/", t),
    partner = !!d?.tax,
    tabs = partyTabs.filter(([q]) => partner || q === "statement"),
    tab = tabs.some(([q]) => q === route.q) ? route.q : (tabs[0]?.[0] ?? "");
  const tools = { d, lang, t, go, hasPath, scope };
  return (
    <div className="accPage partyPage">
      <PageHeader
        title={d?.party.name ?? t("Party")}
        parent={t("Party ledgers")}
        t={t}
        glyph={<Wallet />}
        back={() =>
          go(partiesPath, "All", "", scope, { q: route.partyType || "clients" })
        }
        secondary={
          d ? (
            <button
              type="button"
              onClick={() =>
                go(partyTo(route.partyType, route.id), "All", "", scope, {
                  q: "statement",
                })
              }
            >
              <ScrollText size={16} aria-hidden="true" />
              {t("Statement")}
            </button>
          ) : null
        }
        more={
          d?.can.letter ? (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                send(
                  "balance-confirmations",
                  "POST",
                  { type: d.party.type, id: d.party.id },
                  (x) => go(lettersPath, "All", x.id, scope),
                )
              }
            >
              <FileText size={16} aria-hidden="true" />
              {t("Balance confirmation")}
            </button>
          ) : null
        }
      />
      {!d ? (
        error || !asked ? (
          <ApiState error={error ?? { state: "missing" }} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <Top {...tools} />
          {wrong}
          {tabs.length > 1 && (
            <DeskTabs label={d.party.name}>
              {tabs.map(([q, label]) => (
                <button
                  key={q}
                  type="button"
                  aria-pressed={tab === q}
                  onClick={() =>
                    go(
                      partyTo(route.partyType, route.id),
                      "All",
                      "",
                      scope,
                      q ? { q } : {},
                    )
                  }
                >
                  {t(label)}
                </button>
              ))}
            </DeskTabs>
          )}
          {tab === "" && <Bills {...tools} />}
          {tab === "payments" && <Payments {...tools} />}
          {tab === "holds" && <Holds {...tools} />}
          {tab === "tax" && <Tax {...tools} />}
          {tab === "statement" && (
            <Statement path={path} print={print} {...tools} />
          )}
          {tab === "history" && <History {...tools} />}
          {printing && (
            <PrintSheet
              path={path + "/statement"}
              fileName={"statement-" + d.party.code + ".pdf"}
              language={lang}
              extra={{ format: "pdf", projectId: scope || "all", ...printing }}
              close={() => print(null)}
              t={t}
              plain
            />
          )}
        </>
      )}
    </div>
  );
}
function Top({ d, lang, t }) {
  const { party } = d,
    holds = new Map(d.holds.map((h) => [h.role, h.paise])),
    held = ["RETENTION", "SECURITY", "WITHHELD"].filter((r) => holds.has(r)),
    unbilled = d.accounts.find((a) => a.role === "UNBILLED"),
    until = d.guarantees[0];
  return (
    <>
      <section className="accCard partyTop">
        <p>
          {[
            t(party.one),
            party.code,
            party.city,
            party.project,
            party.pan && "PAN " + party.pan,
            party.last4 && "•••• " + party.last4,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="partyWords">
          {party.gstStatus && (
            <State tone={party.gstStatus === "ACTIVE" ? "good" : "bad"}>
              {"GSTIN " + t(gstStates[party.gstStatus] ?? party.gstStatus)}
            </State>
          )}
          <Words r={party} {...{ lang, t }} />
        </p>
      </section>
      <Figures
        t={t}
        rows={[
          ["Balance", sided(d.balancePaise, t)],
          unbilled && [
            "Not billed yet",
            unbilled.netPaise == null
              ? t("Hidden")
              : cash(Math.abs(unbilled.netPaise)),
          ],
          d.tax && [
            "Overdue",
            known(d.overduePaise),
            "",
            d.overduePaise ? "bad" : "",
          ],
          held.length > 0 && [
            "Money held",
            known(held.reduce((n, r) => n + (holds.get(r) ?? 0), 0)),
          ],
          holds.has("ADVANCE") && ["Advance left", known(holds.get("ADVANCE"))],
          until && [
            "Guarantee",
            until.amountPaise == null
              ? t("Amount not entered")
              : cash(until.amountPaise),
            say(lang, "valid to {day}", { day: fullDate(until.validTo) }),
            // A guarantee that ended covers nothing.
            until.validTo && until.validTo < d.day ? "bad" : "",
          ],
        ]}
      />
    </>
  );
}
const Card = ({ title, icon, count = null, children }) => (
  <section className="accCard">
    <DeskSection title={title} icon={icon} count={count}>
      {children}
    </DeskSection>
  </section>
);
function Bills({ d, lang, t, go, hasPath }) {
  const { bills } = d,
    differs = bills.booksPaise !== null && bills.booksPaise !== bills.openPaise;
  return (
    <div className="partyTwo">
      <Card
        title={t("Open papers")}
        icon={ReceiptText}
        count={bills.rows.length}
      >
        {bills.rows.length ? (
          <ul className="accLevels">
            {bills.rows.map((b) => (
              <li key={b.no + b.day + b.openPaise} data-bill={b.no}>
                <span>
                  <PaperNo no={b.no} link={b.link} {...{ go, hasPath }} />
                  <small>
                    {[
                      t(b.kind),
                      b.project,
                      b.day && fullDate(b.day),
                      b.due &&
                        say(lang, "due {date}", { date: fullDate(b.due) }),
                      b.openPaise !== b.amountPaise &&
                        say(lang, "of {amount}", {
                          amount: cash(b.amountPaise),
                        }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {b.hold && <small className="postWhy">{t(b.hold)}</small>}
                </span>
                <span className="postMoney">{cash(b.openPaise)}</span>
                {b.lateDays > 0 && (
                  <State tone="bad">
                    {say(lang, "{n} days late", { n: b.lateDays })}
                  </State>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="accNote">{t("Nothing is open")}</p>
        )}
        {bills.rows.length > 0 && (
          <p className="accNote partySum">
            <b>{t("Total")}</b> <b>{cash(bills.openPaise)}</b>
          </p>
        )}
        {differs && (
          <p className="accNote" data-books>
            {say(lang, "In the books: {amount}", {
              amount: cash(bills.booksPaise),
            })}
            {". "}
            {t("The papers of the module and the books are not equal yet.")}
          </p>
        )}
      </Card>
      <div className="accList">
        <Card title={t("Age of the open papers")} icon={CalendarClock}>
          <ul className="accLevels">
            {bills.ageing.map((x) => (
              <Fact key={x.key} label={t(x.label)}>
                {cash(x.paise)}
              </Fact>
            ))}
          </ul>
        </Card>
        {bills.waiting.length > 0 && (
          <Card
            title={t("Waiting for approval")}
            icon={Hourglass}
            count={bills.waiting.length}
          >
            <ul className="accLevels">
              {bills.waiting.map((b) => (
                <li key={b.no} data-waiting={b.no}>
                  <span>
                    <PaperNo no={b.no} link={b.link} {...{ go, hasPath }} />
                    <small>
                      {[t(b.kind), b.project, b.day && fullDate(b.day)]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <span className="postMoney">{known(b.amountPaise)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
function Payments({ d, t }) {
  const { rows, lastPaid, lastReceived } = d.money;
  return (
    <div className="partyTwo">
      <Card title={t("Payments")} icon={Landmark} count={rows.length}>
        {rows.length ? (
          <ul className="accLevels">
            {rows.map((r) => (
              <li key={r.journal.id} data-money={r.journal.number}>
                <span>
                  <b>{r.paper}</b>
                  <small>
                    {[fullDate(r.day), r.journal.number, r.project]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <span className="postMoney">
                  {cash(r.paidPaise || r.receivedPaise)}
                </span>
                <State>{t(r.paidPaise ? "Paid by us" : "Received")}</State>
              </li>
            ))}
          </ul>
        ) : (
          <p className="accNote">{t("No payment in the books yet")}</p>
        )}
      </Card>
      <Card title={t("Last payment")} icon={CalendarClock}>
        <ul className="accLevels">
          <Fact
            label={t("Paid by us")}
            note={lastPaid ? fullDate(lastPaid.day) : ""}
          >
            {known(lastPaid?.paidPaise)}
          </Fact>
          <Fact
            label={t("Received")}
            note={lastReceived ? fullDate(lastReceived.day) : ""}
          >
            {known(lastReceived?.receivedPaise)}
          </Fact>
        </ul>
      </Card>
    </div>
  );
}
function Holds({ d, lang, t, go, hasPath }) {
  return (
    <div className="partyTwo">
      <div className="accList">
        <Card title={t("Advances and holds")} icon={Scale}>
          <ul className="accLevels">
            {d.holds.map((h) => (
              <Fact
                key={h.role}
                label={t(accountRoles[h.role])}
                note={
                  h.books !== null && h.books !== h.paise
                    ? say(lang, "In the books: {amount}", {
                        amount: cash(h.books),
                      })
                    : ""
                }
              >
                {known(h.paise)}
              </Fact>
            ))}
          </ul>
        </Card>
        {d.notes.length > 0 && (
          <Card
            title={t("To recover on the next bill")}
            icon={ReceiptText}
            count={d.notes.length}
          >
            <ul className="accLevels">
              {d.notes.map((n) => (
                <li key={n.no} data-note={n.no}>
                  <span>
                    <PaperNo no={n.no} link={n.link} {...{ go, hasPath }} />
                    <small>
                      {[n.words, n.project, fullDate(n.day)].join(" · ")}
                    </small>
                  </span>
                  <span className="postMoney">{cash(n.amountPaise)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <div className="accList">
        <Card
          title={t("Guarantees")}
          icon={ShieldCheck}
          count={d.guarantees.length}
        >
          {d.guarantees.length ? (
            <ul className="accLevels">
              {d.guarantees.map((b, i) => (
                <Fact
                  key={i}
                  label={t(b.side === "OURS" ? "Given by us" : "Held by us")}
                  note={[
                    b.number && t(b.number),
                    b.bank,
                    b.order,
                    say(lang, "valid to {day}", { day: fullDate(b.validTo) }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  {b.amountPaise == null
                    ? t("Amount not entered")
                    : cash(b.amountPaise)}
                </Fact>
              ))}
            </ul>
          ) : (
            <p className="accNote">{t("No guarantee")}</p>
          )}
        </Card>
        <Orders {...{ d, t, go, hasPath }} />
      </div>
    </div>
  );
}
function Orders({ d, t, go, hasPath }) {
  if (!d.orders.length) return null;
  const client = d.party.type === "clients";
  return (
    <Card
      title={t(client ? "Contracts" : "Orders")}
      icon={FileText}
      count={d.orders.length}
    >
      <ul className="accLevels">
        {d.orders.map((o) => (
          <li key={o.no + o.project} data-order={o.no}>
            <span>
              <PaperNo no={o.no} link={o.link} {...{ go, hasPath }} />
              <small>
                {[
                  o.project,
                  o.billedPaise != null &&
                    t("Billed") + " " + cash(o.billedPaise),
                  o.certifiedPaise != null &&
                    t("Certified") + " " + cash(o.certifiedPaise),
                  o.receivedPaise != null &&
                    t("Received") + " " + cash(o.receivedPaise),
                  o.retentionPaise != null &&
                    t("Retention") + " " + cash(o.retentionPaise),
                  o.advancePaise != null &&
                    t("Advance left") + " " + cash(o.advancePaise),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <span className="postMoney">{known(o.valuePaise)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
function Tax({ d, lang, t }) {
  const { tax } = d;
  return (
    <div className="partyTwo">
      <Card title={t("GST")} icon={ReceiptText} count={tax.gstins.length}>
        <ul className="accLevels">
          {tax.gstins.map((g) => (
            <li key={g.gstin}>
              <span>
                <b>{g.gstin}</b>
                {g.checkedOn && (
                  <small>
                    {say(lang, "Checked on {day}", {
                      day: fullDate(g.checkedOn),
                    })}
                  </small>
                )}
              </span>
              <State tone={g.status === "ACTIVE" ? "good" : "bad"}>
                {t(gstStates[g.status] ?? g.status)}
              </State>
            </li>
          ))}
          {!tax.gstins.length && (
            <li>
              <span>{t("No GSTIN on the partner master")}</span>
            </li>
          )}
          <Fact label="GSTR-2B" note={t("The GST pages of Accounts bring it")}>
            {t("Not checked yet")}
          </Fact>
        </ul>
      </Card>
      <Card title={"TDS " + tax.year} icon={Scale}>
        <ul className="accLevels">
          <Fact label={t("Cut by us this year")}>{cash(tax.tdsByUsPaise)}</Fact>
          <Fact label={t("Cut from us this year")}>
            {cash(tax.tdsByThemPaise)}
          </Fact>
          {tax.section && <Fact label={t("Section")}>{tax.section}</Fact>}
          {tax.lower && (
            <Fact label={t("Lower deduction certificate")}>
              {say(lang, "valid to {day}", { day: fullDate(tax.lower.to) })}
            </Fact>
          )}
          <Fact
            label={t("TDS certificates")}
            note={t("The TDS pages of Accounts bring them")}
          >
            {t("Not checked yet")}
          </Fact>
          {d.party.msme && (
            <Fact
              label={t("MSME payment limit")}
              note={t("The days of the law are not in the tax masters yet")}
            >
              {t("Not checked yet")}
            </Fact>
          )}
        </ul>
      </Card>
    </div>
  );
}
function Statement({ path, print, lang, t, scope, d: party }) {
  const [period, choose] = useState({}),
    [fault, fail] = useState(""),
    { data: d, error } = useServerData(
      true,
      path + "/statement",
      "",
      { projectId: scope || "all", ...period },
      "",
      true,
    ),
    set = (key) => (e) =>
      e.target.value && choose((p) => ({ ...p, [key]: e.target.value }));
  async function excel() {
    fail("");
    try {
      const { blob } = await paperFile(path + "/statement", {
        projectId: scope || "all",
        from: d.from,
        to: d.to,
        format: "xlsx",
      });
      saveBlob(blob, "statement-" + party.party.code + ".xlsx");
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <Card
      title={t("Statement of account")}
      icon={ScrollText}
      count={d?.rows.length ?? null}
    >
      {error && <ApiState error={error} t={t} />}
      <div className="partyPeriod">
        {[
          ["from", "First day"],
          ["to", "Last day"],
        ].map(([key, label]) => (
          <label key={key}>
            {t(label)}
            <input
              type="date"
              value={period[key] ?? d?.[key] ?? ""}
              onChange={set(key)}
            />
          </label>
        ))}
        {d && !d.hidden && (
          <span>
            <button
              type="button"
              onClick={() => print({ from: d.from, to: d.to })}
            >
              <Printer size={16} aria-hidden="true" />
              {t("PDF")}
            </button>
            <button type="button" onClick={excel}>
              <Download size={16} aria-hidden="true" />
              {t("Excel")}
            </button>
          </span>
        )}
      </div>
      {fault && <p role="alert">{t(fault)}</p>}
      {d && (
        <>
          <div className="accTable partyStatement">
            <table>
              <thead>
                <tr>
                  <th>{t("Date")}</th>
                  <th>{t("Paper")}</th>
                  <th>{t("Account")}</th>
                  <th className="num">{t("Dr")}</th>
                  <th className="num">{t("Cr")}</th>
                  <th className="num">{t("Balance")}</th>
                </tr>
              </thead>
              <tbody>
                <End label={t("Opening balance")} day={d.from} t={t}>
                  {d.openingPaise}
                </End>
                {d.rows.map((l) => (
                  <tr key={l.id} data-line={l.journal.number}>
                    <td data-name={t("Date")}>{fullDate(l.day)}</td>
                    <th scope="row">
                      {l.paper}
                      <small>
                        {[l.journal.number, l.project]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </th>
                    <td data-name={t("Account")}>
                      <span>{t(l.accountName)}</span>
                    </td>
                    {["debitPaise", "creditPaise"].map((k, i) => (
                      <td
                        key={k}
                        className="num"
                        data-name={t(i ? "Cr" : "Dr")}
                        data-none={l[k] === 0 || undefined}
                      >
                        {l[k] == null ? t("Hidden") : l[k] ? cash(l[k]) : ""}
                      </td>
                    ))}
                    <td className="num" data-name={t("Balance")}>
                      {sided(l.balancePaise, t)}
                    </td>
                  </tr>
                ))}
                <End label={t("Closing balance")} day={d.to} t={t}>
                  {d.closingPaise}
                </End>
              </tbody>
            </table>
          </div>
          {d.accounts.length > 1 && (
            <ul className="accLevels partyParts">
              {d.accounts.map((x) => (
                <Fact key={x.account} label={x.account + " " + t(x.name)}>
                  {sided(x.netPaise, t)}
                </Fact>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}
// The balance before the first line and after the last one.
const End = ({ label, day, t, children }) => (
  <tr className="postTotal" data-end={day}>
    <td data-name={t("Date")}>{fullDate(day)}</td>
    <th scope="row" colSpan={4}>
      {label}
    </th>
    <td className="num" data-name={t("Balance")}>
      {sided(children, t)}
    </td>
  </tr>
);
function History({ d, t, go, hasPath, scope }) {
  return (
    <div className="partyTwo">
      <Card
        title={t("Balance confirmations")}
        icon={ScrollText}
        count={d.letters.length}
      >
        {d.letters.length ? (
          <ul className="accLevels">
            {d.letters.map((x) => (
              <li key={x.id} data-letter={x.reference}>
                <span>
                  <PaperNo
                    no={x.reference}
                    link={{ path: lettersPath, id: x.id, project: scope }}
                    {...{ go, hasPath }}
                  />
                  <small>
                    {fullDate(x.asOf)} · {sided(x.balancePaise, t)}
                  </small>
                </span>
                <State tone={letterTones[x.state]}>
                  {t(letterStates[x.state])}
                </State>
              </li>
            ))}
          </ul>
        ) : (
          <p className="accNote">{t("No balance confirmation yet")}</p>
        )}
      </Card>
      <Orders {...{ d, t, go, hasPath }} />
    </div>
  );
}
