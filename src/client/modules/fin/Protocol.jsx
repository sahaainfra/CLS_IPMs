import { FileCheck, ListChecks, Scale, ShieldCheck, UserCheck, Users } from "lucide-react";
import { useState } from "react";
import {
  conflictStates,
  protocolPath,
  protocolTabs,
} from "../../../shared/finProtocol";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { Badge } from "./Payables";
import { FormSheet, Reason, Wait, paise } from "./Payments";
import { finText, fullDate } from "./words";
import "./accountSettings.css";
import "./postings.css";
import "./payables.css";
import "./payments.css";
import "./protocol.css";
// The approval protocol of Accounts: who makes, checks, approves and releases
// each money paper and from which amount, and the duties that one person should
// not hold together. Every name, step and limit comes from the server. A phone
// reads; a limit and an acceptance are written on a wider screen.
export default function Protocol({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    tab = route.q === "duties" ? "duties" : "",
    phone = usePhone(699),
    Body = tab ? Duties : Chains;
  return (
    <div className="accPage payPage prunPage protoPage">
      <PageHeader
        title={t("Approval protocol of Accounts")}
        parent={t("Accounts")}
        t={t}
        glyph={<ShieldCheck />}
        back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
      />
      <DeskTabs label={t("Approval protocol of Accounts")}>
        {protocolTabs.map(([q, label]) => (
          <button
            key={q}
            type="button"
            aria-pressed={tab === q}
            onClick={() => go(protocolPath, "All", "", scope, q ? { q } : {})}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <Body key={tab} {...{ lang, t, phone }} />
    </div>
  );
}
const People = ({ of: list, t }) =>
  list.length ? (
    <ul className="protoPeople">
      {list.map((r) => (
        <li key={r.role}>
          <b>{t(r.label)}</b>
          <small>{r.names.join(", ") || t("Nobody holds this role")}</small>
        </li>
      ))}
    </ul>
  ) : (
    <span>—</span>
  );
// A card of a narrow screen leaves out what a paper does not have.
const none = (list) => (list.length ? undefined : "");
const amountWord = (step, lang, t) =>
  step.limit
    ? step.limit.abovePaise === null
      ? t("No dated limit: the Accounts settings decide")
      : say(lang, "above {amount}", { amount: cash(step.limit.abovePaise) })
    : step.when && t(step.when);
const Steps = ({ of: list, lang, t }) =>
  list.length ? (
    <ul className="protoPeople">
      {list.map((x) => {
        const word = amountWord(x, lang, t);
        return (
          <li key={x.code} data-step={x.code}>
            <b>{t(x.label)}</b>
            {word && <span className="protoAmount">{word}</span>}
            <small>{x.names.join(", ") || t("Nobody holds this role")}</small>
          </li>
        );
      })}
    </ul>
  ) : (
    <span>—</span>
  );
function Chains({ lang, t, phone }) {
  const [version, refresh] = useState(0),
    [changing, change] = useState(null),
    [sent, told] = useState(null),
    { data, error } = useServerData(true, "fin/protocol/definitions", "", {}, String(version), true);
  if (!data) return <Wait {...{ error, t }} />;
  const limits = data.documents.flatMap((d) =>
    d.steps.filter((x) => x.limit).map((x) => ({ ...x.limit, document: d.label, step: x.label })),
  );
  return (
    <>
      {sent && (
        <p className="accCard postTold" role="status">
          {t("The change waits for the Accounts Manager and the CFO")} · {sent}
        </p>
      )}
      {data.standIns.length > 0 && (
        <section className="accCard">
          <DeskSection title={t("Stand-ins today")} icon={UserCheck} count={data.standIns.length}>
            <ul className="accLevels">
              {data.standIns.map((x) => (
                <li key={[x.holder, x.cover, x.role, x.project].join()} data-stand-in={x.cover}>
                  <span>
                    <b>
                      {say(lang, "{cover} stands in for {holder} until {date}", {
                        cover: x.cover,
                        holder: x.holder,
                        date: fullDate(x.until),
                      })}
                    </b>
                    <small>{x.project}</small>
                  </span>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      <section className="accCard">
        <DeskSection title={t("Steps by document")} icon={ListChecks} count={data.documents.length}>
          <div className="accTable protoTable">
            <table>
              <thead>
                <tr>
                  {["Document", "Maker", "Checker", "Approver", "Releaser"].map((x) => (
                    <th key={x} scope="col">
                      {t(x)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.documents.map((d) => (
                  <tr key={d.code} data-document={d.code}>
                    <th scope="row">
                      {t(d.label)}
                      <small>
                        {d.inUse
                          ? d.version
                            ? say(lang, "Version {n}, from {date}", { n: d.version.no, date: fullDate(d.version.from) })
                            : say(lang, "Steps: version {n}", { n: d.stepsVersion })
                          : t("Its page comes with a later step")}
                      </small>
                      {d.next && <small>{say(lang, "New limit from {date}", { date: fullDate(d.next) })}</small>}
                      {d.coolingDays !== null && (
                        <small>{say(lang, "The first payment waits {n} days", { n: d.coolingDays, count: d.coolingDays })}</small>
                      )}
                    </th>
                    <td data-name={t("Maker")}>
                      <People of={d.makers} t={t} />
                    </td>
                    <td data-name={t("Checker")} data-none={none(d.steps.filter((x) => x.kind === "CHECK"))}>
                      <Steps of={d.steps.filter((x) => x.kind === "CHECK")} {...{ lang, t }} />
                    </td>
                    <td data-name={t("Approver")}>
                      <Steps of={d.steps.filter((x) => x.kind === "APPROVE")} {...{ lang, t }} />
                    </td>
                    <td data-name={t("Releaser")} data-none={none(d.releasers)}>
                      <People of={d.releasers} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("Limits by date")} icon={Scale} count={limits.length}>
          <ul className="accLevels payReceipts prunRows">
            {limits.map((r) => (
              <li key={r.key} data-limit={r.key}>
                <span>
                  <b>
                    {t(r.document)} · {t(r.step)}
                  </b>
                  {r.history.map((h) => (
                    <small key={h.from}>
                      {t("From")} {fullDate(h.from)}: {h.state === "ACTIVE" ? cash(h.amountPaise) : t("Blocked")}
                    </small>
                  ))}
                  {r.waiting && (
                    <small>
                      {say(lang, "{amount} from {date} waits for approval, {no}", {
                        amount: cash(r.waiting.amountPaise),
                        date: fullDate(r.waiting.from),
                        no: r.waiting.reference,
                      })}
                    </small>
                  )}
                  {data.canPropose && !phone && !r.waiting && (
                    <span className="prunActs">
                      <button type="button" className="prunSmall" onClick={() => change(r)}>
                        {t("Propose a change")}
                      </button>
                    </span>
                  )}
                </span>
                <span className="payEnd">
                  <b className="postMoney">{r.abovePaise === null ? t("Not in the master") : cash(r.abovePaise)}</b>
                </span>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("What the server holds to")} icon={ShieldCheck}>
          <ul className="accRules protoRules">
            {[
              "The maker never checks or approves their own paper, and one person takes one step only",
              "The releaser of a payment is not the maker and not who approved it",
              "Every approval of a manual journal, a direct bill, a payment and a bank account needs the one-time code of the person, on the phone too",
              "Nothing is approved by e-mail or by a phone call",
              "The cover of a person on leave decides in that project on the days of the leave only",
            ].map((x) => (
              <li key={x}>
                <span>{t(x)}</span>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("Sign-off block of the reports")} icon={FileCheck} count={data.reports.length}>
          <div className="accTable protoTable">
            <table>
              <thead>
                <tr>
                  {["Report", "Generated by", "Approved by", "Authorised by"].map((x) => (
                    <th key={x} scope="col">
                      {t(x)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.reports.map((r) => (
                  <tr key={r.key} data-report={r.key}>
                    <th scope="row">{t(r.label)}</th>
                    <td data-name={t("Generated by")}>
                      <People of={r.generatedBy} t={t} />
                    </td>
                    <td data-name={t("Approved by")}>
                      <People of={[r.approvedBy]} t={t} />
                    </td>
                    <td data-name={t("Authorised by")}>
                      <People of={[r.authorisedBy]} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DeskSection>
      </section>
      {changing && (
        <ChangeLimit
          {...{ row: changing, t }}
          close={() => change(null)}
          done={(r) => {
            change(null);
            told(r.reference);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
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
            items: [{ kind: r.kind, key: r.key, values: { amountPaise: paise(f.amount), effectiveFrom: f.from, state: "ACTIVE" } }],
          },
          done,
        )
      }
    >
      <p className="accNote">
        {t(r.document)} · {t(r.step)}
      </p>
      <label>
        {t("Amount (₹)")}
        <input name="amount" type="number" required min="1" step="0.01" defaultValue={r.abovePaise === null ? "" : r.abovePaise / 100} />
      </label>
      <label>
        {t("From")}
        <input name="from" type="date" required min={r.history[0]?.from} />
      </label>
      <Reason t={t} />
    </FormSheet>
  );
}
// ---------- the duties that one person should not hold together ----------
function Duties({ lang, t, phone }) {
  const [version, refresh] = useState(0),
    [asking, ask] = useState(null),
    { data, error } = useServerData(true, "fin/protocol/sod", "", {}, String(version), true);
  if (!data) return <Wait {...{ error, t }} />;
  return (
    <>
      <section className="accCard">
        <DeskSection title={t("People who hold both duties")} icon={Users} count={data.people.length}>
          {!data.people.length && <p className="accNote">{t("Nobody holds two duties that conflict")}</p>}
          <ul className="accLevels payReceipts prunRows">
            {data.people.map((r) => (
              <li key={r.userId + r.pair} data-conflict={r.pair} data-person={r.userId}>
                <span>
                  <b>{r.name}</b>
                  <span className="protoPair">{t(r.label)}</span>
                  <small>{[...r.roles.map(t), ...r.projects].join(" · ")}</small>
                  {r.acceptance ? (
                    <small>
                      {say(lang, "Accepted by {name}, {date}", { name: r.acceptance.by, date: fullDate(r.acceptance.on) })}: {r.acceptance.reason}
                    </small>
                  ) : (
                    <small>{t("Waits for the written acceptance of a Director")}</small>
                  )}
                  {r.canAccept && !phone && (
                    <span className="prunActs">
                      <button type="button" className="prunSmall" onClick={() => ask(r)}>
                        {t("Accept in writing")}
                      </button>
                    </span>
                  )}
                </span>
                <Badge tone={r.acceptance ? "wait" : "bad"}>{t(conflictStates[r.state])}</Badge>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("Roles and duties")} icon={Scale} count={data.roles.length}>
          <div className="accTable protoTable protoDuties">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t("Role")}</th>
                  {data.pairs.map((p) => (
                    <th key={p.code} scope="col">
                      {t(p.label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.roles.map((r) => (
                  <tr key={r.role} data-role={r.role}>
                    <th scope="row">{t(r.label)}</th>
                    {data.pairs.map((p) => {
                      const d = r.duties[p.code];
                      return (
                        <td key={p.code} data-name={t(p.label)} data-none={d ? undefined : ""} data-duty={d ?? undefined}>
                          {!d ? (
                            "—"
                          ) : d === "CONFLICT" ? (
                            <Badge tone="bad">{t("Conflict")}</Badge>
                          ) : (
                            <span>{t(p.duties[d === "FIRST" ? 0 : 1])}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="accNote">
            {t("The ERP stops the same person on the same paper in every case. A conflict here says that the role alone would allow both.")}
          </p>
        </DeskSection>
      </section>
      {asking && (
        <AcceptConflict
          {...{ row: asking, t }}
          close={() => ask(null)}
          done={() => {
            ask(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
function AcceptConflict({ row: r, t, close, done }) {
  const { busy, send, error } = useSend("fin/protocol/", t);
  return (
    <FormSheet
      heading="Accept in writing"
      help="Your name, the day and the reason stay on record. A new role of this person asks for it again."
      label="Accept"
      {...{ close, t, busy, error }}
      run={(f) => send("sod/acceptances", "POST", { userId: r.userId, pair: r.pair, reason: f.reason }, done)}
    >
      <p className="accNote">
        {r.name} · {t(r.label)}
      </p>
      <Reason t={t} />
    </FormSheet>
  );
}
